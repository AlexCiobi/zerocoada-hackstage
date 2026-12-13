// Calea rapidă a chatului (fără model, sub o secundă): recunoaște ce vrea omul și scrie răspunsul
// din fișele calculate (numele locului, minutele, prețul), nu o frază generică.
// Tot ce nu e clar aici merge la model.
import { strip, hhmm } from './db'
import type { Card, Optiune, Product, Scenario, Stare } from '../../shared/types'

type Call = { name: string; input: Record<string, unknown> }
export type Rapid = {
  tools: Call[]
  /** Textul răspunsului, scris după ce funcțiile au pus fișele. null = nu avem ce spune, lasă modelul. */
  compose: (cards: Card[], stare?: Stare) => string | null
  /** Ordinea fișelor: cel mai ieftin primul. */
  sort?: 'price'
}

const T = (name: string, input: Record<string, unknown> = {}): Call => ({ name, input })
const m = (n: number) => Math.max(1, Math.round(n))
const first = (cards: Card[]): Optiune | null => { const c = cards.find((x) => x.type === 'place'); return c && c.type === 'place' ? c.option : null }
const lei = (o: Optiune) => (o.price_lei != null ? `, ${o.price_lei} lei` : '')
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)
/** 198 de oameni, 5 oameni (în română, de la 20 în sus apare „de”). */
const de = (n: number | string, w: string) => { const k = Number(n); return `${n} ${k % 100 >= 20 || k % 100 === 0 && k > 0 ? 'de ' : ''}${w}` }
const ART: Record<string, string> = { bere: 'Berea', cola: 'Cola', fanta: 'Fanta', pizza: 'Pizza', burger: 'Burgerul', shaorma: 'Shaorma', hotdog: 'Hotdogul', cartofi: 'Cartofii', 'apă': 'Apa' }
const PLACE = /\b(bar|mancare|food|toaleta|wc|apa|water|punct(ul)? de apa|incarcare|topup|poarta|gate) ?-?(\d{1,2}|[abc])\b/
const PID: Record<string, string> = { bar: 'bar', mancare: 'food', food: 'food', toaleta: 'wc', wc: 'wc', apa: 'water', water: 'water', incarcare: 'topup', topup: 'topup', poarta: 'gate', gate: 'gate' }
const placeIn = (q: string) => { const r = q.match(PLACE); if (!r) return null; const k = r[1].startsWith('punct') ? 'water' : PID[r[1]]; return `${k}-${r[3]}` }
const REPORT: [RegExp, string, string][] = [
  [/\bnu (mai )?curge|fara apa|nu e apa|nu are apa\b/, 'no_water', 'că nu curge apa'],
  [/\bmurdar|mizerie|scarbos|vomitat|infect|nu (e|are|mai e|mai are) hartie|fara hartie|plin de\b/, 'dirty', 'problema'],
  [/\bs a terminat|nu (mai )?(au|are|e|este|gasesc)|terminat|epuizat|sold out\b/, 'out_of_stock', 'că s-a terminat'],
  [/\bcoada (e |foarte |prea )*(mare|lunga|uriasa|imensa)|asteapta de\b/, 'long_queue', 'coada mare'],
]
const TRANSPORT: [RegExp, string][] = [[/\bconstanta\b/, 'constanta'], [/\bmangalia\b/, 'mangalia'], [/\b(bucuresti|buc|otopeni|baneasa|aeroport)\b/, 'bucuresti'], [/\b(gara|acasa|plec\w*|tren\w*|naveta|autobuz\w*|cum ajung)\b/, 'gara']]

const PROD: [RegExp, Product, string][] = [
  [/\bber(e|i|ica|ea|ii)\b/, 'bere', 'bere'], [/\b(cola|coca)\b/, 'cola', 'cola'], [/\bfanta\b/, 'fanta', 'fanta'],
  [/\bpizz\w*/, 'pizza', 'pizza'], [/\bburger\w*/, 'burger', 'burger'], [/\bsha?orm\w*|\bsaorm\w*/, 'shaorma', 'shaorma'],
  [/\bhot ?dog\w*/, 'hotdog', 'hotdog'], [/\bcartof\w*/, 'cartofi', 'cartofi'],
  [/\bapa (plata|minerala)\b|\bo apa\b|\bsticla de apa\b/, 'apa', 'apă'],
]

