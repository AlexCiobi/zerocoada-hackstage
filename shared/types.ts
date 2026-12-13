// ZeroCoadă: tipurile comune (contractul). Doar Alexandru modifică.
// Import doar cu `import type { ... } from '../shared/types'`.
// Orele sunt string ISO (timestamptz din Supabase), în ora festivalului (sim_state.sim_time).

// ---------- valori fixe (contract, secțiunea 2) ----------
export type PlaceType = 'bar' | 'food' | 'wc' | 'water' | 'topup' | 'gate' | 'medical' | 'stage' | 'station'
export type Zone = 'main' | 'stage2' | 'food' | 'entrance'
export type Product = 'cola' | 'fanta' | 'apa' | 'bere' | 'pizza' | 'burger' | 'shaorma' | 'hotdog' | 'cartofi'
export type Category = 'drink' | 'food'
/** Capătul de linie, text liber (ex. „Mangalia”, „Aeroport Otopeni”). Navetele festivalului au `gara`. */
export type Destination = string
export type Scenario = 'none' | 'rain' | 'delay' | 'bar_closed' | 'finale' | 'heat'
export type ReportKind = 'long_queue' | 'out_of_stock' | 'dirty' | 'no_water' | 'other'
/** Tipurile de loc care au rând în `queues`. */
export const QUEUE_TYPES: readonly PlaceType[] = ['bar', 'food', 'wc', 'water', 'topup', 'gate']
export const PRODUCTS: readonly Product[] = ['cola', 'fanta', 'apa', 'bere', 'pizza', 'burger', 'shaorma', 'hotdog', 'cartofi']
/** Începutul nopții de festival (sim_state.sim_time la reset). */
export const FESTIVAL_START = '2027-07-10T20:00:00+03:00'

export type LngLat = { lng: number; lat: number }
export type Coord = [number, number] // [lng, lat]

// ---------- tabele (contract, secțiunea 3) ----------
export type Place = {
  id: string; type: PlaceType; name: string; lng: number; lat: number; zone: Zone
  servers: number; service_sec: number; covered: boolean; open: boolean
}
export type MenuItem = {
  id: string; place_id: string; product: Product; name: string; category: Category
  price_lei: number; prep_sec: number; vegan: boolean; in_stock: boolean
}
export type Lineup = { id: string; stage_id: string; artist: string; starts_at: string; ends_at: string }
/** O oprire de după Costinești. slug = numele fără diacritice, cu liniuțe (pentru căutare). arrives_at null = sursa nu dă ora. */
export type TransportStop = { name: string; slug: string; arrives_at: string | null }
export type Transport = {
  id: string; mode: 'train' | 'bus' | 'shuttle'; destination: Destination; departs_at: string
  from_place_id: string; capacity: number; booked: number; expected_load: number
  /** ex. „IR 1838”, „Costinești - Aeroport Otopeni”, „Navetă festival” */
  line_no: string | null; operator: string | null
  /** Stația din Costinești de unde pleacă (Costinești, Costinești Tabără, stația de autobuz). */
  from_stop: string | null
  stops: TransportStop[]
  /** De unde e orarul; is_demo = true doar la navetele inventate. schedule_date = de când e valabil orarul folosit. */
  source_url: string | null; is_demo: boolean; schedule_date: string | null
  /** capacity e o estimare (vagoane × locuri, microbuz 20, autobuz 50). */
  capacity_estimated: boolean
}
export type Queue = {
  place_id: string; people: number; wait_min: number; wait_min_15: number
  trend: 'up' | 'down' | 'flat'; updated_at: string
  /** sim = simulatorul; camera = numărat de camera de la coadă. Regula de expirare: CONTRACT §14. */
  source?: 'sim' | 'camera'
  /** Intervalul estimat de cameră (doar când source = camera). */
  people_lo?: number | null; people_hi?: number | null
  /** Ora reală (now()) a ultimei citiri de cameră; o scrie doar /api/sensor. CONTRACT §14. */
  camera_at?: string | null
}

