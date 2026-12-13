import { db, json, bad } from '../../../lib/db'
import type { SensorRequest, SensorResponse } from '../../../../shared/types'

/**
 * Camera de la coadă trimite câți oameni vede în zona cozii.
 * Calculăm timpul de așteptare cu aceeași formulă ca simulatorul și scriem în `queues` cu source = 'camera'.
 */
export async function POST(req: Request) {
  let b: SensorRequest
  try { b = await req.json() } catch { return bad('JSON invalid') }
  const people = Math.max(0, Math.min(500, Math.round(Number(b.people))))
  if (!b.place_id || !Number.isFinite(people)) return bad('lipsesc place_id sau people')

  const [{ data: place }, { data: prev }] = await Promise.all([
    db.from('places').select('servers,service_sec').eq('id', b.place_id).maybeSingle(),
    db.from('queues').select('people').eq('place_id', b.place_id).maybeSingle(),
  ])
  if (!place) return bad('loc necunoscut', 404)

  const wait = Math.round(((people * place.service_sec) / Math.max(1, place.servers) / 60) * 10) / 10
  const delta = people - (prev?.people ?? people)
  const trend = delta > 1 ? 'up' : delta < -1 ? 'down' : 'flat'
  // Estimare simplă peste 15 minute: tendința de acum continuă, limitată.
  const wait15 = Math.max(0, Math.round((wait + (trend === 'up' ? wait * 0.3 : trend === 'down' ? -wait * 0.3 : 0)) * 10) / 10)

  // camera_at = ora reală a citirii (CONTRACT §14): după 90 s citirea expiră și o înlocuiește simulatorul
  const at = new Date().toISOString()
  const row = { place_id: b.place_id, people, wait_min: wait, wait_min_15: wait15, trend, source: 'camera', people_lo: Number.isFinite(b.lo) ? Math.round(b.lo!) : null, people_hi: Number.isFinite(b.hi) ? Math.round(b.hi!) : null, updated_at: at }
  const upsert = async () => {
    const x = await db.from('queues').upsert({ ...row, camera_at: at })
    // baza fără migrarea cozi-camera.sql (fără coloana camera_at): scriem ca înainte
    return x.error && /camera_at/.test(x.error.message) ? db.from('queues').upsert(row) : x
  }
  const [q, r] = await Promise.all([upsert(), db.from('sensor_readings').insert({ place_id: b.place_id, people, source: 'camera' })])
  if (q.error || r.error) return bad((q.error ?? r.error)!.message, 500)
  return json({ ok: true, wait_min: wait } satisfies SensorResponse)
}
