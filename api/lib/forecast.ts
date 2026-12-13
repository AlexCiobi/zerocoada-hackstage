// Prognoza zilei (CONTRACT §13): sim/ rulează o copie a festivalului până la 07:00 și scrie config/forecast.json.
// Asistentul răspunde din ea la „când e vârful la scena mare”, „cât stau la bere la 22”, „când se aglomerează taxiurile”.
import { db, strip } from './db'
import type { Forecast, WaitStat } from '../../shared/types'

let cache: { at: number; v: Forecast | null } | null = null
export async function getForecast(): Promise<Forecast | null> {
  if (cache && Date.now() - cache.at < 60_000) return cache.v
  let v: Forecast | null = null
  try { const { data } = await db.storage.from('config').download('forecast.json'); if (data) v = JSON.parse(await data.text()) as Forecast } catch { v = null }
  cache = { at: Date.now(), v }
  return v
}

type Slot = Forecast['slots'][number]
const hh = (iso: string) => new Date(iso).toLocaleTimeString('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' })
const n = (x: number) => x.toLocaleString('ro-RO')
const om = (x: number) => `${n(x)}${x % 100 >= 20 || (x % 100 === 0 && x > 0) ? ' de' : ''} oameni`
const mins = (w: WaitStat) => (w.avg < 1 && w.max < 2 ? 'aproape fără coadă' : `~${Math.max(1, Math.round(w.avg))} min de obicei, ${Math.max(1, Math.round(w.max))} min la cel mai plin`)
const peak = (ss: Slot[], f: (s: Slot) => number) => ss.reduce((a, b) => (f(b) > f(a) ? b : a), ss[0])
const future = (fc: Forecast, now: string) => fc.slots.filter((s) => s.t >= now)

/** Ora festivalului cerută în întrebare („la 22”, „la 23:30”, „peste o oră”, „la miezul nopții”) sau null. */
export function askedTime(q: string, now: string): string | null {
  const s = q.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const base = new Date(now)
  const at = (h: number, m: number) => {
    // ora locală (UTC+3 vara) cea mai apropiată în viitor, în aceeași noapte de festival
    const d = new Date(base); d.setUTCHours((h - 3 + 24) % 24, m, 0, 0)
    if (d.getTime() < base.getTime() - 30 * 60_000) d.setUTCDate(d.getUTCDate() + 1)
    return d.toISOString()
  }
  const peste = s.match(/peste (o|un|\d+|doua|jumatate de)\s*(ora|ore|h|min)/)
  if (peste) {
    const k = peste[1] === 'o' || peste[1] === 'un' ? 1 : peste[1] === 'doua' ? 2 : peste[1] === 'jumatate de' ? 0.5 : Number(peste[1])
    const m = /min/.test(peste[2]) ? k : k * 60
    return new Date(base.getTime() + m * 60_000).toISOString()
  }
  if (/miezul noptii|la 12 noaptea/.test(s)) return at(0, 0)
  const m = s.match(/\b(?:la|pe la|in jur de|spre|ora)\s*(\d{1,2})(?:[:.](\d{2}))?\b/)
  if (m) { const h = Number(m[1]); if (h <= 24) return at(h % 24, Number(m[2] ?? 0)) }
  return null
}
const slotAt = (fc: Forecast, iso: string) => fc.slots.reduce((a, b) => (Math.abs(+new Date(b.t) - +new Date(iso)) < Math.abs(+new Date(a.t) - +new Date(iso)) ? b : a))

/** Paragraful pentru prompt: vârfurile și cozile pe ore, pentru restul serii. */
export function forecastText(fc: Forecast, now: string): string {
  const fu = future(fc, now)
  if (!fu.length) return ''
  const pm = peak(fu, (s) => s.stage_main), p2 = peak(fu, (s) => s.stage_2), pi = peak(fu, (s) => s.inside)
  const pb = peak(fu, (s) => s.bar.avg), pl = peak(fu, (s) => s.leaving_30)
  const hourly = fu.filter((s) => new Date(s.t).getUTCMinutes() === 0).slice(0, 10)
    .map((s) => `${hh(s.t)}: ${n(s.inside)} în festival, scena mare ${n(s.stage_main)}${s.artist_main ? ` (${s.artist_main})` : ''}, scena 2 ${n(s.stage_2)}, bere ~${Math.round(s.bar.avg)}-${Math.round(s.bar.max)} min, mâncare ~${Math.round(s.food.avg)}-${Math.round(s.food.max)} min, toaletă ~${Math.round(s.wc.avg)}-${Math.round(s.wc.max)} min`).join('; ')
  return `PROGNOZĂ pentru restul serii (estimare din simularea festivalului; pentru întrebări despre viitor o folosești și spui că e o estimare, NU spui că nu poți prezice): ` +
    `vârful la scena mare pe la ${hh(pm.t)} (~${n(pm.stage_main)}${pm.artist_main ? `, ${pm.artist_main}` : ''}); la scena 2 pe la ${hh(p2.t)} (~${n(p2.stage_2)}); cei mai mulți în festival pe la ${hh(pi.t)} (~${n(pi.inside)}); ` +
    `cozile cele mai lungi la bere pe la ${hh(pb.t)}; cei mai mulți pleacă (taxiuri scumpe, navete pline) pe la ${hh(pl.t)}. Pe ore: ${hourly}.`
}