// ---------- cozi: de unde vine cifra (CONTRACT §14) ----------
/** camera = citire de cameră proaspătă; sim = simulatorul, proaspăt; none = nu avem o estimare de încredere. */
export type QueueSrc = 'camera' | 'sim' | 'none'
// Pragurile (timp real): camera 30 s; simulatorul max(120 s, 2,5 × 60 / speed s). Sunt în api/lib/cozi.ts și în trigger-ul din shared/migrations/cozi-camera.sql.
export type SensorRequest = { place_id: string; people: number; lo?: number; hi?: number; source?: 'camera' }
export type SensorResponse = { ok: boolean; wait_min: number }
export type CrowdCell = { cell_id: string; lng: number; lat: number; people: number; updated_at: string }
export type User = { id: string; name: string; squad_code: string | null; lng: number | null; lat: number | null; updated_at: string }
export type Reservation = { id: string; user_id: string; place_id: string; eta: string; created_at: string }
export type OrderItem = { menu_item_id: string; qty: number }
export type Order = {
  id: string; user_id: string; place_id: string; items: OrderItem[]; total_lei: number
  pickup_at: string | null; status: 'new' | 'ready' | 'picked'; code: string; created_at: string
}
/** Semnal de cerere: ce ar vrea un om de la un bar (nu e comandă). Un rând per (user_id, place_id). */
export type DemandItem = { product: Product; qty: number }
export type DemandSignal = { user_id: string; place_id: string; items: DemandItem[]; updated_at: string }
/** Rând din view-ul bar_demand_5m: totalul pe produs din ultimele 5 minute. */
export type BarDemand = { place_id: string; product: Product; qty: number; users: number; last_at: string }
/** Ce întoarce rpc('set_demand'). */
export type SetDemandResult = { ok: boolean; items: DemandItem[]; cleared: boolean }
export type BookingStatus = 'active' | 'cancelled' | 'boarded' | 'no_show'
/** deposit = garanția în lei (5), blocată din wallets.balance în wallets.held cât e active. */
export type TransportBooking = {
  id: string; user_id: string; transport_id: string; slot_at: string; code: string; created_at: string
  status: BookingStatus; deposit: number; cancelled_at: string | null
}
/** Sold demo (bani simulați): fiecare om pornește cu 100 lei. held = garanții blocate. */
export type Wallet = { user_id: string; balance: number; held: number; updated_at: string }
/** Ce întorc funcțiile book_transport / cancel_booking / board_booking (supabase.rpc). */
export type BookResult =
  | {
      ok: true; booking_id?: string; code?: string; balance: number; held: number
      /** Câte schimbări mai are omul în noaptea asta (0 sau 1). Vine de la book_transport și cancel_booking. */
      changes_left?: number
      /** Doar la cancel_booking: true = era a doua rezervare, garanția de 5 lei s-a pierdut. */
      deposit_lost?: boolean
    }
  | {
      ok: false; reason: 'not_found' | 'already_booked' | 'too_late' | 'full' | 'no_funds' | 'not_active' | 'no_changes'; message: string
      /** Vine cu reason 'no_changes' (mereu 0). */
      changes_left?: number
    }
export type Report = {
  id: string; user_id: string | null; place_id: string; kind: ReportKind; text: string | null
  alert_id: string | null; created_at: string
}
export type Alert = {
  id: string; kind: ReportKind; place_id: string; title: string; detail: string | null; count: number
  status: 'open' | 'team_sent' | 'closed'; created_at: string
}
export type Message = { id: string; zone: Zone | null; title: string; body: string | null; kind: 'info' | 'offer' | 'warning'; created_at: string }
export type Sos = { id: string; user_id: string | null; lng: number | null; lat: number | null; kind: 'medical' | 'lost' | 'other'; status: 'open' | 'closed'; created_at: string }
export type SimState = {
  id: 1; running: boolean; mode: 'no_app' | 'app'; adoption: number; speed: number; scenario: Scenario
  reset_requested: boolean; sim_time: string; avg_wait_min: number; redirected: number; leaving_30: number
}
export type SimRun = {
  id: string; kind: 'forward' | 'compare'; scenario: Scenario; minutes: number
  params: { place_id?: string; adoption?: number }; status: 'pending' | 'done'
  result: ForwardResult | CompareResult | null; created_at: string
}

