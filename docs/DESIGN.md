# Design ZeroCoadă: atmosferă de festival noaptea

> **12 dec: aplicația de telefon are design nou (v6: negru + alb + verde de semafor #00E05A).** Pentru `app/` (Radu) valorile fixe sunt în [design/INTERFATA.md](design/INTERFATA.md), cu prototipul [design/app.html](design/app.html): poză indigo cu granulație, Bricolage Grotesque + DM Sans, sticlă, accent lila `#C9BBFF`, fără branding de festival real. Harta și panoul de mai jos rămân cum sunt.


Arată ca o aplicație de festival mare: fundal de noapte, un verde acid ca accent, titluri mari și înguste, cifre uriașe. Valorile de mai jos sunt fixe. Le copiezi exact, nu le alegi din nou. Nu folosim logo-uri sau nume de festivaluri reale în interfață.

## Culori

| Nume | Valoare | Unde |
|---|---|---|
| `bg` | `#0A0A0F` | fundalul ecranelor |
| `surface` | `#15151E` | fișe, carduri, bara de taburi |
| `surface2` | `#1F1F2B` | câmpuri de text, butoane secundare |
| `line` | `#2A2A3A` | margini de 1px |
| `text` | `#F5F3EE` | text principal |
| `muted` | `#9A98A8` | text secundar, etichete |
| `accent` | `#D4FF3A` | butonul principal, tabul activ, cifra de timp total |
| `accentText` | `#0A0A0F` | textul de pe butoanele `accent` |
| `hot` | `#FF3D8B` | alerte, „s-a terminat”, SOS, scenarii |
| `ok` | `#3DFFA2` | coadă sub 5 min |
| `mid` | `#FFC83D` | coadă 5-12 min |
| `bad` | `#FF4D4D` | coadă peste 12 min |
| `me` | `#3DA9FF` | punctul omului și traseul |

Doar tema închisă. Fără gradiente, în afară de strălucirea de pe hartă (mai jos).

## Litere

- Titluri și cifre: **Anton**, cu majuscule, `letterSpacing` 0.5. Google Fonts, gratuit.
- Restul textului: **Space Grotesk**, 400 și 600.
- Expo: `@expo-google-fonts/anton` și `@expo-google-fonts/space-grotesk` (le instalează Radu). Web (hartă, panou): `<link>` de la Google Fonts.

| Ce | Font | Mărime |
|---|---|---|
| timpul total pe card („6 MIN”) | Anton | 44 |
| titlul ecranului | Anton | 32 |
| numele locului | Space Grotesk 600 | 18 |
| text normal | Space Grotesk 400 | 15 |
| etichete mici („DRUM”, „COADĂ”) | Space Grotesk 600, majuscule, `muted` | 11 |
| cifrele mari din panou | Anton | 64 |

## Forme

- Spațiere din 4 în 4: 4, 8, 12, 16, 24, 32. Marginea ecranului 16.
- Colțuri: carduri 20, butoane 999 (pastilă), câmpuri 14.
- Fără umbre. Cardurile se despart prin `surface` pe `bg` și o margine `line` de 1px.
- Butonul principal: fundal `accent`, text `accentText`, Space Grotesk 600 cu majuscule, înălțime 52.
- Butonul secundar: fundal `surface2`, text `text`, aceeași formă.

## Bucăți care se repetă

- **Cardul de rezultat:** sus numele locului și prețul (dreapta). Jos, în stânga, timpul total mare în `accent`. În dreapta, 3 coloane mici: DRUM / COADĂ / PREPARARE, cu minutele dedesubt. Primul rezultat are marginea `accent` de 2px și eticheta „CEL MAI RAPID”.
- **Pastila de coadă:** buline de 8px în `ok`/`mid`/`bad` + „4 min”. Aceleași praguri peste tot (aplicație, hartă, panou).
- **Bara de taburi:** `surface`, iconițe Ionicons, activ = `accent`, inactiv = `muted`, fără etichete sub 360px lățime.
- **Banda de notificare** („Comanda ta e gata la Bar 3”): fundal `accent`, text `accentText`, intră de sus.
- **Grila din Caută:** pătrate `surface` de 2 coloane, emoji mare (32) + numele, apăsat = margine `accent`.

## Harta (Andrei)

- Fundal: CARTO Dark Matter, `https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json` (gratuit, fără cheie).
- Locurile în 3D (`fill-extrusion`), colorate `ok`/`mid`/`bad` după coadă, cu opacitate 0.9. Scenele, gara și punctul medical: `surface2` cu marginea `accent`.
- Strălucire: sub fiecare loc un `circle` cu aceeași culoare, `circle-blur` 1, rază 18, opacitate 0.35.
- Traseul: linie `me`, lățime 5, cu o linie `me` de lățime 12 și opacitate 0.25 dedesubt.
- Etichete cu Space Grotesk, `text`, cu contur `bg` de 1.5.
- Pornește înclinată (`pitch` 55, `bearing` -20).

## Panoul (Luca)

- Grilă: harta ocupă 2/3 în stânga, coloana din dreapta are 4 cifre mari pe carduri, apoi graficul, apoi butoanele de scenariu.
- Cifrele în Anton 64. Când cifra e bună (coada scade), are culoarea `ok`, altfel `text`.
- Graficul (recharts): „fără aplicație” = linie `muted` punctată, „cu aplicația” = linie `accent` de 3px, fără grilă, axele în `muted`.
- Butoanele de scenariu: pastile `surface2`. Scenariul activ = fundal `hot`.
- Alerta nouă clipește o dată în `hot`.

## Ecranul barmanilor (Radu)

Același stil, dar cu litere mari pentru citit de la 1 m: codul comenzii în Anton 56, butoanele „GATA” (`accent`) și „PREDAT” (`surface2`) cu înălțime 72.
