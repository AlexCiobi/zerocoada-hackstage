// engine/: calculul celui mai rapid loc (contract, secțiunea 4). Fără dependențe, fără bază.
import type { Cerere, Stare, Optiune, LngLat, Coord, Place, MenuItem } from '../shared/types'
import paths from '../shared/data/paths.json'

const M_PER_MIN = 75
const LABEL: Record<string, string> = { wc: 'Toaletă', water: 'Apă gratuită', topup: 'Încărcare brățară', medical: 'Punct medical', gate: 'Poartă', station: 'Gară', stage: 'Scenă' }
const r1 = (x: number) => Math.round(x * 10) / 10

// ---------- graful aleilor (nod = aceleași coordonate, la ~0,1 m) ----------
type P = [number, number] // metri: x spre est, y spre nord
const lines = (paths as unknown as { features: { geometry: { coordinates: Coord[] } }[] }).features.map(f => f.geometry.coordinates)
const LAT0 = lines[0]?.[0]?.[1] ?? 44, KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KY = 111320
const toM = (c: LngLat): P => [c.lng * KX, c.lat * KY]
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])

const nodeOf = new Map<string, number>(), xy: P[] = [], ll: Coord[] = [], adj: [number, number][][] = [], segs: [number, number][] = []
function node(c: Coord) {
  const k = c[0].toFixed(6) + ',' + c[1].toFixed(6)
  let i = nodeOf.get(k)
  if (i === undefined) { i = xy.length; nodeOf.set(k, i); xy.push(toM({ lng: c[0], lat: c[1] })); ll.push(c); adj.push([]) }
  return i
}
for (const line of lines) for (let i = 1; i < line.length; i++) {
  const a = node(line[i - 1]), b = node(line[i])
  if (a === b) continue
  const d = dist(xy[a], xy[b])
  adj[a].push([b, d]); adj[b].push([a, d]); segs.push([a, b])
}

/** Cel mai apropiat punct de pe alei: segmentul (a,b), punctul q și distanța până la el. */
type Snap = { a: number; b: number; q: P; off: number }
const snapCache = new Map<string, Snap | null>()
function snap(c: LngLat): Snap | null {
  const key = c.lng + ',' + c.lat
  if (snapCache.has(key)) return snapCache.get(key)!
  const p = toM(c)
  let best: Snap | null = null
  for (const [a, b] of segs) {
    const A = xy[a], B = xy[b], dx = B[0] - A[0], dy = B[1] - A[1]
    const t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / (dx * dx + dy * dy)))
    const q: P = [A[0] + t * dx, A[1] + t * dy], off = dist(p, q)
    if (!best || off < best.off) best = { a, b, q, off }
  }
  if (snapCache.size > 5000) snapCache.clear() // pozițiile oamenilor se schimbă mereu
  snapCache.set(key, best)
  return best
}

/** Dijkstra de la punctul s (pe segmentul a-b): distanța și nodul anterior pentru fiecare nod. */
function dijkstra(s: Snap) {
  const d = new Float64Array(xy.length).fill(Infinity), prev = new Int32Array(xy.length).fill(-1)
  const heap: [number, number][] = []
  const push = (v: number, dv: number, from: number) => {
    if (dv >= d[v]) return
    d[v] = dv; prev[v] = from; heap.push([dv, v])
    for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p }
  }
  const pop = () => {
    const top = heap[0], last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1; let m = i
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m
      }
    }
    return top
  }
  push(s.a, dist(s.q, xy[s.a]), -1); push(s.b, dist(s.q, xy[s.b]), -1)
  while (heap.length) {
    const [dv, v] = pop()
    if (dv > d[v]) continue
    for (const [w, len] of adj[v]) push(w, dv + len, v)
  }
  return { d, prev }
}

type Leg = { m: number; route: Coord[] }
const straight = (from: LngLat, to: LngLat): Leg => ({ m: dist(toM(from), toM(to)) * 1.3, route: [[from.lng, from.lat], [to.lng, to.lat]] })

/** Drumul pe alei de la from (cu Dijkstra deja rulat) la to. */
function leg(from: LngLat, s: Snap | null, g: ReturnType<typeof dijkstra> | null, to: LngLat): Leg {
  const t = snap(to)
  if (!s || !g || !t) return straight(from, to)
  const toLL = (p: P): Coord => [p[0] / KX, p[1] / KY]
  const ends: Coord[] = [[from.lng, from.lat], toLL(s.q)]
  const tail: Coord[] = [toLL(t.q), [to.lng, to.lat]]
  // pe același segment: direct de-a lungul lui
  if ((s.a === t.a && s.b === t.b) || (s.a === t.b && s.b === t.a)) return { m: s.off + dist(s.q, t.q) + t.off, route: [...ends, ...tail] }
  const viaA = g.d[t.a] + dist(xy[t.a], t.q), viaB = g.d[t.b] + dist(xy[t.b], t.q)
  if (!isFinite(Math.min(viaA, viaB))) return straight(from, to)
  const mid: Coord[] = []
  for (let v = viaA <= viaB ? t.a : t.b; v !== -1; v = g.prev[v]) mid.push(ll[v])
  return { m: s.off + Math.min(viaA, viaB) + t.off, route: [...ends, ...mid.reverse(), ...tail] }
}

