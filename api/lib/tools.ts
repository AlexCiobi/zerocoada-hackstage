// Funcțiile pe care le poate chema Claude în /api/chat. Cifrele vin din Supabase și din engine, niciodată din model.
import { db, hhmm, loadStare } from './db'
import { fastest, walkMin } from './engine'
import { addReport } from './report'
import { productsIn } from './fallback'
import { adapost } from './adapost'
import type { Tool } from './claude'
import type { Card, Cerere, LngLat, Stare, Product, Category, PlaceType, ReportKind, Transport, Lineup } from '../../shared/types'
import { PRODUCTS } from '../../shared/types'

// transport v2: destination e capătul de linie real („Aeroport Otopeni”, „Constanța Gară”), nu cheia din aplicație.
// Cheia omului -> ce căutăm în opririle plecării (aceeași regulă ca în sim/src/world.ts, WANT).
const WANT: Record<string, string[]> = { bucuresti: ['otopeni', 'baneasa', 'bucuresti'], constanta: ['constanta'], mangalia: ['mangalia'] }
const slug = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
async function upcomingTo(dest: string, after: string): Promise<{ rows: Transport[]; error: unknown }> {
  const { data, error } = await db.from('transport').select('*').gte('departs_at', after).order('departs_at').limit(400)
  const rows = ((data ?? []) as Transport[]).filter((t) => dest === 'gara'
    ? t.destination === 'gara'
    : (WANT[dest] ?? [dest]).some((w) => slug(t.destination).includes(w) || (t.stops ?? []).some((st) => st.slug.includes(w))))
  return { rows, error }
}

export type Ctx = { userId: string; position: LngLat; now: string; cards: Card[]; stare?: Stare }

const MODE: Record<string, string> = { train: 'Tren', bus: 'Autobuz', shuttle: 'Navetă' }
/** Recomandăm prima plecare sub 80% plină (contract: sub capacitate; lăsăm loc de rezerve). */
const roomy = (t: Transport) => t.expected_load < t.capacity * 0.8

const getStare = async (ctx: Ctx) => (ctx.stare ??= await loadStare(ctx.now))

export const TOOLS: Tool[] = [
  {
    name: 'cauta_cel_mai_rapid',
    description: 'Găsește cele mai rapide 3 locuri (drum + coadă la sosire + preparare) de la poziția omului. Trimite EXACT UNUL dintre products, category, place_type, place_id. Pentru mai multe produse în același loc pune-le pe toate în products.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        products: { type: 'array', items: { type: 'string', enum: [...PRODUCTS] }, description: 'produse exacte, ex. ["bere","hotdog"]' },
        category: { type: 'string', enum: ['drink', 'food'], description: 'când omul vrea „ceva de băut/mâncat” fără produs anume' },
        place_type: { type: 'string', enum: ['wc', 'water', 'topup', 'medical', 'gate', 'station'], description: 'toaletă, apă gratuită, încărcare brățară, medical, poartă, gară' },
        place_id: { type: 'string', description: 'un loc anume, ex. bar-2' },
        max_price: { type: 'number', description: 'preț maxim în lei' },
        vegan: { type: 'boolean' },
      },
    },
  },
  {
    name: 'meniu',
    description: 'Meniul unui loc: produse, prețuri, ce s-a terminat, plus coada de acum.',
    input_schema: { type: 'object', additionalProperties: false, properties: { place_id: { type: 'string' } }, required: ['place_id'] },
  },
  {
    name: 'program_artisti',
    description: 'Programul scenelor: cine cântă acum și cine urmează.',
    input_schema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'transport',
    description: 'Următoarele plecări spre o destinație, cu cât de pline vor fi și recomandarea.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['destination'],
      properties: { destination: { type: 'string', enum: ['gara', 'constanta', 'mangalia', 'bucuresti'] } },
    },
  },
  {
    name: 'raporteaza',
    description: 'Raportează o problemă la un loc (coadă mare, produs terminat, murdar, nu curge apa).',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['place_id', 'kind'],
      properties: {
        place_id: { type: 'string' },
        kind: { type: 'string', enum: ['long_queue', 'out_of_stock', 'dirty', 'no_water', 'other'] },
        text: { type: 'string' },
      },
    },
  },
  {
    name: 'adapost',
    description: 'Când plouă sau omul vrea să se adăpostească: îi dă LUI un loc acoperit anume, împărțind oamenii proporțional între adăposturi ca să nu meargă toți în același loc.',
    input_schema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'plan_noapte',
    description: 'Face planul serii pe ore: artiștii pe care vrea să-i vadă, când să mănânce ca să nu-i rateze și cu ce pleacă acasă.',
    input_schema: {
      type: 'object', additionalProperties: false, required: ['artisti'],
      properties: {
        artisti: { type: 'array', items: { type: 'string' }, description: 'numele artiștilor; dacă omul nu le știe, cheamă întâi program_artisti' },
        mancare: { type: 'string', enum: [...PRODUCTS], description: 'ce vrea să mănânce; lipsă = orice mâncare' },
        destinatie: { type: 'string', enum: ['gara', 'constanta', 'mangalia', 'bucuresti'] },
      },
    },
  },
]

