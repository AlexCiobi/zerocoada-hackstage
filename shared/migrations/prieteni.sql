-- Prieteni pe hartă (12 dec seara). Rulat în Supabase. Contract: CONTRACT §6 (mesajele hărții) și §11.
-- Prietenii de demo sunt oameni din simulator (id-uri sim-ana, sim-vlad, ...): sim/ le scrie poziția în friend_positions la ~5 s.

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
