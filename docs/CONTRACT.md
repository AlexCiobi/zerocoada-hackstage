# Contractul ZeroCoadă

Doar Alexandru modifică acest fișier, `shared/types.ts`, `shared/schema.sql` și `.env.example`. Toți ceilalți le respectă exact: nume de tabele, coloane, id-uri, mesaje. Dacă îți lipsește ceva, îi spui lui Alexandru.

## 1. Ceasul festivalului
Toată lumea ia ora din `sim_state.sim_time`, nu din ceasul telefonului. Noaptea de festival începe la `2027-07-10 20:00`, ora României, și ține până la `2027-07-11 07:00`. Toate orele din bază sunt `timestamptz` și se afișează în ora României. Simulatorul avansează cu 1 minut de festival pe secundă reală (viteza x60). Programul artiștilor, trenurile, orele de ridicare, `eta` și estimările folosesc ora aceasta.

## 2. Id-uri și valori fixe
- **Locuri:** `bar-1`..`bar-10`, `food-1`..`food-8`, `wc-1`..`wc-7`, `water-1`..`water-5`, `topup-1`..`topup-3`, `gate-a`..`gate-c`, `med-1`..`med-2`, `stage-main`, `stage-2`, `stage-3` (Scena Plajă), `station` (13 dec: festivalul mărit de 1,75 ori, locurile noi în zona `stage2`). Le desenează Andrei în `shared/data/places.geojson`.
- **Produse:** `cola`, `fanta`, `apa`, `bere`, `pizza`, `burger`, `shaorma`, `hotdog`, `cartofi`.
- **Zone:** `main`, `stage2`, `food`, `entrance`. Fiecare loc are o zonă. Zona unui om este zona locului cel mai apropiat de el.
- **Destinații de transport:** text liber = capătul de linie (ex. `Mangalia`, `Constanța`, `Aeroport Otopeni`). Navetele festivalului au `gara`. Căutarea se face după `stops[].slug` (fără diacritice), nu după `destination`.
- **Scenarii:** `none`, `rain`, `delay`, `bar_closed`, `finale`, `heat`.
- **Fișiere de date:**
  - `shared/data/places.geojson` (Andrei): puncte cu proprietățile `id`, `type`, `name`, `zone`, `servers`, `service_sec`, `covered`.
  - `shared/data/paths.json` (Andrei): aleile, ca linii GeoJSON. Are extensia `.json` pentru că `engine/` îl importă direct.
  - `shared/data/menu.json`, `lineup.json`, `transport.json` (Luca).

## 3. Tabele
| Tabel | Coloane | Scrie | Citește |
|---|---|---|---|
| `places` | id, type (`bar` `food` `wc` `water` `topup` `gate` `medical` `stage` `station`), name, lng, lat, zone, servers, service_sec, covered, open | seed (Luca), panoul (open, servers) | toți |
| `menu_items` | id, place_id, product, name, category (`drink` `food`), price_lei, prep_sec, vegan, in_stock | seed, ecranul barmanilor (in_stock) | api, app, map |
| `lineup` | id, stage_id, artist, starts_at, ends_at | seed | api, sim, app |
| `transport` | id, mode (`train` `bus` `shuttle`), destination, departs_at, from_place_id, capacity, booked, expected_load, line_no, operator, from_stop, stops (json: `[{name, slug, arrives_at}]`), source_url, is_demo, schedule_date, capacity_estimated | seed, sim (expected_load), app (booked) | app, api, panou |
| `queues` | place_id (cheie), people, wait_min, wait_min_15, trend (`up` `down` `flat`), updated_at | sim | map, api, app, panou |
| `crowd` | cell_id (cheie), lng, lat, people, updated_at | sim | map, panou |
| `users` | id, name, squad_code, lng, lat, updated_at | app | map |
| `reservations` | id, user_id, place_id, eta, created_at | api (`/api/go`) | api (engine) |
| `orders` | id, user_id, place_id, items (json: `[{menu_item_id, qty}]`), total_lei, pickup_at, status (`new` `ready` `picked`), code, created_at | app, ecranul barmanilor (status) | app, panou |
| `transport_bookings` | id, user_id, transport_id, slot_at, code, created_at, status (`active` `cancelled` `boarded` `no_show`), deposit (lei, 5), cancelled_at | doar funcțiile `book_transport` / `cancel_booking` / `board_booking` (app), `expire_no_shows` (sim) | app, panou, sim |
| `wallets` | user_id (cheie), balance (lei, pornește de la 100), held (garanții blocate), updated_at | doar funcțiile de rezervare | app |
| `reports` | id, user_id, place_id, kind (`long_queue` `out_of_stock` `dirty` `no_water` `other`), text, alert_id, created_at | api (`/api/report`) | api |
| `alerts` | id, kind (aceleași valori ca `reports.kind`), place_id, title, detail, count, status (`open` `team_sent` `closed`), created_at | api, sim (coadă peste 15 min), panoul (status) | panou |
| `messages` | id, zone (gol = toată lumea), title, body, kind (`info` `offer` `warning`), created_at | panou | app |
| `sos` | id, user_id, lng, lat, kind (`medical` `lost` `other`), status (`open` `closed`), created_at | app, panoul (status) | panou |
| `sim_state` | id=1, running, mode (`no_app` `app`), adoption (0-1), speed, scenario, reset_requested, sim_time, avg_wait_min, redirected, leaving_30 | panoul (running, mode, adoption, speed, scenario, reset_requested), sim (sim_time, avg_wait_min, redirected, leaving_30, șterge reset_requested) | toți |
| `sim_runs` | id, kind (`forward` `compare`), scenario, minutes, params (json), status (`pending` `done`), result (json), created_at | panoul (cerere), sim (rezultat) | panou |

