-- ZeroCoadă: schema Supabase (contractul, secțiunea 3). Doar Alexandru modifică.
-- Rulezi tot fișierul în Supabase > SQL Editor. ATENȚIE: șterge și recreează tabelele (datele se pierd, seed-ul le pune la loc).
-- Fără chei străine, RLS oprit. Id-urile sunt text: seed-ul poate da id-uri citibile (bar-1, bar-1-cola, tr-12), restul primesc uuid.

drop table if exists places, menu_items, lineup, transport, queues, crowd, users, reservations, orders,
  transport_bookings, wallets, reports, alerts, messages, sos, sim_state, sim_runs, sensor_readings cascade;

create table places (
  id text primary key,
  type text not null check (type in ('bar','food','wc','water','topup','gate','medical','stage','station')),
  name text not null,
  lng double precision not null,
  lat double precision not null,
  zone text not null check (zone in ('main','stage2','food','entrance')),
  servers int not null default 1,
  service_sec int not null default 30,
  covered boolean not null default false,
  open boolean not null default true
);

create table menu_items (
  id text primary key default gen_random_uuid()::text,
  place_id text not null,
  product text not null check (product in ('cola','fanta','apa','bere','pizza','burger','shaorma','hotdog','cartofi')),
  name text not null,
  category text not null check (category in ('drink','food')),
  price_lei numeric not null,
  prep_sec int not null default 0,
  vegan boolean not null default false,
  in_stock boolean not null default true
);
create index on menu_items (place_id);

create table lineup (
  id text primary key default gen_random_uuid()::text,
  stage_id text not null,
  artist text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null
);

create table transport (
  id text primary key default gen_random_uuid()::text,
  mode text not null check (mode in ('train','bus','shuttle')),
  destination text not null, -- capătul de linie (text liber); navetele au 'gara'
  departs_at timestamptz not null,
  from_place_id text not null,
  capacity int not null,
  booked int not null default 0,
  expected_load int not null default 0,
  line_no text,
  operator text,
  from_stop text,
  stops jsonb not null default '[]'::jsonb, -- [{name, slug, arrives_at}]
  source_url text,
  is_demo boolean not null default true,
  schedule_date date,
  capacity_estimated boolean not null default true
);
create index on transport (departs_at);

create table queues (
  place_id text primary key,
  people int not null default 0,
  wait_min numeric not null default 0,
  wait_min_15 numeric not null default 0,
  trend text not null default 'flat' check (trend in ('up','down','flat')),
  updated_at timestamptz not null default now()
);

create table crowd (
  cell_id text primary key,
  lng double precision not null,
  lat double precision not null,
  people int not null default 0,
  updated_at timestamptz not null default now()
);

create table users (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  squad_code text,
  lng double precision,
  lat double precision,
  updated_at timestamptz not null default now()
);

create table reservations (
  id text primary key default gen_random_uuid()::text,
  user_id text not null,
  place_id text not null,
  eta timestamptz not null,
  created_at timestamptz not null default now()
);
create index on reservations (place_id, eta);

create table orders (
  id text primary key default gen_random_uuid()::text,
  user_id text not null,
  place_id text not null,
  items jsonb not null default '[]',          -- [{menu_item_id, qty}]
  total_lei numeric not null default 0,
  pickup_at timestamptz,
  status text not null default 'new' check (status in ('new','ready','picked')),
  code text not null,
  created_at timestamptz not null default now()
);
create index on orders (place_id, status);

create table transport_bookings (
  id text primary key default gen_random_uuid()::text,
  user_id text not null,
  transport_id text not null,
  slot_at timestamptz not null,
  code text not null,
  created_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active','cancelled','boarded','no_show')),
  deposit int not null default 5,
  cancelled_at timestamptz
);
create unique index transport_bookings_one_active on transport_bookings (user_id) where status = 'active';

-- Sold demo (bani simulați). Funcțiile book_transport / cancel_booking / board_booking / expire_no_shows
-- sunt în shared/migrations/transport-book.sql (rulează-l după acest fișier).
create table wallets (
  user_id text primary key,
  balance int not null default 100 check (balance >= 0),
  held int not null default 0 check (held >= 0),
  updated_at timestamptz not null default now()
);

create table reports (
  id text primary key default gen_random_uuid()::text,
  user_id text,
  place_id text not null,
  kind text not null check (kind in ('long_queue','out_of_stock','dirty','no_water','other')),
  text text,
  alert_id text,
  created_at timestamptz not null default now()  -- ora festivalului (sim_time), nu ora reală
);
create index on reports (place_id, kind, created_at);

