// Decorul 3D: fiecare loc e construit din bucăți simple (fill-extrusion cu bază și înălțime).
// Coordonate locale în metri; fața fiecărui loc e spre -x (o rotim spre cea mai apropiată alee).
import type { Feature, Polygon, Point } from 'geojson'
import type { Place } from '../../shared/types'
import { THEME } from './theme'

export const COL = { canopy: THEME.canopy, surface2: THEME.building, line: THEME.building2, steel: THEME.steel, accent: THEME.building2, hot: THEME.bad, text: THEME.buildingLight, closed: THEME.closed, tree: THEME.tree, tree2: THEME.tree, bg: THEME.bg }
type Part = { x: number; y: number; w: number; d: number; base: number; h: number; c: string | 'q'; round?: boolean }
const b = (x: number, y: number, w: number, d: number, base: number, h: number, c: Part['c']): Part => ({ x, y, w, d, base, h, c })
const o = (x: number, y: number, r: number, base: number, h: number, c: Part['c']): Part => ({ x, y, w: r * 2, d: r * 2, base, h, c, round: true })
// copertină plată și subțire (treptele arătau „low poly”)
const roof = (x: number, y: number, w: number, d: number, base: number, rise: number, c: Part['c'], _along: 'x' | 'y' = 'y') =>
  [b(x, y, w, d, base + rise * 0.5, base + rise * 0.5 + 0.35, c)]

const MAIN_STAGE: Part[] = [
  b(0, 0, 28, 60, 0, 2.4, COL.surface2),                                   // podeaua
  b(13, 0, 3, 60, 0, 22, COL.surface2),                                    // peretele din spate
  b(1, 0, 28, 64, 20, 21.2, COL.steel), b(3, 0, 20, 56, 21.2, 23, COL.steel), // acoperișul
  ...[-13, 13].flatMap(x => [-31, 31].map(y => b(x, y, 1.6, 1.6, 0, 20, COL.steel))), // turnurile de schelă
  b(-5, 37, 1.2, 12, 6, 17, COL.accent), b(-5, -37, 1.2, 12, 6, 17, COL.accent), // ecranele mari
  b(-13, 25, 1.8, 2.4, 9, 18, COL.bg), b(-13, -25, 1.8, 2.4, 9, 18, COL.bg),   // boxele suspendate
  b(26, 18, 10, 9, 0, 3, COL.surface2), b(26, -18, 10, 9, 0, 3, COL.surface2), b(26, 0, 8, 6, 0, 3, COL.surface2), // backstage
  b(-17, 0, 0.6, 54, 0, 1.2, COL.steel),                                    // gardul din față
  b(-13.5, 0, 0.8, 62, 19.2, 20, COL.accent),                               // schela de lumini din față
  b(-58, 0, 7, 9, 0, 4, COL.surface2), b(-58, 0, 8, 10, 4, 4.5, COL.steel),  // turnul de sunet
]
const SMALL_STAGE: Part[] = [
  b(0, 0, 16, 30, 0, 1.6, COL.surface2),
  ...roof(1, 0, 20, 34, 8, 3, COL.steel, 'x'),                              // cort
  ...[-9, 9].flatMap(x => [-16, 16].map(y => b(x, y, 0.8, 0.8, 0, 8, COL.steel))),
  b(7, 0, 1, 14, 2, 7.5, COL.accent),                                      // un singur ecran
  b(15, 0, 6, 10, 0, 3, COL.surface2),
  b(-12, 0, 0.5, 26, 0, 1.1, COL.steel),
]

function parts(p: Place): Part[] {
  switch (p.type) {
    case 'stage': return p.id === 'stage-main' ? MAIN_STAGE : SMALL_STAGE
    case 'bar': return [
      b(3.5, 0, 6, 18, 0, 2.8, COL.surface2),                               // containerul
      b(-1.2, 0, 2, 18, 0, 1.15, 'q'),                                      // tejgheaua
      ...roof(0.5, 0, 13, 22, 3.4, 1.2, COL.canopy, 'x'),                   // cortul, neutru
      b(-5.9, 0, 0.6, 22, 3.9, 4.6, 'q'),                                    // banda din față: culoarea cozii
      ...[-5.8, 6.8].flatMap(x => [-10.6, 10.6].map(y => b(x, y, 0.35, 0.35, 0, 3.4, COL.steel))),
      o(-7, -6, 0.6, 0, 1.1, COL.steel), o(-7.5, 0, 0.6, 0, 1.1, COL.steel), o(-7, 6, 0.6, 0, 1.1, COL.steel), // mese înalte
    ]
    case 'food': return [
      b(1.2, 0, 5, 11, 0.5, 3.2, COL.surface2), b(1.2, 0, 5.2, 11.2, 3.2, 3.5, COL.canopy), // food truck
      b(1.2, 6.9, 4.4, 2.6, 0.5, 2.6, COL.surface2),                        // cabina
      b(-2.2, 0, 1.6, 10, 2.5, 2.75, 'q'), b(-1.15, 0, 0.5, 10, 0.5, 1.3, 'q'), // copertina și tejgheaua: culoarea cozii
      b(-7, -3, 1.8, 4, 0, 0.75, COL.steel), b(-7, 3, 1.8, 4, 0, 0.75, COL.steel), // mese
    ]
    case 'wc': return [
      ...[0, 1, 2, 3, 4, 5].flatMap(i => [b(0, -6.5 + i * 2.6, 2.2, 2.2, 0, 2.4, COL.surface2), b(-1.15, -6.5 + i * 2.6, 0.2, 1.4, 0.2, 2.1, 'q'), b(0, -6.5 + i * 2.6, 2.4, 2.4, 2.4, 2.6, COL.canopy)]),
      b(-3.2, 0, 0.8, 3, 0, 0.9, COL.steel),                                // chiuvete
    ]
    case 'water': return [o(0, 0, 2.2, 0, 0.9, 'q'), o(0, 0, 0.9, 0.9, 1.3, COL.surface2), o(0, 0, 0.25, 1.3, 2.4, COL.steel)]
    case 'topup': return [b(0, 0, 4, 5, 0, 2.6, 'q'), b(0, 0, 6, 7, 2.6, 2.9, COL.surface2), b(-2.1, 0, 0.2, 2.4, 1, 2, COL.accent)]
    case 'gate': return [
      b(0, 9.5, 2, 2, 0, 7.5, COL.surface2), b(0, -9.5, 2, 2, 0, 7.5, COL.surface2),
      b(0, 0, 1.4, 21, 5.8, 7.5, 'q'),                                      // banner
      ...[-5, -1.7, 1.7, 5].map(y => b(-0.4, y, 0.4, 1.6, 0, 1.1, COL.steel)), // turnicheți
    ]
    case 'medical': return [
      b(0, 0, 12, 12, 0, 3.4, COL.text), ...roof(0, 0, 13, 13, 3.4, 1.4, COL.text, 'x'),
      b(0, 0, 4.4, 1.4, 4.8, 4.9, COL.hot), b(0, 0, 1.4, 4.4, 4.8, 4.9, COL.hot),
      b(-10, 0, 3, 6, 0, 2.4, COL.text),                                    // ambulanța
    ]
    case 'station': return [
      b(0, 5, 40, 12, 0, 7, COL.surface2), ...roof(0, 5, 42, 14, 7, 2.4, COL.steel, 'y'),
      b(0, -6, 58, 4, 0, 0.9, COL.steel), b(0, -6, 40, 4.4, 4, 4.3, COL.steel),
      ...[-18, -6, 6, 18].map(x => b(x, -6, 0.4, 0.4, 0.9, 4, COL.steel)),
    ]
  }
}