// Urgență: doar când e clar că cineva e rău (nu „sete rău”, „coadă rău de mare”).
const MEDICAL = /\b(ma doare|il doare|o doare|doare|ranit\w*|lesin\w*|sangere\w*|ambulant\w*|nu (mai )?respira|(mi|i|ii) e rau|(mi|i|ii) s a facut rau|s a facut rau|ma simt rau|se simte rau|vomit\w*|voma|a cazut|s a lovit|m am lovit|convulsi\w*|criza|alergi\w*|ametit\w*|ametel\w*|medic\w*|doctor\w*|punct medical)\b/
const SHELTER = /\b(adapost\w*|ploua|ploaie|ma ud|m am udat|ud leoarca|furtuna|acoperit|e frig|mi e frig|ma incalzesc|incalz\w*|bate vantul|grindina)\b/
const SMOKE_BUY = /\b(tigar\w*|tigari|pachet|kent|marlboro|camel|winston|iqos|heets|terea|glo|tutun|bricheta|chibrit\w*|vape|vapa|pod)\b/
const SMOKE_WHERE = /\b(unde|pot|se poate|voie|am voie|e voie|zona)\b.*\b(fum\w*|vap\w*)\b|\bzona de fumat\b/
const WC = /\b(toalet\w*|wc|veceu|baie|pipi|pis\w*|piș\w*|buda|closet|caca|urinez|ma cac|ma pis|vezica)\b/
const THIRST = /\b(sete|insetat|ceva de baut|ceva rece|racoritoare|un suc|suc|de baut)\b/
const CHEAP = /\b(ieftin\w*|n am (multi |prea multi )?bani|nu am (multi |prea multi )?bani|am putini bani|buget|sarac\w*|cel mai ieftin|cat mai ieftin|lefter)\b/
const FOOD = /\b(mananc\w*|foame|mancare|flamand|haleala|halesc|ceva de ronta|sa mananc)\b/
const PRICE = /\b(cat costa|ce pret|cat e o|cat e un|pret\w*|cati lei|cat dau)\b/
const TOPUP = /\b(bratar\w*|incarc (bratara|cardul|bani)|top ?up|alimentez|pun bani)\b/
const WATER = /\b(apa gratuita|apa gratis|punct de apa|fantana|apa de baut|umplu sticla)\b/
const GATE = /\b(iesire\w*|iesirea|poarta|portile|pe unde ies)\b/
const HI = /^(salut\w*|buna( ziua| seara)?|hey|hei|hello|hi|servus|neata|yo|noroc|ce faci|ce mai faci)( (frate|boss|bro|sefu|man))?$/
const THANKS = /^(mersi|merci|multumesc|multam|mulțumesc|thanks|thx|ms|mss|merci frumos|mersi frumos|super|perfect|ok mersi|mersi mult)( (frate|boss|bro|sefu|man|mult|frumos))*$/