function walk(from: LngLat, to: LngLat): Leg {
  const s = snap(from)
  return leg(from, s, s && dijkstra(s), to)
}

export const walkMin = (from: LngLat, to: LngLat): number => r1(walk(from, to).m / M_PER_MIN)

// ---------- locul de întâlnire ----------
const MEET_TYPES = ['bar', 'food', 'water', 'topup', 'stage']
/** Locurile bune de întâlnire pentru un grup, cel mai corect primul: cel mai mic drum al celui mai depărtat, apoi drumul tuturor. */
export function meetSpot(people: LngLat[], places: Place[]): { place_id: string; max_min: number; sum_min: number }[] {
  if (!people.length) return []
  // un Dijkstra pe om, nu unul pe om și loc
  const from = people.map(p => { const s = snap(p); return { p, s, g: s && dijkstra(s) } })
  return places.filter(p => p.open && MEET_TYPES.includes(p.type)).map(pl => {
    const m = from.map(f => leg(f.p, f.s, f.g, pl).m / M_PER_MIN)
    return { place_id: pl.id, max_min: r1(Math.max(...m)), sum_min: r1(m.reduce((a, b) => a + b, 0)) }
  }).sort((a, b) => a.max_min - b.max_min || a.sum_min - b.sum_min)
}
export const route = (from: LngLat, to: LngLat): Coord[] => walk(from, to).route

// ---------- cererea ----------
/** Ce produse ia omul de la acest loc, sau null dacă locul nu se potrivește. */
function pick(c: Cerere, p: Place, menu: MenuItem[]): MenuItem[] | null {
  if (c.place_id) return p.id === c.place_id ? [] : null
  if (c.place_type) return p.type === c.place_type ? [] : null
  const items = menu.filter(m => m.place_id === p.id && m.in_stock && (!c.vegan || m.vegan)).sort((a, b) => a.price_lei - b.price_lei)
  if (c.products?.length) {
    const chosen = c.products.map(prod => items.find(m => m.product === prod))
    if (!chosen.every(Boolean)) return null
    const total = (chosen as MenuItem[]).reduce((t, m) => t + m.price_lei, 0)
    return c.max_price == null || total <= c.max_price ? (chosen as MenuItem[]) : null
  }
  if (c.category) {
    const m = items.find(m => m.category === c.category && (c.max_price == null || m.price_lei <= c.max_price))
    return m ? [m] : null
  }
  return null
}

export function fastest(c: Cerere, s: Stare): Optiune[] {
  const start = snap(c.position), g = start && dijkstra(start)
  const now = Date.parse(c.now)
  const out: (Optiune & { t: number })[] = []
  for (const p of s.places) {
    if (!p.open) continue
    const items = pick(c, p, s.menu_items)
    if (!items) continue
    const l = leg(c.position, start, g, p), walkM = l.m / M_PER_MIN
    // coada la sosire = oamenii rămași după cât merg + rezervările care ajung înaintea mea, plus creșterea dacă trendul e „up”
    const q = s.queues.find(x => x.place_id === p.id)
    const servers = Math.max(1, p.servers), secPerPerson = p.service_sec / servers
    const arrive = now + walkM * 60000
    const booked = s.reservations.filter(r => { if (r.place_id !== p.id) return false; const t = Date.parse(r.eta); return t >= now && t <= arrive }).length
    const people = Math.max(0, (q?.people ?? 0) - (walkM * 60) / secPerPerson) + booked
    let queueM = (people * secPerPerson) / 60
    if (q?.trend === 'up') queueM += Math.max(0, q.wait_min_15 - q.wait_min) * Math.min(1, walkM / 15)
    const prepM = Math.max(0, ...items.map(m => m.prep_sec)) / 60
    const total = walkM + queueM + prepM
    out.push({
      place_id: p.id, name: p.name,
      label: items.length ? items.map(m => m.name).join(' + ') : (LABEL[p.type] ?? p.name),
      menu_item_ids: items.map(m => m.id),
      walk_min: r1(walkM), queue_min: r1(queueM), prep_min: r1(prepM), total_min: r1(total),
      price_lei: items.length ? items.reduce((t, m) => t + m.price_lei, 0) : null,
      route: l.route, t: total,
      ...(q?.source === 'camera' && q.people_lo != null && q.people_hi != null ? { camera: { lo: q.people_lo, hi: q.people_hi } } : {}),
    })
  }
  return out.sort((a, b) => a.t - b.t).slice(0, c.place_id ? 1 : 3).map(({ t, ...o }) => o)
}