// shortcut: decorul e mărit față de realitate ca să se vadă de pe telefon
const S = 1.6, H = 1.35
export const metersToLngLat = (lat: number) => ({ kx: 1 / (111320 * Math.cos((lat * Math.PI) / 180)), ky: 1 / 111320 })

function ring(p: Place, q: Part, angle: number): number[][] {
  const { kx, ky } = metersToLngLat(p.lat), [c, s] = [Math.cos(angle), Math.sin(angle)]
  const at = (x: number, y: number) => { const [X, Y] = [x * c - y * s, x * s + y * c]; return [p.lng + X * S * kx, p.lat + Y * S * ky] }
  if (q.round) return Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 2; return at(q.x + Math.cos(a) * q.w / 2, q.y + Math.sin(a) * q.d / 2) })
  // colțuri rotunjite: volumele arată finisate, nu cutii
  const r = Math.min(q.w, q.d) < 0.8 ? 0 : Math.min(1.2, Math.min(q.w, q.d) * 0.2)
  const [x0, x1, y0, y1] = [q.x - q.w / 2 + r, q.x + q.w / 2 - r, q.y - q.d / 2 + r, q.y + q.d / 2 - r]
  if (!r) return [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)]
  const pts: number[][] = []
  for (const [cx, cy, a0] of [[x1, y0, -Math.PI / 2], [x1, y1, 0], [x0, y1, Math.PI / 2], [x0, y0, Math.PI]] as const)
    for (let i = 0; i <= 4; i++) { const a = a0 + (i / 4) * (Math.PI / 2); pts.push(at(cx + Math.cos(a) * r, cy + Math.sin(a) * r)) }
  return [...pts, pts[0]]
}

// fața spre cea mai apropiată alee; scenele mereu spre vest (spre porți)
export function facing(p: Place, pathPts: number[][]): number {
  if (p.type === 'stage') return 0
  const { kx, ky } = metersToLngLat(p.lat)
  // punctele aleii la sub 3 m (ex. aleea care trece prin Poarta A) dau o direcție la întâmplare
  let best = pathPts[0], bd = Infinity
  for (const q of pathPts) { const d = ((q[0] - p.lng) / kx) ** 2 + ((q[1] - p.lat) / ky) ** 2; if (d < bd && d > 9) { bd = d; best = q } }
  if (!best) return 0
  return Math.atan2(-(best[1] - p.lat) / ky, -(best[0] - p.lng) / kx)
}

export function sceneFeatures(places: Place[], queueColor: (p: Place) => string, angles: Map<string, number>): Feature<Polygon>[] {
  return places.flatMap(p => parts(p).map(q => ({
    type: 'Feature' as const,
    properties: { id: p.id, base: q.base * H, h: q.h * H, color: !p.open && q.c !== COL.steel ? COL.closed : q.c === 'q' ? queueColor(p) : q.c },
    geometry: { type: 'Polygon' as const, coordinates: [ring(p, q, angles.get(p.id) ?? 0)] },
  })))
}

// zona publicului: evantai în fața scenei
export function crowdZones(places: Place[]): Feature<Polygon>[] {
  return places.filter(p => p.type === 'stage').map(p => {
    const big = p.id === 'stage-main', r = big ? 62 : 34, x0 = big ? -16 : -10
    const pts = Array.from({ length: 25 }, (_, i) => { const a = Math.PI / 2 + (i / 24) * Math.PI; return [x0 + Math.cos(a) * r, Math.sin(a) * r * (big ? 0.95 : 0.9)] })
    const { kx, ky } = metersToLngLat(p.lat)
    const ringPts = [[x0, -r * 0.95], ...pts, [x0, r * 0.95]].map(([x, y]) => [p.lng + x * S * kx, p.lat + y * S * ky])
    return { type: 'Feature' as const, properties: { id: p.id, big }, geometry: { type: 'Polygon' as const, coordinates: [[...ringPts, ringPts[0]]] } }
  })
}

