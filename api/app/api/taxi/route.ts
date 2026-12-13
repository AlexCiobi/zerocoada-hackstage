// GET /api/taxi?dest=constanta&lng=..&lat=.. (CONTRACT §12): Bolt și Uber acum, din cererea simulată.
import { taxiQuotes } from '../../../lib/taxi'
import { getLive } from '../../../lib/live'
import { json, simNow, simSpeed } from '../../../lib/db'
import { liveIsFresh } from '../../../lib/cozi'

export async function GET(req: Request) {
  const u = new URL(req.url)
  const lng = Number(u.searchParams.get('lng')), lat = Number(u.searchParams.get('lat'))
  const pos = Number.isFinite(lng) && Number.isFinite(lat) && lng && lat ? { lng, lat } : undefined
  const [now, live] = await Promise.all([simNow(), getLive()])
  // simulator înghețat (CONTRACT §14): fără cererea lui, taxiQuotes dă prețul de bază
  return json(taxiQuotes(u.searchParams.get('dest') ?? 'constanta', liveIsFresh(live, Date.now(), simSpeed(), now) ? live : null, pos))
}