// ---------- calculul (contract, secțiunea 4) ----------
/** Exact unul dintre products / category / place_type / place_id. */
export type Cerere = {
  products?: Product[]
  category?: Category
  place_type?: PlaceType
  place_id?: string
  position: LngLat
  max_price?: number
  vegan?: boolean
  now: string
}
export type Stare = { places: Place[]; menu_items: MenuItem[]; queues: Queue[]; reservations: Reservation[]; queue_src?: Record<string, QueueSrc> }
export type Optiune = {
  place_id: string; name: string; label: string; menu_item_ids: string[]
  walk_min: number; queue_min: number; prep_min: number; total_min: number
  price_lei: number | null; route: Coord[]
  /** Coada e măsurată live de cameră: interval de oameni. */
  camera?: { lo: number; hi: number }
  /** De unde e coada (CONTRACT §14). none = coada nu e cunoscută: queue_min = 0, total_min = drum + preparare, arată „coadă necunoscută”. */
  queue_src?: QueueSrc
}
export type Engine = {
  fastest(cerere: Cerere, stare: Stare): Optiune[]
  route(from: LngLat, to: LngLat): Coord[]
  walkMin(from: LngLat, to: LngLat): number
}

// ---------- API (contract, secțiunea 5) ----------
export type FastestRequest = Omit<Cerere, 'now'> & { user_id: string }
export type FastestResponse = { options: Optiune[] }
export type GoRequest = { user_id: string; place_id: string; eta: string }
/** cards (opțional, doar la assistant): fișele arătate atunci, ca modelul să știe la ce loc se referă „acolo”. */
export type ChatMessage = { role: 'user' | 'assistant'; content: string; cards?: Card[] }
/** fast: doar calea fără model (bara de pe Acum); dacă nu se poate, răspunsul vine gol și aplicația deschide chatul. */
export type ChatRequest = { messages: ChatMessage[]; user_id: string; position: LngLat; fast?: boolean }
/** source: de unde a venit răspunsul (rapid = fără model, cache, qwen, claude, salvat, filtru = vulgar/droguri/hărțuire, fără model). */
export type ChatResponse = { reply: string; cards: Card[]; source?: 'rapid' | 'cache' | 'qwen' | 'claude' | 'salvat' | 'filtru'; basis?: ChatBasis }
/** Pe ce se sprijină cifrele răspunsului, afișat distinct în chat: date = măsurat sau fix (cameră, meniu, program, mers),
 *  simulare = estimat de simulator (cozi sim, lume, prognoză, taxi, cât de plină e o plecare), rezerva = text salvat, fără model și fără calcul. */
export type ChatBasis = 'date' | 'simulare' | 'rezerva'
export type ReportRequest = { user_id: string; place_id: string; kind: ReportKind; text?: string }
export type ReportResponse = { ok: boolean; alert_id?: string; duplicate?: boolean }
export type PlanRequest = { scenario: Scenario; result: ForwardResult }
export type PlanResponse = { summary: string; actions: { title: string; detail: string; place_id?: string }[] }

export type Card =
  | { type: 'place'; option: Optiune }
  | { type: 'transport'; transport_id: string; text: string }
  | { type: 'lineup'; artist: string; starts_at: string; stage_id: string }
  | { type: 'plan'; steps: { time: string; text: string; place_id?: string }[] }

