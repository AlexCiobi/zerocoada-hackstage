// POST /api/meetup (CONTRACT §11): unde vă vedeți tu și prietenii. Aplicația scrie apoi rândul în meetups.
import { suggestMeetup } from '../../../lib/prieteni'
import { json, bad } from '../../../lib/db'
import type { MeetupRequest } from '../../../../shared/types'

export async function POST(req: Request) {
  let b: MeetupRequest
  try { b = await req.json() } catch { return bad('JSON invalid') }
  if (!b.user_id || !b.position) return bad('lipsesc user_id sau position')
  try {
    const s = await suggestMeetup(b.user_id, b.position, b.friend_ids, b.place_type)
    return s ? json(s) : bad('niciun loc potrivit', 404)
  } catch (e) {
    console.error('meetup', e)
    return bad((e as Error).message, 500)
  }
}
