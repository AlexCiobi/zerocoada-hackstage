import { db, json, bad } from '../../../lib/db'
import type { GoRequest } from '../../../../shared/types'

/** Omul a apăsat „Pornește”: rezervarea intră în calculul cozii la sosire pentru ceilalți. */
export async function POST(req: Request) {
  let b: GoRequest
  try { b = await req.json() } catch { return bad('JSON invalid') }
  if (!b.user_id || !b.place_id || !b.eta) return bad('lipsesc user_id, place_id sau eta')
  // O singură rezervare activă pe om: o șterge pe cea veche.
  await db.from('reservations').delete().eq('user_id', b.user_id)
  const { error } = await db.from('reservations').insert({ user_id: b.user_id, place_id: b.place_id, eta: b.eta })
  if (error) return bad(error.message, 500)
  return json({ ok: true })
}
