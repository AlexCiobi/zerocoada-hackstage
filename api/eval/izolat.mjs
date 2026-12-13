// Proba cap-coadă, DOAR pe o bază izolată (Postgres local + PostgREST + proxy, vezi eval/IZOLAT.md). Scrie în bază.
// Rulare: ZC_API=http://localhost:3011 ZC_REST=http://127.0.0.1:54321 ZC_KEY=<jwt service_role local> ZC_PSQL="psql -h ... -p 54329 -U postgres -d zc" ZC_STORAGE=<folder storage> node eval/izolat.mjs
// API-ul pornit cu modelul oprit: LLM_URL=http://127.0.0.1:9 ANTHROPIC_API_KEY= (Qwen și Claude indisponibile).
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const API = process.env.ZC_API, REST = process.env.ZC_REST, KEY = process.env.ZC_KEY, PSQL = process.env.ZC_PSQL, STORE = process.env.ZC_STORAGE
if (!API || !REST || !KEY || !PSQL || !STORE) { console.error('lipsesc ZC_API, ZC_REST, ZC_KEY, ZC_PSQL, ZC_STORAGE'); process.exit(2) }
if (!/127\.0\.0\.1|localhost/.test(REST) || !/127\.0\.0\.1|localhost|-h \//.test(PSQL)) { console.error('refuz: proba merge doar pe o bază locală'); process.exit(2) }

const POS = { lng: 28.618784, lat: 43.957719 }
const NOW_SIM = '2027-07-10T22:00:00+03:00'
let fails = 0
const ok = (cond, name, extra = '') => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}${extra ? ' · ' + extra : ''}`); if (!cond) fails++ }
const sql = (q) => execSync(`${PSQL} -tAq -v ON_ERROR_STOP=1`, { input: q }).toString().trim()
const post = async (p, body) => { const r = await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return r.json() }
const rest = async (p, body, extra = {}) => {
  const r = await fetch(REST + p, { method: 'POST', headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...extra }, body: JSON.stringify(body) })
  const t = await r.text(); return t ? JSON.parse(t) : null
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const CACHE_MS = 6500 // getLive 5 s, loadStare 2 s, simNow 1 s
const writeLive = (updatedAt) => {
  const places = JSON.parse(sql(`select coalesce(json_agg(json_build_object('place_id', place_id, 'queue', people * 20, 'wait_min', wait_min)), '[]') from queues`))
  const live = { sim_time: new Date(NOW_SIM).toISOString(), scale: 20, total: 60000, not_arrived: 0, at_gates: 0, inside: 40000, left: 0, walking: 0, in_queues: 1000, leaving_30: 500,
    stages: [{ stage_id: 'stage-main', people: 12345, artist: 'Test' }], areas: { food: 1, bars: 1, chill: 1 }, places, updated_at: updatedAt }
  fs.mkdirSync(path.join(STORE, 'config'), { recursive: true })
  fs.writeFileSync(path.join(STORE, 'config', 'live.json'), JSON.stringify(live))
}
const simWrite = (place, people) => rest('/rest/v1/queues', [{ place_id: place, people, wait_min: people * 0.5, wait_min_15: people * 0.5, trend: 'flat', source: 'sim', people_lo: null, people_hi: null, updated_at: new Date().toISOString() }], { prefer: 'resolution=merge-duplicates' })

// ---------- 0. simulator viu, ora 22:00 ----------
sql(`update sim_state set sim_time = '${NOW_SIM}', speed = 60, running = true;
     update queues set source = 'sim', camera_at = null, people_lo = null, people_hi = null, updated_at = now();`)
writeLive(new Date().toISOString())
await wait(CACHE_MS)

// ---------- 1. Cola -> Continuă în chat -> și al doilea? -> Du-mă (model oprit) ----------
const a = await post('/api/chat', { messages: [{ role: 'user', content: 'Cola' }], user_id: 'proba-izolat', position: POS, fast: true })
const places1 = (a.cards ?? []).filter((c) => c.type === 'place')
ok(places1.length >= 2, 'Cola pe Acum dă cel puțin 2 locuri', places1.map((c) => c.option.place_id).join(', '))
const seed = [{ role: 'user', content: 'Cola' }, { role: 'assistant', content: a.reply, cards: a.cards }]
const b = await post('/api/chat', { messages: [...seed, { role: 'user', content: 'și al doilea?' }], user_id: 'proba-izolat', position: POS })
const o2 = b.cards?.[0]?.option
ok(o2?.place_id === places1[1]?.option.place_id, '„și al doilea?” = a doua opțiune din fișa inițială', `${o2?.place_id} · ${b.source}/${b.basis} · ${b.reply}`)
ok(Array.isArray(o2?.route) && o2.route.length > 1 && o2.label === places1[1]?.option.label, 'fișa are traseu pentru „Du-mă acolo” și păstrează produsul', `${o2?.route?.length} puncte, ${o2?.label}`)
const c = await post('/api/chat', { messages: [...seed, { role: 'assistant', content: b.reply, cards: b.cards }, { role: 'user', content: 'ba nu, primul' }], user_id: 'proba-izolat', position: POS })
ok(c.cards?.[0]?.option.place_id === places1[0].option.place_id, '„primul” după „al doilea” = tot lista inițială', c.cards?.[0]?.option.place_id)
const d = await post('/api/chat', { messages: [...seed, { role: 'user', content: 'varianta 4' }], user_id: 'proba-izolat', position: POS })
ok(!d.cards?.length && /doar/.test(d.reply), 'o variantă care nu există primește răspuns clar', d.reply)
const e = await post('/api/chat', { messages: [...seed, { role: 'user', content: 'vreau 2 beri' }], user_id: 'proba-izolat', position: POS })
ok(e.cards?.[0]?.option.place_id !== places1[1].option.place_id || /bere/i.test(e.cards?.[0]?.option.label ?? ''), '„vreau 2 beri” nu e luat drept „al doilea”', `${e.source} ${e.cards?.[0]?.option.label ?? ''}`)
const f = await post('/api/chat', { messages: [{ role: 'user', content: 'fa-mi un plan cu bere si artisti dupa miezul noptii' }], user_id: 'proba-izolat', position: POS })
ok(f.source === 'salvat' && f.basis === 'rezerva', 'fără model, răspunsul salvat e marcat „rezervă”', `${f.source}/${f.basis}`)

// ---------- 2. Citire de cameră proaspătă, apoi veche ----------
const P = places1[0].option.place_id
await post('/api/sensor', { place_id: P, people: 40, lo: 35, hi: 45, source: 'camera' })
await simWrite(P, 1) // simulatorul scrie peste: trigger-ul păstrează camera (mai nouă de 30 s)
let row = JSON.parse(sql(`select row_to_json(q) from queues q where place_id = '${P}'`))
ok(row.source === 'camera' && row.people === 40, 'cameră proaspătă: scrierea simulatorului e ignorată', `${row.source} ${row.people}`)
await wait(CACHE_MS)
let opt = (await post('/api/fastest', { place_id: P, position: POS, user_id: 'proba-izolat' })).options?.[0]
ok(opt?.queue_src === 'camera' && opt?.camera?.lo === 35, 'cameră proaspătă: API trimite sursa camera', `${opt?.queue_src} ${JSON.stringify(opt?.camera)}`)

sql(`update queues set camera_at = now() - interval '5 minutes' where place_id = '${P}'`) // citirea are acum 5 minute
writeLive(new Date().toISOString())
await wait(CACHE_MS)
opt = (await post('/api/fastest', { place_id: P, position: POS, user_id: 'proba-izolat' })).options?.[0]
ok(opt?.queue_src === 'sim' && !opt?.camera, 'cameră veche, simulatorul n-a scris încă: API ia cifra simulatorului din live.json', `${opt?.queue_src} ${opt?.queue_min} min`)
await simWrite(P, 3)
row = JSON.parse(sql(`select row_to_json(q) from queues q where place_id = '${P}'`))
ok(row.source === 'sim' && row.people === 3 && row.people_lo == null, 'cameră veche: următoarea scriere a simulatorului preia rândul', `${row.source} ${row.people} lo=${row.people_lo}`)

// ---------- 3. Simulator înghețat: ceasul și cifrele stau împreună ----------
sql(`update queues set updated_at = now() - interval '10 minutes'`)
writeLive(new Date(Date.now() - 10 * 60_000).toISOString()) // sim_time = sim_state.sim_time, deci compararea veche n-ar fi prins nimic
await wait(CACHE_MS)
const fr = (await post('/api/fastest', { products: ['cola'], position: POS, user_id: 'proba-izolat' })).options ?? []
ok(fr.length > 0 && fr.every((o) => o.queue_src === 'none' && o.queue_min === 0 && Math.abs(o.total_min - (o.walk_min + o.prep_min)) < 0.11), 'simulator înghețat: coada lipsă (none), totalul fără coadă', fr.map((o) => `${o.place_id}:${o.queue_src}`).join(' '))
const cr = await post('/api/chat', { messages: [{ role: 'user', content: 'cata lume e la scena mare' }], user_id: 'proba-izolat', position: POS })
ok(!/12\.345|12345/.test(cr.reply), 'simulator înghețat: chatul nu mai spune cifrele vechi de lume', cr.reply)
const tx = await (await fetch(`${API}/api/taxi?dest=constanta`)).json()
ok(tx.quotes?.length > 0, 'simulator înghețat: taxi tot răspunde (preț de bază)', `${tx.quotes?.[0]?.price_lei ?? JSON.stringify(tx).slice(0, 80)}`)

// ---------- 4. Schimbarea rezervării într-o singură operație ----------
const U = 'proba-schimbare'
sql(`delete from transport_bookings where user_id = '${U}'; delete from wallets where user_id = '${U}';`)
const ids = sql(`select id from transport where departs_at > '${NOW_SIM}'::timestamptz + interval '70 minutes' and capacity >= 20 order by departs_at, id limit 3`).split('\n')
ok(ids.length === 3, 'găsesc 3 plecări pentru probă', ids.join(', '))
const [T1, T2, T3] = ids
sql(`update transport set booked = 0, expected_load = 0 where id in ('${T1}','${T2}','${T3}'); update transport set expected_load = capacity where id = '${T2}';`)
const bk = await rest('/rest/v1/rpc/book_transport', { p_user: U, p_transport: T1 })
ok(bk?.ok, 'rezervare inițială', JSON.stringify(bk))
const full = await rest('/rest/v1/rpc/change_booking', { p_user: U, p_booking: bk.booking_id, p_transport: T2 })
const st1 = sql(`select status from transport_bookings where id = '${bk.booking_id}'`), b1 = sql(`select booked from transport where id = '${T1}'`)
ok(full?.ok === false && full.reason === 'full' && st1 === 'active' && b1 === '1', 'destinație plină: locul inițial rămâne', `${full?.reason} · ${st1} · booked=${b1}`)
const ch = await rest('/rest/v1/rpc/change_booking', { p_user: U, p_booking: bk.booking_id, p_transport: T3 })
const s = sql(`select string_agg(transport_id || ':' || status, ' ' order by created_at) from transport_bookings where user_id = '${U}'`)
const w = sql(`select balance || '/' || held from wallets where user_id = '${U}'`)
const bb = sql(`select string_agg(id || '=' || booked, ' ' order by id) from transport where id in ('${T1}','${T3}')`)
ok(ch?.ok && s === `${T1}:cancelled ${T3}:active` && w === '95/5', 'schimbare reușită: veche anulată, nouă activă, garanția rămâne blocată', `${s} · sold ${w} · ${bb}`)
const again = await rest('/rest/v1/rpc/change_booking', { p_user: U, p_booking: ch.booking_id, p_transport: T1 })
ok(again?.ok === false && again.reason === 'no_changes', 'a doua schimbare e refuzată', again?.reason)
sql(`delete from transport_bookings where user_id = '${U}'; delete from wallets where user_id = '${U}'; update transport set booked = 0, expected_load = 0 where id in ('${T1}','${T2}','${T3}');`)

console.log(fails ? `\n${fails} probe au picat` : '\ntoate probele au trecut')
process.exit(fails ? 1 : 0)