type XY = [number, number]
// un obiect de decor pus de three.js (models.ts): poziție, rotație (rad), mărime și culoare opționale
/** walk: omul merge pe linia aleii (lng/lat), pornind de la s0 metri, cu v m/s (semnul = sensul), la off metri lateral de mijloc */
export type Walk = { line: number[][]; s0: number; v: number; off: number }
// bob: faza săriturii (publicul dansează când scena e plină)
export type Spot = { lng: number; lat: number; a?: number; s?: number; sz?: number; color?: string; kind?: string; id?: string; walk?: Walk; bob?: number }
const rng = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
// cadru local în metri în jurul unui punct (x spre est, y spre nord)
const frame = (o: { lng: number; lat: number }) => {
  const { kx, ky } = metersToLngLat(o.lat)
  return { ll: (x: number, y: number) => [o.lng + x * kx, o.lat + y * ky], xy: (lng: number, lat: number): XY => [(lng - o.lng) / kx, (lat - o.lat) / ky] }
}
const inRing = (x: number, y: number, r: number[][]) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c } return c }
const box = (F: ReturnType<typeof frame>, x: number, y: number, w: number, d: number, a: number, base: number, h: number, color: string): Feature<Polygon> => {
  const [c, s] = [Math.cos(a), Math.sin(a)], pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [-w / 2, -d / 2]]
  return { type: 'Feature', properties: { base, h, color }, geometry: { type: 'Polygon', coordinates: [pts.map(([u, v]) => F.ll(x + u * c - v * s, y + u * s + v * c))] } }
}
const anchor = (places: Place[]) => places.find(p => p.id === 'gate-a') ?? places[0]

// ce ocupă ceva pe sol: dreptunghi rotit, în metri, în cadrul Porții A (x spre est, y spre nord)
export type Box = { x: number; y: number; c: number; s: number; hw: number; hd: number }
// distanța de la punct la marginea dreptunghiului (negativă înăuntru)
const segDist = (x: number, y: number, a: number[], b: number[]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)
}
export const boxDist = (B: Box, x: number, y: number) => {
  const dx = x - B.x, dy = y - B.y, u = Math.abs(dx * B.c + dy * B.s) - B.hw, v = Math.abs(-dx * B.s + dy * B.c) - B.hd
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0)
}
const clear = (bs: Box[], x: number, y: number, m: number) => bs.every(B => boxDist(B, x, y) > m)
// clădirile: fiecare bucată a fiecărui loc, rotită ca pe hartă
export function footprint(places: Place[], angles: Map<string, number>): Box[] {
  const F = frame(anchor(places))
  return places.flatMap(p => {
    const [px, py] = F.xy(p.lng, p.lat), a = angles.get(p.id) ?? 0, [c, s] = [Math.cos(a), Math.sin(a)]
    return parts(p).map(q => ({ x: px + (q.x * c - q.y * s) * S, y: py + (q.x * s + q.y * c) * S, c, s, hw: q.w * S / 2, hd: q.d * S / 2 }))
  })
}

// conturul festivalului: învelitoarea locurilor și aleilor, umflată neregulat și rotunjită (porțile stau pe gard)
export function siteRing(places: Place[], pathPts: number[][]): number[][] {
  const F = frame(anchor(places))
  const pts = [...places.filter(p => p.type !== 'station').map(p => F.xy(p.lng, p.lat)), ...pathPts.map(q => F.xy(q[0], q[1]))].filter(([x]) => x > -12)
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: XY[]) => { const h: XY[] = []; for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p) } h.pop(); return h }
  const hull = [...half(pts), ...half([...pts].reverse())]
  const cx = hull.reduce((s, p) => s + p[0], 0) / hull.length, cy = hull.reduce((s, p) => s + p[1], 0) / hull.length
  const r = rng(5), dense: XY[] = []
  hull.forEach((a, i) => { const b = hull[(i + 1) % hull.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 22); for (let k = 0; k < n; k++) dense.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]) })
  let ring: XY[] = dense.map(([x, y]) => { const d = x < 30 ? 7 : 30 + r() * 26, L = Math.hypot(x - cx, y - cy) || 1; return [x + (x - cx) / L * d, y + (y - cy) / L * d] })
  for (let it = 0; it < 3; it++) ring = ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]] as XY[] })
  return [...ring, ring[0]].map(([x, y]) => F.ll(x, y))
}

// porțile: pe gard, exact unde trece aleea prin el, cu trecerea de-a lungul aleii (fața -x spre afară)
export function gatePoses(places: Place[], lines: number[][][], ring: number[][]): Map<string, { lng: number; lat: number; a: number }> {
  const F = frame(anchor(places)), R = ring.map(q => F.xy(q[0], q[1])), out = new Map<string, { lng: number; lat: number; a: number }>()
  const cx = R.reduce((s, p) => s + p[0], 0) / R.length, cy = R.reduce((s, p) => s + p[1], 0) / R.length
  const segs = lines.flatMap(l => l.slice(1).map((q, i) => [F.xy(l[i][0], l[i][1]), F.xy(q[0], q[1])]))
  for (const g of places.filter(p => p.type === 'gate')) {
    const [gx, gy] = F.xy(g.lng, g.lat)
    // aleea care trece prin poartă: dintre segmentele la sub 4 m de ea, cel mai îndreptat spre afară (nu aleea de pe lângă gard)
    const on = Math.hypot(gx - cx, gy - cy) || 1, ox = (gx - cx) / on, oy = (gy - cy) / on
    let dir: XY = [ox, oy], best = 0.35 // altfel: drept spre afară
    for (const [a, b] of segs) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5 || segDist(gx, gy, a, b) > 4) continue
      const d: XY = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], k = Math.abs(d[0] * ox + d[1] * oy)
      if (k > best) { best = k; dir = d }
    }
    if (dir[0] * (gx - cx) + dir[1] * (gy - cy) < 0) dir = [-dir[0], -dir[1]]
    // unde taie raza poartă → afară gardul (cea mai apropiată tăietură, în ambele sensuri)
    let t = NaN
    for (let i = 1; i < R.length; i++) {
      const [p, q] = [R[i - 1], R[i]], ex = q[0] - p[0], ey = q[1] - p[1], den = dir[0] * ey - dir[1] * ex
      if (Math.abs(den) < 1e-9) continue
      const s = ((p[0] - gx) * ey - (p[1] - gy) * ex) / den, u = ((p[0] - gx) * dir[1] - (p[1] - gy) * dir[0]) / den
      if (u >= 0 && u <= 1 && !(Math.abs(s) >= Math.abs(t))) t = s
    }
    const [x, y] = Number.isNaN(t) || Math.abs(t) > 60 ? [gx, gy] : [gx + dir[0] * t, gy + dir[1] * t]
    const [lng, lat] = F.ll(x, y)
    out.set(g.id, { lng, lat, a: Math.atan2(-dir[1], -dir[0]) })
  }
  return out
}

