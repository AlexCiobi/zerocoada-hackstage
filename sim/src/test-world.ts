// Verificare fără bază de date: npm test
import { World } from './world'
import { loadData } from './data'
import { readFileSync } from 'node:fs'
import { ADOPTIONS, appKey, EVERY, IMPACT_FILE, MINUTES, SEEDS, type Impact } from './impact'
import { CAMERA_FRESH_MS, simRows } from './sources'

const data = loadData()
const t0 = Date.now()
const w = new World(data, 42, 0)
w.run(720)
// cum se umple festivalul de la 16:00
const day = new World(data, 42, 0.7)
for (const h of [20, 80, 140, 200, 260, 320, 380, 440, 500, 560, 620]) {
  day.run(h - day.t)
  const l = day.live()
  console.log(`${l.sim_time.slice(11, 16)}Z  afară ${l.not_arrived}  la porți ${l.at_gates}  înăuntru ${l.inside}  scena mare ${l.stages[0].people} (${l.stages[0].artist ?? '-'})  scena 2 ${l.stages[1].people} (${l.stages[1].artist ?? '-'})  mâncare ${l.areas.food}  baruri ${l.areas.bars}  chill ${l.areas.chill}  cozi ${l.in_queues}  pe drum ${l.walking}  plecați ${l.left}  poarta A ${day.live().places.find(p => p.place_id === 'gate-a')?.wait_min} min`)
}
console.log(`480 min fără erori în ${Date.now() - t0} ms, ora ${w.now}`)

// aceeași configurație ca butonul din panou (sămânța SEEDS[0], MINUTES, EVERY) trebuie să dea exact graficul predefinit
const file = JSON.parse(readFileSync(IMPACT_FILE, 'utf8')) as Impact
if (file.minutes !== MINUTES || file.every !== EVERY || file.seeds.join() !== SEEDS.join() || file.adoptions.join() !== ADOPTIONS.join()) throw new Error('impact.json e vechi: rulează npm run impact')
const cmp = World.compare(data, 0.5, MINUTES, SEEDS[0], EVERY)
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])
if (!same(cmp.no_app.map(p => p.avg_wait), file.no_app[SEEDS[0]]) || !same(cmp.app.map(p => p.avg_wait), file.app[appKey(0.5, SEEDS[0])])) throw new Error('rularea nu reproduce impact.json: rulează npm run impact')
console.log(`impact.json reprodus exact (adopție 50%, sămânța ${SEEDS[0]}, ${MINUTES} min)`)

// o citire proaspătă de cameră supraviețuiește unui ciclu de simulare; una de peste 30 s e preluată de simulator
const nowMs = Date.parse('2027-07-10T20:00:00Z')
const cams = [
  { place_id: 'bar-1', source: 'camera' as const, updated_at: new Date(nowMs - 5_000).toISOString() },
  { place_id: 'bar-2', source: 'camera' as const, updated_at: new Date(nowMs - CAMERA_FRESH_MS - 1_000).toISOString() },
]
const cyc = new World(data, 42, 0.7); cyc.run(240)
const out = simRows(cyc.queueRows(), cams, nowMs)
if (out.some(r => r.place_id === 'bar-1')) throw new Error('simulatorul a suprascris o citire proaspătă de cameră')
if (!out.some(r => r.place_id === 'bar-2' && r.source === 'sim')) throw new Error('citirea veche de cameră nu a fost preluată de simulator')
// camera_at bate updated_at (CONTRACT §14): rând atins acum, dar citirea camerei e de acum 40 s -> o preia simulatorul
if (!simRows(cyc.queueRows(), [{ place_id: 'bar-3', source: 'camera', updated_at: new Date(nowMs).toISOString(), camera_at: new Date(nowMs - 40_000).toISOString() }], nowMs).some(r => r.place_id === 'bar-3')) throw new Error('vârsta camerei trebuie luată din camera_at')
console.log('camera: citirea de 5 s rămâne, cea de 31 s e preluată de simulator, camera_at contează')
const avg = (a: { avg_wait: number }[]) => (a.reduce((s, x) => s + x.avg_wait, 0) / a.length).toFixed(1)
console.log(`coada medie: fără aplicație ${avg(cmp.no_app)} min, cu aplicația (0,5) ${avg(cmp.app)} min`)
const peak = (a: { avg_wait: number }[]) => Math.max(...a.map(x => x.avg_wait)).toFixed(1)
console.log(`vârf: fără ${peak(cmp.no_app)} min, cu ${peak(cmp.app)} min`)
console.log('curba fără (din oră în oră):', cmp.no_app.filter((_, i) => i % 6 === 0).map(x => x.avg_wait).join(' '))

const live = new World(data, 42, 0.7)
live.run(480)
console.log('redirecționați după 4 ore:', live.redirected)
for (const s of ['rain', 'delay', 'bar_closed', 'finale', 'heat'] as const) {
  const r = live.forward(s, 30, s === 'bar_closed' ? { place_id: 'bar-1' } : null)
  console.log(`${s.padEnd(10)} înainte ${r.before.avg_wait_min} / max ${r.before.max_wait_min} (${r.before.worst_place_id})  după ${r.after.avg_wait_min} / max ${r.after.max_wait_min} (${r.after.worst_place_id}), pleacă în 30: ${r.after.people_leaving_30}`)
}
const late = new World(data, 42, 0.7); late.run(740)
const byDest: Record<string, number> = {}
for (const l of late.transportLoad()) { const d = data.transport.find(t => t.id === l.transport_id)!.destination; byDest[d] = (byDest[d] ?? 0) + l.expected_load }
console.log('oameni pe capăt de linie la 04:20:', byDest)
// fiecare destinație a oamenilor (bucuresti, constanta, mangalia, gara) trebuie să-și găsească plecări
for (const want of ['Otopeni', 'Constanța', 'Mangalia', 'gara']) if (!Object.entries(byDest).some(([d, n]) => d.includes(want) && n > 0)) throw new Error(`nimeni nu pleacă spre ${want}`)
const full = late.transportLoad().filter(l => l.expected_load > l.capacity)
console.log('plecări supraaglomerate la 04:20:', full.map(f => `${f.transport_id} ${f.expected_load}/${f.capacity}`).join(', ') || 'niciuna')
console.log('celule aglomerație:', late.crowdRows().length, '| rânduri cozi:', late.queueRows().length)
