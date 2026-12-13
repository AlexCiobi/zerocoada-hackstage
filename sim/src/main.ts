// npm run dev: bucla principală. Citește comenzile panoului, rulează lumea, scrie rezultatele.
import { db, must } from './db'
import type { Queue, Scenario, SimRun, SimState } from '../../shared/types'
import { World, type WorldData } from './world'
import { isoToMinute } from './time'
import { EVERY, MINUTES, SEEDS } from './impact'
import { loadData } from './data'
import { simRows } from './sources'

const SEED = SEEDS[0]
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

async function loadFromDb(): Promise<WorldData> {
  const [places, menu_items, lineup, transport] = await Promise.all([
    must(db.from('places').select('*'), 'places'), must(db.from('menu_items').select('*'), 'menu_items'),
    must(db.from('lineup').select('*'), 'lineup'), must(db.from('transport').select('*'), 'transport'),
  ])
  return { places, menu_items, lineup, transport } as WorldData
}

let data: WorldData
let world: World
let sentCells = new Map<string, { lng: number; lat: number }>() // ultimele celule scrise, cu poziția lor
let tick = 0
let acc = 0 // minute de festival strânse: cu speed < 60 (ex. 1 = timp real) pasul vine o dată la câteva secunde
let crowdAt = 0
const sentLoad = new Map<string, number>() // ultima expected_load scrisă pe fiecare plecare
let liveAt = 0 // ultima scriere a prietenilor, live.json și a încărcării plecărilor
let fcKey = '' // prognoza se reface la pornire, la reset, la schimbarea scenariului și la fiecare oră de festival
async function writeForecast() {
  const key = `${world.scenario}|${Math.floor(world.t / 60)}`
  if (key === fcKey) return
  fcKey = key
  const f = world.forecast(15)
  const r = await db.storage.from('config').upload('forecast.json', new Blob([JSON.stringify(f)], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '0' })
  if (r.error) console.error('forecast:', r.error.message)
} // harta desenează mulțimea cel mult o dată pe secundă, deci nu scriem mai des

async function writeOut(st: SimState) {
  const now = new Date().toISOString()
  const queues = world.queueRows()
  const cams = await must(db.from('queues').select('*').eq('source', 'camera') /* '*': merge și pe o bază fără coloana camera_at */, 'queues camera') as Queue[]
  const crowd = world.crowdRows()
  const load = world.transportLoad()
  const kpi = world.kpi()
  const jobs: PromiseLike<any>[] = [
    db.from('queues').upsert(simRows(queues, cams, Date.now())), // citirile de cameră proaspete rămân neatinse
    db.from('sim_state').update({ sim_time: world.now, avg_wait_min: kpi.avg_wait_min, redirected: world.redirected, leaving_30: world.leaving30(load) }).eq('id', st.id),
  ]
  if (Date.now() - crowdAt >= 1000) {
    crowdAt = Date.now()
    const present = new Set(crowd.map(c => c.cell_id))
    const gone = [...sentCells].filter(([id]) => !present.has(id)).map(([id, p]) => ({ cell_id: id, lng: p.lng, lat: p.lat, people: 0, updated_at: now }))
    sentCells = new Map(crowd.map(c => [c.cell_id, { lng: c.lng, lat: c.lat }]))
    jobs.push(db.from('crowd').upsert([...crowd, ...gone])) // o singură cerere, cu celulele golite la 0
  }
  // după ceas, nu după tick: la viteza 1 scriem o dată la 60 de tick-uri (59, 119...), care nu cad niciodată pe multiplu de 5,
  // deci prietenii și live.json rămâneau înghețați
  if (Date.now() - liveAt >= 5000) {
    liveAt = Date.now()
    // câtă lume e și unde (LiveCounts din shared/types.ts): un fișier mic în Storage, fără tabel nou
    const live = new Blob([JSON.stringify(world.live())], { type: 'application/json' })
    jobs.push(db.storage.from('config').upload('live.json', live, { upsert: true, contentType: 'application/json', cacheControl: '0' }))
    jobs.push(db.from('friend_positions').upsert(world.friendRows())) // prietenii simulați (CONTRACT §11)
    for (const l of load) if (sentLoad.get(l.transport_id) !== l.expected_load) { sentLoad.set(l.transport_id, l.expected_load); jobs.push(db.from('transport').update({ expected_load: l.expected_load }).eq('id', l.transport_id)) } // doar cele schimbate
    jobs.push(alerts(queues))
  }
  for (const r of await Promise.all(jobs)) if (r?.error) console.error(r.error.message)
}