Reguli pentru tabele:
- Nu există chei străine și RLS e oprit, ca seed-ul și simulările să nu se blocheze.
- Cine scrie într-un rând comun (`sim_state`, `places`, `transport`) modifică doar coloanele lui. Nimeni nu rescrie rândul întreg.
- `queues` are rânduri doar pentru locurile de tip `bar`, `food`, `wc`, `water`, `topup`, `gate`. Un loc fără rând are coada 0.
- În `transport`, fiecare rând este o plecare dintr-o stație din Costinești (`from_place_id`: `station` = Gara Costinești, `station-tabara`, `bus-costinesti`, `bus-bifurcatie`, sau `gate-a` pentru navete). Trenurile vin din mersul oficial 2026-2027 (data.gov.ro), autobuzele din autogari.ro; un tren care oprește în ambele gări are câte un rând pentru fiecare. `stops` = opririle de după Costinești, în ordine. Navetele (`shuttle`, `is_demo = true`) sunt plecări din 15 în 15 minute spre `gara`. `capacity_estimated = true` = capacitatea e estimată. `expected_load` = câți oameni estimează simulatorul că vor acea plecare, cu tot cu cei care au rezervat.
- În `transport_bookings`, `slot_at` = `departs_at` al plecării rezervate.
- Rezervarea de transport (bani simulați, sold demo 100 lei) se face doar prin funcțiile din `shared/migrations/transport-book.sql`, chemate cu `supabase.rpc`. Toate întorc `BookResult` (`{ ok, … }` sau `{ ok: false, reason, message }`), nu aruncă erori. Ora regulilor = `sim_state.sim_time`.
  - `book_transport(p_user, p_transport)`: o singură rezervare `active` per om; plecarea trebuie să fie la cel puțin 60 min; aplicația ia cel mult 30% din `capacity` (`booked + 1 <= floor(capacity × 0,3)`) și `booked + 1 + expected_load <= capacity`; blochează 5 lei (`balance` → `held`), crește `booked`, întoarce `code`.
  - `cancel_booking(p_user, p_booking)`: doar cu cel puțin 60 min înainte de plecare; `status = cancelled`, scade `booked`, întoarce cei 5 lei.
  - Schimbarea (din 12 dec, d3ab6ad): cel mult 2 rezervări pe om pe noapte, adică una inițială și o schimbare (se numără și cele anulate). A treia întoarce `reason: 'no_changes'`. Anularea celei de-a doua rezervări pierde garanția (`deposit_lost: true`). Ambele funcții întorc `changes_left`.
  - `board_booking(p_code)`: la urcare; `status = boarded`, întoarce cei 5 lei.
  - `expire_no_shows(p_now)`: o cheamă simulatorul; rezervările `active` ale plecărilor trecute devin `no_show`, garanția se pierde (scade din `held`).
  - `booked` = rezervările făcute din aplicație și neanulate (crește la rezervare, scade doar la anulare). Nimeni nu mai scrie direct `booked` sau `wallets`.