// gardul: pereți subțiri pe contur, cu goluri la porți
export function fence(ring: number[][], gates: { lng: number; lat: number }[] = []): Feature<Polygon>[] {
  const F = frame({ lng: ring[0][0], lat: ring[0][1] }), G = gates.map(g => F.xy(g.lng, g.lat))
  return ring.slice(1).flatMap((q, i) => {
    const [a, b] = [F.xy(ring[i][0], ring[i][1]), F.xy(q[0], q[1])]
    if (G.some(g => segDist(g[0], g[1], a, b) < 9.5 * S)) return [] // lățimea porții
    return [box(F, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.3, 0.5, Math.atan2(b[1] - a[1], b[0] - a[0]), 0, 2.2, THEME.steel)]
  })
}

// copaci: pâlcuri în festival, departe de locuri și alei, și o centură deasă chiar după gard
export function trees(places: Place[], pathPts: number[][], ring: number[][], zones: Feature<Polygon>[], solid: Box[]): Spot[] {
  const rnd = rng(11), F = frame(anchor(places)), R = ring.map(q => F.xy(q[0], q[1]))
  // scenele țin copacii mai departe: au ecrane și boxe în lateral
  const P = places.map(p => ({ q: F.xy(p.lng, p.lat), r: p.id === 'stage-main' ? 85 : p.type === 'stage' ? 45 : 20 })), A = pathPts.map(q => F.xy(q[0], q[1])), Z = zones.map(z => z.geometry.coordinates[0].map(q => F.xy(q[0], q[1])))
  const far = (x: number, y: number, pts: XY[], m: number) => pts.every(q => (q[0] - x) ** 2 + (q[1] - y) ** 2 > m * m)
  const xs = R.map(q => q[0]), ys = R.map(q => q[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, spots: XY[] = []
  const groves = Array.from({ length: 22 }, () => [x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)])
  for (let i = 0; i < 4000 && spots.length < 330; i++) {
    const g = groves[i % groves.length], x = g[0] + (rnd() - 0.5) * 40, y = g[1] + (rnd() - 0.5) * 30
    if (inRing(x, y, R) && P.every(p => Math.hypot(p.q[0] - x, p.q[1] - y) > p.r) && clear(solid, x, y, 4) && far(x, y, A, 10) && !Z.some(z => inRing(x, y, z))) spots.push([x, y])
  }
  R.forEach(([x, y], i) => { if (i % 2 || x < 15) return; const L = Math.hypot(x - cx, y - cy); for (let k = 0; k < 2; k++) { const d = 6 + rnd() * 30, tx = x + (x - cx) / L * d + (rnd() - 0.5) * 8, ty = y + (y - cy) / L * d + (rnd() - 0.5) * 8; if (clear(solid, tx, ty, 4) && far(tx, ty, A, 8)) spots.push([tx, ty]) } })
  // doar brazi, 4-13 m (mai mulți mici, câțiva înalți), lățimea după înălțime ca să nu iasă bețe sau turtiți
  return spots.map(([x, y]) => { const [lng, lat] = F.ll(x, y), h = 4 + rnd() ** 1.6 * 9, sz = h / 6.4; return { lng, lat, a: rnd() * Math.PI * 2, s: sz ** 0.7 * (0.85 + rnd() * 0.3), sz, kind: 'pine' } })
}

// reperul festivalului: roata mare, în planul est-vest ca s-o vezi din unghiul de pornire
export const WHEEL_AT: XY = [467.5, -26.4] // metri față de Poarta A (festivalul de 1,1 ori mai mare decât la început, 13 dec)
// în afara gardului: parcarea lângă gară, ca festivalul să aibă scară
export function outskirts(places: Place[], ring: number[][]): Spot[] {
  const rnd = rng(23), F = frame(anchor(places)), out: Spot[] = []
  const st = places.find(p => p.id === 'station'), cars = THEME.cars
  if (st) { const [sx, sy] = F.xy(st.lng, st.lat)
    for (let row = 0; row < 8; row++) for (let k = 0; k < 44; k++) {
      if (rnd() < 0.3) continue
      const x = sx + 70 + k * 2.7, y = sy - 70 - row * 7.5 + (row % 2) * 1.2
      const [lng, lat] = F.ll(x, y); out.push({ lng, lat, a: Math.PI / 2 + (rnd() < 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.06, color: cars[(rnd() * cars.length) | 0], kind: 'car' })
    } }
  return out
}

// stâlpi de lumină pe marginile promenadelor (în locul bulinelor din mijlocul drumului)
export function lamps(places: Place[], mains: number[][][], solid: Box[] = []): { spots: Spot[]; lights: Feature<Point>[] } {
  const F = frame(anchor(places)), spots: Spot[] = [], lights: Feature<Point>[] = []
  let side = 1
  for (const line of mains) {
    const pts = line.map(q => F.xy(q[0], q[1])); let acc = 12
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue
      for (acc += L; acc >= 26; acc -= 26) {
        const t = 1 - (acc - 26) / L, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L
        const [px, py] = [x + nx * 8 * side, y + ny * 8 * side], [lng, lat] = F.ll(px, py)
        if (!clear(solid, px, py, 1.5)) { side = -side; continue }
        spots.push({ lng, lat, a: Math.atan2(-ny * side, -nx * side), kind: 'lamp' }) // brațul spre alee
        side = -side
        // lumina cade pe alee, sub capul lămpii
        lights.push({ type: 'Feature', properties: { color: '#FFC83D' }, geometry: { type: 'Point', coordinates: F.ll(px - nx * 1.6 * -side, py - ny * 1.6 * -side) } })
      }
    }
  }
  return { spots, lights }
}


// ce face festivalul viu între standuri: un teren de fotbal cu nocturnă, terenuri de baschet în grupuri de 3-4 (mai multe meciuri deodată),
// volei pe nisip, peluze de chill, turnul LED, cortul de merch. Se așază singure în cele mai mari goluri; tot terenul (nu doar centrul)
// stă departe de alei, locuri, public și gard, deci nu acoperă niciun drum.
type ActKind = 'soccer' | 'basket' | 'volley' | 'chill' | 'tower' | 'merch'
const BL = 28, BW = 15, BG = 2.5 // un teren de baschet: 28 x 15 m, 2,5 m între terenuri
const ACTS: { kind: ActKind; n?: number[] }[] = [
  { kind: 'soccer' }, { kind: 'basket', n: [4, 3] }, { kind: 'basket', n: [4, 3, 2] }, { kind: 'volley', n: [2, 1] }, { kind: 'chill' },
  { kind: 'basket', n: [3, 2] }, { kind: 'chill' }, { kind: 'tower' }, { kind: 'merch' }, { kind: 'volley', n: [2, 1] }, { kind: 'chill' },
]
// dimensiunea (lungime x lățime, metri) a fiecărui teren sau grup de terenuri
const size = (k: ActKind, n = 1): [number, number] => k === 'soccer' ? [64, 42] : k === 'basket' ? [BL, n * BW + (n - 1) * BG] : k === 'volley' ? [24, n * 15] : k === 'chill' ? [30, 30] : k === 'tower' ? [12, 12] : [18, 14]
const ACT = { court: '#3D5874', paint: '#6E5340', line: '#DADCD8', sand: '#9C8A62', grass: '#34503B', pitch: '#2F5A3A', white: '#E8EAE6', light: '#FFF4C8', pole: THEME.steel }
export function activities(places: Place[], lines: number[][][], ring: number[][], zones: Feature<Polygon>[], solid: Box[]): { boxes: Feature<Polygon>[]; people: Spot[]; solid: Box[] } {
  const F = frame(anchor(places)), R = ring.map(q => F.xy(q[0], q[1])), rnd = rng(41)
  // aleile cu un punct la fiecare 3 m (și pe legăturile lungi, care au doar două capete)
  const A: XY[] = []
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const a = F.xy(l[i - 1][0], l[i - 1][1]), b = F.xy(l[i][0], l[i][1]), n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3))
    for (let k = 0; k <= n; k++) A.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n])
  }
  const Z = zones.map(z => z.geometry.coordinates[0].map(q => F.xy(q[0], q[1])))
  const xs = R.map(q => q[0]), ys = R.map(q => q[1])
  // golul din jurul fiecărui punct al unei grile de 6 m: cât e până la cel mai apropiat loc, alee (cu 4 m de trotuar), public sau gard
  const cand: { x: number; y: number; free: number }[] = []
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 6) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 6) {
    if (!inRing(x, y, R) || Z.some(z => inRing(x, y, z))) continue
    // ieșim cum golul scade sub 7 m (majoritatea punctelor cad la primele alei): de ~10 ori mai repede la încărcare
    let free = Infinity
    for (const B of solid) { free = Math.min(free, boxDist(B, x, y) - 5); if (free <= 7) break } // 5 m de trecere și coadă lângă clădiri
    if (free > 7) for (const q of A) { free = Math.min(free, Math.hypot(q[0] - x, q[1] - y) - 4); if (free <= 7) break }
    if (free > 7) for (const q of R) { free = Math.min(free, Math.hypot(q[0] - x, q[1] - y) - 6); if (free <= 7) break }
    // tot terenul în afara publicului scenelor, nu doar centrul lui
    if (free > 7) for (const z of Z) for (let i = 1; i < z.length; i++) free = Math.min(free, segDist(x, y, z[i - 1], z[i]) - 4)
    if (free > 7) cand.push({ x, y, free })
  }
  const boxes: Feature<Polygon>[] = [], people: Spot[] = [], own: Box[] = [], taken: { x: number; y: number; r: number }[] = []
  const circle = (x: number, y: number, r: number, base: number, h: number, color: string): Feature<Polygon> =>
    ({ type: 'Feature', properties: { base, h, color }, geometry: { type: 'Polygon', coordinates: [Array.from({ length: 25 }, (_, i) => F.ll(x + Math.cos(i / 24 * Math.PI * 2) * r, y + Math.sin(i / 24 * Math.PI * 2) * r))] } })
  // cel mai bun loc pentru un dreptunghi L x W: cercul care îl cuprinde (jumătate din diagonală) încape în gol
  const fit = (L: number, W: number) => {
    const r = Math.hypot(L, W) / 2 + 2
    let best: (typeof cand)[number] | null = null, bf = r
    for (const c of cand) { const f = Math.min(c.free, ...taken.map(t => Math.hypot(t.x - c.x, t.y - c.y) - t.r - 5)); if (f >= bf) { bf = f; best = c } }
    return best && { ...best, r }
  }
  ACTS.forEach((act, n) => {
    let count = 1, spot: ReturnType<typeof fit> = null
    for (const k of act.n ?? [1]) { spot = fit(...size(act.kind, k)); if (spot) { count = k; break } }
    if (!spot) return
    const [L, W] = size(act.kind, count), { x, y } = spot
    taken.push(spot)
    // latura lungă de-a lungul celei mai apropiate alei
    let near = A[0] ?? [x + 1, y], nd = Infinity; for (const q of A) { const d = Math.hypot(q[0] - x, q[1] - y); if (d < nd) { nd = d; near = q } }
    const a = Math.atan2(near[1] - y, near[0] - x) + Math.PI / 2, [c, s] = [Math.cos(a), Math.sin(a)]
    own.push({ x, y, c, s, hw: L / 2 + 4, hd: W / 2 + 4 }) // cu marginea: tribune, stâlpi, lumea de pe margine
    const at = (u: number, v: number): XY => [x + u * c - v * s, y + u * s + v * c]
    const put = (u: number, v: number, w: number, d: number, base: number, h: number, color: string) => { const [px, py] = at(u, v); boxes.push(box(F, px, py, w, d, a, base, h, color)) }
    const who = (u: number, v: number, face: number, sc = 1, walk?: [number, number][]) => {
      const [px, py] = at(u, v), [lng, lat] = F.ll(px, py)
      const line = walk?.map(([wu, wv]) => F.ll(...at(wu, wv)))
      people.push({ id: 'act' + n + ':' + people.length, lng, lat, a: face + a, s: sc * (0.9 + rnd() * 0.2), color: THEME.crowdCalm, kind: 'person',
        walk: line ? { line, s0: rnd() * 30, v: (0.8 + rnd() * 1.6) * (rnd() < 0.5 ? -1 : 1), off: (rnd() - 0.5) * 2 } : undefined })
    }
    const fans = (len: number, half: number, k: number) => { for (let i = 0; i < k; i++) who((rnd() - 0.5) * len, (half + 1.5 + rnd() * 2) * (i % 2 ? 1 : -1), i % 2 ? -Math.PI / 2 : Math.PI / 2) }
    if (act.kind === 'soccer') {
      put(0, 0, L + 6, W + 6, 0, 0.05, ACT.grass); put(0, 0, L, W, 0.05, 0.08, ACT.pitch)
      put(0, W / 2, L, 0.3, 0.08, 0.1, ACT.line); put(0, -W / 2, L, 0.3, 0.08, 0.1, ACT.line); put(0, 0, 0.3, W, 0.08, 0.1, ACT.line)
      for (const e of [-1, 1]) {
        put(e * L / 2, 0, 0.3, W, 0.08, 0.1, ACT.line); put(e * (L / 2 - 6), 0, 0.3, 16, 0.08, 0.1, ACT.line)
        put(e * (L / 2 + 0.6), 0, 1.2, 6, 0, 2.2, ACT.white); put(e * (L / 2 + 1.1), 0, 0.4, 5.4, 0.1, 2, ACT.pole) // poarta
      }
      // nocturna: patru stâlpi înalți la colțuri, cu panouri de lumină
      for (const [eu, ev] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { put(eu * (L / 2 + 2.5), ev * (W / 2 + 2.5), 0.6, 0.6, 0, 18, ACT.pole); put(eu * (L / 2 + 2.2), ev * (W / 2 + 2.2), 2.6, 1.2, 17, 19, ACT.light) }
      for (const e of [-1, 1]) for (let i = 0; i < 7; i++) who(e * (4 + rnd() * (L / 2 - 8)), (rnd() - 0.5) * W * 0.8, e > 0 ? Math.PI : 0, 1, [[-L / 2 + 6, (rnd() - 0.5) * W * 0.7], [L / 2 - 6, (rnd() - 0.5) * W * 0.7]])
      fans(L, W / 2 + 3, 26)
    } else if (act.kind === 'basket') {
      for (let k = 0; k < count; k++) {
        const v0 = -W / 2 + BW / 2 + k * (BW + BG)
        put(0, v0, BL, BW, 0, 0.06, ACT.court)
        put(0, v0 + BW / 2, BL, 0.25, 0.06, 0.09, ACT.line); put(0, v0 - BW / 2, BL, 0.25, 0.06, 0.09, ACT.line); put(0, v0, 0.25, BW, 0.06, 0.09, ACT.line)
        for (const e of [-1, 1]) {
          put(e * (BL / 2 - 2.9), v0, 5.8, 4.9, 0.06, 0.08, ACT.paint); put(e * BL / 2, v0, 0.25, BW, 0.06, 0.09, ACT.line)
          put(e * (BL / 2 + 0.6), v0, 0.35, 0.35, 0, 3.6, ACT.pole); put(e * (BL / 2 - 0.3), v0, 0.15, 1.8, 2.9, 4, ACT.white)
        }
        for (let i = 0; i < 10; i++) who(0, v0, 0, 1, [[-BL / 2 + 2.5, v0 + (rnd() - 0.5) * BW * 0.7], [BL / 2 - 2.5, v0 + (rnd() - 0.5) * BW * 0.7]])
      }
      for (let i = 0; i < 6 * count; i++) who((BL / 2 + 1.5 + rnd() * 2) * (i % 2 ? 1 : -1), (rnd() - 0.5) * W, i % 2 ? Math.PI : 0) // lumea de pe margine
    } else if (act.kind === 'volley') {
      for (let k = 0; k < count; k++) {
        const v0 = -W / 2 + 7.5 + k * 15
        put(0, v0, 22, 13, 0, 0.07, ACT.sand)
        put(0, v0, 0.15, 10, 1.1, 2.5, ACT.white); put(0, v0 + 5.4, 0.3, 0.3, 0, 2.6, ACT.pole); put(0, v0 - 5.4, 0.3, 0.3, 0, 2.6, ACT.pole)
        for (const e of [-1, 1]) for (let i = 0; i < 3; i++) who(e * (3 + rnd() * 5), v0 + (i - 1) * 3.2, e > 0 ? Math.PI : 0, 1, [[e * 2.5, v0 + (i - 1) * 3.2 - 1.5], [e * 9, v0 + (i - 1) * 3.2 + 1.5]])
      }
      fans(L, W / 2, 5 * count)
    } else if (act.kind === 'chill') {
      boxes.push(circle(x, y, 14, 0, 0.05, ACT.grass))
      const bags = Object.values(THEME.kinds).map(k => k.roof)
      for (let i = 0; i < 12; i++) {
        const t = (i / 12) * Math.PI * 2 + rnd() * 0.3, d = 4 + rnd() * 8, u = Math.cos(t) * d, v = Math.sin(t) * d, [px, py] = at(u, v)
        boxes.push(circle(px, py, 0.9, 0.05, 0.65, bags[i % bags.length]))
        who(u * 0.92, v * 0.92, t + Math.PI, 0.75)
      }
      for (let i = 0; i < 8; i++) { const t = rnd() * Math.PI * 2, d = rnd() * 12; who(Math.cos(t) * d, Math.sin(t) * d, rnd() * 6.28) }
    } else if (act.kind === 'tower') {
      put(0, 0, 3.4, 3.4, 0, 15, ACT.pole); put(0, 0, 4, 4, 12, 15.5, ACT.white)
      for (const [u, v] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) put(u, v, 0.25, 0.25, 0, 6, ACT.pole)
      for (let i = 0; i < 10; i++) { const t = rnd() * Math.PI * 2, d = 4 + rnd() * 3; who(Math.cos(t) * d, Math.sin(t) * d, t + Math.PI) }
    } else {
      put(0, 0, 10, 7, 0, 3, THEME.building); put(0, 0, 11, 8, 3, 3.6, THEME.kinds.topup.roof); put(-4.2, 0, 1.2, 6, 0, 1.1, ACT.white)
      for (let i = 0; i < 7; i++) who(-6.5 - i * 1.0, (rnd() - 0.5) * 0.6, 0)
    }
  })
  return { boxes, people, solid: own }
}

