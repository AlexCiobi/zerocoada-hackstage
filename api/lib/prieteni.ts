// Prieteni (CONTRACT §11): unde e fiecare, cât ai de mers până la el și unde vă vedeți.
// Pozițiile vin din friend_positions (oameni reali din aplicație + prietenii simulați sim-* scriși de sim/).
import { db, STAGE, strip } from './db'
import { walkMin } from './engine'
import type { Friend, LngLat, MeetupSuggestion, Place, PlaceType } from '../../shared/types'

export async function friendsOf(userId: string): Promise<Friend[]> {
  const { data: fs } = await db.from('friendships').select('friend_id').eq('user_id', userId)
  const ids = (fs ?? []).map((f) => f.friend_id as string)
  if (!ids.length) return []
  const { data } = await db.from('friend_positions').select('*').in('user_id', ids)
  return ((data ?? []) as Friend[]).filter((f) => f.sharing)
}

let placesCache: { at: number; v: Place[] } | null = null
async function places(): Promise<Place[]> {
  if (placesCache && Date.now() - placesCache.at < 60_000) return placesCache.v
  const { data } = await db.from('places').select('*')
  placesCache = { at: Date.now(), v: (data ?? []) as Place[] }
  return placesCache.v
}

/** „e la scena mare”, „stă la coadă la Bar 2”, „merge spre Toaleta 4”... */
export async function whereText(f: Friend): Promise<string> {
  const ps = await places()
  const pn = (id: string | null) => (id ? STAGE[id] ?? ps.find((p) => p.id === id)?.name ?? id : '')
  switch (f.activity) {
    case 'stage': return `e la ${pn(f.place_id)}`
    case 'queue': return `stă la coadă la ${pn(f.place_id)}`
    case 'walk': return `merge spre ${pn(f.place_id)}`
    case 'gate': return 'stă la coadă la intrare'
    case 'food': return 'e la zona de mâncare'
    case 'bars': return 'e lângă baruri'
    case 'chill': return 'se plimbă prin festival'
    case 'out': return 'n-a ajuns încă'
    case 'left': return 'a plecat acasă'
  }
}


/** Întrebare despre prieteni? Răspuns exact, fără model. null = nu e despre prieteni. */
export async function friendsReply(q: string, userId: string, pos: LngLat): Promise<string | null> {
  const s = strip(q)
  const friends = await friendsOf(userId)
  const named = friends.filter((f) => new RegExp(`\\b${strip(f.name)}\\b`).test(s))
  const asks = /(prieten|gasc|amic|ai mei|unde (e|sunt|este)|baieti|fete)/.test(s)
  if (!named.length && !(asks && /(prieten|gasc|amic|ai mei|baieti|fete)/.test(s))) return null
  if (!friends.length) return 'Încă n-ai prieteni adăugați. Intră la Prieteni și adaugă-i cu codul lor.'
  const list = named.length ? named : friends
  const lines = await Promise.all(list.map(async (f) => {
    const far = f.lng != null && f.lat != null ? `, la ${Math.max(1, Math.round(walkMin(pos, { lng: f.lng, lat: f.lat })))} min de tine` : ''
    return `${f.name} ${await whereText(f)}${far}`
  }))
  return lines.join('. ') + '.'
}

// repere bune de întâlnire: se văd de departe și nu blochează o coadă
const MEET_TYPES: PlaceType[] = ['water', 'bar', 'topup', 'medical']

/** Locul unde ajungeți toți cel mai repede (cel mai mic drum maxim), cu penalizare pentru aglomerație. */
export async function suggestMeetup(userId: string, pos: LngLat, friendIds?: string[], placeType?: PlaceType): Promise<MeetupSuggestion | null> {
  let friends = (await friendsOf(userId)).filter((f) => f.lng != null && f.lat != null)
  if (friendIds?.length) friends = friends.filter((f) => friendIds.includes(f.user_id))
  const people = [{ user_id: userId, name: 'Tu', at: pos }, ...friends.map((f) => ({ user_id: f.user_id, name: f.name, at: { lng: f.lng!, lat: f.lat! } }))]
  const cands = (await places()).filter((p) => p.open && (placeType ? p.type === placeType : MEET_TYPES.includes(p.type)))
  if (!cands.length) return null
  const { data: cells } = await db.from('crowd').select('lng,lat,people').gt('people', 0)
  const crowdAt = (p: Place) => (cells ?? []).filter((c) => Math.abs(c.lng - p.lng) < 0.0005 && Math.abs(c.lat - p.lat) < 0.0004).reduce((a, c) => a + c.people, 0)
  let best: MeetupSuggestion | null = null, bestScore = Infinity
  for (const p of cands) {
    const walks = people.map((x) => ({ user_id: x.user_id, name: x.name, walk_min: Math.round(walkMin(x.at, p) * 10) / 10 }))
    const max = Math.max(...walks.map((w) => w.walk_min)), crowd = crowdAt(p)
    const score = max + crowd / 80 // 80 de oameni în jur = un minut în plus (te găsești greu în mulțime)
    if (score < bestScore) { bestScore = score; best = { place_id: p.id, name: p.name, lng: p.lng, lat: p.lat, max_walk_min: max, walks, crowd } }
  }
  return best
}
