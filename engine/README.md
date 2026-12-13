# engine/ (Andrei)

Cod TypeScript curat, fără dependențe. Îl folosesc chatul, aplicația și simulatorul.

`fastest(cerere, stare) -> top 3 opțiuni`, cu forma exactă din secțiunea 4 a contractului.
Cererea are unul dintre: `products`, `category`, `place_type`, `place_id`.
- drumul pe aleile din `shared/data/paths.json`, nu în linie dreaptă
- coada estimată la ora la care ajungi, nu cea de acum
- ține cont de câți oameni a trimis deja spre fiecare loc (tabelul reservations), ca să nu-i trimită pe toți în același loc

Varianta falsă, până la 12:00: întoarce 3 rezultate fixe.

Detaliile exacte: [contractul](../docs/CONTRACT.md).