// oamenii: mulțime deasă în fața scenelor, mai rară pe alei
export function people(places: Place[], pathPts: number[][]): Feature<Point>[] {
  const rnd = rng(31), out: Feature<Point>[] = []
  const dot = (lng: number, lat: number, lit: boolean): Feature<Point> => ({ type: 'Feature', properties: { lit }, geometry: { type: 'Point', coordinates: [lng, lat] } })
  for (const p of places.filter(q => q.type === 'stage')) {
    const big = p.id === 'stage-main', r = (big ? 62 : 34) * S, x0 = (big ? -16 : -10) * S, F = frame(p)
    for (let i = 0; i < (big ? 1600 : 600); i++) {
      const a = Math.PI / 2 + rnd() * Math.PI, rr = r * (0.12 + 0.86 * Math.pow(rnd(), 0.75))
      const [lng, lat] = F.ll(x0 + Math.cos(a) * rr, Math.sin(a) * rr * 0.93); out.push(dot(lng, lat, rnd() < 0.05))
    }
  }
  const F = frame(anchor(places))
  for (let i = 0; i < 500 && pathPts.length; i++) {
    const q = pathPts[(rnd() * pathPts.length) | 0], [x, y] = F.xy(q[0], q[1]); if (x < 0) continue
    const [lng, lat] = F.ll(x + (rnd() - 0.5) * 9, y + (rnd() - 0.5) * 9); out.push(dot(lng, lat, rnd() < 0.03))
  }
  return out
}

