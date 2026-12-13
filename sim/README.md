# sim/ (Luca)

- 3.000 de oameni cu sete, foame, toaletă, artiști preferați; se mișcă după program
- ziua întreagă: porțile se deschid la 16:00, lumea vine treptat (vârf 19:00-21:00), intră prin coada porții, stă la scene / mâncare / baruri / chill
- scrie la ~5 s `config/live.json` (Storage) = câtă lume e și unde (`LiveCounts`, CONTRACT §10); asta citește AI-ul
- fiecare loc: număr de case + timp de servire; cozile rezultă din calcul
- scrie la fiecare pas: queues, crowd, cât de plin e fiecare tren și cifrele mari din sim_state
- citește din places ce a schimbat panoul (loc închis, număr de case)
- primește cererile panoului prin tabelul sim_runs și pune rezultatul în același rând
- moduri fără aplicație / cu aplicația, cursor pentru câți folosesc aplicația, viteză x60
- scenarii: ploaie, artist întârziat, bar închis, final de concert, caniculă (citite din sim_state)
- `forward(30 min)`: rulează înainte și întoarce cifrele, fără să schimbe starea de acum

Varianta falsă, până la 12:00: scrie cozi la întâmplare în queues.

Detaliile exacte: [contractul](../docs/CONTRACT.md).

## Cum pornești

```
cd sim
npm install
npm run seed   # golește toate tabelele și încarcă datele demo din shared/data/
npm run dev    # simulatorul: citește sim_state, scrie queues, crowd, sim_state, transport, alerts, răspunde la sim_runs
npm test       # verificare fără bază: ziua din oră în oră (afară / la porți / înăuntru / pe scene), fără vs cu aplicația, cele 5 scenarii
npm run fake   # varianta falsă: cozi la întâmplare
```

`sim/.env`: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (din `.env.example`).
Locurile vin din `shared/data/places.geojson` (Andrei). Drumurile și alegerea locului vin din `engine/` (Andrei: Dijkstra pe aleile din `paths.json`).
