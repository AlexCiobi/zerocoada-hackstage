# dashboard/ (Luca), panoul organizatorului

- harta în `?mode=admin`, cifrele mari (coadă medie, redirecționați, comenzi, plecări în 30 min), alertele
- butoane „ce se întâmplă dacă” -> rând în sim_runs -> rezultat -> `/api/plan` -> acțiuni
- alerte și cereri SOS, butonul „raportări simulate” (cheamă `/api/report`)
- mesaje pe zone, deschide/închide case
- transport: plecări pe sfert de oră față de locuri
- graficul „fără aplicație vs cu aplicația”

Până la 11:00: datele demo în `shared/data/` + script de încărcare în Supabase.

Detaliile exacte: [contractul](../docs/CONTRACT.md).

## Cum pornești

```
cd dashboard
npm install
npm run dev                             # local
npm run build && npx vercel deploy dist --prod   # publicare: zerocoada-panou
```

`dashboard/.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_MAP_URL`, `VITE_API_URL`. Fără chei, panoul merge cu date false (MOCK).