// ---------- prieteni și întâlniri (contract, secțiunea 11; tabelele din shared/migrations/prieteni.sql) ----------
/** Ce face omul acum. out = n-a ajuns, gate = la coadă la poartă, stage = la o scenă, queue = la coadă (bar, toaletă...), walk = pe drum. */
export type FriendActivity = 'out' | 'gate' | 'stage' | 'queue' | 'walk' | 'food' | 'bars' | 'chill' | 'left'
/** Un rând din friend_positions. lng/lat null = nu e în festival. Id-urile sim-* sunt prieteni simulați (scriși de sim/). */
export type Friend = {
  user_id: string; name: string; lng: number | null; lat: number | null
  place_id: string | null; activity: FriendActivity; sharing: boolean; updated_at: string
}
export type Meetup = {
  id: string; created_by: string; members: string[]; place_id: string | null
  lng: number; lat: number; at: string; note: string | null; status: 'open' | 'done' | 'cancelled'; created_at: string
}
/** POST /api/meetup: cel mai bun loc de întâlnire pentru tine și prietenii aleși (cel mai mic drum maxim, ocolind aglomerația). */
export type MeetupRequest = { user_id: string; position: LngLat; friend_ids?: string[]; place_type?: PlaceType }
export type MeetupSuggestion = {
  place_id: string; name: string; lng: number; lat: number
  max_walk_min: number; walks: { user_id: string; name: string; walk_min: number }[]; crowd: number
}

// ---------- mesajele hărții (contract, secțiunea 6) ----------
type Msg<T extends string, P = undefined> = { source: 'zerocoada'; type: T; payload: P }
export type ToMapMessage =
  | Msg<'setPosition', LngLat>
  | Msg<'showRoute', { place_id: string; route: Coord[] }>
  | Msg<'clearRoute'>
  | Msg<'focusPlace', { place_id: string }>
  | Msg<'setFilter', { types: PlaceType[] }>
  | Msg<'setFriends', { friends: Friend[] }>          // toată lista, la fiecare schimbare (realtime pe friend_positions)
  | Msg<'showFriends', { visible: boolean }>
  | Msg<'focusFriend', { user_id: string }>
  | Msg<'setMeetup', { meetup: Meetup | null }>        // null = ascunde pinul de întâlnire
  | Msg<'pickMeetup', { active: boolean }>             // harta intră în modul „apasă unde vă vedeți”
export type FromMapMessage =
  | Msg<'ready'>
  | Msg<'positionChanged', LngLat>
  | Msg<'placeClicked', { place_id: string }>
  | Msg<'placeAction', { place_id: string; action: 'go' | 'order' | 'report'; kind?: ReportKind; text?: string }>
  | Msg<'placeOpened', { place_id: string }>
  | Msg<'placeClosed'>
  | Msg<'friendClicked', { user_id: string }>
  | Msg<'friendAction', { user_id: string; action: 'go' | 'meet' }>  // „Du-mă la el” / „Ne vedem”
  | Msg<'meetupPicked', { lng: number; lat: number; place_id: string | null }>
export type MapMessage = ToMapMessage | FromMapMessage

// ---------- simulatorul (contract, secțiunea 7) ----------
export type Kpi = { avg_wait_min: number; max_wait_min: number; worst_place_id: string; people_leaving_30: number }

/** Câtă lume e și unde, acum. Scris de sim/ la ~5 s în Supabase Storage: config/live.json. Citit de api/ (chat) și oricine vrea cifre pe zone.
 *  Cifrele sunt oameni reali (60.000 pe zi): 3.000 simulați × scale 20. Tabelele crowd și queues rămân în oameni simulați. Porțile se deschid la 16:00. */
