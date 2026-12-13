// Lumea simulată: stare curată, fără bază de date. Toate cifrele din demo vin de aici.
import type {
  CrowdCell as Crowd, Destination, Forecast, ForwardResult, Friend, Kpi, Lineup, LiveCounts, MenuItem, Place, PlaceType, Queue, Reservation,
  Scenario, Stare, Transport,
} from '../../shared/types'
import { EVENING, QUEUE_TYPES, isoToMinute, minuteToIso } from './time'
import { fastest, walkMin as engineWalkMin } from '../../engine'

// motorul rulează Dijkstra la fiecare apel; ținem minte drumurile pe o grilă de ~10 m (oamenii stau în aceleași câteva locuri)
const walkCache = new Map<string, number>()
const walkMin = (a: { lng: number; lat: number }, b: { lng: number; lat: number }): number => {
  const k = `${a.lng.toFixed(4)},${a.lat.toFixed(4)}>${b.lng.toFixed(4)},${b.lat.toFixed(4)}`
  let m = walkCache.get(k)
  // din punctele rotunjite, nu din cele exacte: altfel valoarea depinde de cine a umplut primul cheia și rulările nu se mai repetă identic
  const g = (p: { lng: number; lat: number }) => ({ lng: +p.lng.toFixed(4), lat: +p.lat.toFixed(4) })
  if (m === undefined) { m = engineWalkMin(g(a), g(b)); walkCache.set(k, m) }
  return m
}

export interface WorldData { places: Place[]; menu_items: MenuItem[]; lineup: Lineup[]; transport: Transport[] }

// out = încă n-a venit; idle = în festival, stă la `spot`
type State = 'out' | 'idle' | 'walk' | 'queue' | 'leave' | 'gone'
// unde stă omul când nu are nevoie de nimic
type Spot = 'stage-main' | 'stage-2' | 'stage-3' | 'food' | 'bars' | 'chill'
const STAGES: Spot[] = ['stage-main', 'stage-2', 'stage-3']
const isStage = (s: string) => (STAGES as string[]).includes(s)
interface Person {
  lng: number; lat: number; thirst: number; hunger: number; bladder: number
  fav: string; u: number; state: State; target: string; arriveAt: number
  need: 'thirst' | 'hunger' | 'bladder' | 'entry' | null; leaveAt: number; dest: Destination; trip: string
  arrive: number; gate: string; spot: Spot
}
interface Show { stage: string; start: number; end: number; artist: string }
interface Dep { id: string; dest: Destination; stops: string[]; min: number; from: string; capacity: number; booked: number }
// unde vrea omul să ajungă → ce caută în opririle plecării (transport v2: capetele de linie sunt nume reale, ex. „Aeroport Otopeni”)
const WANT: Record<string, string[]> = { bucuresti: ['otopeni', 'baneasa'], constanta: ['constanta'], mangalia: ['mangalia'] }
const goesTo = (d: Dep, dest: Destination) => (dest === 'gara' ? d.dest === 'gara' : (WANT[dest] ?? [dest]).some(w => d.stops.some(s => s.includes(w))))

export const PEOPLE = 3000
/** 1 om simulat = SCALE oameni reali: 3.000 × 20 = 60.000 pe zi, ca la un festival mare. Cozile și timpii rămân calculați pe oamenii simulați
 *  (fiecare bar / poartă / toaletă din places e de fapt o zonă cu de SCALE ori mai multe case), deci minutele nu se schimbă; doar numărătorile din live() se înmulțesc. */
export const SCALE = 20
// prietenii de demo: id fix -> nume (aceleași id-uri ca în add_demo_friends din shared/migrations/prieteni.sql)
export const SIM_FRIENDS: [string, string][] = [['sim-ana', 'Ana'], ['sim-vlad', 'Vlad'], ['sim-ioana', 'Ioana'], ['sim-tudor', 'Tudor'], ['sim-mara', 'Mara'], ['sim-radu', 'Radu'], ['sim-ela', 'Ela'], ['sim-matei', 'Matei']]
// la un festival omul bea ceva (bere, apă) cam o dată la 80 min, mai des în pauze: cu 165 barurile stăteau goale
const THIRST_MIN = 80
const END_MIN = 900 // 07:00 (de la 16:00)
const CELL = 0.0004
const CHOICE_TYPE: Record<'thirst' | 'hunger' | 'bladder', PlaceType[]> = { thirst: ['bar', 'bar', 'water'], hunger: ['food'], bladder: ['wc'] }
const KPI_TYPES: PlaceType[] = ['bar', 'food', 'wc', 'water']

