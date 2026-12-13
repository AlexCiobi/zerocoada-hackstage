// Regula comună pentru cozi (CONTRACT §14): ce cifră folosim pentru fiecare loc și de unde vine.
// Funcții pure, fără bază de date: le folosesc db.ts (loadStare) și engine.ts, le probează eval/cozi.test.mts.
//
// 1. Citirea de cameră contează CAMERA_TTL_SEC (30 s, regula stabilită în echipă), după ora reală a citirii (camera_at, scris de /api/sensor).
//    Același prag: sim/src/sources.ts (CAMERA_FRESH_MS, simulatorul nu scrie peste) și trigger-ul din shared/migrations/cozi-camera.sql.
// 2. După ce expiră, o înlocuiește simulatorul: rândul lui din `queues` sau, dacă rândul încă ține cifra camerei, `live.json`.
// 3. Simulatorul contează doar dacă a scris de curând, după ora REALĂ (updated_at), nu după ceasul festivalului:
//    un simulator oprit sau căzut îngheață și ceasul, și cifrele, deci ele par mereu „la aceeași oră”.
// 4. Fără cameră proaspătă și fără simulator proaspăt nu avem estimare: queue_src = 'none', coada nu intră în total.
import type { LiveCounts, Optiune, Place, Queue, QueueSrc } from '../../shared/types'

/** O citire de cameră contează atât, în timp real. */
export const CAMERA_TTL_SEC = 30
/** Cât poate fi de veche (timp real) ultima scriere a simulatorului: la viteza 1 scrie o dată pe minut. */
export const simTtlSec = (speed: number) => Math.max(120, Math.ceil((2.5 * 60) / Math.max(1, speed || 60)))

/** Locurile care au coadă (contract §3). Restul (scene, medical, gară) nu au rând în `queues`. */
export const QUEUE_TYPES = ['bar', 'food', 'wc', 'water', 'topup', 'gate']

const ms = (iso?: string | null) => { const t = iso ? Date.parse(iso) : NaN; return Number.isFinite(t) ? t : null }

/** Ora reală a ultimei scrieri a simulatorului: cel mai nou rând `sim` din queues sau live.json. */
export function lastSimWrite(rows: Queue[], live: LiveCounts | null): number | null {
  let best: number | null = ms(live?.updated_at)
  for (const r of rows) if ((r.source ?? 'sim') === 'sim') { const t = ms(r.updated_at); if (t != null && (best == null || t > best)) best = t }
  return best
}

/** Simulatorul a scris de curând (timp real)? La viteza 1 scrie o dată pe minut, deci pragul crește cu viteza mică. */
export function simIsFresh(lastWriteMs: number | null, nowMs: number, speed: number): boolean {
  return lastWriteMs != null && nowMs - lastWriteMs <= simTtlSec(speed) * 1000
}

/** live.json e bun de folosit: scris de curând (timp real) și de la aceeași oră a festivalului (nu dinaintea unui reset). */
export function liveIsFresh(live: LiveCounts | null, nowMs: number, speed: number, simTime?: string): boolean {
  if (!live || !simIsFresh(ms(live.updated_at), nowMs, speed)) return false
  const a = ms(live.sim_time), b = ms(simTime)
  return a == null || b == null || Math.abs(a - b) <= 15 * 60_000
}

/** Citirea de cameră e încă bună? Fără camera_at (baza fără migrare) folosim updated_at. */
export function cameraIsFresh(q: Queue, nowMs: number): boolean {
  if (q.source !== 'camera') return false
  const t = ms(q.camera_at ?? q.updated_at)
  return t != null && nowMs - t <= CAMERA_TTL_SEC * 1000
}

export type QueueView = { queues: Queue[]; src: Record<string, QueueSrc>; simFresh: boolean }

/**
 * Aplică regula pe rândurile din `queues`. Întoarce doar rândurile de încredere (engine le folosește ca atare)
 * și sursa pentru fiecare loc cu coadă.
 */
export function applyQueueRule(rows: Queue[], places: Pick<Place, 'id' | 'type'>[], o: { nowMs: number; speed: number; live: LiveCounts | null; simTime?: string }): QueueView {
  const simFresh = simIsFresh(lastSimWrite(rows, o.live), o.nowMs, o.speed)
  const live = liveIsFresh(o.live, o.nowMs, o.speed, o.simTime) ? o.live : null
  const scale = live?.scale || 1
  const out: Queue[] = []
  const src: Record<string, QueueSrc> = {}
  const byId = new Map(rows.map((r) => [r.place_id, r]))
  for (const p of places) {
    if (!QUEUE_TYPES.includes(p.type)) continue
    const r = byId.get(p.id)
    if (r && cameraIsFresh(r, o.nowMs)) { out.push(r); src[p.id] = 'camera'; continue }
    if (!simFresh) { src[p.id] = 'none'; continue }
    if (!r) { src[p.id] = 'sim'; continue } // simulator viu și fără rând = coadă 0 (contract §3)
    if ((r.source ?? 'sim') === 'sim') { out.push(r); src[p.id] = 'sim'; continue }
    // camera a expirat, dar rândul încă ține cifra ei (simulatorul n-a mai scris de atunci): luăm cifra simulatorului din live.json
    const lp = live?.places.find((x) => x.place_id === p.id)
    if (lp) {
      out.push({ ...r, people: Math.round(lp.queue / scale), wait_min: lp.wait_min, wait_min_15: lp.wait_min, trend: 'flat', source: 'sim', people_lo: null, people_hi: null })
      src[p.id] = 'sim'
    } else src[p.id] = 'none'
  }
  return { queues: out, src, simFresh }
}

const r1 = (x: number) => Math.round(x * 10) / 10

/** Pune sursa cozii pe fiecare variantă. Coadă necunoscută: 0 în queue_min, totalul = drum + preparare, după cele cunoscute. */
export function annotate(opts: Optiune[], src: Record<string, QueueSrc>): Optiune[] {
  const out = opts.map((o) => {
    const s = src[o.place_id]
    if (!s) return o // loc fără coadă (scenă, medical, gară)
    if (s === 'none') { const { camera, ...rest } = o; return { ...rest, queue_min: 0, total_min: r1(o.walk_min + o.prep_min), queue_src: s } }
    return { ...o, queue_src: s }
  })
  return out.map((o, i) => ({ o, i })).sort((a, b) => Number(a.o.queue_src === 'none') - Number(b.o.queue_src === 'none') || a.i - b.i).map((x) => x.o)
}