const FUTURE = /(cand|o sa|va fi|vor fi|crezi|estim|aproximat|prognoz|mai tarziu|peste|la ora|pe la|apogeu|varf|cel mai aglomerat|cel mai plin|se aglomereaza|se umple|o sa fie)/

/** Răspuns direct la o întrebare despre viitor, din prognoză. null = nu e o astfel de întrebare sau nu știm subiectul. */
export function forecastReply(q: string, fc: Forecast, now: string): string | null {
  const s = strip(q)
  if (!FUTURE.test(s)) return null
  const fu = future(fc, now)
  if (!fu.length) return null
  const t = askedTime(q, now)
  // „acum” fără vreo oră din viitor = întrebare despre prezent, nu prognoză
  if (/\bacum\b|fix acum|in momentul asta/.test(s) && !t && !/(o sa|va fi|vor fi|mai tarziu|peste)/.test(s)) return null
  const sl = t ? slotAt(fc, t) : null
  const main = /(main|mare|principal)/.test(s), two = /(second|scena 2|scena doi|a doua)/.test(s)
  const est = ' (estimare din simulare)'
  if (/(bere|bar|bautur|sa beau)/.test(s)) {
    if (sl) return `Pe la ${hh(sl.t)} stai la bere ${mins(sl.bar)}${est}. Cel mai liber bar o să aibă ~${Math.round(sl.bar.min)} min; aplicația te trimite la el.`
    const pb = peak(fu, (x) => x.bar.avg)
    return `Cele mai lungi cozi la bere o să fie pe la ${hh(pb.t)}: ${mins(pb.bar)}${est}. Ia-ți berea înainte sau în timpul concertului, nu în pauză.`
  }
  if (/(mancare|mananc|foame|pizza|burger|shaorma)/.test(s)) {
    if (sl) return `Pe la ${hh(sl.t)} stai la mâncare ${mins(sl.food)}${est}.`
    const pf = peak(fu, (x) => x.food.avg)
    return `La mâncare e cel mai plin pe la ${hh(pf.t)}: ${mins(pf.food)}${est}.`
  }
  if (/(toalet|wc|baie|pipi)/.test(s)) {
    if (sl) return `Pe la ${hh(sl.t)} stai la toaletă ${mins(sl.wc)}${est}.`
    const pw = peak(fu, (x) => x.wc.avg)
    return `La toalete e cel mai plin pe la ${hh(pw.t)}: ${mins(pw.wc)}${est}.`
  }
  if (/(taxi|bolt|uber)/.test(s) || (/(plec|acasa|navet|transport)/.test(s) && /(aglomer|plin|scump|lumea|cei mai multi|toata lumea)/.test(s))) {
    const pl = peak(fu, (x) => x.leaving_30)
    return `Cei mai mulți pleacă pe la ${hh(pl.t)} (~${om(pl.leaving_30)} într-o jumătate de oră)${est}: atunci taxiurile sunt scumpe și navetele pline. Pleacă cu 30-40 de minute înainte sau după.`
  }
  if (main && !two) {
    if (sl) return `Pe la ${hh(sl.t)} la scena mare o să fie ~${om(sl.stage_main)}${sl.artist_main ? `, la ${sl.artist_main}` : ''}${est}.`
    const pm = peak(fu, (x) => x.stage_main)
    return `Vârful la scena mare o să fie pe la ${hh(pm.t)}, cu ~${om(pm.stage_main)}${pm.artist_main ? ` la ${pm.artist_main}` : ''}${est}. Dacă vrei în față, intră cu 30 de minute înainte.`
  }
  if (two && !main) {
    if (sl) return `Pe la ${hh(sl.t)} la scena 2 o să fie ~${om(sl.stage_2)}${sl.artist_2 ? `, la ${sl.artist_2}` : ''}${est}.`
    const p2 = peak(fu, (x) => x.stage_2)
    return `Vârful la scena 2 o să fie pe la ${hh(p2.t)}, cu ~${om(p2.stage_2)}${p2.artist_2 ? ` la ${p2.artist_2}` : ''}${est}.`
  }
  if (/(lume|oameni|aglomer|plin|apogeu|varf)/.test(s)) {
    if (sl) return `Pe la ${hh(sl.t)} o să fie ~${om(sl.inside)} în festival: ~${n(sl.stage_main)} la scena mare și ~${n(sl.stage_2)} la scena 2${est}.`
    const pi = peak(fu, (x) => x.inside), pm = peak(fu, (x) => x.stage_main)
    return `Cei mai mulți o să fie pe la ${hh(pi.t)} (~${om(pi.inside)}), iar vârful la scena mare pe la ${hh(pm.t)} (~${n(pm.stage_main)}${pm.artist_main ? `, ${pm.artist_main}` : ''})${est}.`
  }
  return null
}
