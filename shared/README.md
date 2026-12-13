# shared/

- `types.ts` (Alexandru): câte un tip pentru fiecare tabel, plus Cerere, Stare, Optiune, Card, MapMessage, Kpi, ForwardResult, CompareResult.
- `schema.sql` (Alexandru): tabelele din Supabase: places, menu_items, lineup, transport, queues, crowd, users,
  reservations, orders, transport_bookings, reports, alerts, messages, sos, sim_state, sim_runs.
- `data/places.geojson` (Andrei): fiecare loc cu id fix, tip (bar, food, wc, water, topup, gate, medical, stage, station),
  zonă, coordonate, număr de case, timp de servire, acoperit sau nu.
- `data/paths.json` (Andrei): aleile, ca linii GeoJSON. Îl importă `engine/`.
- `data/menu.json`, `data/transport.json`, `data/lineup.json` (Luca): date demo.

Din `shared/` se importă doar tipuri, cu `import type`. Lista tabelelor cu actualizări live e în contract.

Forma exactă a datelor: [contractul](../docs/CONTRACT.md).
