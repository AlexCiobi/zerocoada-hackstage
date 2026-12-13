// Prietenii pe hartă: avatare ca în Find My, unde e fiecare (la ce bar, la ce scenă, la coadă), întâlnirea cu drumul fiecăruia până acolo.
import * as maplibregl from 'maplibre-gl'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Place, LngLat, Coord, Friend, Meetup, ToMapMessage, FromMapMessage } from '../../shared/types'
import type { Feature } from 'geojson'
import { THEME, esc, xBtn } from './theme'
import paths from '../../shared/data/paths.json'
import { walkMin, route as walkRoute, meetSpot } from '../../engine'

/** Un prieten care e acum în festival și își arată poziția. */
type Here = Friend & { lng: number; lat: number }

type Ctx = {
  map: maplibregl.Map
  db: SupabaseClient | null
  places: () => Place[]
  me: () => LngLat | null
  clock: () => number
  calm: boolean
  send: (m: Omit<FromMapMessage, 'source'>) => void
  openSheet: (html: string, bind: (el: HTMLElement) => void, onClose: () => void) => void
  closeSheet: () => void
  focus: (at: LngLat, zoom: number) => void
  route: (coords: Coord[], name: string) => void
  tag: (place_id: string) => HTMLElement | undefined
  /** prietenii ca oameni 3D (modelul mulțimii, mai mare, în culoarea lor); avatarul rămâne doar eticheta de deasupra capului */
  figures?: (list: { id: string; lng: number; lat: number; color: string; a: number }[]) => void
}
// înălțimea omuleului 3D al unui prieten, în metri (modelul ~1,8 m x scara din models.ts)
const FIG_M = 1.8 * 5

