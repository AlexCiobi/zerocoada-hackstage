# ZeroCoadă: planul

HACKSTAGE, 12 decembrie, 10:00-22:00. Contractul e în [CONTRACT.md](CONTRACT.md).

## Ce face aplicația (lista finală de funcții)

**P0 = obligatoriu până la 18:00. P1 = foarte important, până la 20:30. P2 = doar dacă rămâne timp.**

### Aplicația pentru public (iPhone, Android, web)
| # | Funcție | Prioritate |
|---|---|---|
| 1 | Intri cu un nume, fără cont. Poziția e reală sau simulată (te muți cu degetul pe hartă). | P0 |
| 2 | Harta 3D arată scenele, barurile, mâncarea, toaletele, apa gratuită, încărcarea brățării, porțile, punctul medical. Fiecare loc are culoarea cozii: verde sub 5 min, galben 5-12, roșu peste 12 (aceleași praguri peste tot: hartă, aplicație, chat). | P0 |
| 3 | Apeși pe un loc și vezi fișa: meniu, prețuri, coada acum, coada peste 15 minute, ce s-a terminat. | P0 |
| 4 | „Cel mai rapid”: alegi un produs (Cola, Fanta, Bere, Apă, Pizza, Burger, Shaorma) sau un tip de loc (Toaletă, Apă gratuită, Încărcare brățară). Primești 3 variante ordonate după timp total = drum + coadă la sosire + preparare. Traseul apare pe hartă. | P0 |
| 5 | Calculul ține cont de oamenii deja trimiși spre fiecare loc, ca să nu trimită pe toată lumea la același bar. | P0 |
| 6 | Chatul AI înțelege cereri libere („ceva rece sub 15 lei”, „o bere și un hotdog în același loc”) și răspunde cu fișe și buton „arată pe hartă”. | P0 |
| 7 | Comandă înainte: coș, oră de ridicare, cod QR, anunț „comanda e gata”. | P1 |
| 8 | Transport spre casă: opțiuni pe destinație, cât de plin va fi fiecare tren sau autobuz, recomandare, loc rezervat pe tranșă de 15 minute cu cod QR. | P1 |
| 9 | Mesaje de la organizator apar ca bandă în aplicație. | P1 |
| 10 | Chatul face „planul nopții” (artiști + mâncare + tren) și știe programul. | P1 |
| 11 | Raportare dintr-o atingere (coadă mare, s-a terminat X, murdar, nu curge apă). | P1 |
| 12 | SOS cu locația și drumul cel mai scurt la punctul medical. | P1 |
| 13 | Alerte „anunță-mă când coada scade sub 5 minute”. | P2 |
| 14 | Ultimele date rămân salvate pe telefon când pică semnalul. | P2 |
| 15 | Taxi împărțit și gașca pe hartă. | P2 |

### Ecranul barmanilor (web, tabletă)
| # | Funcție | Prioritate |
|---|---|---|
| 16 | Barmanul vede comenzile, apasă „gata”, clientul primește anunțul. Apasă „s-a terminat X” și produsul dispare din căutări. | P1 |

### Panoul organizatorului (web)
| # | Funcție | Prioritate |
|---|---|---|
| 17 | Harta live cu toate cozile și aglomerația. | P0 |
| 18 | Cifrele mari: coada medie, oameni redirecționați, comenzi înainte, plecări în următoarele 30 de minute. | P0 |
| 19 | Graficul „fără aplicație vs cu aplicația” și cursorul „câți folosesc aplicația”. | P0 |
| 20 | Butoane „ce se întâmplă dacă” (ploaie, artist întârziat, bar închis, final de concert, caniculă): simulatorul rulează 30 de minute înainte, AI-ul scrie acțiunile. | P1 |
| 21 | Alerte grupate din raportări. Mesaj trimis pe o zonă. Deschide sau închide un loc. | P1 |
| 22 | Transport: plecări pe sfert de oră față de locuri disponibile. | P1 |
| 23 | Oferte de sponsor cu contor, raportul de dimineață scris de AI. | P2 |

## Arhitectura și uneltele (hotărâte, nu se mai discută mâine)

