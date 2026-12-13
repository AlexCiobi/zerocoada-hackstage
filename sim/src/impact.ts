// Dovada de impact: fără vs cu aplicația, pe aceeași configurație în panou și în test.
// npm run impact  -> scrie dashboard/public/impact.json (graficul predefinit din panou)
// Configurația de mai jos e singura sursă: panoul cere rulările „acum” cu aceleași minute și sămânța SEEDS[0].
import { writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { World, type WorldData } from './world'
import { loadData } from './data'

/** 16:00 (deschiderea porților) -> 04:00: tot vârful nopții. */
export const MINUTES = 720
/** un punct pe grafic la fiecare 10 minute de festival */
export const EVERY = 10
/** prima e cea folosită de simulatorul live și de butonul din panou */
export const SEEDS = [42, 7, 2027]
/** 20% = scenariul cu beneficiu mic, ținut intenționat pe grafic */
export const ADOPTIONS = [0.2, 0.5, 0.8]
export const METRIC = 'Coada medie (minute): media timpului de așteptare la baruri, mâncare, toalete și apă (deschise), ponderată cu numărul de oameni care stau la coadă în acel moment. Un punct la fiecare 10 minute de festival.'

export type Impact = {
  simulated: true
  generated_by: string
  metric: string
  minutes: number
  every: number
  seeds: number[]
  adoptions: number[]
  /** ora festivalului pentru fiecare punct */
  t: string[]
  /** coada medie fără aplicație, pe sămânță */
  no_app: Record<string, number[]>
  /** coada medie cu aplicația, pe `${adoption}|${seed}` */
  app: Record<string, number[]>
}

export const appKey = (adoption: number, seed: number) => `${adoption}|${seed}`

export function computeImpact(data: WorldData = loadData()): Impact {
  const no_app: Impact['no_app'] = {}, app: Impact['app'] = {}
  let t: string[] = []
  for (const seed of SEEDS) for (const a of ADOPTIONS) {
    const r = World.compare(data, a, MINUTES, seed, EVERY)
    no_app[seed] = r.no_app.map(p => p.avg_wait) // la fel pentru orice adopție: aceeași sămânță, fără aplicație
    app[appKey(a, seed)] = r.app.map(p => p.avg_wait)
    t = r.no_app.map(p => p.t)
  }
  return { simulated: true, generated_by: 'cd sim && npm run impact', metric: METRIC, minutes: MINUTES, every: EVERY, seeds: SEEDS, adoptions: ADOPTIONS, t, no_app, app }
}

export const IMPACT_FILE = resolve(dirname(fileURLToPath(import.meta.url)), '../../dashboard/public/impact.json')

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const t0 = Date.now()
  const r = computeImpact()
  writeFileSync(IMPACT_FILE, JSON.stringify(r) + '\n')
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
  for (const a of ADOPTIONS) {
    const gains = SEEDS.map(s => 1 - mean(r.app[appKey(a, s)]) / mean(r.no_app[s]))
    console.log(`adopție ${a * 100}%: câștig ${gains.map(g => (g * 100).toFixed(0) + '%').join(' / ')} (semințele ${SEEDS.join(', ')})`)
  }
  console.log(`scris ${IMPACT_FILE} în ${Date.now() - t0} ms`)
}
