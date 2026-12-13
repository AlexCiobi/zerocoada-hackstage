// Locurile și decorul ca modele 3D (map/models/*.pipe → sculta → public/models/*.glb), desenate cu three.js peste hartă.
// telefon (deget) = ~20 cadre/s pentru mulțime, desktop ~30: pasul 1 din HANDOFF "De făcut" 1, fără test pe telefon real
const FRAME_MS = matchMedia('(pointer: coarse)').matches ? 50 : 33
// Materialele cu nume au rol: „queue” arată doar dacă locul e deschis, „paint” culoarea locului / a obiectului; restul rămân cum vin din model.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import * as maplibregl from 'maplibre-gl'
import type { Place } from '../../shared/types'
import type { Spot, Walk } from './scene'
import { THEME } from './theme'

// aceeași mărire ca vechiul decor din scene.ts (să se vadă de pe telefon)
const S = 1.6, H = 1.35
// materialele din modele, recolorate din THEME: gri mat neutru, fără lumini proprii (stil Apple Maps dark)
const RESTYLE: Record<string, string> = {
  clay: THEME.building2, clay2: THEME.building, white: THEME.buildingLight, tent: THEME.canopy, roof: THEME.canopy, queue: THEME.canopy,
  steel: THEME.steel, alu: THEME.steel, deck: THEME.steel, edge: THEME.building, warm: THEME.building, bulb: THEME.buildingLight, lit: THEME.buildingLight,
  screen: THEME.steel, siren: THEME.building, drop: THEME.building, tank: THEME.building2, water: THEME.building, cross: THEME.bad, pine: THEME.tree, leaf: THEME.tree,
}
const PLACE_KEYS = ['stage-main', 'stage-small', 'bar', 'food', 'wc', 'water', 'topup', 'gate', 'medical', 'station']
const DECOR: Record<string, { max: number; scale: number }> = { pine: { max: 1200, scale: 1 }, lamp: { max: 200, scale: 1 }, car: { max: 400, scale: 1.25 }, person: { max: 12000, scale: 1.6 }, wheel: { max: 1, scale: 1 }, friend: { max: 32, scale: 1.75 } }
export const modelKey = (p: Place) => (p.type === 'stage' ? (p.id === 'stage-main' ? 'stage-main' : 'stage-small') : p.type)

const Y_UP_TO_Z_UP = new THREE.Matrix4().makeRotationX(Math.PI / 2)
// finisajul „machetă”: baza mai închisă (ocluzie falsă, obiectul stă pe pământ); fără contur colorat
function refine<M extends THREE.MeshStandardMaterial>(mat: M): M {
  if (mat.emissive.getHex() !== 0 || mat.userData.refined) return mat
  mat.userData.refined = true
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHgt;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 zw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        zw = instanceMatrix * zw;
      #endif
      vHgt = (modelMatrix * zw).z;`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHgt;').replace('#include <opaque_fragment>', `
      outgoingLight *= mix(0.55, 1.0, smoothstep(0.0, 2.8, vHgt));
      #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => 'refined'
  return mat
}
// un glb → câte o geometrie pe material (puține apeluri de desenare, contează pe telefon)
// culoarea unui material după tipul locului (perete / acoperiș / detaliu), altfel din RESTYLE
function tone(key: string, name: string): string | undefined {
  const k = THEME.kinds[key]; if (!k) return RESTYLE[name]
  if (name === 'clay') return '#' + new THREE.Color(k.wall).multiplyScalar(0.72).getHexString() // baza, mai închisă
  if (name === 'clay2' || name === 'white' || name === 'alu') return k.wall
  if (name === 'tent' || name === 'roof' || name === 'queue') return k.roof
  if (name === 'edge' || name === 'warm' || name === 'screen' || name === 'cross' || name === 'drop' || name === 'siren') return k.trim
  return RESTYLE[name]
}
function flatten(root: THREE.Object3D, key = ''): { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }[] {
  root.updateMatrixWorld(true)
  const byMat = new Map<string, { mat: THREE.MeshStandardMaterial; geos: THREE.BufferGeometry[] }>()
  root.traverse(n => {
    const mesh = n as THREE.Mesh; if (!mesh.isMesh) return
    const mat = mesh.material as THREE.MeshStandardMaterial
    let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a)
    g = g.applyMatrix4(mesh.matrixWorld).applyMatrix4(Y_UP_TO_Z_UP)
    const e = byMat.get(mat.name) ?? { mat, geos: [] }; e.geos.push(g); byMat.set(mat.name, e)
  })
  return [...byMat.values()].map(({ mat, geos }) => {
    const c = tone(key, mat.name)
    if (c) { mat.color.set(c); mat.emissive.set(0) }
    mat.roughness = Math.max(mat.roughness, 0.85); mat.metalness = 0 // mat, fără reflexii
    return { geo: mergeGeometries(geos)!, mat: refine(mat) }
  })
}