- **Baza de date:** un singur proiect Supabase (Postgres + actualizări live). Fără conturi și fără reguli de acces (RLS oprit), pentru că e demo. Aplicația își face un `user_id` (uuid) la prima pornire și îl ține pe telefon.
- **`api/`:** Next.js (route handlers), publicat pe Vercel din rădăcina repo-ului. Folosește `@anthropic-ai/sdk`. Model `claude-haiku-5-5` pentru chat (rapid) și `claude-sonnet-5-5` pentru planul organizatorului. CORS deschis.
- **`engine/`:** TypeScript curat, fără dependențe și fără acces la bază. Primește starea ca argument. Îl importă doar `api/` și `sim/` (ambele Node). Aplicația NU îl importă: cheamă `POST /api/fastest`.
- **`map/`:** Vite + MapLibre GL JS + TypeScript, pagină statică pe Vercel. Fundal de hartă gratuit, fără cheie (OpenFreeMap). Citește `places` și `queues` direct din Supabase, live.
- **`app/`:** Expo cu expo-router, TypeScript, `@supabase/supabase-js`, `react-native-webview` (pe web: iframe), `react-native-qrcode-svg`, `expo-location`, AsyncStorage. Anunțurile sunt benzi în aplicație, venite prin actualizările live (nu notificări push, nu merg sigur în Expo Go).
- **`sim/`:** Node + `tsx`. Scrie în Supabase cu cheia de serviciu. Rulează pe un laptop.
- **`dashboard/`:** Vite + React + TypeScript + `@supabase/supabase-js` + `recharts`. Harta e un iframe cu `MAP_URL?mode=admin`.
- **Limba din interfață:** română.

## Publicarea și linkurile

Publicăm din terminal, fiecare de pe contul lui de Vercel, fără să legăm repo-ul de Vercel. Pe planul gratuit, Vercel poate refuza commit-urile colegilor dintr-un repo privat.

| Ce | Cine | Cum | Link |
|---|---|---|---|
| API | Alexandru | din rădăcina repo-ului, proiect cu Root Directory = `api`: `npx vercel --prod` | `https://zerocoada-api.vercel.app` |
| Harta | Andrei | în `map/`: `npm run build`, apoi `npx vercel deploy dist --prod` | `https://zerocoada-map.vercel.app` |
| Aplicația web | Alexandru | pașii din CLAUDE.md, „Git și publicare” | `https://zerocoada.vercel.app` |
| Panoul | Luca | în `dashboard/`: `npm run build`, apoi `npx vercel deploy dist --prod` | `https://zerocoada-panou.vercel.app` |

Harta, aplicația și panoul se construiesc pe laptop, deci cheile vin din fișierul `.env` al folderului. Simulatorul nu se publică, rulează pe un laptop. Dacă un nume de proiect e luat, îi spui lui Alexandru, care schimbă linkul în `.env.example`.

Din `shared/` se importă doar tipuri, cu `import type`. Datele se citesc din Supabase.

## Programul zilei

| Ora | Ce se întâmplă |
|---|---|
| 10:00-10:45 | Alexandru scrie contractul. Andrei desenează locurile. Radu și Luca își instalează mediul și creează proiectele goale. |
| 10:45-12:00 | Fiecare urcă varianta falsă care respectă contractul. |
| 12:00 | Prima potrivire: totul pornește cu date false. |
| 13:00 | Verificare comună 1. |
| 16:00 | Verificare comună 2: P0 aproape gata. |
| 18:00 | Verificare comună 3: tot P0 merge cap-coadă. |
| 18:00-20:30 | P1. |
| 20:30-21:00 | Ultimele reparații. Nimic nou după 21:00. |
| 21:00-22:00 | Repetiția demo-ului și clipul de rezervă. |

## Lista de verificare comună (13:00, 16:00, 18:00, 21:00)

- [ ] `git pull` pe laptopul lui Alexandru, apoi `npm install` și `npm run dev` în fiecare folder, fără erori.
- [ ] Simulatorul pornește, iar harta își schimbă culorile singură.
- [ ] În aplicație, „Cola” dă 3 rezultate, iar „Pornește” desenează traseul.
- [ ] Barul cel mai apropiat cu coadă mare nu e primul rezultat.
- [ ] Chatul răspunde la „ceva rece sub 15 lei” cu fișe, iar „arată pe hartă” merge.
- [ ] Panoul arată harta, cifrele și graficul „fără vs cu aplicația”.
- [ ] (de la 18:00) O comandă ajunge la barman, iar „Gata” ajunge pe telefon.
- [ ] (de la 18:00) „Plouă” afișează cifrele și acțiunile.
- [ ] (de la 18:00) Un mesaj din panou apare pe telefon.
- [ ] (de la 18:00) „Du-mă aici” din fișa hărții desenează traseul.
- [ ] (de la 20:30) 5 raportări pentru același loc fac o alertă în panou.
- [ ] Cele 4 linkuri de pe Vercel (hartă, panou, aplicația web, API) se deschid.

## Ce pregătește fiecare diseară (fără cod)

- Face `git clone` (toți 4 au acceptat invitația pe GitHub).
- Instalează Node 20 sau mai nou și git. Radu instalează Expo Go pe telefon.
- Își face cont pe Supabase și pe Vercel cu contul de GitHub și rulează o dată `npx vercel login`.
- Citește `docs/CONTRACT.md` și fișierul lui de sarcini.
- Alexandru verifică dacă are credit pe console.anthropic.com și citește regulamentul la partea despre cod scris dinainte.
