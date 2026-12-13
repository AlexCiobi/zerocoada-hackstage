// npm run fake: varianta falsă. La fiecare secundă cozi la întâmplare și ceasul avansează 1 minut.
import { db, must } from './db'
import { QUEUE_TYPES, minuteToIso } from './time'

async function main() {
  const places = await must(db.from('places').select('id,type,servers,service_sec'), 'places')
  const ids = places.filter((p: any) => QUEUE_TYPES.includes(p.type))
  let t = 0
  const last = new Map<string, number>()
  setInterval(async () => {
    const now = new Date().toISOString()
    const rows = ids.map((p: any) => {
      const prev = last.get(p.id) ?? Math.random() * 20
      const people = Math.max(0, Math.round(prev + (Math.random() - 0.5) * 8))
      last.set(p.id, people)
      const wait = p.servers ? (people * p.service_sec) / p.servers / 60 : 0
      const d = people - prev
      return { place_id: p.id, people, wait_min: +wait.toFixed(1), wait_min_15: +Math.max(0, wait + d).toFixed(1), trend: d > 2 ? 'up' : d < -2 ? 'down' : 'flat', updated_at: now }
    })
    const avg = rows.reduce((a, r) => a + r.wait_min, 0) / rows.length
    const r1 = await db.from('queues').upsert(rows)
    const r2 = await db.from('sim_state').update({ sim_time: minuteToIso(t), avg_wait_min: +avg.toFixed(1), redirected: t * 3, leaving_30: 0 }).eq('id', 1)
    if (r1.error || r2.error) console.error(r1.error?.message ?? r2.error?.message)
    t = (t + 1) % 660
  }, 1000)
  console.log(`fake pornit pe ${ids.length} locuri`)
}
main().catch(e => { console.error(e.message); process.exit(1) })
