-- Rezervări cu garanție (12 dec). O rulează Alexandru în Supabase (SQL editor), după transport-v2.sql.
-- Banii sunt simulați: fiecare om pornește cu 100 lei sold demo. Nu sunt plăți reale.
-- Ora folosită în reguli e ora festivalului (sim_state.sim_time), nu ceasul serverului.
-- Reguli: garanție 5 lei; o singură rezervare activă per om; rezervare și anulare doar cu cel puțin 60 min înainte;
-- aplicația dă cel mult 30% din capacitate, iar booked + expected_load nu trece de capacity.
-- Cel mult 2 rezervări pe om pe noapte (una inițială + o schimbare); anularea după schimbare pierde garanția.

-- 1. rezervările primesc stare, garanție și data anulării
alter table transport_bookings
  add column if not exists status text not null default 'active' check (status in ('active','cancelled','boarded','no_show')),
  add column if not exists deposit int not null default 5,
  add column if not exists cancelled_at timestamptz;

-- Rezervările de test de dinainte (fără garanție luată) se anulează, ca regula „una activă per om” să poată intra.
update transport_bookings set status = 'cancelled', deposit = 0, cancelled_at = now() where status = 'active';
update transport set booked = 0;

create unique index if not exists transport_bookings_one_active on transport_bookings (user_id) where status = 'active';
create index if not exists transport_bookings_active_code on transport_bookings (code) where status = 'active';

-- 2. portofelul demo
create table if not exists wallets (
  user_id text primary key,
  balance int not null default 100 check (balance >= 0),
  held int not null default 0 check (held >= 0),
  updated_at timestamptz not null default now()
);
do $$ begin
  alter publication supabase_realtime add table wallets, transport_bookings;
exception when duplicate_object then null; end $$;

-- 3. funcțiile (aplicația le cheamă cu supabase.rpc; nimeni nu mai scrie direct booked sau wallets)
create or replace function festival_now() returns timestamptz language sql stable as $$
  select coalesce((select sim_time from sim_state where id = 1), now())
$$;

create or replace function book_transport(p_user text, p_transport text) returns jsonb language plpgsql as $$
declare
  t transport%rowtype;
  w wallets%rowtype;
  v_now timestamptz := festival_now();
  v_code text;
  v_id text;
  v_used int;
begin
  select * into t from transport where id = p_transport for update; -- blochează plecarea până la commit
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Plecarea nu există.');
  end if;
  insert into wallets (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into w from wallets where user_id = p_user for update;

  if exists (select 1 from transport_bookings where user_id = p_user and status = 'active') then
    return jsonb_build_object('ok', false, 'reason', 'already_booked', 'message', 'Ai deja un loc rezervat. Anulează-l întâi.');
  end if;
  select count(*) into v_used from transport_bookings where user_id = p_user; -- toate rezervările nopții, și cele anulate (seed-ul golește tabela)
  if v_used >= 2 then
    return jsonb_build_object('ok', false, 'reason', 'no_changes', 'message', 'Ai folosit deja schimbarea', 'changes_left', 0);
  end if;
  if t.departs_at < v_now + interval '60 minutes' then
    return jsonb_build_object('ok', false, 'reason', 'too_late', 'message', 'Prea târziu pentru rezervare: pleacă în mai puțin de 60 de minute.');
  end if;
  if t.booked + 1 > floor(t.capacity * 0.3) or t.booked + 1 + t.expected_load > t.capacity then
    return jsonb_build_object('ok', false, 'reason', 'full', 'message', 'Fără locuri.');
  end if;
  if w.balance < 5 then
    return jsonb_build_object('ok', false, 'reason', 'no_funds', 'message', 'Nu ai 5 lei în sold pentru garanție.');
  end if;

  loop -- cod de 4 caractere, fără 0/O și 1/I, unic între rezervările active
    v_code := '';
    for i in 1..4 loop
      v_code := v_code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from transport_bookings where code = v_code and status = 'active');
  end loop;

  insert into transport_bookings (user_id, transport_id, slot_at, code, status, deposit)
    values (p_user, p_transport, t.departs_at, v_code, 'active', 5) returning id into v_id;
  update transport set booked = booked + 1 where id = p_transport;
  update wallets set balance = balance - 5, held = held + 5, updated_at = now() where user_id = p_user;
  return jsonb_build_object('ok', true, 'booking_id', v_id, 'code', v_code, 'balance', w.balance - 5, 'held', w.held + 5, 'changes_left', 1 - v_used);