- Semnale de cerere pentru bar (`demand_signals`, din 12 dec; înlocuiesc comanda fermă din tabul Comenzi, fără plată, ridicare sau rezervare). Un rând per (`user_id`, `place_id`), deci o actualizare înlocuiește intenția și omul nu e numărat de două ori. Se scrie doar cu `supabase.rpc('set_demand', { p_user, p_place, p_items })`, unde `p_items` = intenția completă pentru barul acela (`[{ product, qty }]`); listă goală = retragi semnalul. Produsele care nu sunt în meniul barului sau nu sunt pe stoc se ignoră, `qty` se taie la 1..10. Întoarce `SetDemandResult`. Barul citește view-ul `bar_demand_5m` (`BarDemand`: `place_id`, `product`, `qty`, `users`, `last_at`) = totalul pe produs din semnalele actualizate în ultimele 5 minute, după ceasul real (`now()`), nu `sim_time`. View-ul nu are realtime: abonează-te la `demand_signals` și recitește view-ul. Tabela `orders` rămâne, dar nu se mai folosește în aplicație.
- Pentru un loc și un tip de problemă există cel mult o alertă deschisă. Dacă există deja, i se crește `count`.
- `sim_runs.params`: pentru `bar_closed` este `{ "place_id": "bar-2" }`, pentru `compare` este `{ "adoption": 0.7 }`.

Actualizări live pornite pe: `places`, `menu_items`, `transport`, `queues`, `crowd`, `orders`, `messages`, `alerts`, `sos`, `sim_state`, `sim_runs`, `wallets`, `transport_bookings`, `demand_signals`.

Panoul nu vorbește direct cu simulatorul. Scrie un rând `pending` în `sim_runs`, simulatorul îl vede, calculează și pune rezultatul în același rând. Așa merge și când panoul e publicat pe internet și simulatorul rulează pe un laptop.

## 4. Calculul (`engine/`)
```
fastest(cerere, stare) -> Optiune[]   (maximum 3, ordonate după total_min)

cerere  = { products?, category?, place_type?, place_id?, position {lng,lat}, max_price?, vegan?, now }
stare   = { places, menu_items, queues, reservations }
Optiune = { place_id, name, label, menu_item_ids, walk_min, queue_min, prep_min, total_min, price_lei, route [[lng,lat],...] }

route(from, to) -> [[lng,lat],...]     walkMin(from, to) -> număr
```
Cererea are exact unul dintre câmpurile `products`, `category`, `place_type`, `place_id`:
- `products` (listă de produse, de exemplu `["bere","hotdog"]`): locul trebuie să le aibă pe toate în stoc. Prețul este suma, iar prepararea este cea mai lungă dintre ele.
- `category` (`drink` sau `food`): la fiecare loc se alege cel mai ieftin produs din categorie care respectă `max_price` și `vegan`.
- `place_type` (de exemplu `wc`, `water`, `topup`, `medical`): cele mai rapide locuri de acel tip. Prepararea este 0, iar prețul lipsește.
- `place_id`: exact acel loc, o singură opțiune. Dacă locul e închis, lista e goală.

`label` spune ce primești („Cola”, „Bere + Hotdog”, „Toaletă”). `menu_item_ids` sunt produsele alese, ca aplicația să le poată pune direct în coș.

Reguli de calcul:
- Drumul: cel mai scurt drum pe aleile din `shared/data/paths.json` (Dijkstra), cu 75 m pe minut. `engine/` importă singur fișierul. Dacă nu există alee, linie dreaptă înmulțită cu 1,3.
- Ora sosirii = `now` + `walk_min`.
- Coada la sosire: `oameni_la_sosire = max(0, oameni_acum - serviți_cât_merg) + rezervări`, unde se numără rezervările cu `eta` între `now` și ora sosirii tale. Apoi `queue_min = oameni_la_sosire × service_sec / servers / 60`. Dacă `trend` e `up`, se adaugă creșterea estimată din `wait_min_15`.
- Locurile cu `open = false` și produsele cu `in_stock = false` sunt sărite.