// mulțimea (siluete minimaliste: corp + cap), pusă unde stă lumea în realitate:
// - la coadă, în șir în fața tejghelei (din queues); - publicul în evantaiul din fața scenelor;
// - restul pe alei, lângă celula din tabela crowd. Culoarea: gri-lavandă → roz (--hot) unde e aglomerat.
// o siluetă = un om simulat (= SCALE oameni reali); mai des arăta gol
const PER_FIG = 1
type Cell = { cell_id?: string; lng: number; lat: number; people: number }
type QueueInfo = { people: number; wait_min: number }
const mix = (a: number[], b: number[], t: number) => '#' + a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, '0')).join('')
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const CALM = rgb(THEME.crowdCalm), HOT = rgb(THEME.crowdDense)
const FRONT: Partial<Record<Place['type'], number>> = { bar: -3, food: -4, wc: -2.4, water: -3, topup: -3, gate: -1.5 }

export function crowdFigures(cells: Cell[], places: Place[], queues: Map<string, QueueInfo>, angles: Map<string, number>, lines: number[][][]): Spot[] {
  const out: Spot[] = []
  if (!places.length) return out
  const { kx, ky } = metersToLngLat(places[0].lat)
  // a = încotro privește omul (spre tejghea / scenă), cu o abatere mică
  // id stabil (grup:index): același om rămâne același între actualizări, deci apare/dispare treptat, nu sare
  const figure = (id: string, lng: number, lat: number, color: string, s: number, a = 0, walk?: Walk, bob?: number) => out.push({ id, lng, lat, color, s, a: a + (((lng * 1e7) % 7) - 3.5) * 0.08, kind: 'person', walk, bob })
  const meters = (lng: number, lat: number, p: { lng: number; lat: number }) => Math.hypot((p.lng - lng) / kx, (p.lat - lat) / ky)
  // nimeni în clădiri: dreptunghiurile reale ale locurilor (o dată pe apel)
  const solid = footprint(places, angles), F = frame(anchor(places))
  const inStand = (lng: number, lat: number) => { const [x, y] = F.xy(lng, lat); return !clear(solid, x, y, 0.8) }
  const seeded = (key: string) => { let h = 7; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) | 0; return rng((Math.abs(h) % 2147483646) + 1) } // fiecare grup își păstrează oamenii pe loc

  // 1) cozile: un om pe siluetă, în șiruri (câte un șir pe casă, maximum 4), de la tejghea spre alee
  for (const p of places) {
    const q = queues.get(p.id), front = FRONT[p.type]
    if (!q || front == null || !p.open) continue
    const n = Math.min(32, Math.round(q.people || (q.wait_min * 60 * Math.max(1, p.servers)) / Math.max(1, p.service_sec)))
    const lanes = Math.max(1, Math.min(4, p.servers, Math.ceil(n / 4))), a = angles.get(p.id) ?? 0, [c, sn] = [Math.cos(a), Math.sin(a)]
    const color = mix(CALM, HOT, (q.wait_min - 5) / 10), rnd = seeded(p.id)
    for (let i = 0; i < n; i++) {
      const lane = i % lanes, row = Math.floor(i / lanes)
      const x = front - row * 1.25 - (rnd() - 0.5) * 0.3, y = (lane - (lanes - 1) / 2) * 2.2 + (rnd() - 0.5) * 0.4
      const X = (x * c - y * sn) * S, Y = (x * sn + y * c) * S
      figure(p.id + ':' + i, p.lng + X * kx, p.lat + Y * ky, color, 0.9 + rnd() * 0.2, a)
    }
  }

  // 2) publicul scenelor: oamenii din celulele apropiate, mai deși spre scenă
  const used = new Set<Cell>()
  for (const st of places.filter(p => p.type === 'stage')) {
    const big = st.id === 'stage-main', R = (big ? 62 : 34) * S, x0 = (big ? -16 : -10) * S
    const near = cells.filter(cl => meters(cl.lng, cl.lat, st) < R * 1.1)
    near.forEach(cl => used.add(cl))
    const people = near.reduce((t, cl) => t + cl.people, 0)
    // la scene: 2,5 siluete pe om simulat, ca vârful de noapte să se vadă plin; peste ~600 / 250 de oameni publicul sare
    const n = Math.min(big ? 4000 : 1800, Math.round(people * 2.2))
    const color = mix(CALM, HOT, people / (big ? 1200 : 450)), rnd = seeded(st.id), dance = people > (big ? 600 : 250)
    for (let i = 0; i < n; i++) {
      const ang = Math.PI / 2 + rnd() * Math.PI, d = (0.12 + 0.88 * Math.pow(rnd(), 1.6)) * R // aproape de scenă e mai plin
      const lng = st.lng + (x0 + Math.cos(ang) * d) * kx, lat = st.lat + Math.sin(ang) * d * 0.95 * ky
      const bob = rnd() * 6.28
      if (!inStand(lng, lat)) figure(st.id + ':' + i, lng, lat, color, 0.85 + rnd() * 0.3, Math.atan2(st.lat - lat, (st.lng - lng) * ky / kx), undefined, dance ? bob : undefined)
    }
  }

  // 3) restul: oameni care merg pe aleile de lângă celulă, în ambele sensuri, cu viteze puțin diferite
  const cums = new Map<number[][], number[]>()
  const cum = (l: number[][]) => { let c = cums.get(l); if (!c) { c = [0]; for (let i = 1; i < l.length; i++) c.push(c[i - 1] + meters(l[i][0], l[i][1], { lng: l[i - 1][0], lat: l[i - 1][1] })); cums.set(l, c) } return c }
  for (const cl of cells) {
    if (used.has(cl)) continue
    const n = Math.min(90, Math.round((cl.people / PER_FIG) * 1.5))
    if (!n) continue
    const near = lines.filter(l => l.some(q => meters(q[0], q[1], cl) < 20))
    if (!near.length) continue
    const key = cl.cell_id ?? cl.lng + ',' + cl.lat
    const color = mix(CALM, HOT, (cl.people - 80) / 100), rnd = seeded(key)
    // o parte stă în grupuri de 2-5 lângă alee (vorbesc, beau), cu fața spre centrul grupului
    const still = Math.floor(n * 0.4)
    for (let i = 0; i < still;) {
      const size = Math.min(still - i, 2 + Math.floor(rnd() * 4)), gl = cl.lng + (rnd() - 0.5) * 22 * S * kx, gt = cl.lat + (rnd() - 0.5) * 22 * S * ky
      for (let j = 0; j < size; j++, i++) {
        const ang = (j / size) * Math.PI * 2 + rnd() * 0.4, rr = (0.7 + size * 0.15) * S
        const lng = gl + Math.cos(ang) * rr * kx, lat = gt + Math.sin(ang) * rr * ky
        if (!inStand(lng, lat)) figure(key + ':g' + i, lng, lat, color, 0.85 + rnd() * 0.3, ang + Math.PI)
      }
    }
    for (let i = still; i < n; i++) {
      const l = near[Math.floor(rnd() * near.length)], c = cum(l)
      let j = 0; l.forEach((q, k) => { if (meters(q[0], q[1], cl) < meters(l[j][0], l[j][1], cl)) j = k })
      const walk: Walk = { line: l, s0: c[j] + (rnd() - 0.5) * 16, v: (1 + rnd() * 0.5) * (rnd() < 0.5 ? -1 : 1), off: (rnd() - 0.5) * 3 }
      figure(key + ':' + i, l[j][0], l[j][1], color, 0.85 + rnd() * 0.3, 0, walk)
    }
  }
  // 4) lumea de peste tot: și între scene festivalul e plin (oameni care merg pe toate aleile, grupuri care stau la baruri, mâncare, apă).
  // Câți: după câtă lume e înăuntru, deci noaptea târziu se golește. Doar pe hartă: cozile și cifrele rămân cele din simulator.
  const inside = cells.reduce((t, cl) => t + cl.people, 0)
  const amb = Math.min(2500, Math.round(inside * 0.5))
  const hubs = places.filter(p => p.open && ['bar', 'food', 'water', 'topup', 'wc'].includes(p.type))
  if (amb && lines.length && hubs.length) {
    const rnd = seeded('ambient'), tint = mix(CALM, HOT, 0.15) // același șir de fiecare dată: omul i rămâne pe loc când se schimbă numărul
    const lens = lines.map(l => { const c = cum(l); return c[c.length - 1] }), total = lens.reduce((a, b) => a + b, 0)
    const pickLine = () => { let r = rnd() * total; for (let i = 0; i < lines.length; i++) { r -= lens[i]; if (r <= 0) return i } return lines.length - 1 }
    for (let i = 0; i < amb;) {
      if (rnd() < 0.5) {
        const li = pickLine(), l = lines[li]
        figure('amb:' + i++, l[0][0], l[0][1], tint, 0.85 + rnd() * 0.3, 0, { line: l, s0: rnd() * lens[li], v: (0.9 + rnd() * 0.6) * (rnd() < 0.5 ? -1 : 1), off: (rnd() - 0.5) * 4 })
      } else {
        const h = hubs[Math.floor(rnd() * hubs.length)], size = 2 + Math.floor(rnd() * 4), t0 = rnd() * Math.PI * 2, d = (9 + rnd() * 16) * S
        const gl = h.lng + Math.cos(t0) * d * kx, gt = h.lat + Math.sin(t0) * d * ky
        for (let j = 0; j < size && i < amb; j++, i++) {
          const ang = (j / size) * Math.PI * 2 + rnd() * 0.4, rr = (0.7 + size * 0.15) * S, lng = gl + Math.cos(ang) * rr * kx, lat = gt + Math.sin(ang) * rr * ky
          if (!inStand(lng, lat)) figure('amb:' + i, lng, lat, tint, 0.85 + rnd() * 0.3, ang + Math.PI)
        }
      }
    }
  }
  return out
}
