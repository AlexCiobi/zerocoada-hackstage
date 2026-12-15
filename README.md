# ZeroCoadă

**HACKSTAGE 2026 · Team quantex · Semifinalists**

> **Why this repo is new:** during the hackathon all four of us worked in a private repo (272 commits from the whole team). This public repo is a clean copy of the final code from it, made at the end for the jury, without keys or internal notes.

At big festivals (Beach Please, NIBIRU) people lose hours in queues at bars, food, toilets and top-up points, and again at the station when they try to leave. ZeroCoadă tells every festival-goer where they get what they want the fastest (walk + queue on arrival + preparation), gets them home without waiting hours, and shows the organizer where the festival will jam before it jams.

## Try it

| What | Link |
|---|---|
| **Demo app** for festival-goers (open on a phone) | **https://zerocoada-demo.vercel.app** |
| **Organizer panel** | **https://zerocoada-panou-demo.vercel.app** |

Also: [demo video](https://youtu.be/ujxadkqLRnI) · [3D map](https://zerocoada-map-demo.vercel.app) · [API example](https://zerocoada-api-demo.vercel.app/api/acasa) · [presentation](https://zerocoada-prezentare.vercel.app)

The demo runs on a simulated festival day: 60,000 people, live queues, real train and bus departures.

## What it does

- **Fastest place for anything.** Search "beer" or "toilet": you get the place with the lowest total time (walk + queue when you arrive + preparation), with the route on the 3D map.
- **AI chat with real data.** Ask "where's the shortest beer queue", "who's playing now", "how crowded is the main stage", "how do I get to Bucharest tonight". Most answers come straight from live data in under 3.5 s; the model (Qwen on our own GPU) handles the rest; if it is offline, the API answers straight from the data.
- **Forecast.** The simulator runs the night ahead in about 2 s, so the app can answer "what will the bar queue be at 22:00" and the organizer sees the peak before it happens.
- **Going home.** Real departures (trains, buses, shuttles), seat booking with a small deposit and anti-switching rules, taxi estimate with surge from the crowd leaving.
- **Friends and meetups.** See friends on the map and pick a meeting point.
- **Reports.** "Bar 4 is out of cups": a report becomes an alert for the organizer only after 5 different people confirm it within 10 minutes.
- **Organizer panel.** Live crowd per zone, queue colors, alerts, scenarios (rain, delayed set, heatwave, bar closed) and an AI plan for what to do now.
- **Queue camera.** A phone above a queue counts people in the browser (MediaPipe) and sends only the number, never the image.

Simulated impact (3 seeds x 3 adoption levels, 8 h, average queue over all places): 7.2 min without the app, 2.4 min with 50% of people using it, 1.8 min at 70%.

## How it is built

```
app/        Expo (React Native + web): the festival-goer app
map/        MapLibre + three.js 3D map, embedded in the app and the panel
engine/     "fastest" calculation: walk + queue on arrival + preparation
api/        Next.js API on Vercel: AI chat, forecast answers, reports, transport, taxi, organizer plan
sim/        festival simulator (crowd, queues, scenarios, forecast), writes to Supabase
dashboard/  organizer panel (React + Vite)
shared/     common types, Supabase schema + migrations, demo data (places, menu, lineup, transport)
docs/       PLAN, CONTRACT (tables, endpoints, map messages), DESIGN
scripts/    tunnel from the Vercel API to the local LLM (Ollama + Cloudflare)
```

Stack: TypeScript, Expo, Next.js, MapLibre, three.js, Supabase (Postgres, RPC, Storage), Vercel, Qwen 3.8 27B on a local RTX 3090 through Ollama.

## Run it locally

1. Create a Supabase project, run `shared/schema.sql`, then the files in `shared/migrations/`.
2. Copy the variable names from `.env.example` into each folder's own `.env` (no keys are in this repo).
3. In each folder: `npm install` and `npm run dev` (api on :3001, app with Expo web, map and dashboard with Vite, sim with Node).

## Team

- **Alexandru Ciobanu** (captain) · API, AI chat, shared contract. Won **1st place at HSIC 2026**, the largest AI competition in Romania, with Lerna, an AI study terminal.
- **Andrei Bostan** · 3D map and the "fastest" engine
- **Radu Dumitrescu** · the mobile app
- **Luca Ionici** · simulator, demo data and the organizer panel