export type LiveCounts = {
  sim_time: string
  scale: number        // 1 om simulat = scale oameni reali (20); toate numărătorile de aici sunt deja înmulțite
  total: number        // câți au bilet azi (60.000)
  not_arrived: number  // încă n-au venit
  at_gates: number     // la coadă la porți
  inside: number       // în festival acum
  left: number         // au plecat (sau stau la transport)
  walking: number      // merg spre un bar/toaletă/mâncare
  in_queues: number    // la coadă înăuntru (bar, mâncare, toaletă, apă, încărcare)
  leaving_30: number   // câți pleacă în următoarele 30 de minute (pentru taxi și transport)
  stages: { stage_id: string; people: number; artist: string | null }[] // publicul din fața fiecărei scene
  areas: { food: number; bars: number; chill: number }                  // cei care stau (nu la coadă) lângă mâncare, baruri, restul
  places: { place_id: string; queue: number; wait_min: number }[]
  updated_at: string
}
export type ForwardResult = {
  before: Kpi; after: Kpi
  per_place: { place_id: string; wait_before: number; wait_after: number }[]
  transport: { transport_id: string; expected_load: number; capacity: number }[]
}
export type CompareResult = { no_app: { t: string; avg_wait: number }[]; app: { t: string; avg_wait: number }[]; adoption: number }

// ---------- componenta de chat (contract, secțiunea 8) ----------
export type ChatScreenProps = {
  userId: string
  position: LngLat
  apiUrl: string
  onShowOnMap: (option: Optiune) => void
}

/** GET /api/acasa?lng=&lat= : tot ce arată prima pagină (tabul Acum), calculat din sim + engine. */
export type AcasaKind = 'drink' | 'food' | 'wc' | 'water'
export type AcasaResponse = {
  now: string
  /** Setul care se cântă acum (sau null între seturi) și următorul. */
  live: { artist: string; stage_id: string; starts_at: string; ends_at: string } | null
  next: { artist: string; stage_id: string; starts_at: string; ends_at: string } | null
  /** Cât de plin e festivalul: 0 = liber, 1 = plin (media cozilor la baruri și mâncare). */
  pulse: { level: number; label: 'liniștit' | 'animat' | 'aglomerat' | 'plin'; trend: 'up' | 'down' | 'flat' }
  /** Cel mai rapid loc pentru fiecare nevoie de bază. Optiune completă, ca „Du-mă acolo” să meargă direct. */
  quick: { kind: AcasaKind; label: string; option: Optiune | null; wait_in_15: number | null }[]
  /** Un singur sfat, calculat din program + prognoza cozilor (nu din model). */
  tip: { title: string; body: string; kind?: AcasaKind } | null
  /** Ultima plecare spre gară din noaptea asta. */
  last_ride: { departs_at: string; mode: Transport['mode']; destination: Destination } | null
}

// ---------- prognoza zilei (contract, secțiunea 13): config/forecast.json, scris de sim/ ----------
export type WaitStat = { min: number; avg: number; max: number } // minute de coadă pe tipul de loc (cel mai liber / media / cel mai plin)
export type Forecast = {
  made_at: string; scenario: Scenario; step_min: number
  slots: { t: string; inside: number; stage_main: number; stage_2: number; artist_main: string | null; artist_2: string | null
    at_gates: number; leaving_30: number; bar: WaitStat; food: WaitStat; wc: WaitStat; gate: WaitStat }[]
}

// ---------- taxi (Bolt, Uber), contract secțiunea 12 ----------
export type TaxiQuote = {
  partner: 'Bolt' | 'Uber'
  pickup: { name: string; lng: number; lat: number; walk_min: number | null } // zona de taxi, lângă Poarta A
  destination: string        // ce a cerut omul, ex. „Constanța”
  wait_min: number           // cât aștepți mașina acum (din cererea calculată de simulator)
  surge: number              // 1 = preț normal
  price_lo: number; price_hi: number // lei
  ride_min: number           // cât durează drumul
}
export type TaxiResponse = { quotes: TaxiQuote[]; leaving_30: number; tip: string }