create table alerts (
  id text primary key default gen_random_uuid()::text,
  kind text not null check (kind in ('long_queue','out_of_stock','dirty','no_water','other')),
  place_id text not null,
  title text not null,
  detail text,
  count int not null default 1,
  status text not null default 'open' check (status in ('open','team_sent','closed')),
  created_at timestamptz not null default now()
);

create table messages (
  id text primary key default gen_random_uuid()::text,
  zone text,                                   -- null = toată lumea
  title text not null,
  body text,
  kind text not null default 'info' check (kind in ('info','offer','warning')),
  created_at timestamptz not null default now()
);

create table sos (
  id text primary key default gen_random_uuid()::text,
  user_id text,
  lng double precision,
  lat double precision,
  kind text not null check (kind in ('medical','lost','other')),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);

create table sim_state (
  id int primary key default 1 check (id = 1),
  running boolean not null default false,
  mode text not null default 'app' check (mode in ('no_app','app')),
  adoption numeric not null default 0.7,
  speed int not null default 60,
  scenario text not null default 'none' check (scenario in ('none','rain','delay','bar_closed','finale','heat')),
  reset_requested boolean not null default false,
  sim_time timestamptz not null default '2027-07-10 20:00:00+03',
  avg_wait_min numeric not null default 0,
  redirected int not null default 0,
  leaving_30 int not null default 0
);
insert into sim_state (id) values (1);

create table sim_runs (
  id text primary key default gen_random_uuid()::text,
  kind text not null check (kind in ('forward','compare')),
  scenario text not null default 'none',
  minutes int not null default 60,
  params jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','done')),
  result jsonb,
  created_at timestamptz not null default now()
);

-- RLS oprit explicit (Supabase îl poate porni singur pe tabelele noi).
do $$
declare t text;
begin
  foreach t in array array['places','menu_items','lineup','transport','queues','crowd','users','reservations','orders',
    'transport_bookings','wallets','reports','alerts','messages','sos','sim_state','sim_runs'] loop
    execute format('alter table %I disable row level security', t);
    execute format('grant all on %I to anon, authenticated, service_role', t);
  end loop;
end $$;

-- Actualizări live (contractul, secțiunea 3).
alter publication supabase_realtime add table places, menu_items, transport, queues, crowd, orders, messages, alerts, sos, sim_state, sim_runs, wallets, transport_bookings;
alter table queues add column if not exists source text not null default 'sim';
create table if not exists sensor_readings (
  id text primary key default gen_random_uuid()::text,
  place_id text not null,
  people int not null,
  source text not null default 'camera',
  created_at timestamptz not null default now()
);
alter table sensor_readings disable row level security;
grant all on sensor_readings to anon, authenticated, service_role;
do $$ begin alter publication supabase_realtime add table sensor_readings; exception when duplicate_object then null; end $$;

-- Raportare + grupare atomică: un singur lacăt pe (loc, tip), deci cereri simultane nu mai creează alerte duble.
create or replace function add_report(p_user text, p_place text, p_kind text, p_text text, p_now timestamptz)
returns text language plpgsql as $$
declare rid text; n int; aid text;
begin
  perform pg_advisory_xact_lock(hashtext(p_place || ':' || p_kind));
  insert into reports(user_id, place_id, kind, text, created_at) values (p_user, p_place, p_kind, p_text, p_now) returning id into rid;
  select id into aid from alerts where place_id = p_place and kind = p_kind and status <> 'closed' limit 1;
  if aid is not null then
    update alerts set count = count + 1 where id = aid;
    update reports set alert_id = aid where id = rid;
    return aid;
  end if;
  select count(*) into n from reports where place_id = p_place and kind = p_kind and alert_id is null and created_at >= p_now - interval '10 minutes';
  if n < 5 then return null; end if;
  insert into alerts(kind, place_id, title, detail, count, created_at)
  values (p_kind, p_place,
    (case p_kind when 'long_queue' then 'Coadă mare' when 'out_of_stock' then 'Produse terminate' when 'dirty' then 'Murdar' when 'no_water' then 'Nu curge apa' else 'Problemă raportată' end) || ' la ' || p_place,
    coalesce(p_text, n || ' raportări în ultimele 10 minute'), n, p_now)
  returning id into aid;
  update reports set alert_id = aid where place_id = p_place and kind = p_kind and alert_id is null and created_at >= p_now - interval '10 minutes';
  return aid;
end $$;
grant execute on function add_report(text, text, text, text, timestamptz) to anon, authenticated, service_role;

alter table queues add column if not exists people_lo int;
alter table queues add column if not exists people_hi int;