`engine/` îl importă doar `api/` și `sim/`. Simulatorul îi dă ca `stare` lumea lui, cu oamenii virtuali aflați deja pe drum trecuți în `reservations`.

## 5. Endpoint-uri (`api/`)
| Endpoint | Primește | Întoarce | Cine îl cheamă |
|---|---|---|---|
| `POST /api/fastest` | cererea din secțiunea 4, fără `now`, plus `user_id` | `{ options: Optiune[] }` | aplicația |
| `POST /api/go` | `{ user_id, place_id, eta }`, cu `eta` = ora festivalului + `walk_min` | `{ ok }` (scrie în `reservations`) | aplicația |
| `POST /api/chat` | `{ messages: [{role, content}], user_id, position }` | `{ reply, cards: Card[] }` | componenta de chat |
| `POST /api/report` | `{ user_id, place_id, kind, text? }` | `{ ok, alert_id? }` | aplicația, panoul (raportări simulate) |
| `POST /api/plan` | `{ scenario, result }`, cu `result` = tot rezultatul `forward` din secțiunea 7 | `{ summary, actions: [{title, detail, place_id?}] }` | panoul |

`/api/report` scrie raportarea în `reports` și tot el face gruparea: dacă există cel puțin 5 raportări pentru același loc și același tip în ultimele 10 minute de festival, creează o alertă sau crește `count` la alerta deschisă. Chatul folosește aceeași funcție pentru `raporteaza`. Nu există un endpoint separat de grupare.

`Card` = `{ type: 'place', option: Optiune }` sau `{ type: 'transport', transport_id, text }` sau `{ type: 'lineup', artist, starts_at, stage_id }` sau `{ type: 'plan', steps: [{time, text, place_id?}] }`.

## 6. Mesajele hărții
Forma: `{ source: 'zerocoada', type, payload }`. În aplicație trec prin WebView (`injectJavaScript` spre hartă, `window.ReactNativeWebView.postMessage` spre aplicație). Pe web trec prin `iframe.contentWindow.postMessage` și `window.parent.postMessage`. Andrei scrie o funcție `send()` care alege singură canalul.

| Direcție | type | payload | Când |
|---|---|---|---|
| spre hartă | `setPosition` | `{lng, lat}` | aplicația are o poziție salvată sau reală |
| spre hartă | `showRoute` | `{place_id, route}` | omul apasă „Pornește” sau „arată pe hartă” |
| spre hartă | `clearRoute` | nimic | omul apasă „Am ajuns” |
| spre hartă | `focusPlace` | `{place_id}` | aplicația vrea să arate un loc (comandă, plecare) |
| spre hartă | `setFilter` | `{types: [...]}` | omul alege un filtru în aplicație |
| de la hartă | `ready` | nimic | harta s-a încărcat |
| de la hartă | `positionChanged` | `{lng, lat}` | imediat după `ready` (poziția de pornire, la `gate-a`) și la fiecare mutare cu degetul |
| de la hartă | `placeClicked` | `{place_id}` | omul apasă pe un loc |
| de la hartă | `placeAction` | `{place_id, action}` cu `action` = `go`, `order` sau `report` | omul apasă un buton din fișa locului |
| de la hartă | `placeOpened` | `{place_id}` | se deschide fișa locului (aplicația își ascunde panoul) |
| de la hartă | `placeClosed` | nimic | se închide fișa locului (aplicația își arată panoul) |
| spre hartă | `setFriends` | `{friends: Friend[]}` | la pornire și la fiecare schimbare din `friend_positions` (realtime) |
| spre hartă | `showFriends` | `{visible}` | omul ascunde / arată prietenii |
| spre hartă | `focusFriend` | `{user_id}` | omul apasă un prieten în listă |
| spre hartă | `setMeetup` | `{meetup: Meetup \| null}` | există / s-a anulat o întâlnire |
| spre hartă | `pickMeetup` | `{active}` | omul vrea să aleagă locul pe hartă |
| de la hartă | `friendClicked` | `{user_id}` | omul apasă un prieten pe hartă |
| de la hartă | `friendAction` | `{user_id, action}` cu `action` = `go` sau `meet` | butoanele din fișa prietenului |
| de la hartă | `meetupPicked` | `{lng, lat, place_id}` | omul a apăsat locul întâlnirii (în modul `pickMeetup`) |