export function placeModels(map: maplibregl.Map, origin: { lng: number; lat: number }) {
  const k = { x: 111320 * Math.cos((origin.lat * Math.PI) / 180), y: 111320 }
  const xy = (lng: number, lat: number) => [(lng - origin.lng) * k.x, (lat - origin.lat) * k.y] as const
  const scene = new THREE.Scene(), camera = new THREE.Camera(), world = new THREE.Group()
  scene.add(world)
  // o singură lumină moale de sus (cer + lună aproape verticală)
  scene.add(new THREE.HemisphereLight('#E8EAE6', THEME.bg, 0.55))
  // luna doar luminează; fără umbre reale (costă pe telefon), clădirile au doar pata de contact de dedesubt
  const moon = new THREE.DirectionalLight('#FFFFFF', 2.2)
  scene.add(moon, moon.target)
  let framed = false
  // luna bate din același unghi peste tot festivalul: o îndreptăm spre centrul lui
  function frameShadows(places: Place[]) {
    if (framed || !places.length) return
    const pts = places.map(p => xy(p.lng, p.lat)), xs = pts.map(q => q[0]), ys = pts.map(q => q[1])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
    moon.target.position.set(cx, cy, 0); moon.position.set(cx - 220, cy - 140, 300) // din lateral-sus: fețele clădirilor primesc lumini diferite, nu par plate
    framed = true
  }

  const o = maplibregl.MercatorCoordinate.fromLngLat(origin, 0), m = o.meterInMercatorCoordinateUnits()
  // metri locali (x est, y nord, z sus) → Mercator (y spre sud)
  const base = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z).scale(new THREE.Vector3(m, -m, m))
  const parts = new Map<string, ReturnType<typeof flatten>>()
  const items = new Map<string, { root: THREE.Group; queue: THREE.MeshStandardMaterial[] }>()
  const decor = new Map<string, THREE.InstancedMesh[]>()
  let renderer: THREE.WebGLRenderer | null = null
  let want: { places: Place[]; angles: Map<string, number>; color: (p: Place) => string } | null = null
  const spots: Record<string, Spot[]> = {}

  const shadowTex = (() => { const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }), x = c.getContext('2d')!; const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })()

  function build(p: Place, key: string, i: number) {
    const root = new THREE.Group(), model = new THREE.Group(), queue: THREE.MeshStandardMaterial[] = []
    for (const { geo, mat } of parts.get(key)!) {
      let mt = mat
      if (mat.name === 'queue') { mt = mat.clone(); queue.push(mt) }
      else if (mat.name === 'paint') { mt = refine(Object.assign(mat.clone(), { userData: {} })); mt.color.set(THEME.kinds[key]?.roof ?? THEME.canopy) } // același tip = aceeași culoare (se recunoaște dintr-o privire)
      const mesh = new THREE.Mesh(geo, mt); model.add(mesh)
    }
    // umbra de contact: o pată moale sub clădire, ca să „stea” pe pământ
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3())
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(size.x * 1.3, size.y * 1.3), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }))
    shadow.position.set(c.x, c.y, 0.05)
    root.add(shadow, model)
    const [x, y] = xy(p.lng, p.lat); root.position.set(x, y, 0); root.scale.set(S, S, H)
    return { root, queue }
  }

  function syncPlaces() {
    if (!want) return
    const { places, angles } = want, seen = new Set<string>()
    frameShadows(places)
    places.forEach((p, i) => {
      const key = modelKey(p); if (!parts.has(key)) return
      let it = items.get(p.id); if (!it) { it = build(p, key, i); items.set(p.id, it); world.add(it.root) }
      seen.add(p.id)
      it.root.rotation.z = angles.get(p.id) ?? 0
      // coada se vede pe pin, nu pe acoperiș: aici doar închis/deschis
      for (const q of it.queue) q.color.set(p.open ? THEME.kinds[key]?.roof ?? THEME.canopy : THEME.closed)
    })
    for (const [id, it] of items) it.root.visible = seen.has(id)
  }

  const tmp = new THREE.Object3D(), tint = new THREE.Color()

  // mulțimea: fiecare om (după id) răsare treptat, dispare treptat, iar cei de pe alei merg continuu
  type Fig = { x: number; y: number; a: number; s: number; k: number; alive: boolean; color: THREE.Color; walk?: Walk; bob?: number }
  const figs = new Map<string, Fig>(), lines = new WeakMap<number[][], { pts: (readonly [number, number])[]; cum: number[] }>()
  function along(w: Walk, t: number): [number, number, number] {
    let c = lines.get(w.line)
    if (!c) { const pts = w.line.map(q => xy(q[0], q[1])), cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); c = { pts, cum }; lines.set(w.line, c) }
    const L = c.cum[c.cum.length - 1]
    if (L < 1) return [c.pts[0][0], c.pts[0][1], 0]
    // dus-întors pe alee: la capăt omul se întoarce
    const m = (((w.s0 + w.v * t) % (2 * L)) + 2 * L) % (2 * L), back = m > L, u = back ? 2 * L - m : m
    let i = 1; while (i < c.cum.length - 1 && c.cum[i] < u) i++
    const a = c.pts[i - 1], b = c.pts[i], seg = c.cum[i] - c.cum[i - 1] || 1, f = (u - c.cum[i - 1]) / seg
    const dx = (b[0] - a[0]) / seg, dy = (b[1] - a[1]) / seg, dir = Math.sign(w.v || 1) * (back ? -1 : 1)
    return [a[0] + (b[0] - a[0]) * f - dy * w.off, a[1] + (b[1] - a[1]) * f + dx * w.off, Math.atan2(dy * dir, dx * dir)]
  }
  function setCrowd(list: Spot[]) {
    for (const f of figs.values()) f.alive = false
    for (const sp of list) {
      const id = sp.id ?? sp.lng + ',' + sp.lat, [x, y] = xy(sp.lng, sp.lat), f = figs.get(id)
      if (f) Object.assign(f, { x, y, a: sp.a ?? 0, s: sp.s ?? 1, alive: true, walk: sp.walk, bob: sp.bob }), f.color.set(sp.color ?? THEME.crowdCalm)
      else figs.set(id, { x, y, a: sp.a ?? 0, s: sp.s ?? 1, k: 0, alive: true, color: new THREE.Color(sp.color ?? THEME.crowdCalm), walk: sp.walk, bob: sp.bob })
    }
    if (!decor.has('person')) { spots.person = []; syncDecor('person') } // creează mesh-urile (dacă modelul s-a încărcat)
  }
  // trimite la placa video doar primele n instanțe (buffer-ul e pentru max, ex. 12000: fără asta urca tot, la fiecare cadru)
  function upload(im: THREE.InstancedMesh, n: number) {
    im.count = n
    for (const a of [im.instanceMatrix, im.instanceColor]) { if (!a || !n) continue; a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true }
  }
  let lastT = 0
  /** true cât timp ceva se mișcă (atunci cerem încă un cadru) */
  function animateCrowd(now: number): boolean {
    const meshes = decor.get('person'); if (!meshes) return figs.size > 0
    const dt = Math.min(0.1, (now - (lastT || now)) / 1000), t = now / 1000, max = DECOR.person.max, sc0 = DECOR.person.scale
    lastT = now
    let n = 0, moving = false
    for (const [id, f] of figs) {
      const goal = f.alive ? 1 : 0
      if (f.k !== goal) { f.k = Math.max(0, Math.min(1, f.k + (f.alive ? dt : -dt) * 2.5)); moving = true }
      if (!f.alive && f.k === 0) { figs.delete(id); continue }
      if (n >= max) continue
      if (f.walk) { [f.x, f.y, f.a] = along(f.walk, t); moving = true }
      const sc = f.s * sc0, k = 1 - (1 - f.k) ** 3 // răsare din pământ, cu încetinire la final
      // publicul de la scena plină sare pe ritm (~2 sărituri pe secundă), fiecare cu faza lui
      const z = f.bob != null ? Math.abs(Math.sin(t * 6.4 + f.bob)) * 0.45 : 0
      if (f.bob != null) moving = true
      tmp.position.set(f.x, f.y, z); tmp.rotation.set(0, 0, f.a - Math.PI / 2); tmp.scale.set(sc, sc, sc * k); tmp.updateMatrix()
      for (const im of meshes) { im.setMatrixAt(n, tmp.matrix); if (im.userData.tinted) im.setColorAt(n, im.userData.leaf ? tint.setScalar(1) : f.color) }
      n++
    }
    for (const im of meshes) upload(im, n)
    return moving
  }
  let queued = false
  function syncDecor(kind: string) {
    const list = spots[kind] ?? [], cfg = DECOR[kind]
    if (!parts.has(kind)) return
    let meshes = decor.get(kind)
    if (!meshes) {
      meshes = parts.get(kind)!.map(({ geo, mat }) => {
        const tinted = mat.name === 'paint' || mat.name === 'leaf' || mat.name === 'pine'
        // prietenii: tricoul în culoarea lor, fără umbră (strălucește), ca să-i găsești în mulțime
        const mt = kind === 'friend' && mat.name === 'paint' ? new THREE.MeshBasicMaterial({ color: '#ffffff' }) : tinted ? refine(Object.assign(mat.clone(), { userData: {} })) : mat
        if (mat.name === 'paint') mt.color.set('#ffffff') // culoarea vine pe fiecare instanță
        const im = new THREE.InstancedMesh(geo, mt, cfg.max); im.frustumCulled = false; im.userData.tinted = tinted; im.userData.leaf = mat.name !== 'paint'
        world.add(im); return im
      })
      if (kind === 'friend') {
        // halo pe jos în culoarea prietenului (aditiv, moale), sub figură
        const c = document.createElement('canvas'); c.width = c.height = 64
        const g = c.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
        const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 3.4).translate(0, 0, 0.04), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), cfg.max)
        halo.frustumCulled = false; halo.userData.tinted = true; halo.userData.leaf = false
        world.add(halo); meshes.push(halo)
      }
      decor.set(kind, meshes)
    }
    const n = Math.min(list.length, cfg.max)
    for (let i = 0; i < n; i++) {
      const sp = list[i], [x, y] = xy(sp.lng, sp.lat), sc = (sp.s ?? 1) * cfg.scale
      tmp.position.set(x, y, 0); tmp.rotation.set(0, 0, (sp.a ?? 0) - (kind === 'person' || kind === 'friend' ? Math.PI / 2 : 0)); tmp.scale.set(sc, sc, (sp.sz ?? sp.s ?? 1) * cfg.scale); tmp.updateMatrix()
      for (const im of meshes) {
        im.setMatrixAt(i, tmp.matrix)
        // frunzișul variază ușor de la copac la copac; „paint” ia culoarea obiectului
        if (im.userData.tinted) im.setColorAt(i, im.userData.leaf ? tint.setScalar(0.8 + ((i * 37) % 11) / 25) : tint.set(sp.color ?? THEME.canopy))
      }
    }
    for (const im of meshes) upload(im, n)
  }

  const mvp = new THREE.Matrix4(), inv = new THREE.Matrix4(), shift = new THREE.Matrix4(), eye = new THREE.Vector4()
  const layer: maplibregl.CustomLayerInterface = {
    id: 'models', type: 'custom', renderingMode: '3d',
    onAdd(_m, gl) {
      renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true })
      renderer.autoClear = false
      renderer.shadowMap.enabled = false
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1
      const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.25; pm.dispose()
    },
    render(gl, args) {
      if (!renderer) return
      // shortcut: mulțimea animată cere ~30 cadre/s cât timp se vede (zoom ≥ 15.5); dacă telefonul se încinge, crește 33 ms
      if (animateCrowd(performance.now()) && !queued && map.getZoom() >= 15.5) { queued = true; setTimeout(() => { queued = false; map.triggerRepaint() }, FRAME_MS) }
      // M = proiecția hărții × metrii noștri; ochiul camerei e punctul pe care M îl trimite la infinit (0,0,1,0)
      mvp.fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(base)
      eye.set(0, 0, 1, 0).applyMatrix4(inv.copy(mvp).invert())
      if (Math.abs(eye.w) > 1e-9) camera.position.set(eye.x / eye.w, eye.y / eye.w, eye.z / eye.w)
      camera.updateMatrixWorld()
      camera.projectionMatrix.copy(mvp).multiply(shift.makeTranslation(camera.position.x, camera.position.y, camera.position.z))
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      renderer.resetState()
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight) // altfel, după rotirea telefonului, desenează în colț
      renderer.render(scene, camera)
    },
  }

  const loader = new GLTFLoader()
  const load = (key: string) => loader.loadAsync(`${import.meta.env.BASE_URL}models/${key}.glb`).then(g => { parts.set(key, flatten(g.scene, key)) }, e => console.warn('model', key, e))
  const ready = Promise.all(PLACE_KEYS.map(key => load(key).then(() => { syncPlaces(); map.triggerRepaint() })))
  // prietenii folosesc modelul omului (nu au fișier al lor)
  Promise.all(Object.keys(DECOR).filter(kind => kind !== 'friend').map(kind => load(kind).then(() => {
    if (kind === 'person' && parts.has('person')) { parts.set('friend', parts.get('person')!); syncDecor('friend') }
    syncDecor(kind); map.triggerRepaint()
  })))

  return {
    layer, ready,
    allPlaces: () => PLACE_KEYS.every(key => parts.has(key)),
    update(places: Place[], angles: Map<string, number>, color: (p: Place) => string) { want = { places, angles, color }; syncPlaces(); map.triggerRepaint() },
    /** decor static sau oameni: înlocuiește toate obiectele de tipurile din listă */
    setSpots(list: Spot[], kinds: string[]) {
      if (kinds.includes('person')) { setCrowd(list.filter(sp => sp.kind === 'person')); kinds = kinds.filter(k => k !== 'person'); list = list.filter(sp => sp.kind !== 'person') }
      for (const kd of kinds) spots[kd] = []
      for (const sp of list) (spots[sp.kind ?? ''] ??= []).push(sp)
      kinds.forEach(syncDecor); map.triggerRepaint()
    },
  }
}