type In = Record<string, unknown>

export async function runTool(name: string, input: In, ctx: Ctx): Promise<string> {
  switch (name) {
    case 'cauta_cel_mai_rapid': {
      const c: Cerere = { position: ctx.position, now: ctx.now }
      // Exact un câmp de căutare (contract, secțiunea 4); ordinea dă prioritatea dacă modelul trimite mai multe.
      if (typeof input.place_id === 'string') c.place_id = input.place_id
      else if (Array.isArray(input.products) && input.products.length) c.products = input.products as Product[]
      else if (input.category === 'drink' || input.category === 'food') c.category = input.category as Category
      else if (typeof input.place_type === 'string') c.place_type = input.place_type as PlaceType
      else return 'Eroare: trimite unul dintre products, category, place_type, place_id.'
      if (typeof input.max_price === 'number') c.max_price = input.max_price
      if (input.vegan === true) c.vegan = true
      const opts = fastest(c, await getStare(ctx))
      for (const option of opts) ctx.cards.push({ type: 'place', option })
      if (!opts.length) return 'Niciun loc deschis nu are asta acum.'
      return JSON.stringify(opts.map(({ route, menu_item_ids, camera, ...o }) => ({ ...o, ...(camera ? { coada_masurata_de_camera: `${camera.lo}-${camera.hi} oameni` } : {}) })))
    }
    case 'meniu': {
      const id = String(input.place_id)
      const s = await getStare(ctx)
      const place = s.places.find((p) => p.id === id)
      if (!place) return `Nu există locul ${id}.`
      const items = s.menu_items.filter((m) => m.place_id === id)
        .map((m) => ({ name: m.name, price_lei: m.price_lei, vegan: m.vegan, in_stock: m.in_stock, prep_min: Math.round(m.prep_sec / 6) / 10 }))
      const q = s.queues.find((x) => x.place_id === id)
      return JSON.stringify({ name: place.name, open: place.open, wait_min: q?.wait_min ?? 0, ...(q?.source === 'camera' ? { coada_masurata_de_camera: `${q.people_lo ?? q.people}-${q.people_hi ?? q.people} oameni` } : {}), items })
    }
    case 'program_artisti': {
      const { data, error } = await db.from('lineup').select('*').order('starts_at')
      if (error) return 'Eroare la citirea programului.'
      const rows = (data ?? []) as Lineup[]
      const now = new Date(ctx.now).getTime()
      const upcoming = rows.filter((l) => new Date(l.ends_at).getTime() > now)
      for (const l of upcoming.slice(0, 3)) ctx.cards.push({ type: 'lineup', artist: l.artist, starts_at: l.starts_at, stage_id: l.stage_id })
      return JSON.stringify(upcoming.map((l) => ({
        artist: l.artist, stage_id: l.stage_id, start: hhmm(l.starts_at), end: hhmm(l.ends_at),
        acum: new Date(l.starts_at).getTime() <= now,
      })))
    }
    case 'transport': {
      const dest = String(input.destination)
      const { rows: all, error } = await upcomingTo(dest, ctx.now)
      if (error) return 'Eroare la citirea transportului.'
      const s = await getStare(ctx)
      // Doar plecările pe care le mai prinzi pe jos (drum + 3 min rezervă).
      const reach = (t: Transport) => { const p = s.places.find((x) => x.id === t.from_place_id); return !p || new Date(t.departs_at).getTime() >= new Date(ctx.now).getTime() + (walkMin(ctx.position, p) + 3) * 60_000 }
      const rows = all.filter(reach).slice(0, 6)
      if (!rows.length) return `Nu mai sunt plecări spre ${dest} pe care să le mai prinzi în noaptea asta.`
      const best = rows.find(roomy) ?? rows.find((t) => t.expected_load < t.capacity) ?? rows[0]
      const from = s.places.find((p) => p.id === best.from_place_id)
      const walk = from ? walkMin(ctx.position, from) : null
      ctx.cards.push({ type: 'transport', transport_id: best.id, text: `${MODE[best.mode] ?? best.mode} ${hhmm(best.departs_at)} spre ${best.destination === 'gara' ? 'gară' : best.destination}` + (walk != null ? `, ${Math.round(walk)} min pe jos până la plecare` : '') })
      return JSON.stringify({
        recomandat: best.id, mers_pana_la_plecare_min: walk,
        plecari: rows.map((t) => ({ id: t.id, mode: MODE[t.mode] ?? t.mode, ora: hhmm(t.departs_at), plin_procent: Math.round((t.expected_load / t.capacity) * 100) })),
      })
    }
    case 'raporteaza': {
      const place_id = String(input.place_id)
      const text = input.text ? String(input.text) : undefined
      const r = await addReport({ user_id: ctx.userId, place_id, kind: input.kind as ReportKind, text })
      const head = r.alert_id ? 'Raportat. Echipa festivalului a primit deja alerta.' : 'Raportat. Mulțumim!'
      // Omul tot are nevoie de ce căuta: îi dăm direct alternativele (alt loc de același fel, fără cel raportat).
      const s = await getStare(ctx)
      const place = s.places.find((p) => p.id === place_id)
      if (!place) return head
      const prods = productsIn(text ?? '') as Product[]
      const c: Cerere = { position: ctx.position, now: ctx.now, ...(prods.length && (place.type === 'bar' || place.type === 'food') ? { products: prods } : { place_type: place.type }) }
      const alt = fastest(c, s).filter((o) => o.place_id !== place_id).slice(0, 3)
      for (const option of alt) ctx.cards.push({ type: 'place', option })
      return alt.length ? `${head} Alternative (deja arătate omului în fișe): ${alt.map((o) => `${o.name} ${Math.round(o.total_min)} min`).join(', ')}.` : head
    }
    case 'adapost': {
      const a = await adapost(ctx.userId, ctx.position, ctx.now, await getStare(ctx))
      if (!a) return 'Niciun loc acoperit liber la mai puțin de 8 minute. Spune-i să meargă spre cea mai apropiată poartă sau gară.'
      ctx.cards.push({ type: 'place', option: a.option })
      return JSON.stringify({ adapostul_lui: a.option.name, place_id: a.option.place_id, minute_pe_jos: Math.round(a.option.walk_min), locuri_libere: a.free, alte_adaposturi_pentru_ceilalti: a.others })
    }
    case 'plan_noapte': {
      const names = (Array.isArray(input.artisti) ? input.artisti : []).map((a) => String(a).toLowerCase())
      const { data } = await db.from('lineup').select('*').order('starts_at')
      const sets = ((data ?? []) as Lineup[]).filter((l) => names.some((n) => l.artist.toLowerCase().includes(n)) && l.ends_at > ctx.now)
      if (!sets.length) return 'Nu am găsit artiștii ăștia în programul rămas. Cheamă program_artisti ca să vezi numele.'
      const steps: { time: string; text: string; place_id?: string }[] = []
      const s0 = await getStare(ctx)
      const food = fastest({ position: ctx.position, now: ctx.now, ...(input.mancare ? { products: [input.mancare as Product] } : { category: 'food' as Category }) }, s0)[0]
      if (food) {
        const eatAt = new Date(Math.max(new Date(ctx.now).getTime(), new Date(sets[0].starts_at).getTime() - (food.total_min + 15) * 60_000)).toISOString()
        steps.push({ time: hhmm(eatAt), text: `${food.label} la ${food.name} (${Math.round(food.total_min)} min cu tot cu coada)`, place_id: food.place_id })
      }
      for (const l of sets) steps.push({ time: hhmm(l.starts_at), text: `${l.artist} la ${l.stage_id === 'stage-main' ? 'scena mare' : 'scena 2'}`, place_id: l.stage_id })
      if (input.destinatie) {
        const after = sets[sets.length - 1].ends_at
        const tr = (await upcomingTo(String(input.destinatie), after)).rows.slice(0, 10)
        const best = ((tr ?? []) as Transport[]).find(roomy) ?? (tr ?? [])[0] as Transport | undefined
        if (best) steps.push({ time: hhmm(best.departs_at), text: `${best.mode === 'train' ? 'Trenul' : best.mode === 'bus' ? 'Autobuzul' : 'Naveta'} spre ${input.destinatie}`, place_id: best.from_place_id })
      }
      ctx.cards.push({ type: 'plan', steps })
      return JSON.stringify(steps)
    }
    default:
      return `Funcție necunoscută: ${name}`
  }
}