/** Intenția clară dintr-o întrebare scurtă. null = lasă modelul să răspundă. */
export function rapid(question: string, scenario?: Scenario): Rapid | null {
  const q = strip(question).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!q || q.split(' ').length > 12) return null
  if (/\b(plan|dupa ce|inainte de|pana (la|cand)|apoi|si dupa)\b/.test(q)) return null

  if (HI.test(q)) return { tools: [], compose: () => 'Salut! Spune-mi ce-ți trebuie: o bere, o toaletă liberă, cine cântă sau cum ajungi acasă.' }
  if (THANKS.test(q)) return { tools: [], compose: () => 'Cu plăcere! Dacă mai ai nevoie de ceva, sunt aici.' }

  if (MEDICAL.test(q)) return {
    tools: [T('cauta_cel_mai_rapid', { place_type: 'medical' })],
    compose: (c) => { const o = first(c); return o ? `Cel mai aproape e ${o.name}, la ${m(o.walk_min)} min pe jos. Dacă e grav sau omul nu se poate mișca, apasă SOS acum și vine echipa medicală la voi.` : 'Apasă SOS acum și vine echipa medicală la tine.' },
  }

  if (SHELTER.test(q) || (scenario === 'rain' && /\b(unde (sa )?(stau|ma duc|merg)|ce fac)\b/.test(q))) return {
    tools: [T('adapost')],
    compose: (c) => {
      const o = first(c); if (!o) return 'Acum nu e niciun loc acoperit liber aproape. Mergi spre cea mai apropiată poartă, acolo e copertina de la intrare.'
      const free = o.label.match(/~(\d+)/)?.[1]
      const why = /frig|incalz|vant/.test(q) ? 'e acoperit și ferit de vânt' : 'e acoperit'
      return `Mergi la ${o.name}: ${why}, ajungi în ${m(o.walk_min)} min${free ? ` și mai e loc pentru vreo ${de(free, 'oameni')}` : ''}. Pe ceilalți îi trimitem în alte locuri, ca să nu vă înghesuiți.`
    },
  }

  if (SMOKE_BUY.test(q) && !(SMOKE_WHERE.test(q) && !/\b(cumpar|iau|gasesc|vand|vinde|au|pachet)\b/.test(q))) return {
    tools: [T('cauta_cel_mai_rapid', { place_type: 'bar' })],
    compose: (c) => { const o = first(c); return o ? `Țigări, IQOS și brichete găsești la orice bar. Cel mai repede ajungi la ${o.name}, ~${m(o.total_min)} min cu tot cu coada. Fumezi apoi în zona de fumat de lângă bar.` : 'Țigări și brichete găsești la orice bar.' },
  }
  if (SMOKE_WHERE.test(q) || /^(fumat|fumez|unde fumez)$/.test(q)) return {
    tools: [T('cauta_cel_mai_rapid', { place_type: 'bar' })],
    compose: (c) => { const o = first(c); return `Fumezi în zonele de fumat de lângă baruri, nu în fața scenelor.${o ? ` Cea mai apropiată e lângă ${o.name}, la ${m(o.walk_min)} min.` : ''}` },
  }

  // Raport: problemă + loc („s-a terminat berea la bar 3”, „nu curge apa la apa 2”).
  const pid = placeIn(q)
  const rep = REPORT.find(([re]) => re.test(q))
  if (rep && pid) return {
    tools: [T('raporteaza', { place_id: pid, kind: rep[1], text: question.slice(0, 200) })],
    compose: (c, s) => {
      const o = first(c)
      const name = s?.places.find((x) => x.id === pid)?.name ?? pid
      const prod = PROD.find(([re]) => re.test(q))
      const what = rep[1] === 'out_of_stock' && prod ? `că s-a terminat ${ART[prod[2]]?.toLowerCase() ?? prod[2]}` : rep[2]
      return `Am raportat ${what} la ${name}, echipa festivalului vede alerta pe panou. ${o ? `Până se rezolvă, cel mai repede ai la ${o.name}, ~${m(o.total_min)} min.` : 'Mulțumim!'}`
    },
  }
  // Meniul unui loc: „ce au la bar 4”, „meniu mancare 2”.
  if (pid && /\b(ce (au|are|vand|vinde|gasesc|e la)|meniu\w*|ce bauturi|ce mancare|preturi)\b/.test(q)) return {
    tools: [T('cauta_cel_mai_rapid', { place_id: pid })],
    compose: (c, s) => {
      const p = s?.places.find((x) => x.id === pid); if (!p || !s) return null
      if (!p.open) return `${p.name} e închis acum.`
      const items = s.menu_items.filter((x) => x.place_id === pid && x.in_stock).sort((a, b) => a.price_lei - b.price_lei)
      const out = s.menu_items.filter((x) => x.place_id === pid && !x.in_stock)
      const qq = s.queues.find((x) => x.place_id === pid)
      if (!items.length) return `${p.name} nu are meniu${out.length ? ' acum, s-a terminat tot' : ''}.`
      return `La ${p.name} ai: ${items.map((x) => `${lower(x.name)} ${x.price_lei} lei`).join(', ')}.${out.length ? ` S-a terminat: ${out.map((x) => lower(x.name)).join(', ')}.` : ''} Coada acum: ${qq && qq.wait_min >= 1 ? `${m(qq.wait_min)} min` : 'aproape deloc'}.`
    },
  }
  // Plecare: „cum ajung acasă în București”, „vreau la Constanța”, „naveta spre gară”.
  const dest = !/\b(canta|artist|scena)\b/.test(q) ? TRANSPORT.find(([re]) => re.test(q))?.[1] : undefined
  if (dest) return {
    tools: [T('transport', { destination: dest })],
    compose: (c) => {
      const t = c.find((x) => x.type === 'transport'); if (!t || t.type !== 'transport') return null
      const r = t.text.match(/^(\S+) (\d\d:\d\d) spre (.+?)(?:, (\d+) min pe jos.*)?$/)
      if (!r) return `Îți recomand: ${t.text}.`
      const [, mode, ora, spre, walk] = r
      const w = walk ? Number(walk) : null
      const art = mode === 'Tren' ? 'trenul' : mode === 'Autobuz' ? 'autobuzul' : 'naveta'
      return `Ia ${art} de ${ora} spre ${spre}, acolo mai sunt locuri.${w != null ? ` Ai ${w} min pe jos până la plecare, ajungi la timp dacă pornești în următoarele minute.` : ''}`
    },
  }

  if (WC.test(q)) return {
    tools: [T('cauta_cel_mai_rapid', { place_type: 'wc' })],
    compose: (c) => { const o = first(c); if (!o) return null; const urg = /urgent|repede|nu mai pot|acum/.test(q); return `${urg ? 'Fugi la' : 'Cea mai liberă e'} ${o.name}: ajungi și intri în ~${m(o.total_min)} min${o.queue_min >= 1 ? ` (coadă de ${m(o.queue_min)} min)` : ', fără coadă'}.` },
  }

  // Produs anume (cu preț, ieftin sau „cel mai repede”).
  const prods = PROD.filter(([re]) => re.test(q))
  if (prods.length) {
    const products = prods.map(([, p]) => p)
    const names = prods.map(([, , n]) => n).join(' și ')
    return {
      tools: [T('cauta_cel_mai_rapid', { products })],
      sort: CHEAP.test(q) ? 'price' : undefined,
      compose: (c, s) => {
        const o = first(c)
        if (!o) return products.length > 1 ? null : `Acum nu găsesc ${names} la niciun loc deschis.`
        if (PRICE.test(q) && products.length === 1 && s) {
          const p = s.menu_items.filter((x) => x.product === products[0] && x.in_stock).map((x) => x.price_lei)
          if (p.length) { const lo = Math.min(...p), hi = Math.max(...p); return `${ART[names] ?? names} costă ${lo === hi ? `${lo} lei` : `între ${lo} și ${hi} lei`}. Cel mai repede o iei la ${o.name}: ${o.price_lei} lei, ~${m(o.total_min)} min cu tot cu coada.` }
        }
        if (CHEAP.test(q)) return `Cel mai ieftin: ${lower(o.label)} la ${o.name}${lei(o)}, ~${m(o.total_min)} min.`
        return `Cel mai repede iei ${names} la ${o.name}: ~${m(o.total_min)} min cu tot cu coada${lei(o)}.${products.length > 1 ? ' Le ai pe toate în același loc.' : ''}`
      },
    }
  }

  if (FOOD.test(q) || (CHEAP.test(q) && !THIRST.test(q))) {
    const cheap = CHEAP.test(q)
    const vegan = /\b(vegan\w*|de post|fara carne|vegetarian\w*)\b/.test(q)
    return {
      tools: [T('cauta_cel_mai_rapid', { category: 'food', ...(vegan ? { vegan: true } : {}) })],
      sort: cheap ? 'price' : undefined,
      compose: (c) => {
        const o = first(c); if (!o) return null
        return cheap ? `Cel mai ieftin acum: ${lower(o.label)} la ${o.name}${lei(o)}, ~${m(o.total_min)} min cu tot cu coada.`
          : `Cel mai repede mănânci la ${o.name}: ${lower(o.label)}${lei(o)}, gata în ~${m(o.total_min)} min cu tot cu coada.`
      },
    }
  }

  if (THIRST.test(q)) {
    const water = scenario === 'heat' || /\b(apa|rau|tare|mor)\b/.test(q)
    return water ? {
      tools: [T('cauta_cel_mai_rapid', { place_type: 'water' })],
      compose: (c) => { const o = first(c); return o ? `Apă gratuită ai la ${o.name}, la ${m(o.walk_min)} min. Dacă vrei ceva rece din bar, zi-mi.` : null },
    } : {
      tools: [T('cauta_cel_mai_rapid', { category: 'drink', max_price: 15 })],
      compose: (c) => { const o = first(c); return o ? `Cel mai repede bei ceva la ${o.name}: ${lower(o.label)}${lei(o)}, ~${m(o.total_min)} min. Apă gratuită ai și la punctele de apă.` : null },
    }
  }

  if (TOPUP.test(q)) return { tools: [T('cauta_cel_mai_rapid', { place_type: 'topup' })], compose: (c) => { const o = first(c); return o ? `Brățara o încarci cel mai repede la ${o.name}, ~${m(o.total_min)} min. Sau direct din aplicație, fără coadă.` : null } }
  if (WATER.test(q)) return { tools: [T('cauta_cel_mai_rapid', { place_type: 'water' })], compose: (c) => { const o = first(c); return o ? `Cel mai aproape cu apă gratuită e ${o.name}, la ${m(o.walk_min)} min.` : null } }
  if (GATE.test(q) && !/\b(acasa|gara|tren|autobuz|plec)\b/.test(q)) return { tools: [T('cauta_cel_mai_rapid', { place_type: 'gate' })], compose: (c) => { const o = first(c); return o ? `Cea mai apropiată e ${o.name}, la ${m(o.walk_min)} min${o.queue_min >= 1 ? `, cu ${m(o.queue_min)} min de coadă` : ''}.` : null } }

  return null
}

