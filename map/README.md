# map/ (Andrei)

Harta 3D cu MapLibre, pagină separată, publicată la `https://zerocoada-map.vercel.app`.
- planul festivalului peste Costinești, ridicat în 3D; straturi pe tip; culoare după coadă
  (verde < 5 min, galben 5-15, roșu > 15); fișă la apăsare; strat de aglomerație
- poziție reală sau simulată (te muți cu degetul)
- traseu desenat + mod navigare
- `?mode=user` (telefon) și `?mode=admin` (panou)

Comunicare prin postMessage:
- primește: `setPosition`, `showRoute`, `clearRoute`, `focusPlace`, `setFilter`
- trimite: `ready`, `positionChanged`, `placeClicked`, `placeAction` (butoanele din fișa locului)

Până la 11:00: `shared/data/places.geojson` cu id-uri fixe și `shared/data/paths.json` cu aleile.
Varianta falsă, până la 12:00: puncte simple pe hartă.

Detaliile exacte: [contractul](../docs/CONTRACT.md).
