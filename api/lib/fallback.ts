// Răspunsuri salvate pentru demo, când nici Qwen, nici Claude nu răspund.
// Textul nu are cifre: cifrele vin din fișe, calculate direct de funcția din `tool` (fără model).
import type { PlanResponse, Scenario } from '../../shared/types'
import { strip } from './db'

type Call = { name: string; input: Record<string, unknown> }
/** tools: funcțiile chemate direct (fără model), în ordine. Fișele lor apar sub răspuns. */
type Hit = { reply: string; tools: Call[] }

const T = (name: string, input: Record<string, unknown> = {}): Call => ({ name, input })

/** Primul cuvânt-cheie găsit în întrebare (fără diacritice, litere mici). */
const CHAT: { match: string[]; reply: string; tools: Call[] }[] = [
  { match: ['medic', 'doare', 'ranit', 'mi e rau', 'i e rau', 'facut rau', 'simt rau', 'lesin', 'sangera', 'ambulant', 'pierdut', 'nu-mi gasesc'], reply: 'Asta e cel mai apropiat punct medical. Dacă e grav, apasă SOS în aplicație.', tools: [T('cauta_cel_mai_rapid', { place_type: 'medical' })] },
  { match: ['toalet', 'wc', 'baie', 'pipi', 'pis', 'buda', 'closet', 'caca', 'urinez', 'veceu'], reply: 'Astea sunt cele mai libere toalete acum, cu drumul inclus.', tools: [T('cauta_cel_mai_rapid', { place_type: 'wc' })] },
  { match: ['rece', 'baut', 'sete', 'racoritoare', 'suc'], reply: 'Uite unde iei cel mai repede ceva de băut sub 15 lei.', tools: [T('cauta_cel_mai_rapid', { category: 'drink', max_price: 15 })] },
  { match: ['bratar', 'incarc', 'topup', 'bani pe', 'credit'], reply: 'Aici îți încarci brățara cel mai repede.', tools: [T('cauta_cel_mai_rapid', { place_type: 'topup' })] },
  { match: ['vegan', 'de post', 'fara carne'], reply: 'Uite cea mai rapidă mâncare vegană.', tools: [T('cauta_cel_mai_rapid', { category: 'food', vegan: true })] },
  { match: ['mananc', 'foame', 'mancare', 'ceva de ronta', 'flamand'], reply: 'Uite unde mănânci cel mai repede acum.', tools: [T('cauta_cel_mai_rapid', { category: 'food' })] },
  { match: ['constanta'], reply: 'Asta e plecarea spre Constanța în care mai e loc.', tools: [T('transport', { destination: 'constanta' })] },
  { match: ['mangalia'], reply: 'Asta e plecarea spre Mangalia în care mai e loc.', tools: [T('transport', { destination: 'mangalia' })] },
  { match: ['bucuresti'], reply: 'Asta e plecarea spre București în care mai e loc.', tools: [T('transport', { destination: 'bucuresti' })] },
  { match: ['gara', 'acasa', 'plec', 'tren', 'naveta', 'autobuz'], reply: 'Asta e naveta spre gară în care mai e loc. Pleacă din timp, după final se aglomerează.', tools: [T('transport', { destination: 'gara' })] },
  { match: ['canta', 'artist', 'program', 'scena', 'concert', 'urmeaza'], reply: 'Uite cine cântă acum și cine urmează.', tools: [T('program_artisti')] },
  { match: ['apa', 'hidrat'], reply: 'Uite cel mai apropiat punct cu apă gratuită.', tools: [T('cauta_cel_mai_rapid', { place_type: 'water' })] },
  { match: ['iesire', 'poarta', 'intrare'], reply: 'Asta e cea mai apropiată poartă.', tools: [T('cauta_cel_mai_rapid', { place_type: 'gate' })] },
]


/** Cuvânt din întrebare -> produs din contract. */
const PROD: [RegExp, string][] = [
  [/\bber(e|i)\b/, 'bere'], [/\bcola\b/, 'cola'], [/\bfanta\b/, 'fanta'], [/\bpizz/, 'pizza'], [/\bburger/, 'burger'],
  [/\bsha?orm/, 'shaorma'], [/\bhot ?dog/, 'hotdog'], [/\bcartof/, 'cartofi'], [/\bapa (plata|minerala)|\bo apa\b|\bsticla de apa/, 'apa'],
]

/** Problemă raportată: tipul ei, după cuvinte. */
const REPORT: [RegExp, string][] = [
  [/nu (mai )?curge|fara apa|nu e apa|nu are apa/, 'no_water'],
  [/s-?a terminat|nu (mai )?(au|are|e|este|gasesc)|terminat|epuizat|sold out/, 'out_of_stock'],
  [/murdar|mizerie|scarbos|vomitat|infect|nu e hartie/, 'dirty'],
  [/coada (e |foarte |prea )*(mare|lunga|uriasa)|coada imensa|asteapta de/, 'long_queue'],
]
const PLACE_ID = /\b(bar|food|wc|water|topup|gate)-?([1-6a-c])\b/
const DEST = ['constanta', 'mangalia', 'bucuresti', 'gara']

/** Produsele din contract pomenite într-un text liber (folosit și de raporteaza pentru alternative). */
export const productsIn = (text: string) => { const q = strip(text); return PROD.filter(([re]) => re.test(q)).map(([, p]) => p) }