-- ---------- semnale de cerere pentru bar (vezi shared/migrations/demand-signals.sql) ----------

create table if not exists demand_signals (
  user_id text not null,
  place_id text not null,
  items jsonb not null default '[]',   -- [{product, qty}], qty 1..10, un produs o singură dată
  updated_at timestamptz not null default now(),
  primary key (user_id, place_id)
);
create index if not exists demand_signals_place_time on demand_signals (place_id, updated_at desc);
do $$ begin
  alter publication supabase_realtime add table demand_signals;
exception when duplicate_object then null; end $$;

-- Singurul mod de a scrie: setezi intenția completă pentru un bar. Listă goală = retragi semnalul.
-- Produsele care nu sunt în meniul barului sau nu sunt pe stoc se ignoră; cantitățile se taie la 1..10; dublurile se adună.
create or replace function set_demand(p_user text, p_place text, p_items jsonb) returns jsonb language plpgsql as $$
declare
  v_items jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('product', product, 'qty', qty) order by product), '[]'::jsonb) into v_items
  from (
    select x.product, least(greatest(sum(x.qty), 1), 10)::int as qty
    from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as x(product text, qty int)
    where x.qty > 0
      and exists (select 1 from menu_items m where m.place_id = p_place and m.product = x.product and m.in_stock)
    group by x.product
  ) s;

  if jsonb_array_length(v_items) = 0 then
    delete from demand_signals where user_id = p_user and place_id = p_place;
    return jsonb_build_object('ok', true, 'items', '[]'::jsonb, 'cleared', true);
  end if;

  insert into demand_signals (user_id, place_id, items, updated_at) values (p_user, p_place, v_items, now())
  on conflict (user_id, place_id) do update set items = excluded.items, updated_at = excluded.updated_at;
  return jsonb_build_object('ok', true, 'items', v_items, 'cleared', false);
end $$;

-- Ce vede barul: totalul pe produs din semnalele actualizate în ultimele 5 minute (fiecare om o singură dată per bar).
create or replace view bar_demand_5m as
select d.place_id, x.product, sum(x.qty)::int as qty, count(*)::int as users, max(d.updated_at) as last_at
from demand_signals d
cross join lateral jsonb_to_recordset(d.items) as x(product text, qty int)
where d.updated_at > now() - interval '5 minutes'
group by d.place_id, x.product;

grant execute on function set_demand(text, text, jsonb) to anon, authenticated;
grant select on bar_demand_5m to anon, authenticated;

-- ---------- prieteni și întâlniri (12 dec seara, CONTRACT §11) ----------
create table if not exists friendships (
  user_id text not null,
  friend_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id)
);

-- unde e fiecare om care își arată locul (oameni reali din aplicație + prietenii simulați)
create table if not exists friend_positions (
  user_id text primary key,
  name text not null,
  lng double precision,                 -- null = încă n-a ajuns / a plecat
  lat double precision,
  place_id text,                        -- lângă ce loc e (scena, barul la care stă la coadă...), dacă e cazul
  activity text not null default 'chill' check (activity in ('out','gate','stage','queue','walk','food','bars','chill','left')),
  sharing boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists meetups (
  id text primary key default gen_random_uuid()::text,
  created_by text not null,
  members text[] not null default '{}', -- user_id-urile invitate (inclusiv cel care a propus)
  place_id text,                        -- loc din places, sau null dacă e un punct ales pe hartă
  lng double precision not null,
  lat double precision not null,
  at timestamptz not null,              -- ora festivalului (sim_time) la care se văd
  note text,
  status text not null default 'open' check (status in ('open','done','cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists meetups_members on meetups using gin (members);

alter table friendships disable row level security;
alter table friend_positions disable row level security;
alter table meetups disable row level security;

do $$ begin alter publication supabase_realtime add table friend_positions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table meetups; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table friendships; exception when duplicate_object then null; end $$;

-- prietenie în ambele sensuri
create or replace function add_friend(p_user text, p_friend text) returns void language sql as $$
  insert into friendships (user_id, friend_id) values (p_user, p_friend), (p_friend, p_user) on conflict do nothing;
$$;

-- pentru demo: omul primește 4 prieteni din simulator (aceiași 4 pentru toată lumea)
create or replace function add_demo_friends(p_user text) returns int language sql as $$
  insert into friendships (user_id, friend_id)
    select p_user, f from unnest(array['sim-ana','sim-vlad','sim-ioana','sim-tudor']) f
  on conflict do nothing;
  select count(*)::int from friendships where user_id = p_user;
$$;
