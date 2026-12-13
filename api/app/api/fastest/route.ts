import { fastest } from '../../../lib/engine'
import { loadStare, simNow, json, bad } from '../../../lib/db'
import type { Cerere, FastestRequest, FastestResponse } from '../../../../shared/types'

export async function POST(req: Request) {
  let b: FastestRequest
  try { b = await req.json() } catch { return bad('JSON invalid') }
  if (!b.position) return bad('lipsește position')
  const keys = (['products', 'category', 'place_type', 'place_id'] as const).filter((k) => b[k] != null)
  if (keys.length !== 1) return bad('trimite exact unul dintre products, category, place_type, place_id')
  try {
    const now = await simNow()
    const { user_id, ...rest } = b
    const cerere: Cerere = { ...rest, now }
    return json({ options: fastest(cerere, await loadStare(now)) } satisfies FastestResponse)
  } catch (e) {
    console.error('fastest', e)
    return bad((e as Error).message, 500)
  }
}
