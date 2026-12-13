-- Transport v2 (12 dec): toate plecările reale din Costinești, cu opriri. O rulează Alexandru în Supabase (SQL editor).
-- După ea: seed-ul lui Luca (sim) reîncarcă transport.json și places.geojson cu coloanele noi.

-- 1. destination devine text liber (capătul de linie). Numele check-ului e cel generat implicit de Postgres.
alter table transport drop constraint if exists transport_destination_check;

-- 2. coloanele noi (cele vechi rămân: capacity, booked, expected_load, from_place_id)
alter table transport
  add column if not exists line_no text,
  add column if not exists operator text,
  add column if not exists from_stop text,
  add column if not exists stops jsonb not null default '[]'::jsonb,   -- [{name, slug, arrives_at}]
  add column if not exists source_url text,
  add column if not exists is_demo boolean not null default true,
  add column if not exists schedule_date date,
  add column if not exists capacity_estimated boolean not null default true;

create index if not exists transport_departs_at_idx on transport (departs_at);

-- 3. locurile de plecare (coordonate reale din OpenStreetMap; tipul de loc pentru transport e 'station')
insert into places (id, type, name, lng, lat, zone, servers, service_sec, covered, open) values
  ('station',        'station', 'Gara Costinești',                  28.6361868, 43.9592432, 'entrance', 1, 0, true,  true), -- OSM node 2411903743
  ('station-tabara', 'station', 'Gara Costinești Tabără',           28.6314784, 43.9473992, 'entrance', 1, 0, false, true), -- OSM node 2408681647
  ('bus-costinesti', 'station', 'Stația de autobuz Costinești',     28.6289789, 43.9487943, 'entrance', 1, 0, false, true), -- OSM node 2408681648 (bus_stop)
  ('bus-bifurcatie', 'station', 'Stația de autobuz Bifurcație DN39', 28.6035883, 43.9525040, 'entrance', 1, 0, false, true)  -- OSM node 12053812473 (DN39 x DC6)
on conflict (id) do update set name = excluded.name, lng = excluded.lng, lat = excluded.lat, type = excluded.type;