export class World {
  t = 0
  seed: number
  rngState: number
  adoption: number
  scenario: Scenario = 'none'
  scenarioStart = 0
  closedByScenario: string | null = null
  redirected = 0
  places: Place[]
  menu_items: MenuItem[]
  shows: Show[]
  deps: Dep[]
  people: Person[] = []
  queues: Record<string, number[]> = {}
  serveAcc: Record<string, number> = {}
  history: Record<string, number[]> = {}

  constructor(data: WorldData, seed = 42, adoption = 0) {
    this.seed = seed
    this.rngState = seed >>> 0
    this.adoption = adoption
    this.places = data.places.map(p => ({ ...p }))
    this.menu_items = data.menu_items
    this.shows = data.lineup.map(l => ({ stage: l.stage_id, start: isoToMinute(l.starts_at), end: isoToMinute(l.ends_at), artist: l.artist }))
    this.deps = data.transport.map(r => ({ id: r.id, dest: r.destination, stops: (r.stops ?? []).map(s => s.slug), min: isoToMinute(r.departs_at), from: r.from_place_id, capacity: r.capacity, booked: r.booked }))
      .sort((a, b) => a.min - b.min)
    for (const p of this.places) { this.queues[p.id] = []; this.serveAcc[p.id] = 0; this.history[p.id] = [] }
    // porțile, alese după câte case au (Poarta A are cele mai multe)
    const gates = this.places.filter(p => p.type === 'gate')
    const gateW = gates.reduce((s, g) => s + g.servers, 0)
    const stages = this.places.filter(p => p.type === 'stage').map(p => p.id)
    for (let i = 0; i < PEOPLE; i++) {
      const r = this.rand()
      const dest: Destination = r < 0.45 ? 'bucuresti' : r < 0.7 ? 'constanta' : r < 0.85 ? 'mangalia' : 'gara'
      const arrive = this.arrivalMin()
      let gx = this.rand() * gateW, gate = gates[0] ?? this.places[0]
      for (const g of gates) { gx -= g.servers; if (gx <= 0) { gate = g; break } }
      const early = this.rand() < 0.12
      // cine vine devreme pleacă și devreme; cei mai mulți rămân până după ultimul concert (00:00-04:30)
      const leaveAt = early ? Math.max(arrive + 150, EVENING + 240 + Math.floor(this.rand() * 240)) : EVENING + 480 + Math.floor(this.rand() ** 2 * 150)
      this.people.push({
        lng: gate.lng - 0.0006 + this.jitter(0.0002), lat: gate.lat + this.jitter(0.0002),
        thirst: this.rand() * 0.5, hunger: this.rand() * 0.4, bladder: this.rand() * 0.5,
        fav: ((f) => stages[f < 0.5 ? 0 : f < 0.78 ? 1 : 2] ?? stages[0] ?? 'stage-main')(this.rand()), u: this.rand(), state: 'out', target: '', arriveAt: 0,
        need: null, leaveAt, dest, trip: '', arrive, gate: gate.id, spot: 'chill',
      })
    }
    // prietenii de demo intră în primele 15 min după 16:00, ca să fie pe hartă imediat după reset
    SIM_FRIENDS.forEach((_, k) => { this.people[this.friendIdx(k)].arrive = 2 * k })
  }
  private friendIdx(k: number) { return (k * 373 + 11) % this.people.length }