Fișa locului o desenează harta (Andrei). În modul `user` are 3 butoane: „Du-mă aici” (`go`), „Comandă” (`order`, doar la baruri și mâncare) și „Raportează” (`report`). La apăsare, harta doar trimite `placeAction`, iar aplicația (Radu) face restul. În modul `admin` fișa nu are butoane.

Linkul hărții: `MAP_URL?mode=user` (telefon, cu poziție și trasee) și `MAP_URL?mode=admin` (panou, cu aglomerația pornită și fără poziție).

`&inset_top=110&inset_bottom=110` (px, implicit 0): cât acoperă aplicația sus și jos; fișa locului, butoanele și atribuirea stau între aceste margini.

## 7. Rezultatul unei rulări de simulator (`sim_runs.result`)
```
forward: { before: Kpi, after: Kpi, per_place: [{place_id, wait_before, wait_after}], transport: [{transport_id, expected_load, capacity}] }
compare: { no_app: [{t, avg_wait}], app: [{t, avg_wait}], adoption }
Kpi = { avg_wait_min, max_wait_min, worst_place_id, people_leaving_30 }
```

## 8. Componenta de chat
`app/src/chat/ChatScreen.tsx` (Alexandru) primește de la aplicație (Radu): `userId`, `position`, `apiUrl` și `onShowOnMap(option)`. Componenta cheamă singură `/api/chat`. `onShowOnMap` face același lucru ca butonul „Pornește”. Componenta folosește doar componente de bază din React Native și pachetele deja instalate în `app/`. Dacă îi trebuie un pachet nou, Alexandru i-l cere lui Radu, care modifică `app/package.json`.

## 9. Importuri, linkuri și chei
- Din `shared/` se importă doar tipuri, cu `import type`. Datele se citesc din Supabase. Excepții: `engine/` importă `paths.json`, iar `sim/seed.ts` citește fișierele din `shared/data/`.
- Fiecare folder are fișierul lui `.env`, cu numele din `.env.example`. Vite cere prefixul `VITE_`, iar Expo cere `EXPO_PUBLIC_`.
- Linkurile publice sunt fixe: `https://zerocoada-api.vercel.app`, `https://zerocoada-map.vercel.app`, `https://zerocoada.vercel.app`, `https://zerocoada-panou.vercel.app`. Dacă un nume e luat, îi spui lui Alexandru, care schimbă `.env.example` și anunță echipa.
- Publicarea se face din terminal, de pe contul tău de Vercel, nu prin legarea repo-ului de Vercel. Pe planul gratuit, Vercel poate refuza commit-urile colegilor dintr-un repo privat. Pașii sunt în [PLAN.md](PLAN.md).

## 10. Câtă lume e și unde (`config/live.json`, 12 dec seara)

- **Cine scrie:** `sim/` (Luca), la ~5 s, în Supabase Storage, bucket `config`, fișierul `live.json`. Forma = `LiveCounts` din `shared/types.ts`.
- **Ziua simulată:** porțile se deschid la **16:00** (`FESTIVAL_START` în `sim/src/time.ts`). Lumea vine treptat: ~12% între 16:00 și 18:00, vârf 19:00-21:00, ultimii pe la 23:30. Fiecare intră prin coada porții lui (Poarta A/B/C, după numărul de case). Înăuntru stă la scena preferată când cântă cineva acolo, altfel la cealaltă scenă, lângă mâncare, lângă baruri sau „chill” (lângă apă). Se mută când începe sau se termină un concert. 3.000 de oameni, 1 om = 1 punct pe hartă (`crowd`).
- **Cine citește:** `api/lib/live.ts`. Cifrele intră în promptul chatului, iar întrebările scurte („câtă lume e la main stage”, „la scena 2”, „la porți”, „la baruri”) primesc cifra exactă fără model. Dacă `live.sim_time` e la mai mult de 15 min de `sim_state.sim_time`, API-ul îl ignoră (simulator vechi sau oprit).
- **Hartă / aplicație / panou:** pot citi același fișier (`db.storage.from('config').download('live.json')`) pentru „1.681 la scena mare”. Nu inventați alte cifre.
- **Program:** `shared/data/lineup.json` are acum și 3 seturi de deschidere (17:00 Sunset Tapes, 18:45 Golden Hour Club, 19:00 Low Tide Collective), puse și în baza de date.

