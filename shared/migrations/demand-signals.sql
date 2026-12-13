-- Semnale de cerere pentru bar (12 dec). Înlocuiesc comanda fermă: clientul spune ce ar vrea, barul vede totalul pe produs din ultimele 5 minute.
-- Fără plată, ridicare sau rezervare. Un rând per (om, bar): o actualizare înlocuiește intenția, deci nimeni nu e numărat de două ori.
-- Ora = ceasul real (now()), nu sim_time: semnalele vin de la oameni reali, în timp real.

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
