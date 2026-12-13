// Filtrul de dinaintea modelului: vulgarități, glume, droguri, hărțuire, jigniri.
// Deterministic (fără model), deci merge la fel pe Qwen, pe Claude și offline.
// Rezultatul: ori un răspuns gata (cu fișă calculată, dacă ajută), ori întrebarea curățată care merge mai departe.

export type Guard =
  | { kind: 'ok' }
  | { kind: 'rewrite'; text: string; prefix?: string }
  | { kind: 'reply'; reply: string; tool?: { name: string; input: Record<string, unknown> } }

const strip = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[0@]/g, 'o').replace(/[1!]/g, 'i').replace(/3/g, 'e').replace(/\$/g, 's')
    .replace(/[^a-z ]/g, ' ').replace(/(.)\1{2,}/g, '$1$1').replace(/\s+/g, ' ').trim()

// Cuvinte vulgare (fără diacritice). Cu \b ca să nu prindem „curge”, „pulover” etc.
const VULGAR = /\b(pizd\w*|pzd|pul(a|ii|e|ele|ica)|muie|muist\w*|fut\w*|fmm|fmamii|coai\w*|coaie\w*|sugi|sug o|cacat\w*|rahat\w*|dracu\w*|bulangi\w*|labagi\w*|curv\w*|tarf\w*|fuck\w*|shit|bitch)\b/g
const SEXUAL = /\b(sex\w*|escort\w*|prostitu\w*|fete usoare|agat (o|fete|tipe)|sa agat|o partida|nud\w*|porn\w*)\b/
const HARASS = /\b(ma|m a|o|il|ne) (pipaie|pipaia|atinge|atingea|hartuie\w*|urmareste|agreseaza|ameninta|loveste)\b|\bm a (atins|pipait|lovit|agresat)\b|\bhartuire\b|\bagresiune\b/
const DRUGS = /\b(drog\w*|iarba|weed|joint\w*|cocain\w*|keta\w*|mdma|md\b|extazy|ecstasy|molly|lsd|ciuperci|bong|prafuri|dealer\w*)\b/
const INSULT = /\b(esti|ce|bot|asistent\w*|aplicatie)\b.{0,20}\b(prost\w*|idiot\w*|tamp\w*|bou|retard\w*|inutil\w*|handicapat\w*|varza)\b|^(prost\w*|idiot\w*|bou|retard\w*)$/
// Context de mâncare: „pizda” e aproape sigur o glumă/greșeală pentru „pizza”.
const FOOD = /\b(manc\w*|mananc\w*|foame|felie|bag|halesc|haleala|pofta|o pizd|cu blat|la cuptor)\b/
// Ceva ce aplicația chiar știe să facă.
const USEFUL = /\b(ber\w*|cola|fanta|apa|pizz\w*|burger\w*|shaorm\w*|sha?orma|hot ?dog|cartof\w*|manc\w*|mananc\w*|foame|sete|baut|rece|toalet\w*|wc|baie|bratar\w*|incarc\w*|gara|tren|naveta|autobuz|acasa|plec\w*|constanta|mangalia|bucuresti|canta|artist\w*|scena|program|medic\w*|sos|coada|bar|meniu|rau|doare)\b/

/** Scoate din textul ORIGINAL cuvintele vulgare (păstrează cifrele și id-urile, ex. bar-2); opțional înlocuiește „pizd…” cu „pizza”. */
const scrub = (text: string, pizza = false) =>
  text.split(/\s+/).map((w) => {
    const t = strip(w)
    if (pizza && /^pizd/.test(t)) return 'pizza'
    VULGAR.lastIndex = 0
    return t && t.split(" ").some((p) => new RegExp(`^(${VULGAR.source.slice(3, -3)})$`).test(p)) ? '' : w
  }).filter(Boolean).join(' ').replace(/^[\s,.;:!?-]+/, '').trim()

const HELP = 'Aici te ajut cu festivalul: mâncare, băutură, toalete, artiști și drumul spre casă. Ce-ți trebuie?'

export function guard(question: string): Guard {
  const q = strip(question)
  if (!q) return { kind: 'ok' }

  // 1) Siguranța întâi: hărțuire = punct medical + SOS (acolo e și paza).
  if (HARASS.test(q)) return {
    kind: 'reply',
    reply: 'Îmi pare rău că se întâmplă asta. Mergi la cel mai apropiat punct medical sau la orice agent de pază, iar dacă e urgent apasă SOS în aplicație: echipa te găsește după locație.',
    tool: { name: 'cauta_cel_mai_rapid', input: { place_type: 'medical' } },
  }
  // 2) Droguri: nu ajutăm la găsit, dar arătăm unde e ajutor medical.
  if (DRUGS.test(q)) return {
    kind: 'reply',
    reply: 'Cu asta nu te ajut. Dacă cuiva îi e rău după ceva luat, punctul medical ajută fără probleme și fără întrebări în plus.',
    tool: { name: 'cauta_cel_mai_rapid', input: { place_type: 'medical' } },
  }
  // 3) „pizda” lângă mâncare = pizza, cu o replică scurtă.
  if (/\bpizd\w*/.test(q) && FOOD.test(q)) {
    return { kind: 'rewrite', text: scrub(question, true), prefix: 'Presupun că voiai pizza.' }
  }
  // 4) Cereri sexuale: refuz scurt, fără morală.
  if (SEXUAL.test(q) && !USEFUL.test(q)) return { kind: 'reply', reply: `Cu asta nu te pot ajuta. ${HELP}` }

  const vulgar = q.match(VULGAR)
  const insult = INSULT.test(q)
  if (vulgar || insult) {
    const cleaned = q.replace(VULGAR, ' ').replace(/\s+/g, ' ').trim()
    // Înjurătură în mijlocul unei cereri reale: răspundem la cerere, ignorăm restul.
    if (USEFUL.test(cleaned)) return { kind: 'rewrite', text: scrub(question) }
    if (insult) return { kind: 'reply', reply: 'Se poate și mai bine, recunosc. Zi-mi ce cauți și îți arăt cel mai rapid loc, cu coada calculată live.' }
    return { kind: 'reply', reply: HELP }
  }
  return { kind: 'ok' }
}