  // ---------- utilitare ----------
  rand(): number { // mulberry32, ca două lumi cu aceeași sămânță să fie identice
    let x = (this.rngState = (this.rngState + 0x6d2b79f5) >>> 0)
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  jitter(s = 0.0006) { return (this.rand() - 0.5) * 2 * s }
  place(id: string) { return this.places.find(p => p.id === id) }

  /** minutul la care ajunge omul la poartă: puțini la deschidere (16:00), vârf între 19:00 și 21:00, ultimii pe la 23:30 */
  arrivalMin(): number {
    const r = this.rand()
    const tri = (a: number, m: number, b: number) => { const u = this.rand(), f = (m - a) / (b - a); return u < f ? a + Math.sqrt(u * (b - a) * (m - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - m)) }
    if (r < 0.12) return Math.floor(this.rand() * 120)        // 16:00-18:00, cei care vin la deschidere
    if (r < 0.82) return Math.floor(tri(90, 210, 330))         // 17:30-21:30, vârf la 19:30
    return Math.floor(tri(300, 330, 450))                      // 21:00-23:30, întârziații pentru headlineri
  }

  /** unde stă omul acum: la scena lui dacă cântă cineva, altfel la cealaltă scenă, la mâncare, lângă baruri sau la chill */
  pickSpot(p: Person, t: number): Spot {
    const r = this.rand()
    if (this.playing(p.fav, t) && r < 0.8) return p.fav as Spot
    const others = STAGES.filter(s => s !== p.fav && this.place(s) && this.playing(s, t))
    if (others.length && r < 0.55) return others[Math.floor(this.rand() * others.length)]
    const h = this.rand()
    return h < 0.35 ? 'food' : h < 0.7 ? 'bars' : 'chill'
  }

  /** o poziție în zona respectivă: publicul stă în fața scenei, restul lângă barurile și tarabele din zonă */
  spotPos(p: Person): { lng: number; lat: number } {
    const s = p.spot
    if (isStage(s)) {
      const st = this.place(s)!
      // publicul stă în fața scenei, spre vest (scenele privesc spre porți), ca evantaiul de oameni de pe hartă
      const [near, far, side] = s === 'stage-main' ? [0.0004, 0.0011, 0.0004] : [0.0002, 0.0006, 0.00025]
      return { lng: st.lng - near - this.rand() * (far - near), lat: st.lat + this.jitter(side) }
    }
    const pool = s === 'food' ? this.places.filter(x => x.type === 'food') : s === 'bars' ? this.places.filter(x => x.type === 'bar') : this.places.filter(x => x.type === 'water')
    const a = pool[Math.floor(this.rand() * pool.length)] ?? this.places[0]
    return { lng: a.lng + this.jitter(0.00025), lat: a.lat + this.jitter(0.00025) }
  }
  private moveTo(p: Person, s: Spot) { p.spot = s; const q = this.spotPos(p); p.lng = q.lng; p.lat = q.lat }
  clone(): World { const w = Object.create(World.prototype) as World; Object.assign(w, structuredClone({ ...this })); return w }
  get now() { return minuteToIso(this.t) }

  // ---------- comenzi din afară ----------
  setAdoption(a: number) { this.adoption = Math.max(0, Math.min(1, a)) }

  setScenario(s: Scenario, params?: { place_id?: string } | null) {
    if (s === this.scenario && s !== 'bar_closed') return
    if (this.closedByScenario) { const p = this.place(this.closedByScenario); if (p) p.open = true; this.closedByScenario = null }
    this.scenario = s
    this.scenarioStart = this.t
    if (s === 'bar_closed') {
      const id = params?.place_id ?? 'bar-2'
      const p = this.place(id)
      if (p) { p.open = false; this.closedByScenario = id; this.flush(id) }
    }
    if (s === 'delay') for (const sh of this.shows) if (sh.start >= this.t) { sh.start += 30; sh.end += 30 }
    if (s === 'finale') for (const p of this.people) if (p.state !== 'gone' && p.state !== 'leave') p.leaveAt = Math.min(p.leaveAt, this.t + Math.floor(this.rand() * 45))
  }

  // open / servers schimbate din panou (tabelul places)
  updatePlaces(rows: Pick<Place, 'id' | 'open' | 'servers'>[]) {
    for (const r of rows) {
      const p = this.place(r.id); if (!p) continue
      if (r.id === this.closedByScenario) continue
      if (p.open && !r.open) this.flush(p.id)
      p.open = r.open; p.servers = r.servers
    }
  }

  // rezervări din transport_bookings: transport_id -> câți
  setBookings(counts: Record<string, number>) { for (const d of this.deps) d.booked = counts[d.id] ?? 0 }

  private flush(placeId: string) {
    for (const i of this.queues[placeId] ?? []) this.people[i].state = 'idle'
    for (const p of this.people) if (p.state === 'walk' && p.target === placeId) p.state = 'idle'
    this.queues[placeId] = []
  }

  // ---------- un minut de festival ----------
  playing(stage: string, t = this.t) { return this.shows.some(s => s.stage === stage && t >= s.start && t < s.end) }

  step() {
    const t = this.t
    const sc = this.scenario
    const heat = sc === 'heat' ? 2 : 1
    const delayBreak = sc === 'delay' && t >= this.scenarioStart && t < this.scenarioStart + 30
    const stagePos = new Map(this.places.filter(p => p.type === 'stage').map(p => [p.id, p]))
    const stare = this.stare()

    for (let i = 0; i < this.people.length; i++) {
      const p = this.people[i]
      if (p.state === 'gone') continue
      if (p.state === 'leave') { if (t >= this.depMin(p.trip)) p.state = 'gone'; continue }
      if (p.state === 'out') {
        // a ajuns: intră la coadă la poarta lui (servirea porților face controlul, 20 s de om)
        if (t >= p.arrive) {
          const g = this.place(p.gate)!
          p.lng = g.lng - 0.0002 + this.jitter(0.00008); p.lat = g.lat + this.jitter(0.00012)
          p.need = 'entry'; p.target = g.id; p.state = 'queue'; this.queues[g.id].push(i)
        }
        continue
      }

      const brk = delayBreak || !this.playing(p.fav, t)
      const boost = delayBreak ? 1.3 : 1
      p.thirst += (1 / THIRST_MIN) * (brk ? 1.8 : 1) * heat * boost
      p.hunger += (1 / 450) * boost
      p.bladder += (1 / 270) * (brk ? 1.5 : 1)

      if (p.state === 'walk' && t >= p.arriveAt) {
        const pl = this.place(p.target)!
        p.lng = pl.lng + this.jitter(0.00005); p.lat = pl.lat + this.jitter(0.00005)
        p.state = 'queue'; this.queues[pl.id].push(i)
        continue
      }
      if (p.state !== 'idle') continue

      if (t >= p.leaveAt) { this.leave(p); continue }

      const need = p.bladder > 1 ? 'bladder' : p.thirst > 1 ? 'thirst' : p.hunger > 1 ? 'hunger' : null
      if (need) { this.choose(p, need, stare); continue }

      // se mută între zone: când începe sau se termină un concert, sau din când în când
      const atStage = isStage(p.spot)
      const showChanged = (atStage && !this.playing(p.spot, t)) || (!atStage && this.playing(p.fav, t) && this.rand() < 0.25)
      if (showChanged || this.rand() < 0.03) this.moveTo(p, this.pickSpot(p, t))
      else if (atStage && this.rand() < 0.15 && stagePos.has(p.spot)) { const q = this.spotPos(p); p.lng = q.lng; p.lat = q.lat }
    }

    // servire: `servers` oameni în paralel, fiecare în `service_sec`
    for (const pl of this.places) {
      const q = this.queues[pl.id]
      if (!pl.open || pl.servers <= 0 || pl.service_sec <= 0) { this.serveAcc[pl.id] = 0; continue }
      this.serveAcc[pl.id] += (pl.servers * 60) / pl.service_sec
      while (this.serveAcc[pl.id] >= 1 && q.length) {
        this.serveAcc[pl.id] -= 1
        const p = this.people[q.shift()!]
        if (p.need === 'entry') { p.need = null; p.state = 'idle'; this.moveTo(p, this.pickSpot(p, this.t)); continue }
        if (p.need) (p as any)[p.need] = this.rand() * 0.2
        p.need = null; p.state = 'idle'
      }
      if (!q.length) this.serveAcc[pl.id] = Math.min(this.serveAcc[pl.id], 1)
    }
    for (const pl of this.places) this.history[pl.id].push(this.waitMin(pl))
    this.t++
  }

  run(minutes: number) { for (let i = 0; i < minutes && this.t < END_MIN; i++) this.step() }

  private choose(p: Person, need: 'thirst' | 'hunger' | 'bladder', stare: Stare) {
    const types = CHOICE_TYPE[need]
    const type = types[Math.floor(this.rand() * types.length)]
    let cands = this.places.filter(x => x.type === type && x.open && x.servers > 0)
    if (this.scenario === 'rain' && cands.some(c => c.covered)) cands = cands.filter(c => c.covered)
    if (!cands.length) return
    const nearest = cands.reduce((a, b) => (walkMin(p, b) < walkMin(p, a) ? b : a))
    let target = nearest
    if (p.u < this.adoption) {
      const st = this.scenario === 'rain' ? { ...stare, places: stare.places.filter(x => x.type !== type || cands.includes(x)) } : stare
      const best = fastest({ place_type: type, position: { lng: p.lng, lat: p.lat }, now: this.now }, st)[0]
      if (best) target = this.place(best.place_id) ?? nearest
      if (target.id !== nearest.id) this.redirected++
    } else if (this.waitMin(nearest) > 15 && cands.length > 1 && this.rand() < 0.75) {
      // fără aplicație omul vede coada din fața lui și se uită în jur: alege, dintre cele mai apropiate 3 locuri, pe cel cu coada mai mică
      target = [...cands].sort((a, b) => walkMin(p, a) - walkMin(p, b)).slice(0, 3).reduce((a, b) => (this.waitMin(b) < this.waitMin(a) ? b : a))
    }
    p.need = need; p.target = target.id; p.state = 'walk'
    p.arriveAt = this.t + Math.max(1, Math.round(walkMin(p, target)))
    stare.reservations.push({ id: '', user_id: '', place_id: target.id, eta: minuteToIso(p.arriveAt), created_at: this.now })
  }

  private leave(p: Person) {
    const ok = (d: Dep) => goesTo(d, p.dest)
    const from = (d: Dep) => this.place(d.from) ?? this.places[0]
    const onBoard = new Map<string, number>()
    for (const q of this.people) if (q.state === 'leave') onBoard.set(q.trip, (onBoard.get(q.trip) ?? 0) + 1)
    const dep = this.pickDep(d => ok(d) && d.min >= this.t + walkMin(p, from(d)), onBoard)
    if (!dep) { p.state = 'gone'; return }
    const f = from(dep)
    p.trip = dep.id; p.state = 'leave'; p.lng = f.lng + this.jitter(0.0002); p.lat = f.lat + this.jitter(0.0002)
  }
  private depMin(id: string) { return this.deps.find(d => d.id === id)?.min ?? 0 }

  // prima plecare potrivită care mai are locuri (rezervările ocupă locuri); dacă toate sunt pline, prima potrivită
  private pickDep(fits: (d: Dep) => boolean, load: Map<string, number>): Dep | undefined {
    let first: Dep | undefined
    for (const d of this.deps) {
      if (!fits(d)) continue
      first ??= d
      if ((load.get(d.id) ?? 0) + d.booked < d.capacity) return d
    }
    return first
  }

  // plecarea pe care o va lua fiecare om (estimare), pentru expected_load; cine pleacă mai devreme ocupă primul locurile
  private plannedDeps(): Map<Person, string> {
    const out = new Map<Person, string>(), load = new Map<string, number>()
    const add = (p: Person, id: string) => { out.set(p, id); load.set(id, (load.get(id) ?? 0) + 1) }
    for (const p of this.people) if (p.state === 'leave') add(p, p.trip)
    const rest = this.people.filter(p => p.state !== 'gone' && p.state !== 'leave').sort((a, b) => a.leaveAt - b.leaveAt)
    for (const p of rest) {
      const at = Math.max(this.t, p.leaveAt) + 5
      const d = this.pickDep(d => goesTo(d, p.dest) && d.min >= at, load)
      if (d) add(p, d.id)
    }
    return out
  }

  // ---------- ce iese din lume ----------
  waitMin(pl: Place) { return pl.servers > 0 ? (this.queues[pl.id].length * pl.service_sec) / pl.servers / 60 : 0 }

  queueRows(): Queue[] {
    const now = new Date().toISOString()
    return this.places.filter(p => QUEUE_TYPES.includes(p.type)).map(p => {
      const w = this.waitMin(p)
      const h = this.history[p.id]
      const ago = h.length > 15 ? h[h.length - 16] : h[0] ?? w
      const slope = w - ago
      return {
        place_id: p.id, people: this.queues[p.id].length, wait_min: r1(w), wait_min_15: r1(Math.max(0, w + slope)),
        trend: slope > 1 ? 'up' : slope < -1 ? 'down' : 'flat', updated_at: now,
      }
    })
  }

  crowdRows(): Crowd[] {
    const cells = new Map<string, Crowd>()
    const now = new Date().toISOString()
    for (const p of this.people) {
      if (p.state === 'gone' || p.state === 'out') continue
      const i = Math.floor(p.lng / CELL), j = Math.floor(p.lat / CELL)
      const id = `${i}_${j}`
      const c = cells.get(id) ?? { cell_id: id, lng: r6((i + 0.5) * CELL), lat: r6((j + 0.5) * CELL), people: 0, updated_at: now }
      c.people++; cells.set(id, c)
    }
    return [...cells.values()]
  }

  transportLoad(): { transport_id: string; expected_load: number; capacity: number }[] {
    const load = new Map<string, number>()
    for (const d of this.plannedDeps().values()) load.set(d, (load.get(d) ?? 0) + 1)
    // rezervările mută oameni pe tranșa rezervată: îi scad din cea mai plină plecare spre aceeași destinație
    for (const d of this.deps) {
      if (!d.booked) continue
      const same = this.deps.filter(x => x.dest === d.dest && x.id !== d.id).sort((a, b) => (load.get(b.id) ?? 0) - (load.get(a.id) ?? 0))
      let left = d.booked
      for (const x of same) { const take = Math.min(left, load.get(x.id) ?? 0); load.set(x.id, (load.get(x.id) ?? 0) - take); left -= take; if (!left) break }
      load.set(d.id, (load.get(d.id) ?? 0) + d.booked)
    }
    return this.deps.map(d => ({ transport_id: d.id, expected_load: load.get(d.id) ?? 0, capacity: d.capacity }))
  }

  leaving30(load = this.transportLoad()) {
    const soon = new Set(this.deps.filter(d => d.min > this.t && d.min <= this.t + 30).map(d => d.id))
    return load.filter(l => soon.has(l.transport_id)).reduce((a, l) => a + l.expected_load, 0)
  }

  /** Prietenii simulați (CONTRACT §11): 8 oameni cu nume, aleși fix din mulțime, ca demo-ul să aibă prieteni care se mișcă. */
  friendRows(): Friend[] {
    const now = new Date().toISOString()
    return SIM_FRIENDS.map(([id, name], k) => {
      const p = this.people[this.friendIdx(k)]
      const base = { user_id: id, name, sharing: true, updated_at: now }
      if (p.state === 'out') return { ...base, lng: null, lat: null, place_id: null, activity: 'out' as const }
      if (p.state === 'gone' || p.state === 'leave') return { ...base, lng: null, lat: null, place_id: p.trip || null, activity: 'left' as const }
      const pos = { lng: r6(p.lng), lat: r6(p.lat) }
      if (p.state === 'queue') return { ...base, ...pos, place_id: p.target, activity: (p.need === 'entry' ? 'gate' : 'queue') as Friend['activity'] }
      if (p.state === 'walk') return { ...base, ...pos, place_id: p.target, activity: 'walk' as const }
      const stage = isStage(p.spot)
      return { ...base, ...pos, place_id: stage ? p.spot : null, activity: (stage ? 'stage' : p.spot) as Friend['activity'] }
    })
  }

  /** Prognoza pentru restul zilei (CONTRACT §13): rulează o copie a lumii până la 07:00 și notează la fiecare `step` minute
   *  câtă lume e și cât durează cozile. Lumea de acum nu se schimbă. Toate numărătorile sunt la scară reală (× SCALE). */
  forecast(step = 15): Forecast {
    const w = this.clone()
    const slots: Forecast['slots'] = []
    const waits = (type: PlaceType) => {
      const ws = w.places.filter(p => p.type === type && p.open && p.servers > 0).map(p => w.waitMin(p))
      return ws.length ? { min: r1(Math.min(...ws)), avg: r1(ws.reduce((a, b) => a + b, 0) / ws.length), max: r1(Math.max(...ws)) } : { min: 0, avg: 0, max: 0 }
    }
    while (w.t < END_MIN) {
      w.run(step - (w.t % step || 0) || step)
      const l = w.live()
      slots.push({
        t: w.now, inside: l.inside, stage_main: l.stages[0]?.people ?? 0, stage_2: l.stages[1]?.people ?? 0,
        artist_main: l.stages[0]?.artist ?? null, artist_2: l.stages[1]?.artist ?? null,
        at_gates: l.at_gates, leaving_30: l.leaving_30,
        bar: waits('bar'), food: waits('food'), wc: waits('wc'), gate: waits('gate'),
      })
    }
    return { made_at: this.now, scenario: this.scenario, step_min: step, slots }
  }

  /** Câtă lume e și unde, ACUM. Asta citește AI-ul (config/live.json) ca să răspundă la „câtă lume e la scena mare”. */
  live(): LiveCounts {
    const c = { out: 0, gate: 0, inside: 0, left: 0, walking: 0, queue: 0 }
    const spots: Record<string, number> = { 'stage-main': 0, 'stage-2': 0, 'stage-3': 0, food: 0, bars: 0, chill: 0 }
    for (const p of this.people) {
      if (p.state === 'out') { c.out++; continue }
      if (p.state === 'gone' || p.state === 'leave') { c.left++; continue }
      if (p.state === 'queue' && p.need === 'entry') { c.gate++; continue }
      c.inside++
      if (p.state === 'walk') c.walking++
      else if (p.state === 'queue') c.queue++
      else spots[p.spot]++
    }
    const now = this.now
    const playing = (st: string) => this.shows.find(s => s.stage === st && this.t >= s.start && this.t < s.end)
    const lineupArtist = (st: string) => playing(st)?.artist ?? null
    return {
      sim_time: now, scale: SCALE, total: this.people.length * SCALE, not_arrived: c.out * SCALE, at_gates: c.gate * SCALE, inside: c.inside * SCALE, left: c.left * SCALE,
      walking: c.walking * SCALE, in_queues: c.queue * SCALE, leaving_30: this.leaving30() * SCALE,
      stages: STAGES.filter(id => this.place(id)).map(id => ({ stage_id: id, people: spots[id] * SCALE, artist: lineupArtist(id) })),
      areas: { food: spots.food * SCALE, bars: spots.bars * SCALE, chill: spots.chill * SCALE },
      places: this.places.filter(p => QUEUE_TYPES.includes(p.type)).map(p => ({ place_id: p.id, queue: this.queues[p.id].length * SCALE, wait_min: r1(this.waitMin(p)) })),
      updated_at: new Date().toISOString(),
    }
  }

  // coada medie = media ponderată cu oamenii care stau la coadă (ce simte omul)
  kpi(): Kpi {
    let num = 0, den = 0, max = 0, worst = ''
    for (const p of this.places) {
      if (!KPI_TYPES.includes(p.type) || !p.open) continue
      const w = this.waitMin(p), n = this.queues[p.id].length
      num += w * n; den += n
      if (w > max) { max = w; worst = p.id }
    }
    return { avg_wait_min: r1(den ? num / den : 0), max_wait_min: r1(max), worst_place_id: worst, people_leaving_30: this.leaving30() }
  }

  stare(): Stare {
    const reservations: Reservation[] = []
    for (const p of this.people) if (p.state === 'walk') reservations.push({ id: '', user_id: '', place_id: p.target, eta: minuteToIso(p.arriveAt), created_at: '' })
    return { places: this.places, menu_items: this.menu_items, queues: this.queueRows(), reservations }
  }

  // ---------- rulări pentru panou (secțiunea 7) ----------
  forward(scenario: Scenario, minutes = 30, params?: { place_id?: string } | null): ForwardResult {
    const before = this.kpi()
    const waitsBefore = new Map(this.places.map(p => [p.id, r1(this.waitMin(p))]))
    const w = this.clone()
    w.setScenario(scenario, params)
    w.run(minutes)
    return {
      before, after: w.kpi(),
      per_place: w.places.filter(p => QUEUE_TYPES.includes(p.type)).map(p => ({ place_id: p.id, wait_before: waitsBefore.get(p.id) ?? 0, wait_after: r1(w.waitMin(p)) })),
      transport: w.transportLoad(),
    }
  }

  static compare(data: WorldData, adoption: number, minutes = 480, seed = 42, every = 10) {
    const a = new World(data, seed, 0), b = new World(data, seed, adoption)
    const no_app: { t: string; avg_wait: number }[] = [], app: { t: string; avg_wait: number }[] = []
    for (let i = 0; i <= minutes; i++) {
      if (i % every === 0) {
        no_app.push({ t: a.now, avg_wait: a.kpi().avg_wait_min })
        app.push({ t: b.now, avg_wait: b.kpi().avg_wait_min })
      }
      if (i < minutes) { a.step(); b.step() }
    }
    return { no_app, app, adoption }
  }
}

const r1 = (x: number) => Math.round(x * 10) / 10
const r6 = (x: number) => Math.round(x * 1e6) / 1e6
