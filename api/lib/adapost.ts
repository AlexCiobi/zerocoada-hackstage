// Ploaie: împarte oamenii proporțional între locurile acoperite, ca să nu fugă toți în același loc.
// Ponderea unui loc = loc liber (capacitate - coadă - câți am trimis deja acolo) / drum. Fiecare om primește
// un loc tras din ponderi, stabil pe user_id (dacă întreabă iar, primește același loc), și îl rezervăm,
// ca următorii să fie trimiși în altă parte.
import { db, addMin } from './db'
import { fastest, walkMin } from './engine'
import type { Optiune, Place, Stare, LngLat } from '../../shared/types'

/** Câți oameni încap la adăpost, pe tip de loc acoperit (estimare pentru demo). Toaletele și medicalul nu sunt adăpost. */
const CAP: Partial<Record<Place['type'], number>> = { bar: 250, food: 200, topup: 60, station: 400 }
const MAX_WALK = 8 // minute: peste asta te uzi oricum

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 10_000) / 10_000 }

export type Adapost = { option: Optiune; free: number; sent: number; others: { name: string; walk_min: number; free: number }[] }

export async function adapost(userId: string, position: LngLat, now: string, s: Stare): Promise<Adapost | null> {
  // Dacă omul a primit deja un adăpost în ultimele 20 min, îl păstrăm.
  const { data: mine } = await db.from('reservations').select('place_id,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(1)
  // Câți am trimis în ultimele 10 min reale (ora simulării aleargă de 60 de ori mai repede, deci nu folosim eta).
  const { data: recent } = await db.from('reservations').select('place_id').gte('created_at', new Date(Date.now() - 10 * 60_000).toISOString())
  const sentTo = (id: string) => (recent ?? []).filter((r) => r.place_id === id).length
  const cands = s.places.filter((p) => p.covered && p.open && CAP[p.type]).map((p) => {
    const q = s.queues.find((x) => x.place_id === p.id)
    const free = Math.max(0, CAP[p.type]! - (q?.people ?? 0) - sentTo(p.id))
    const walk = walkMin(position, p)
    return { p, free, walk, w: walk <= MAX_WALK ? free / (walk + 2) : 0 }
  }).filter((c) => c.w > 0).sort((a, b) => b.w - a.w)
  if (!cands.length) return null

  const prev = mine?.[0] && Date.now() - new Date(mine[0].created_at).getTime() < 20 * 60_000 ? cands.find((c) => c.p.id === mine[0].place_id) : undefined
  let pick = prev
  if (!pick) {
    const total = cands.reduce((a, c) => a + c.w, 0)
    let r = hash(userId + now.slice(0, 13)) * total
    pick = cands.find((c) => (r -= c.w) <= 0) ?? cands[0]
    await db.from('reservations').insert({ user_id: userId, place_id: pick.p.id, eta: addMin(now, pick.walk) })
  }
  const option = fastest({ position, now, place_id: pick.p.id }, s)[0]
  if (!option) return null
  option.label = `Adăpost acoperit, mai sunt ~${pick.free} locuri`
  return { option, free: pick.free, sent: sentTo(pick.p.id) + (prev ? 0 : 1), others: cands.filter((c) => c !== pick).slice(0, 3).map((c) => ({ name: c.p.name, walk_min: Math.round(c.walk), free: c.free })) }
}