/** Ordonează fișele de locuri după preț (cel mai ieftin primul), păstrând restul. */
export function byPrice(cards: Card[]): Card[] {
  const places = cards.filter((c) => c.type === 'place').sort((a, b) => ((a.type === 'place' && a.option.price_lei) || 999) - ((b.type === 'place' && b.option.price_lei) || 999))
  return [...places, ...cards.filter((c) => c.type !== 'place')]
}

/** „Când cântă X?” / „la ce oră e X”: ora și scena exacte din program, fără model. */
export function artistReply(question: string, sets: { artist: string; stage_id: string; starts_at: string; ends_at: string }[], now: string, STAGE: Record<string, string>): string | null {
  const q = strip(question).replace(/[^a-z0-9 ]/g, ' ')
  const hit = sets.find((l) => { const a = strip(l.artist).replace(/[^a-z0-9 ]/g, ' ').trim(); return a.length > 2 && (q.includes(a) || (a.split(' ')[0].length > 3 && q.includes(a.split(' ')[0]))) })
  if (!hit) return null
  const st = STAGE[hit.stage_id] ?? hit.stage_id
  const mins = (a: string) => Math.round((new Date(a).getTime() - new Date(now).getTime()) / 60_000)
  if (hit.ends_at <= now) return `${hit.artist} a cântat deja, ${hhmm(hit.starts_at)}-${hhmm(hit.ends_at)} pe ${st}.`
  if (hit.starts_at <= now) return `${hit.artist} cântă acum pe ${st}, până la ${hhmm(hit.ends_at)} (mai are ${mins(hit.ends_at)} min).`
  return `${hit.artist} urcă pe ${st} la ${hhmm(hit.starts_at)}, peste ${mins(hit.starts_at)} min, și cântă până la ${hhmm(hit.ends_at)}.`
}
