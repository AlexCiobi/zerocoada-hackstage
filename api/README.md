# api/ (Alexandru)

- `POST /api/chat` { messages, user_id, position } -> { reply, cards[] }
  Claude cu funcții: cauta_cel_mai_rapid, meniu, program_artisti, transport, plan_noapte, raporteaza.
- `POST /api/plan` { scenario, result } -> { summary, actions[] } (cifrele vin din sim, AI-ul scrie acțiunile)
- `POST /api/fastest`, `POST /api/go`
- `POST /api/report` { user_id, place_id, kind, text? }: scrie raportarea și o grupează în alerte
- Răspunsuri salvate dinainte pentru scenariile din demo (fără internet).

Varianta falsă, până la 12:00: răspuns text fix + o fișă fixă.

Detaliile exacte: [contractul](../docs/CONTRACT.md).
