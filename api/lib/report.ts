import { db, simNow } from './db'
import type { ReportRequest, ReportResponse, ReportKind } from '../../shared/types'

const KINDS: ReportKind[] = ['long_queue', 'out_of_stock', 'dirty', 'no_water', 'other']

/**
 * Scrie raportarea și o grupează în alertă (contract, secțiunea 5): cel puțin 5 în 10 minute de festival = alertă,
 * cel mult o alertă deschisă pe loc + tip, iar fiecare raportare nouă crește `count`.
 * Totul se face atomic în funcția SQL `add_report` (shared/schema.sql), ca cererile simultane să nu dubleze alertele.
 */
export async function addReport(r: ReportRequest): Promise<ReportResponse> {
  if (!r.place_id || !KINDS.includes(r.kind)) throw new Error('place_id sau kind invalid')
  // Un om contează o singură dată pe loc + problemă în 10 minute: cine apasă de 10 ori (sau e beat) nu face singur o alertă.
  if (r.user_id) {
    const since = new Date(new Date(await simNow()).getTime() - 10 * 60_000).toISOString()
    const { data: dup } = await db.from('reports').select('id').eq('user_id', r.user_id).eq('place_id', r.place_id).eq('kind', r.kind).gte('created_at', since).limit(1)
    if (dup?.length) return { ok: true, duplicate: true }
  }
  const { data, error } = await db.rpc('add_report', {
    p_user: r.user_id ?? null, p_place: r.place_id, p_kind: r.kind, p_text: r.text ?? null, p_now: await simNow(),
  })
  if (error) throw new Error(error.message)
  return data ? { ok: true, alert_id: data as string } : { ok: true }
}
