-- Schimbarea rezervării de transport într-o singură operație (după transport-book.sql). Se poate rula de mai multe ori.
-- change_booking(p_user, p_booking, p_transport): anulează rezervarea veche și o face pe cea nouă în aceeași tranzacție.
-- Dacă noua plecare e plină (sau orice regulă nu trece), nu se schimbă nimic: omul își păstrează locul inițial.
-- Garanția de 5 lei se mută pe rezervarea nouă (rămâne blocată, nu se pierde). Se consumă schimbarea (changes_left = 0).
-- Aceleași reguli ca la book_transport + cancel_booking: amândouă plecările la cel puțin 60 min, cel mult 2 rezervări pe noapte.

create or replace function change_booking(p_user text, p_booking text, p_transport text) returns jsonb language plpgsql as $$
declare
  b transport_bookings%rowtype;
  t_old transport%rowtype;
  t_new transport%rowtype;
  v_now timestamptz := festival_now();
  v_used int;
  v_code text;
  v_id text;
begin
  select * into b from transport_bookings where id = p_booking and user_id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Rezervarea nu există.');
  end if;
  if b.status <> 'active' then
    return jsonb_build_object('ok', false, 'reason', 'not_active', 'message', 'Rezervarea nu mai e activă.');
  end if;
  if b.transport_id = p_transport then
    return jsonb_build_object('ok', false, 'reason', 'same', 'message', 'Ai deja loc în plecarea asta.');
  end if;
  -- blocăm cele două plecări mereu în aceeași ordine (după id), ca două schimbări inverse să nu se blocheze reciproc
  perform 1 from transport where id in (b.transport_id, p_transport) order by id for update;
  select * into t_old from transport where id = b.transport_id;
  select * into t_new from transport where id = p_transport;
  if t_new.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found', 'message', 'Plecarea nouă nu există.');
  end if;

  select count(*) into v_used from transport_bookings where user_id = p_user;
  if v_used >= 2 then
    return jsonb_build_object('ok', false, 'reason', 'no_changes', 'message', 'Ai folosit deja schimbarea', 'changes_left', 0);
  end if;
  if t_old.departs_at < v_now + interval '60 minutes' then
    return jsonb_build_object('ok', false, 'reason', 'too_late', 'message', 'Nu mai poți schimba: plecarea ta e în mai puțin de 60 de minute.');
  end if;
  if t_new.departs_at < v_now + interval '60 minutes' then
    return jsonb_build_object('ok', false, 'reason', 'too_late', 'message', 'Prea târziu pentru plecarea nouă: pleacă în mai puțin de 60 de minute.');
  end if;
  if t_new.booked + 1 > floor(t_new.capacity * 0.3) or t_new.booked + 1 + t_new.expected_load > t_new.capacity then
    return jsonb_build_object('ok', false, 'reason', 'full', 'message', 'Plecarea nouă e plină. Ți-am păstrat locul inițial.', 'booking_id', b.id, 'code', b.code);
  end if;

  loop
    v_code := '';
    for i in 1..4 loop
      v_code := v_code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from transport_bookings where code = v_code and status = 'active');
  end loop;

  update transport_bookings set status = 'cancelled', cancelled_at = now() where id = b.id;
  update transport set booked = greatest(booked - 1, 0) where id = b.transport_id;
  insert into transport_bookings (user_id, transport_id, slot_at, code, status, deposit)
    values (p_user, p_transport, t_new.departs_at, v_code, 'active', b.deposit) returning id into v_id;
  update transport set booked = booked + 1 where id = p_transport;
  -- portofelul nu se schimbă: aceeași garanție rămâne blocată, acum pe rezervarea nouă
  return jsonb_build_object('ok', true, 'booking_id', v_id, 'code', v_code, 'changes_left', 0);
end $$;

grant execute on function change_booking(text, text, text) to anon, authenticated;
