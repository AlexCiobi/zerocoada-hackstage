// Probe fără bază: regula cozilor (CONTRACT §14) și referințele din chat. Rulare din api/: node --experimental-strip-types eval/cozi.test.mts
import { applyQueueRule, annotate, liveIsFresh } from '../lib/cozi.ts'
import { refOf, resolveRef } from '../lib/refs.ts'

let fails = 0
const ok = (c: boolean, name: string, extra = '') => { console.log(`${c ? 'OK  ' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`); if (!c) fails++ }
const NOW = Date.parse('2026-12-13T08:00:00Z')
const ago = (s: number) => new Date(NOW - s * 1000).toISOString()
const SIM = '2027-07-10T22:00:00+03:00'
const places = [{ id: 'bar-1', type: 'bar' }, { id: 'bar-2', type: 'bar' }, { id: 'stage-main', type: 'stage' }] as any
const q = (id: string, o: any) => ({ place_id: id, people: 10, wait_min: 5, wait_min_15: 5, trend: 'flat', updated_at: ago(5), source: 'sim', ...o })
const live = (updatedAgoS: number) => ({ sim_time: new Date(SIM).toISOString(), scale: 20, places: [{ place_id: 'bar-1', queue: 60, wait_min: 2 }, { place_id: 'bar-2', queue: 200, wait_min: 9 }], updated_at: ago(updatedAgoS) }) as any

// cameră proaspătă
let v = applyQueueRule([q('bar-1', { source: 'camera', camera_at: ago(20), people: 40, people_lo: 35, people_hi: 45 }), q('bar-2', {})], places, { nowMs: NOW, speed: 60, live: live(5), simTime: SIM })
ok(v.src['bar-1'] === 'camera' && v.queues.find((x) => x.place_id === 'bar-1')?.people === 40, 'cameră de 20 s: rămâne camera')
ok(!('stage-main' in v.src), 'scena nu are coadă')

// cameră veche, simulator viu: cifra simulatorului din live.json, fără intervalul camerei
v = applyQueueRule([q('bar-1', { source: 'camera', camera_at: ago(300), people: 40, people_lo: 35, people_hi: 45 }), q('bar-2', {})], places, { nowMs: NOW, speed: 60, live: live(5), simTime: SIM })
const b1 = v.queues.find((x) => x.place_id === 'bar-1')
ok(v.src['bar-1'] === 'sim' && b1?.people === 3 && b1?.source === 'sim' && b1?.people_lo == null, 'cameră de 5 min: o înlocuiește simulatorul', JSON.stringify(b1))

// cameră veche, simulator viu dar fără live.json: nu inventăm
v = applyQueueRule([q('bar-1', { source: 'camera', camera_at: ago(300) }), q('bar-2', {})], places, { nowMs: NOW, speed: 60, live: null, simTime: SIM })
ok(v.src['bar-1'] === 'none' && v.src['bar-2'] === 'sim', 'cameră veche fără cifra simulatorului: none')

// cameră veche din baza fără migrare (fără camera_at): contează updated_at
v = applyQueueRule([q('bar-1', { source: 'camera', updated_at: ago(600) }), q('bar-2', { updated_at: ago(5) })], places, { nowMs: NOW, speed: 60, live: live(5), simTime: SIM })
ok(v.src['bar-1'] === 'sim', 'fără camera_at: updated_at vechi = cameră expirată')

// simulator înghețat: ceasul și cifrele stau împreună (live.sim_time = sim_time), dar ultima scriere reală e de acum 10 min
v = applyQueueRule([q('bar-1', { updated_at: ago(600) }), q('bar-2', { updated_at: ago(600) })], places, { nowMs: NOW, speed: 60, live: live(600), simTime: SIM })
ok(!v.simFresh && v.src['bar-1'] === 'none' && v.src['bar-2'] === 'none' && v.queues.length === 0, 'simulator înghețat: nicio coadă de încredere')
ok(!liveIsFresh(live(600), NOW, 60, SIM), 'simulator înghețat: live.json ignorat deși sim_time se potrivește')
ok(liveIsFresh(live(130), NOW, 1, SIM) && !liveIsFresh(live(130), NOW, 60, SIM), 'la viteza 1 (o scriere pe minut) 130 s e încă proaspăt, la 60 nu')
// camera merge și când simulatorul e înghețat
v = applyQueueRule([q('bar-1', { source: 'camera', camera_at: ago(20), updated_at: ago(20) }), q('bar-2', { updated_at: ago(600) })], places, { nowMs: NOW, speed: 60, live: live(600), simTime: SIM })
ok(v.src['bar-1'] === 'camera' && v.src['bar-2'] === 'none', 'simulator înghețat, cameră proaspătă: camera rămâne')

// ce trimite API-ul când lipsește estimarea
const opt = (id: string, walk: number, queue: number) => ({ place_id: id, name: id, label: id, menu_item_ids: [], walk_min: walk, queue_min: queue, prep_min: 1, total_min: walk + queue + 1, price_lei: 10, route: [] })
const an = annotate([opt('bar-2', 2, 0), opt('bar-1', 5, 4)], { 'bar-1': 'sim', 'bar-2': 'none' })
ok(an[0].place_id === 'bar-1' && an[1].queue_src === 'none' && an[1].queue_min === 0 && an[1].total_min === 3, 'estimare lipsă: queue_src none, total fără coadă, după cele cunoscute')

// referințe
ok(refOf('și al doilea?') === 1 && refOf('primul') === 0 && refOf('du-ma acolo') === 'there' && refOf('varianta 3') === 2, 'refOf: al doilea, primul, acolo, varianta 3')
ok(refOf('vreau 2 beri') === null && refOf('unde e o toaleta') === null, 'refOf: „vreau 2 beri” nu e referință')
const card = (id: string) => ({ type: 'place', option: opt(id, 1, 1) }) as any
const hist = [{ role: 'user', content: 'Cola' }, { role: 'assistant', content: 'x', cards: [card('food-1'), card('bar-10'), card('bar-6')] }, { role: 'user', content: 'si al doilea?' }] as any
ok((resolveRef('si al doilea?', hist) as any)?.option.place_id === 'bar-10', 'resolveRef: a doua din fișa inițială')
const hist2 = [...hist, { role: 'assistant', content: 'y', cards: [card('bar-10')] }, { role: 'user', content: 'primul' }] as any
ok((resolveRef('primul', hist2) as any)?.option.place_id === 'food-1', 'resolveRef: „primul” după un răspuns de un loc = lista inițială')
ok((resolveRef('acolo', hist2) as any)?.option.place_id === 'bar-10', 'resolveRef: „acolo” = ultimul loc arătat')
ok(resolveRef('al doilea', [{ role: 'user', content: 'al doilea' }] as any) === null, 'resolveRef: fără fișe = null')

console.log(fails ? `\n${fails} probe au picat` : '\ntoate probele au trecut')
process.exit(fails ? 1 : 0)