## 11. Prieteni și întâlniri (12 dec seara)

- **Tabele** (`shared/migrations/prieteni.sql`, rulat în Supabase, realtime pornit): `friendships(user_id, friend_id)` în ambele sensuri, `friend_positions(user_id, name, lng, lat, place_id, activity, sharing, updated_at)`, `meetups(id, created_by, members[], place_id, lng, lat, at, note, status)`. Tipurile: `Friend`, `Meetup`, `FriendActivity` în `shared/types.ts`.
- **Funcții SQL:** `add_friend(p_user, p_friend)` (ambele sensuri), `add_demo_friends(p_user)` = îți dă 4 prieteni din simulator: `sim-ana`, `sim-vlad`, `sim-ioana`, `sim-tudor`.
- **Prieteni simulați:** `sim/` scrie la ~5 s în `friend_positions` 8 oameni cu nume (`sim-ana`, `sim-vlad`, `sim-ioana`, `sim-tudor`, `sim-mara`, `sim-radu`, `sim-ela`, `sim-matei`). Sunt oameni obișnuiți din simulare: vin la poartă, stau la scene, merg la bar, pleacă. Pentru demo nu trebuie niciun telefon în plus.
- **Oameni reali:** aplicația face upsert în `friend_positions` cu poziția omului (cel mult o dată la 10 s, doar dacă `sharing`).
- **Unde vă vedeți:** `POST /api/meetup` (`MeetupRequest` -> `MeetupSuggestion`): alege dintre locurile cu repere (apă, baruri, încărcare, porți) pe cel cu drumul maxim cel mai mic pentru tine și prieteni, ocolind zonele pline. Aplicația scrie rezultatul în `meetups`, iar harta îl arată cu `setMeetup`.
- **Chat:** „unde sunt prietenii mei / unde e Ana” are răspuns exact (unde e fiecare, ce face, câte minute până la el), fără model.

## 12. Festival mare + taxi (12 dec seara)

- **Scara:** 3.000 de oameni simulați × `SCALE` 20 = **60.000 pe zi**. `live.json` (§10) dă deja cifrele reale (are câmpul `scale`). Tabelele `crowd` și `queues` rămân în oameni simulați (harta și motorul de cozi lucrează pe ele, minutele nu se schimbă). Ca să arăți oameni reali dintr-o celulă `crowd`, înmulțești cu 20.
- **Taxi (parteneri Bolt și Uber):** `GET /api/taxi?dest=constanta&lng=..&lat=..` -> `TaxiResponse` (`shared/types.ts`). Destinații: `costinesti`, `gara`, `eforie`, `neptun`, `mangalia`, `constanta`, `vama`, `mamaia`, `aeroport`, `bucuresti`. Așteptarea și prețul (cu „surge”) ies din câți pleacă în 30 de minute (`live.leaving_30`): la final de concert cresc singure.
- **Zona de taxi:** „Zona taxi Bolt / Uber (lângă Poarta A)”, `lng 28.6171, lat 43.9579` (Andrei: pin pe hartă).
- **Chat:** „vreau un bolt spre Constanța”, „cât costă un uber până în Vama Veche”, „merită taxi acum?” au răspuns exact fără model. Informațiile fixe (program, ce ai voie să aduci, reintrare, vârstă, plată, vestiar, obiecte pierdute, fumat, accesibilitate, camping, parcare, wifi) sunt în `api/lib/info.ts`; organizatorul le schimbă acolo.
- **Transport:** `destination` e capătul de linie real. Pentru „București” se caută opririle `otopeni` / `baneasa` (aceeași regulă ca `WANT` din sim).

## 13. Prognoza zilei (`config/forecast.json`, 12 dec seara)

- `sim/` rulează o copie a lumii până la 07:00 (`World.forecast(15)`, ~2 s) și scrie `config/forecast.json` (tipul `Forecast`): la fiecare 15 minute câtă lume e în festival și la fiecare scenă (cu artistul), câți pleacă în 30 de minute și cozile pe tip de loc (`bar`, `food`, `wc`, `gate`: cel mai liber / media / cel mai plin). Se reface la pornire, la reset, la schimbarea scenariului și la fiecare oră de festival.
- `api/lib/forecast.ts`: prognoza intră în prompt, iar întrebările despre viitor („când e vârful la main stage”, „cât stau la bere la 22”, „câtă lume o să fie la scena 2 la 23”, „când se aglomerează taxiurile”, „peste o oră cât stau la toaletă”) primesc răspunsul direct, cu „(estimare din simulare)”. AI-ul nu mai spune „nu pot prezice”.
- Panoul (Luca) și aplicația pot desena curba din același fișier.