exception when unique_violation then -- două apăsări în paralel: indexul unic oprește a doua
  return jsonb_build_object('ok', false, 'reason', 'already_booked', 'message', 'Ai deja un loc rezervat. Anulează-l întâi.');
end $$;

create or replace function cancel_booking(p_user text, p_booking text) returns jsonb language plpgsql as $$
declare
  b transport_bookings%rowtype;
  v_dep timestamptz;
  v_left int;
  v_lost boolean;
  w wallets%rowtype;
begin
  select * into b from transport_bookings where id = p_booking and user_id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Rezervarea nu există.');
  end if;
  if b.status <> 'active' then
    return jsonb_build_object('ok', false, 'reason', 'not_active', 'message', 'Rezervarea nu mai e activă.');
  end if;
  select departs_at into v_dep from transport where id = b.transport_id for update;
  v_left := floor(extract(epoch from (v_dep - festival_now())) / 60);
  if v_left < 60 then
    return jsonb_build_object('ok', false, 'reason', 'too_late', 'message', format('Nu mai poți anula, pleacă în %s min.', greatest(v_left, 0)));
  end if;
  -- a doua rezervare (după schimbare): la anulare garanția se pierde
  v_lost := (select count(*) from transport_bookings where user_id = p_user) >= 2;
  update transport_bookings set status = 'cancelled', cancelled_at = now() where id = b.id;
  update transport set booked = greatest(booked - 1, 0) where id = b.transport_id;
  update wallets set balance = balance + case when v_lost then 0 else b.deposit end, held = greatest(held - b.deposit, 0), updated_at = now()
    where user_id = p_user returning * into w;
  return jsonb_build_object('ok', true, 'balance', w.balance, 'held', w.held, 'deposit_lost', v_lost, 'changes_left', case when v_lost then 0 else 1 end);
end $$;

-- La urcare (scanarea codului; în demo, butonul ascuns „Simulează urcarea”): garanția se întoarce.
create or replace function board_booking(p_code text) returns jsonb language plpgsql as $$
declare
  b transport_bookings%rowtype;
  w wallets%rowtype;
begin
  select * into b from transport_bookings where code = upper(p_code) and status = 'active' order by created_at desc limit 1 for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Codul nu e valid sau a fost folosit.');
  end if;
  update transport_bookings set status = 'boarded' where id = b.id;
  update wallets set balance = balance + b.deposit, held = greatest(held - b.deposit, 0), updated_at = now()
    where user_id = b.user_id returning * into w;
  return jsonb_build_object('ok', true, 'balance', w.balance, 'held', w.held);
end $$;

-- Pentru simulator: plecările trecute cu rezervări active devin no_show și garanția se pierde. Întoarce câte au expirat.
create or replace function expire_no_shows(p_now timestamptz default null) returns int language plpgsql as $$
declare
  v_n int;
begin
  with gone as (
    update transport_bookings b set status = 'no_show'
    from transport t
    where t.id = b.transport_id and b.status = 'active' and t.departs_at < coalesce(p_now, festival_now())
    returning b.user_id, b.deposit
  ), lost as (
    update wallets w set held = greatest(w.held - s.d, 0), updated_at = now()
    from (select user_id, sum(deposit) as d from gone group by user_id) s
    where w.user_id = s.user_id
    returning 1
  )
  select count(*) into v_n from gone;
  return v_n;
end $$;

grant execute on function festival_now(), book_transport(text, text), cancel_booking(text, text), board_booking(text), expire_no_shows(timestamptz) to anon, authenticated;
