// Prioritatea surselor pentru `queues` (stabilită cu Alexandru și Andrei):
// o citire de cameră mai nouă de 30 s bate simulatorul; după 30 s fără cameră, simulatorul preia din nou locul.
import type { Queue } from '../../shared/types'

export const CAMERA_FRESH_MS = 30_000

type Current = Pick<Queue, 'place_id' | 'source' | 'updated_at' | 'camera_at'>

/** Rândurile simulatorului fără locurile cu citire proaspătă de cameră; restul primesc source = 'sim' (și fără intervalul camerei). */
export function simRows(rows: Queue[], current: Current[], nowMs: number): Queue[] {
  const camera = new Set(current.filter(c => c.source === 'camera' && nowMs - Date.parse(c.camera_at ?? c.updated_at) <= CAMERA_FRESH_MS).map(c => c.place_id))
  return rows.filter(r => !camera.has(r.place_id)).map(r => ({ ...r, source: 'sim', people_lo: null, people_hi: null }))
}