## 14. Cozi: cameră, simulator, estimare lipsă (13 dec)

Regula comună (Alexandru, Andrei, Luca). Toate pragurile sunt în **timp real** (ceasul calculatorului, `now()`), nu în ora festivalului: un simulator oprit sau căzut îngheață și ceasul festivalului, și cifrele, deci compararea lor nu prinde nimic.

- **Citirea de cameră** (`/api/sensor`) scrie în `queues`: `source = 'camera'`, `people_lo`/`people_hi` și `camera_at` = ora reală a citirii. Contează **30 s** (`CAMERA_TTL_SEC` în `api/lib/cozi.ts`, `CAMERA_FRESH_MS` în `sim/src/sources.ts`).
- **Cât e proaspătă**, simulatorul nu o suprascrie: `sim/src/sources.ts` (Luca, 3e99b3b) sare peste acel loc, iar trigger-ul `queues_camera_rule` din `shared/migrations/cozi-camera.sql` face la fel pentru orice alt scriitor.
- **După 30 s** o înlocuiește simulatorul: următoarea lui scriere trece, iar rândul devine `source = 'sim'`, fără `people_lo`/`people_hi`. Până la acea scriere, API-ul ia cifra simulatorului pentru acel loc din `config/live.json`.
- **Simulatorul e proaspăt** dacă ultima lui scriere reală (cel mai nou `queues.updated_at` cu `source = 'sim'` sau `live.json.updated_at`) e mai nouă de `max(120 s, 2,5 × 60 / speed s)`. La viteza 1 scrie o dată pe minut, deci pragul e 150 s. `live.json` se folosește doar dacă e proaspăt și `sim_time` din el e la cel mult 15 min de `sim_state.sim_time`.
- **Estimare lipsă** (nici cameră proaspătă, nici simulator proaspăt, sau cameră expirată fără cifra simulatorului): API-ul trimite în fiecare `Optiune` câmpul `queue_src = 'none'`, cu `queue_min = 0`, `total_min = walk_min + prep_min`, fără `camera`. Variantele cu coadă cunoscută vin primele. Altfel `queue_src` = `'camera'` sau `'sim'`. Locurile fără coadă (scene, medical, gară) nu au `queue_src`.
- **Ce arătați:** `queue_src = 'none'` → „coadă necunoscută” / „?” în loc de cifră, fără culoarea verde a cozii mici. `'camera'` → eticheta „camera live” (ca acum). Harta (Andrei) și aplicația (Radu) citesc `queue_src` din răspunsul API-ului. Cine citește `queues` direct din Supabase aplică aceeași regulă: rândul `camera` cu `camera_at` mai vechi de 30 s nu mai e „live”, iar rândurile cu `updated_at` mai vechi decât pragul de mai sus nu mai sunt o coadă de încredere.
- **Chat:** `ChatResponse.basis` = `'date'` (măsurat sau fix: cameră, meniu, program, mers), `'simulare'` (cozi din simulator, lume, prognoză, taxi, cât de plină e o plecare) sau `'rezerva'` (text salvat, fără model). Chatul le afișează distinct. Referințele „primul”, „al doilea”, „ultimul”, „acolo” se rezolvă fără model din ultima listă de fișe (`api/lib/refs.ts`).
- **Schimbarea rezervării:** `change_booking(p_user, p_booking, p_transport)` din `shared/migrations/transport-change.sql` anulează și rezervă în aceeași tranzacție. Plecare nouă plină sau orice regulă care nu trece → `ok: false`, locul inițial rămâne. Garanția se mută pe rezervarea nouă și rămâne blocată.
- **Probe:** `node --experimental-strip-types eval/cozi.test.mts` (fără bază) și `eval/izolat.mjs` (cap-coadă, doar pe o bază locală izolată, vezi capul fișierului).
