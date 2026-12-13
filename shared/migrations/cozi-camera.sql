-- Regula comună pentru cozi (CONTRACT §14), impusă în bază ca să țină pentru oricine scrie în `queues`.
-- Rulare: o dată, în SQL Editor (Supabase). Se poate rula de mai multe ori.
--
-- camera_at = ora reală (now()) a ultimei citiri de cameră. O scrie doar /api/sensor.
-- Simulatorul are deja regula (sim/src/sources.ts, 30 s); trigger-ul e plasa de siguranță pentru orice alt scriitor
-- (o versiune veche de simulator, un script de seed). Trigger-ul:
--   - citire de cameră mai nouă de 30 s: scrierea simulatorului e ignorată pentru acel loc (rândul rămâne al camerei);
--   - citire mai veche: scrierea simulatorului trece, iar rândul devine source = 'sim', fără intervalul camerei.

alter table queues add column if not exists camera_at timestamptz;

create or replace function queues_camera_rule() returns trigger language plpgsql as $$
begin
  -- o citire nouă de cameră (camera_at schimbat) trece mereu
  if new.camera_at is distinct from old.camera_at then return new; end if;
  if old.source = 'camera' then
    if old.camera_at is not null and old.camera_at > now() - interval '30 seconds' then
      return old; -- citirea camerei e proaspătă: păstrăm rândul
    end if;
    new.source := 'sim'; new.people_lo := null; new.people_hi := null;
  end if;
  return new;
end $$;

drop trigger if exists queues_camera_rule on queues;
create trigger queues_camera_rule before update on queues for each row execute function queues_camera_rule();