const STALE_MIN = 10, ARRIVED_M = 25
const meters = (a: LngLat, b: LngLat) => Math.hypot((b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180), (b.lat - a.lat) * 111320)
const hue = (id: string) => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return THEME.friends[h % THEME.friends.length] }
const initials = (name: string) => { const w = name.trim().split(/\s+/); return ((w[0]?.[0] ?? '?') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase() }
const av = (f: Friend, cls = '') => `<span class="av ${cls}" style="--c:${hue(f.user_id)}" aria-hidden="true">${esc(initials(f.name))}</span>`
const first = (name: string) => name.trim().split(/\s+/)[0]
const list = (n: string[]) => n.length <= 2 ? n.join(' și ') : n.slice(0, -1).join(', ') + ' și ' + n[n.length - 1]
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' })
const mins = (m: number) => Math.max(1, Math.round(m))
// updated_at e scris de bază cu now() (ora reală), nu cu ora festivalului
const ago = (f: Friend) => Math.max(0, Math.round((Date.now() - Date.parse(f.updated_at)) / 60000))
const stale = (f: Friend) => ago(f) >= STALE_MIN
const inside = (f: Friend): f is Here => f.sharing && f.lng != null && f.lat != null && f.activity !== 'out' && f.activity !== 'left'
const ICON = {
  walk: 'M13 4a1.5 1.5 0 1 0 0-.01M10 21l2-6 3 3v3M8 12l2-4 4 1 2 3 3 1M10 8l-2 5',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 7v5M9.5 9.5h5',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6',
}
const svg = (d: string, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`

export function createFriends(ctx: Ctx) {
  const { map } = ctx
  let friends: Here[] = []
  let meetup: Meetup | null = null
  let shown = true
  // până trimite aplicația setFriends, harta își ia singură prietenii simulați (sim-*) din friend_positions; întâlnirea o ține ea
  let local = true
  let live: ReturnType<SupabaseClient['channel']> | null = null
  // întâlnirile făcute de hartă curg în timp real de la ora simulatorului: la x60 ar trece în 20 de secunde
  const t0 = performance.now(), anchor = ctx.clock()
  const clock = () => local ? anchor + performance.now() - t0 : ctx.clock()
  let openF: string | null = null, openMeet = false
  let picking = false, suggestion: string | null = null
  // path/cum: drumul pe alei pe care merge avatarul acum (metri cumulați), dur: cât durează în ms reale
  const marks = new Map<string, { m: maplibregl.Marker; el: HTMLButtonElement; lb: HTMLElement; to: LngLat; path: Coord[]; cum: number[]; t0: number; dur: number; a: number; ox: number; oy: number }>()
  const placeOf = (id: string | null) => id ? ctx.places().find(p => p.id === id) ?? null : null

  // ---------- unde e fiecare ----------
  function nearest(ll: LngLat): { place: Place | null; at: boolean } {
    let best: Place | null = null, bd = Infinity
    for (const p of ctx.places()) { const d = meters(ll, p); if (d < bd) { bd = d; best = p } }
    // în fața scenei stă lume pe zeci de metri
    if (best && bd <= (best.type === 'stage' ? 70 : 22)) return { place: best, at: true }
    return { place: best && bd <= 90 ? best : null, at: false }
  }
  /** locul unde stă (din simulator / aplicație: place_id; altfel cel mai apropiat), null când e pe drum */
  const spot = (f: Here) => f.activity === 'walk' ? null : placeOf(f.place_id) ?? (nearest(f).at ? nearest(f).place : null)
  function where(f: Here): string {
    const p = spot(f), n = p ? p.name : ''
    switch (f.activity) {
      case 'gate': case 'queue': return p ? 'la coadă la ' + n : 'la coadă'
      case 'walk': { const near = nearest(f).place; return near ? 'pe drum, lângă ' + near.name : 'pe drum' }
      case 'chill': return p ? 'chill lângă ' + n : 'la chill'
      case 'food': return p ? 'la ' + n : 'la mâncare'
      case 'bars': return p ? 'la ' + n : 'pe la baruri'
      default: { if (p) return 'la ' + n; const near = nearest(f).place; return near ? 'lângă ' + near.name : 'prin festival' }
    }
  }
  const status = (f: Here) => stale(f) ? `acum ${ago(f)} min, ${where(f)}` : where(f)

  // ---------- unde stă figura pe hartă ----------
  // Poziția din simulator poate fi oriunde (tufișuri, alt plan al festivalului): figura stă doar unde stă lumea.
  // La scenă: în public, în fața ei. La un stand: pe alee, în fața lui. Altfel: pe cea mai apropiată alee.
  const SEGS = paths.features.flatMap(f => f.geometry.coordinates.slice(1).map((q, i) => [f.geometry.coordinates[i], q]))
  function onPath(ll: LngLat): LngLat {
    const kx = Math.cos((ll.lat * Math.PI) / 180)
    let best = ll, bd = Infinity
    for (const [a, b] of SEGS) {
      const dx = (b[0] - a[0]) * kx, dy = b[1] - a[1], L = dx * dx + dy * dy
      const t = L ? Math.max(0, Math.min(1, (((ll.lng - a[0]) * kx) * dx + (ll.lat - a[1]) * dy) / L)) : 0
      const p = { lng: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t }, d = ((p.lng - ll.lng) * kx) ** 2 + (p.lat - ll.lat) ** 2
      if (d < bd) { bd = d; best = p }
    }
    return best
  }
  const seed = (id: string) => { let h = 7; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h }
  function settle(id: string, p: Place | null, raw: LngLat): LngLat {
    const h = seed(id), kx = 1 / (111320 * Math.cos(((p ?? raw).lat * Math.PI) / 180)), ky = 1 / 111320
    if (p?.type === 'stage') {
      // scenele privesc spre vest: publicul e la vest de ele, în evantai
      const big = p.id === 'stage-main', r = (big ? 38 : 22) + (h % (big ? 40 : 18)), a = Math.PI + (((h >>> 6) % 100) / 100 - 0.5) * 1.3
      return { lng: p.lng + Math.cos(a) * r * kx, lat: p.lat + Math.sin(a) * r * ky }
    }
    const q = onPath(p ?? raw), side = ((h >>> 3) % 2 ? 1 : -1) * 1.4 // puțin într-o parte a aleii, nu exact pe mijloc
    return { lng: q.lng + side * kx * 0.7, lat: q.lat + side * ky * 0.7 }
  }

  // ---------- avatarele ----------
  function upsert(f: Here) {
    // pe drum, simulatorul îl lasă pe loc până ajunge: îl ducem noi spre locul unde merge
    const dest = f.activity === 'walk' ? placeOf(f.place_id) : null
    const to = settle(f.user_id, dest ?? spot(f), { lng: f.lng, lat: f.lat })
    let k = marks.get(f.user_id)
    if (!k) {
      const el = Object.assign(document.createElement('button'), { type: 'button', className: 'fr' })
      el.innerHTML = av(f) + '<span class="lb"></span>'
      el.addEventListener('click', e => { e.stopPropagation(); open(f.user_id) })
      const pin = Object.assign(document.createElement('div'), { className: 'pin' }); pin.append(el)
      const m = new maplibregl.Marker({ element: pin, anchor: 'bottom', subpixelPositioning: true }).setLngLat(to).addTo(map)
      k = { m, el, lb: el.querySelector('.lb') as HTMLElement, to, path: [], cum: [], t0: 0, dur: 0, a: 0, ox: 0, oy: 0 }
      marks.set(f.user_id, k)
    } else if (meters(k.to, to) > 0.5) {
      // merge pe alei până la poziția nouă, cu pas de om (1,25 m/s = 75 m pe minut, ca în engine), nu sare
      const from = k.m.getLngLat(), d = meters(from, to)
      // pe alei, chiar și pe distanțe scurte (în linie dreaptă tăia prin tufișuri); în publicul scenei, direct
      k.path = d < 4 ? [[from.lng, from.lat], [to.lng, to.lat]] : walkRoute(from, to)
      k.cum = [0]; for (let i = 1; i < k.path.length; i++) k.cum.push(k.cum[i - 1] + meters({ lng: k.path[i - 1][0], lat: k.path[i - 1][1] }, { lng: k.path[i][0], lat: k.path[i][1] }))
      // shortcut: pasul presupune simulatorul la viteza 1; la viteză mai mare o poziție nouă pornește drumul din locul unde a ajuns
      k.dur = Math.max(800, Math.min(90_000, (k.cum[k.cum.length - 1] / 1.25) * 1000))
      k.to = to; k.t0 = performance.now()
      if (ctx.calm) k.m.setLngLat(to); else tween()
    }
    k.el.classList.toggle('stale', stale(f))
    k.el.hidden = !shown
    k.el.setAttribute('aria-label', `${f.name}, ${status(f)}`)
  }
  let raf = 0
  function tween() {
    if (raf) return
    const step = () => {
      raf = 0
      const now = performance.now()
      let busy = false
      for (const k of marks.values()) {
        if (!k.t0) continue
        const t = Math.min(1, (now - k.t0) / k.dur), L = k.cum[k.cum.length - 1], u = L * t
        let i = 1; while (i < k.cum.length - 1 && k.cum[i] < u) i++
        const a = k.path[i - 1], b = k.path[i], f = (u - k.cum[i - 1]) / ((k.cum[i] - k.cum[i - 1]) || 1)
        k.m.setLngLat(b ? [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] : [k.to.lng, k.to.lat])
        if (b && (b[0] !== a[0] || b[1] !== a[1])) k.a = Math.atan2(b[1] - a[1], (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180)) // privește încotro merge
        if (t < 1) busy = true; else k.t0 = 0
      }
      figs()
      if (busy) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
  }
  // prietenii de la același loc stau unul lângă altul, sub eticheta locului, cu o singură etichetă: „Ana și Mihai · la Bar 2”
  function layout() {
    // grup = același loc și la cel mult 30 m unul de altul (în fața scenei lumea e împrăștiată pe zeci de metri)
    const groups: Here[][] = []
    for (const f of friends) {
      const id = spot(f)?.id, g = id && groups.find(g => spot(g[0])?.id === id && meters(g[0], f) <= 30)
      if (g) g.push(f); else groups.push([f])
    }
    for (const g of groups) {
      const dy = spot(g[0]) && meters(g[0], spot(g[0])!) <= 22 ? 18 : 0 // lângă eticheta locului: sub ea, nu peste
      g.sort((a, b) => a.name.localeCompare(b.name, 'ro'))
      g.forEach((f, i) => {
        const k = marks.get(f.user_id); if (!k) return
        k.ox = i * 22 - (g.length - 1) * 11; k.oy = dy
        k.m.setOffset([k.ox, k.oy - lift()])
        const last = i === g.length - 1
        k.el.classList.toggle('nolb', !last)
        if (last) k.lb.innerHTML = `<b>${esc(list(g.map(x => first(x.name))))}</b><span>${esc(g.length > 1 && g.every(x => x.activity === f.activity) ? where(f) : g.length > 1 ? 'la ' + (spot(f)?.name ?? '') : status(f))}</span>`
      })
    }
  }
  const zoomed = () => { const z = map.getZoom(); for (const k of marks.values()) { k.el.classList.toggle('compact', z < 16.2); k.el.classList.toggle('tiny', z < 15.3) } }
  map.on('zoom', zoomed)
  // eticheta stă deasupra capului: cât de înalt se vede omul pe ecran la zoom-ul și înclinarea de acum
  function lift() {
    const pxPerM = (512 * 2 ** map.getZoom()) / (40075016 * Math.cos((map.getCenter().lat * Math.PI) / 180))
    return Math.min(140, FIG_M * pxPerM * Math.sin((map.getPitch() * Math.PI) / 180))
  }
  const relift = () => { const l = lift(); for (const k of marks.values()) k.m.setOffset([k.ox, k.oy - l]) }
  map.on('zoom', relift); map.on('pitch', relift)
  function figs() {
    ctx.figures?.(shown ? [...marks].map(([id, k]) => { const p = k.m.getLngLat(); return { id, lng: p.lng, lat: p.lat, color: hue(id), a: k.a } }) : [])
  }

  // ---------- întâlnirea ----------
  const meetEl = Object.assign(document.createElement('button'), { type: 'button', className: 'meet' })
  meetEl.addEventListener('click', e => { e.stopPropagation(); openMeetup() })
  const meetPin = Object.assign(document.createElement('div'), { className: 'pin' }); meetPin.append(meetEl)
  const meetMark = new maplibregl.Marker({ element: meetPin, anchor: 'bottom', subpixelPositioning: true }).setLngLat([0, 0])
  const meetName = (m: Meetup) => placeOf(m.place_id)?.name ?? 'Punctul ales'
  const left = (m: Meetup) => Math.round((Date.parse(m.at) - clock()) / 60000)
  const when = (m: Meetup) => { const l = left(m); return l > 0 ? `peste ${l} min` : l >= -2 ? 'acum' : `a fost acum ${-l} min` }
  const going = () => meetup ? friends.filter(f => meetup!.members.includes(f.user_id) || meetup!.created_by === f.user_id) : []

  function drawMeetup() {
    const src = map.getSource('meet-lines') as maplibregl.GeoJSONSource | undefined
    if (!meetup) { meetMark.remove(); src?.setData({ type: 'FeatureCollection', features: [] }); return }
    const m = meetup
    meetMark.setLngLat([m.lng, m.lat]).addTo(map)
    meetEl.setAttribute('aria-label', `Întâlnire la ${meetName(m)}, ${hhmm(Date.parse(m.at))}, ${when(m)}`)
    meetEl.innerHTML = `<span class="flag">${svg(ICON.pin, 18)}</span><span class="ml"><b>${hhmm(Date.parse(m.at))}</b><span>${esc(when(m))}</span></span>${going().length ? `<span class="stack">${going().slice(0, 3).map(f => av(f, 'xs')).join('')}</span>` : ''}`
    // drumul fiecăruia până la întâlnire, punctat, în culoarea lui (al meu în albastru)
    const me = ctx.me(), feats: Feature[] = []
    const add = (from: LngLat, color: string) => { if (meters(from, m) > ARRIVED_M) feats.push({ type: 'Feature', properties: { color }, geometry: { type: 'LineString', coordinates: walkRoute(from, m) } }) }
    if (me) add(me, THEME.me)
    if (shown) for (const f of going()) if (!stale(f)) add(f, hue(f.user_id))
    src?.setData({ type: 'FeatureCollection', features: feats })
  }

  function openMeetup() {
    if (!meetup) return
    const m = meetup, me = ctx.me(), l = left(m)
    const row = (avatar: string, name: string, from: LngLat | null, extra = '') => {
      if (!from) return ''
      const d = meters(from, m), w = walkMin(from, m)
      const st = d <= ARRIVED_M ? '<span class="st ok">a ajuns</span>'
        : l > 0 && w > l + 1 ? `<span class="st mid">${mins(w)} min · întârzie ~${mins(w - l)}</span>`
        : `<span class="st">${mins(w)} min pe jos${extra}</span>`
      return `<li>${avatar}<span class="nm">${esc(name)}</span>${st}</li>`
    }
    const html = `
      <div class="head">
        <div><h2 class="name">${esc(meetName(m))}</h2><p class="meta">Întâlnire · ${hhmm(Date.parse(m.at))} · ${esc(when(m))}</p></div>
        ${xBtn('Închide fișa')}
      </div>
      ${m.note ? `<p class="note">${esc(m.note)}</p>` : ''}
      <ul class="crew">
        ${row('<span class="av you" aria-hidden="true">TU</span>', 'Tu', me)}
        ${going().map(f => row(av(f, 'sm'), f.name, f, stale(f) ? ` · văzut acum ${ago(f)} min` : '')).join('')}      </ul>
      <div class="actions"><button class="btn primary" data-m="go" type="button">Du-mă acolo</button></div>`
    const was = openMeet
    openF = null; openMeet = true
    ctx.openSheet(html, el => el.querySelector('[data-m=go]')?.addEventListener('click', () => { const me = ctx.me(); if (me) ctx.route(walkRoute(me, m), meetName(m)) }), onClose)
    if (!was) ctx.focus(m, 17.6)
  }

  // ---------- fișa prietenului ----------
  const onClose = () => { openF = null; openMeet = false }
  function open(id: string, fly = true) {
    const f = friends.find(x => x.user_id === id); if (!f || picking) return
    const me = ctx.me(), w = me ? walkMin(me, f) : null, inMeet = !!meetup && going().includes(f)
    const html = `
      <div class="head">
        <div class="who">${av(f, 'lg')}<div><h2 class="name">${esc(f.name)}</h2><p class="meta">${esc(status(f))}</p></div></div>
        ${xBtn('Închide fișa')}
      </div>
      ${w != null ? `<div class="now">
        <p class="big" aria-label="${mins(w)} minute pe jos"><span class="walk">${svg(ICON.walk, 22)}</span>${mins(w)}<small>MIN</small></p>
        <p class="later">Pe jos până la ${esc(first(f.name))}<br><b>${stale(f) ? `văzut acum ${ago(f)} min` : 'poziție live'}</b></p>
      </div>` : ''}
      ${inMeet && meetup ? `<button class="row" data-a="meetup" type="button">${svg(ICON.pin, 16)}<span>Vine la întâlnire · <b>${esc(meetName(meetup))}, ${hhmm(Date.parse(meetup.at))}</b></span></button>` : ''}
      <div class="actions">
        <button class="btn primary" data-a="go" type="button">Du-mă la ${esc(first(f.name))}</button>
        <button class="btn" data-a="meet" type="button">Ne vedem</button>
      </div>`
    const changed = openF !== id
    openF = id; openMeet = false
    ctx.openSheet(html, el => el.querySelectorAll<HTMLButtonElement>('[data-a]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.a!
      if (a === 'meetup') return openMeetup()
      const action = a as 'go' | 'meet'
      ctx.send({ type: 'friendAction', payload: { user_id: f.user_id, action } })
      const me = ctx.me()
      if (action === 'go' && me) ctx.route(walkRoute(me, f), first(f.name))
      // în aplicație, „Ne vedem” îl decide aplicația (POST /api/meetup); singură, harta te lasă să alegi locul
      if (action === 'meet' && local) startPick()
    })), onClose)
    if (changed) ctx.send({ type: 'friendClicked', payload: { user_id: id } })
    if (changed && fly) ctx.focus(f, 17.4)
  }

  // ---------- alegerea locului de întâlnire ----------
  const pickEl = Object.assign(document.createElement('div'), { className: 'pick', hidden: true })
  pickEl.setAttribute('role', 'dialog'); pickEl.setAttribute('aria-label', 'Alege locul întâlnirii')
  document.body.append(pickEl)
  function startPick() {
    if (picking) return
    ctx.closeSheet()
    const me = ctx.me()
    const people = [...(me ? [me] : []), ...friends.filter(f => !stale(f))]
    const best = meetSpot(people, ctx.places())[0]
    suggestion = best?.place_id ?? null
    const sp = placeOf(suggestion)
    picking = true
    document.body.classList.add('picking')
    if (suggestion) ctx.tag(suggestion)?.classList.add('sug')
    pickEl.innerHTML = `
      <div class="top"><div><b>Unde vă vedeți?</b><span>Atinge un loc pe hartă</span></div>
      ${xBtn('Renunță')}</div>
      ${sp && best ? `<button class="sugg" type="button">${svg(ICON.spark, 16)}<span><b>${esc(sp.name)}</b> · cel mult ${mins(best.max_min)} min pentru oricine</span></button>` : ''}`
    pickEl.hidden = false
    // de sus se vede tot grupul și sugestia
    if (sp) map.easeTo({ center: [sp.lng, sp.lat], zoom: Math.min(map.getZoom(), 16.4), duration: ctx.calm ? 0 : 900 })
    pickEl.querySelector('.x')!.addEventListener('click', endPick)
    pickEl.querySelector('.sugg')?.addEventListener('click', () => sp && finish({ place_id: sp.id, lng: sp.lng, lat: sp.lat }))
  }
  function endPick() {
    if (!picking) return
    picking = false
    document.body.classList.remove('picking')
    if (suggestion) ctx.tag(suggestion)?.classList.remove('sug')
    pickEl.hidden = true
  }
  function finish(pt: { place_id: string | null; lng: number; lat: number }) {
    endPick()
    ctx.send({ type: 'meetupPicked', payload: pt })
    if (!local) return
    // peste ~20 min, rotunjit la 5: destul cât să ajungă toți
    const at = Math.ceil((clock() + 20 * 60000) / 300000) * 300000
    meetup = { id: 'local-' + at, created_by: 'me', members: friends.filter(f => !stale(f)).map(f => f.user_id), ...pt, at: new Date(at).toISOString(), note: null, status: 'open', created_at: new Date().toISOString() }
    drawMeetup(); openMeetup()
  }
  map.on('click', e => {
    if (!picking || map.queryRenderedFeatures(e.point, { layers: ['blocks'] }).length) return // pe clădire: select() ia locul
    finish({ place_id: null, lng: e.lngLat.lng, lat: e.lngLat.lat })
  })
  addEventListener('keydown', e => e.key === 'Escape' && endPick())

  // ---------- date ----------
  function set(all: Friend[]) {
    friends = all.filter(inside)
    for (const [id, k] of marks) if (!friends.some(f => f.user_id === id)) { k.m.remove(); marks.delete(id) }
    friends.forEach(upsert)
    layout(); zoomed(); figs(); drawMeetup()
    if (openF) friends.some(f => f.user_id === openF) ? open(openF, false) : ctx.closeSheet()
    else if (openMeet) openMeetup()
  }

  /** Fără aplicație: prietenii simulați (sim-*) direct din friend_positions, live. */
  async function startLive() {
    const db = ctx.db
    if (!db) return
    const rows = new Map<string, Friend>()
    const r = await db.from('friend_positions').select('*').like('user_id', 'sim-%')
    if (r.error) return console.warn('friend_positions', r.error.message)
    if (!local) return
    for (const f of (r.data ?? []) as Friend[]) rows.set(f.user_id, f)
    set([...rows.values()])
    live = db.channel('friends').on('postgres_changes', { event: '*', schema: 'public', table: 'friend_positions' }, e => {
      const f = e.new as Friend
      if (!local || !f?.user_id?.startsWith('sim-')) return
      rows.set(f.user_id, f); set([...rows.values()])
    }).subscribe()
  }

  function install() {
    map.addSource('meet-lines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    map.addLayer({ id: 'meet-lines', type: 'line', source: 'meet-lines', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 2.5, 19, 5], 'line-dasharray': [0.1, 2], 'line-opacity': 0.9 } }, map.getLayer('route') ? 'route' : undefined)
    startLive()
  }

  return {
    install,
    /** select() îl întreabă întâi: în modul de alegere, atingerea unui loc fixează întâlnirea */
    pickPlace(id: string) { if (!picking) return false; const p = placeOf(id); if (p) finish({ place_id: p.id, lng: p.lng, lat: p.lat }); return true },
    meMoved() { drawMeetup(); if (openF && !ctx.calm) open(openF, false); else if (openMeet) openMeetup() },
    /** rândul „Ana și Mihai sunt aici” din fișa locului */
    hereHtml(place_id: string) {
      const here = friends.filter(f => !stale(f) && spot(f)?.id === place_id)
      if (!here.length) return ''
      return `<div class="here"><span class="stack">${here.slice(0, 4).map(f => av(f, 'sm')).join('')}</span><span>${esc(list(here.map(f => first(f.name))))} ${here.length > 1 ? 'sunt' : 'e'} aici</span></div>`
    },
    handle(msg: ToMapMessage): boolean {
      if (msg.type === 'setFriends') {
        if (local) { local = false; live?.unsubscribe(); live = null; meetup = null; drawMeetup() }
        set(msg.payload.friends)
      }
      else if (msg.type === 'setMeetup') { const m = msg.payload.meetup; meetup = m && m.status === 'open' ? m : null; drawMeetup(); if (openMeet) meetup ? openMeetup() : ctx.closeSheet() }
      else if (msg.type === 'pickMeetup') msg.payload.active ? startPick() : endPick()
      else if (msg.type === 'focusFriend') open(msg.payload.user_id)
      else if (msg.type === 'showFriends') {
        shown = msg.payload.visible
        for (const k of marks.values()) k.el.hidden = !shown
        figs()
        if (!shown && openF) ctx.closeSheet()
        drawMeetup()
      }
      else return false
      return true
    },
  }
}