// alertă `long_queue` când un loc trece de 15 minute. Contract: cel mult o alertă deschisă pe loc și tip;
// dacă există deja, i se crește `count`. Creștem o singură dată pe fiecare depășire, nu la fiecare verificare.
const overBefore = new Set<string>()
async function alerts(queues: { place_id: string; wait_min: number }[]) {
  const over = queues.filter(q => q.wait_min > 15)
  const fresh = over.filter(q => !overBefore.has(q.place_id))
  overBefore.clear(); for (const q of over) overBefore.add(q.place_id)
  if (!fresh.length) return
  const open = await must(db.from('alerts').select('id,place_id,count').eq('kind', 'long_queue').eq('status', 'open'), 'alerts') as { id: string; place_id: string; count: number }[]
  const byPlace = new Map(open.map(a => [a.place_id, a]))
  for (const q of fresh) {
    const a = byPlace.get(q.place_id)
    if (a) await must(db.from('alerts').update({ count: a.count + 1, detail: `${Math.round(q.wait_min)} min de așteptare` }).eq('id', a.id), 'alerts count')
  }
  const rows = fresh.filter(q => !byPlace.has(q.place_id)).map(q => {
    const p = world.place(q.place_id)
    return { kind: 'long_queue', place_id: q.place_id, title: `Coadă lungă la ${p?.name ?? q.place_id}`, detail: `${Math.round(q.wait_min)} min de așteptare`, count: 1, status: 'open' }
  })
  if (rows.length) await must(db.from('alerts').insert(rows), 'alerts insert')
}

async function handleRuns() {
  const runs = await must(db.from('sim_runs').select('*').eq('status', 'pending').order('created_at'), 'sim_runs') as SimRun[]
  for (const r of runs) {
    const t0 = Date.now()
    // comparația citește aceleași fișiere ca `npm run impact` (nu baza, pe care panoul o schimbă live), deci reproduce graficul predefinit
    const result = r.kind === 'compare'
      ? World.compare(loadData(), r.params?.adoption ?? 0.7, r.minutes || MINUTES, SEED, EVERY)
      : world.forward(r.scenario, r.minutes || 30, r.params)
    await must(db.from('sim_runs').update({ status: 'done', result }).eq('id', r.id), 'sim_runs update')
    console.log(`sim_runs ${r.kind} ${r.scenario} gata în ${Date.now() - t0} ms`)
  }
}

async function main() {
  data = await loadFromDb()
  world = new World(data, SEED, 0)
  // continuăm de la ora din sim_state, nu de la 16:00
  const st0 = await must(db.from('sim_state').select('*').eq('id', 1).single(), 'sim_state') as SimState
  world.setAdoption(st0.mode === 'app' ? st0.adoption : 0)
  world.run(Math.max(0, isoToMinute(st0.sim_time) || 0)) // NaN la sim_time lipsă -> 0
  console.log(`simulator pornit: ${data.places.length} locuri, ${data.transport.length} plecări`)
  for (;;) {
    const started = Date.now()
    try {
      const st = await must(db.from('sim_state').select('*').eq('id', 1).single(), 'sim_state') as SimState
      let fresh = false
      if (st.reset_requested) {
        data = await loadFromDb()
        world = new World(data, SEED, 0)
        await must(db.from('sim_state').update({ reset_requested: false }).eq('id', 1), 'reset')
        console.log('de la capăt, 16:00 (se deschid porțile)')
        fresh = true; sentLoad.clear()
      }
      if (tick % 5 === 0 || fresh) world.updatePlaces(await must(db.from('places').select('id,open,servers'), 'places') as any) // casele se schimbă rar: la 5 s, nu la 1 s
      if (tick % 10 === 0) {
        const b = await must(db.from('transport_bookings').select('transport_id').in('status', ['active', 'boarded']), 'bookings')
        const counts: Record<string, number> = {}
        for (const x of b as any[]) counts[x.transport_id] = (counts[x.transport_id] ?? 0) + 1
        world.setBookings(counts)
      }
      world.setAdoption(st.mode === 'app' ? st.adoption : 0)
      world.setScenario((st.scenario ?? 'none') as Scenario)
      if (tick % 5 === 0 || fresh) await writeForecast() // CONTRACT §13
      acc = st.running ? acc + (st.speed || 60) / 60 : 0
      const steps = Math.floor(acc)
      if (st.running && steps > 0) {
        acc -= steps
        world.run(steps)
        await writeOut(st) // scriem doar când s-a mișcat ceva (la timp real: o dată pe minut, mai puțin trafic)
        // un pas = cel puțin un minut de festival: rezervările plecărilor trecute devin no_show (garanția se pierde). booked și wallets le schimbă doar funcțiile din transport-book.sql
        const ns = await db.rpc('expire_no_shows', { p_now: world.now })
        if (ns.error) console.error('expire_no_shows:', ns.error.message)
      } else if (fresh) await writeOut(st) // oprit: arătăm totuși 20:00 și cozile goale în panou și pe hartă
      await handleRuns()
    } catch (e: any) { console.error(e.message) }
    tick++
    await sleep(Math.max(0, 1000 - (Date.now() - started)))
  }
}
main().catch(e => { console.error(e.message); process.exit(1) })