export function chatFallback(question: string, scenario?: string): Hit {
  const q = strip(question)

  // 0) Ploaie: adăpost împărțit între locurile acoperite. Merge și fără ploaie activă dacă omul cere explicit.
  if (/adapost|ploua|ploaie|ma ud|m-am udat|furtuna|acoperit/.test(q) || (scenario === 'rain' && /unde (sa )?(stau|ma duc|merg)|ce fac/.test(q)))
    return { reply: 'Du-te aici, e acoperit și mai e loc. Îi trimitem pe ceilalți în alte locuri, ca să nu fie înghesuială.', tools: [T('adapost')] }

  // 1) Raport: o problemă + locul ei (ex. „nu curge apa la water-2”).
  const pid = q.match(PLACE_ID)
  const rep = REPORT.find(([re]) => re.test(q))
  if (rep && pid) {
    const place_id = `${pid[1]}-${pid[2]}`
    // raporteaza adaugă singură fișele cu alternativele.
    return { reply: `Am raportat la ${place_id}, echipa festivalului vede alerta. Până se rezolvă, uite unde mai poți merge.`, tools: [T('raporteaza', { place_id, kind: rep[1], text: question.slice(0, 200) })] }
  }

  // 2) Plan: concert + mâncare și/sau plecare. Fără model nu facem orele, dar dăm toate piesele.
  const wantsShow = /canta|artist|concert|vad|scena|program/.test(q)
  const dest = DEST.find((d) => q.includes(d)) ?? (/acasa|plec/.test(q) ? 'gara' : null)
  const wantsFood = /mananc|foame|mancare|pizz|burger|shaorm|hot ?dog/.test(q)
  if (wantsShow && (dest || wantsFood)) {
    const tools = [T('program_artisti')]
    if (wantsFood) tools.push(T('cauta_cel_mai_rapid', { category: 'food' }))
    if (dest) tools.push(T('transport', { destination: dest }))
    return { reply: 'Uite programul, unde mănânci cel mai repede și cu ce pleci. Mergi la mâncare cu 20 de minute înainte de concert.', tools }
  }

  // 3) Produse exacte, apoi cuvinte-cheie.
  const products = PROD.filter(([re]) => re.test(q)).map(([, p]) => p)
  if (products.length) {
    const names = products.join(' și ')
    return { reply: `Uite unde iei ${names} cel mai repede${products.length > 1 ? ', din același loc' : ''}.`, tools: [T('cauta_cel_mai_rapid', { products })] }
  }
  if (pid && /meniu|ce (au|are)|pret|cat costa/.test(q)) return { reply: `Uite cât durează la ${pid[1]}-${pid[2]} acum. Meniul complet îl vezi apăsând pe loc pe hartă.`, tools: [T('cauta_cel_mai_rapid', { place_id: `${pid[1]}-${pid[2]}` })] }
  return CHAT.find((c) => c.match.some((m) => q.includes(m))) ?? { reply: 'Spune-mi scurt ce cauți: o bere, mâncare, toaletă, gara sau cine cântă.', tools: [] }
}

export const PLAN: Partial<Record<Scenario, PlanResponse>> = {
  rain: {
    summary: 'Ploaia împinge lumea spre locurile acoperite, unde cozile cresc cel mai repede.',
    actions: [
      { title: 'Deschide case în plus la barurile acoperite', detail: 'Mută 2 oameni de la barurile descoperite, care se golesc.' },
      { title: 'Mesaj în aplicație: pelerine și locuri acoperite libere', detail: 'Trimite spre zona food oamenii din main.' },
      { title: 'Echipă la toalete', detail: 'Pe ploaie se murdăresc mai repede, curățenie la 15 minute.' },
    ],
  },
  delay: {
    summary: 'Pauza mai lungă dintre concerte trimite toată lumea la bar și la mâncare în același timp.',
    actions: [
      { title: 'Ofertă la locurile cu mâncare mai puțin aglomerate', detail: 'Mesaj „ofertă” în aplicație pentru zona food.' },
      { title: 'Case în plus la barurile de lângă scena mare', detail: 'Coada crește cel mai repede acolo.' },
      { title: 'Anunț pe ecrane cu noua oră', detail: 'Oamenii se întorc la scenă eșalonat, nu toți odată.' },
    ],
  },
  bar_closed: {
    summary: 'Barul închis își trimite coada la cele mai apropiate baruri.',
    actions: [
      { title: 'Redirecționează din aplicație', detail: 'Aplicația arată deja barurile cu coadă mică, iar mesajul îi duce acolo.' },
      { title: 'Mută personalul barului închis', detail: 'Ajută la cel mai apropiat bar deschis.' },
      { title: 'Verifică stocul la barurile vecine', detail: 'Primesc dintr-odată mai mulți oameni.' },
    ],
  },
  finale: {
    summary: 'La final toată lumea pleacă spre porți și gară în 45 de minute.',
    actions: [
      { title: 'Deschide toate porțile', detail: 'Ieșirea pe o singură poartă blochează tot.' },
      { title: 'Navete în plus spre gară', detail: 'Primele plecări se umplu, următoarele sunt goale: mesaj cu ora recomandată.' },
      { title: 'Oamenii pe trasee spre gară', detail: 'Lumini și voluntari pe drumul spre gară.' },
    ],
  },
  heat: {
    summary: 'Căldura dublează setea: cozile cresc la apă și la băuturi.',
    actions: [
      { title: 'Puncte de apă gratuită în plus', detail: 'Pune-le lângă scena mare, unde e cea mai mare aglomerație.' },
      { title: 'Mesaj: apă gratuită la punctele de apă', detail: 'Ia presiunea de pe baruri.' },
      { title: 'Echipa medicală în alertă', detail: 'Patrulă lângă scenă pentru deshidratare.' },
    ],
  },
}

export const planFallback = (scenario: Scenario): PlanResponse =>
  PLAN[scenario] ?? { summary: 'Nu am putut genera planul acum. Cifrele din simulare sunt corecte mai sus.', actions: [] }
