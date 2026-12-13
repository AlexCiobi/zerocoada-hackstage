import { strip } from './db'
// Informațiile fixe ale festivalului (demo; organizatorul le schimbă aici). Intră în prompt, iar întrebările scurte
// și clare primesc direct răspunsul de aici, fără model.
const FAQ: { match: RegExp; reply: string }[] = [
  { match: /(la ce ora|cand) (se )?(deschid|deschide|incepe) (portile|festivalul)|program(ul)? (portilor|festivalului)|pana la ce ora (e|tine) festivalul|cand se (termina|inchide) festivalul/, reply: 'Porțile se deschid la 16:00, primul DJ începe la 17:00, concertele mari sunt de la 20:00, ultimul set se termină la 04:00, iar festivalul se închide la 07:00.' },
  { match: /(ce|voie sa|pot sa) (aduc|intru cu|bag)|interzis|power ?bank|\bsticla|umbrel|drona|cu rucsac/, reply: 'Ai voie cu rucsac mic, power bank, sticlă de plastic goală, cremă de soare. Nu ai voie cu sticlă, doze, spray-uri, drone, umbrele mari sau mâncare din afară. Controlul se face la porți.' },
  { match: /(pot (sa )?ies|reintr|intru din nou|ma pot intoarce|ies si intru)/, reply: 'Poți ieși și intra din nou cu brățara, de câte ori vrei, prin oricare poartă.' },
  { match: /(minor|varsta|\d+ de ani|\bani\b.*intr|18\+|buletin|\bacte?\b)/, reply: 'Intrarea e de la 18 ani cu buletinul. Între 14 și 17 ani intri doar cu un adult și acordul părinților semnat.' },
  { match: /(cum platesc|se plateste|plata|cash|numerar|refund|bani inapoi|ramas pe bratara|returnez banii|accepta card)/, reply: 'Plătești doar cu brățara. O încarci la standurile de încărcare sau din aplicație. Banii rămași îi ceri înapoi din aplicație, timp de 14 zile după festival.' },
  { match: /(incarc telefonul|baterie|incarcator|telefon descarcat|priza)/, reply: 'Telefonul îl încarci gratuit la standurile de încărcare de lângă porți (lângă locurile unde încarci brățara).' },
  { match: /(vestiar|locker|bagaj|las rucsacul|garderob)/, reply: 'Vestiarul și lockerele sunt lângă Poarta A. Un locker costă 25 de lei pe noapte și îl deschizi cu brățara.' },
  { match: /(pierdut|gasit|uitat) (\w+ )?(telefon|portofel|chei|bratar|geac|rucsac|ochelari|buletin|card|bani|hanorac)|obiecte pierdute|lost and found/, reply: 'Obiectele pierdute ajung la punctul de informații de lângă Poarta A. Treci pe acolo sau sună-ți telefonul de pe al unui prieten, poate l-a găsit cineva.' },
  { match: /(unde|pot|voie|se poate).*(fuma|fumez|vapez)|zona de fumat/, reply: 'Se fumează doar în zonele de fumat de lângă baruri, nu în fața scenelor. Țigări, IQOS și brichete se vând la toate barurile.' },
  { match: /(scaun cu rotile|dizabilit|accesibil|rampa)/, reply: 'La scena mare e o platformă pentru persoane cu dizabilități, cu intrare pe lângă Poarta A. Toaletele 1 și 4 au cabine accesibile.' },
  { match: /(camping|cort|cazare|unde dorm)/, reply: 'Festivalul nu are camping. Cazarea e în Costinești sau în stațiunile din jur, iar înapoi ajungi cu naveta, autobuzul sau taxi (Bolt, Uber) din zona de lângă Poarta A.' },
  { match: /(parcare|parchez|vin cu masina)/, reply: 'Parcarea e la intrarea dinspre Costinești, la 5 minute de Poarta A. Noaptea, la plecare, se aglomerează: ieși cu 20 de minute înainte de final sau după.' },
  { match: /(wifi|internet|semnal)/, reply: 'Wi-Fi gratuit e lângă porți și la zona de mâncare. Aplicația merge și cu semnal slab.' },
]


/** Răspuns direct la o întrebare de informații, dacă e clar despre una dintre ele. */
export function infoReply(q: string): string | null {
  const s = strip(q)
  return FAQ.find((f) => f.match.test(s))?.reply ?? null
}

/** Tot ce știm, pentru prompt. */
export const INFO_TEXT = `Informații despre festival (exacte, le poți spune): ${FAQ.map((f) => f.reply).join(' ')}`
