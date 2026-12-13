// Câtă lume e și unde, acum: sim/ scrie config/live.json în Supabase Storage la ~5 s (LiveCounts din shared/types.ts).
// Asistentul primește cifrele în prompt și răspunde direct la „câtă lume e la scena mare”, fără model.
import { db, STAGE, strip } from './db'
import type { LiveCounts } from '../../shared/types'

let cache: { at: number; v: LiveCounts | null } | null = null
export async function getLive(): Promise<LiveCounts | null> {
  if (cache && Date.now() - cache.at < 5_000) return cache.v
  let v: LiveCounts | null = null
  try {
    const { data } = await db.storage.from('config').download('live.json')
    if (data) v = JSON.parse(await data.text()) as LiveCounts
    // simulator pornit înainte de scale (fără câmpul scale): înmulțim noi cu 20, ca cifrele să fie la scară de festival mare
    if (v && !v.scale) {
      const k = 20, m = (x: number) => (x ?? 0) * k
      v = { ...v, scale: k, total: m(v.total), not_arrived: m(v.not_arrived), at_gates: m(v.at_gates), inside: m(v.inside), left: m(v.left), walking: m(v.walking),
        in_queues: m(v.in_queues), leaving_30: m(v.leaving_30), stages: v.stages.map((x) => ({ ...x, people: m(x.people) })),
        areas: { food: m(v.areas.food), bars: m(v.areas.bars), chill: m(v.areas.chill) }, places: v.places.map((p) => ({ ...p, queue: m(p.queue) })) }
    }
  } catch { v = null }
  cache = { at: Date.now(), v }
  return v
}

const n = (x: number) => x.toLocaleString('ro-RO')
// „24 de oameni”, „3 oameni”: în română peste 19 se pune „de”
const om = (x: number) => `${n(x)}${x % 100 >= 20 || (x % 100 === 0 && x > 0) ? ' de' : ''} oameni`
const NAME: Record<string, string> = { bar: 'Bar', food: 'Mâncare', wc: 'Toaleta', water: 'Apă', topup: 'Încărcare', gate: 'Poarta' }
const pname = (id: string) => { const [k, v] = id.split('-'); return NAME[k] ? `${NAME[k]} ${v.toUpperCase()}` : id }
const stageLine = (s: LiveCounts['stages'][number]) => `${STAGE[s.stage_id] ?? s.stage_id}: ${om(s.people)}${s.artist ? ` (cântă ${s.artist})` : ' (pauză)'}`

/** Paragraful pentru prompt. */
export function liveText(l: LiveCounts): string {
  const busiest = [...l.places].sort((a, b) => b.queue - a.queue).slice(0, 3).filter((p) => p.queue > 0)
  return [
    `Lume acum (cifre exacte din simulare, le spui așa, nu le rotunjești altfel): în festival ${om(l.inside)} din ${n(l.total)} cu bilet;`,
    `${n(l.not_arrived)} încă n-au ajuns, ${n(l.at_gates)} stau la coadă la porți, ${n(l.left)} au plecat.`,
    `Pe scene: ${l.stages.map(stageLine).join('; ')}.`,
    `Lângă mâncare ${n(l.areas.food)}, lângă baruri ${n(l.areas.bars)}, prin rest ${n(l.areas.chill)}; ${n(l.in_queues)} stau la cozi, ${n(l.walking)} sunt pe drum.`,
    busiest.length ? `Cele mai lungi cozi: ${busiest.map((p) => `${pname(p.place_id)} ${om(p.queue)} (${p.wait_min} min)`).join(', ')}.` : '',
  ].filter(Boolean).join(' ')
}

const CROWD = /(cat[aie]? (lume|oameni|persoane)|cati oameni|cata lume|aglomer|e plin|e lume|multa lume|lume (e|este|la)|how many|crowd)/

/** Întrebare despre câtă lume e? Atunci răspunsul exact, fără model. null = nu e o astfel de întrebare. */
export function crowdReply(q: string, l: LiveCounts): string | null {
  const s = strip(q)
  if (!CROWD.test(s)) return null
  const main = /(main|mare|principal|scena 1|scena unu)/.test(s), two = /(second|scena 2|scena doi|a doua|secundar|mica)/.test(s)
  const st = (id: string) => l.stages.find((x) => x.stage_id === id)
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
  if (main && !two) { const x = st('stage-main'); if (x) return `${cap(stageLine(x))}. În tot festivalul sunt ${n(l.inside)}.` }
  if (two && !main) { const x = st('stage-2'); if (x) return `${cap(stageLine(x))}. În tot festivalul sunt ${n(l.inside)}.` }
  if (/(poart|porti|intrare|afara)/.test(s)) return `La porți stau la coadă ${om(l.at_gates)}. Încă n-au ajuns ${n(l.not_arrived)}.`
  if (/bar/.test(s)) return `Lângă baruri stau ${om(l.areas.bars)}, iar la cozi în tot festivalul sunt ${n(l.in_queues)}.`
  if (/(mancare|food)/.test(s)) return `Lângă mâncare stau ${om(l.areas.food)}.`
  return `În festival sunt acum ${om(l.inside)}. ${l.stages.map((x) => cap(stageLine(x))).join('. ')}. Lângă baruri ${n(l.areas.bars)}, la mâncare ${n(l.areas.food)}.`
}
