// Taxi prin parteneri (Bolt, Uber), CONTRACT §12. Timpul de așteptare și prețul ies din cererea calculată de simulator:
// câți pleacă în 30 de minute (live.json, deja la scară reală) față de câte mașini trimite fiecare partener.
import { walkMin } from './engine'
import { strip } from './db'
import type { LiveCounts, LngLat, TaxiQuote, TaxiResponse } from '../../shared/types'

/** Zona de îmbarcare (parcarea de lângă Poarta A). Andrei o pune pe hartă cu acest nume. */
export const TAXI_PICKUP = { name: 'Zona taxi Bolt / Uber (lângă Poarta A)', lng: 28.6170, lat: 43.9580 }

// destinații din jur: km pe drum și minute de mers cu mașina noaptea
const DEST: Record<string, { name: string; km: number; min: number }> = {
  costinesti: { name: 'Costinești (sat)', km: 2, min: 5 },
  gara: { name: 'Gara Costinești', km: 3, min: 7 },
  eforie: { name: 'Eforie Sud', km: 14, min: 18 },
  mangalia: { name: 'Mangalia', km: 22, min: 25 },
  neptun: { name: 'Neptun / Olimp', km: 17, min: 20 },
  constanta: { name: 'Constanța', km: 33, min: 35 },
  vama: { name: 'Vama Veche', km: 38, min: 40 },
  mamaia: { name: 'Mamaia', km: 42, min: 45 },
  aeroport: { name: 'Aeroportul Constanța (Kogălniceanu)', km: 55, min: 50 },
  bucuresti: { name: 'București', km: 255, min: 180 },
}
// partenerii: tarif și câte mașini aduc în zona de taxi la fiecare 15 minute
const PARTNERS = [
  { partner: 'Bolt' as const, base: 6, perKm: 3.1, cars15: 70 },
  { partner: 'Uber' as const, base: 5, perKm: 3.4, cars15: 50 },
]
const TAXI_SHARE = 0.07 // 7% din cei care pleacă iau taxi (restul: navete, autobuze, tren, mașini proprii)

export function destKey(q: string): string | null {
  const s = strip(q)
  if (/aeroport|kogalniceanu|avion/.test(s)) return 'aeroport'
  if (/bucuresti|buc\b/.test(s)) return 'bucuresti'
  if (/vama/.test(s)) return 'vama'
  if (/mamaia/.test(s)) return 'mamaia'
  if (/constanta|cta\b/.test(s)) return 'constanta'
  if (/mangalia|saturn|venus|jupiter/.test(s)) return 'mangalia'
  if (/neptun|olimp/.test(s)) return 'neptun'
  if (/eforie/.test(s)) return 'eforie'
  if (/gara|tren/.test(s)) return 'gara'
  if (/costinesti|cazare|sat\b|camping/.test(s)) return 'costinesti'
  return null
}

export function taxiQuotes(dest: string, live: LiveCounts | null, pos?: LngLat): TaxiResponse {
  const d = DEST[dest] ?? DEST.constanta
  const leaving = live?.leaving_30 ?? 0
  const demand15 = (leaving * TAXI_SHARE) / 2.6 / 2 // oameni -> mașini (2,6 pe mașină), pe 15 minute
  const walk = pos ? Math.round(walkMin(pos, TAXI_PICKUP)) : null
  const quotes: TaxiQuote[] = PARTNERS.map((p) => {
    const share = p.cars15 / PARTNERS.reduce((a, x) => a + x.cars15, 0)
    const ratio = (demand15 * share) / p.cars15 // >1 = mai multă cerere decât mașini
    const wait = Math.round(Math.min(75, 3 + Math.max(0, ratio - 0.6) * 22))
    const surge = Math.round(Math.min(2.8, Math.max(1, 1 + (ratio - 0.8) * 0.9)) * 10) / 10
    const price = (p.base + p.perKm * d.km) * surge
    return { partner: p.partner, pickup: { ...TAXI_PICKUP, walk_min: walk }, destination: d.name, wait_min: wait, surge,
      price_lo: Math.round(price * 0.92), price_hi: Math.round(price * 1.12), ride_min: d.min }
  }).sort((a, b) => a.wait_min + a.price_lo / 10 - (b.wait_min + b.price_lo / 10))
  const best = quotes[0]
  const tip = best.surge >= 1.6
    ? `Acum e vârf (preț x${best.surge}). Dacă poți, ia naveta sau mai stai 30-40 de minute: scade.`
    : best.wait_min <= 6 ? 'Mașinile vin repede acum, e un moment bun.' : 'Comandă cu 10 minute înainte să ieși, ca să nu stai în zona de taxi.'
  return { quotes, leaving_30: leaving, tip }
}

/** Răspunsul din chat la „vreau un taxi / bolt spre Constanța”. null = nu e despre taxi. */
export function taxiReply(q: string, live: LiveCounts | null, pos: LngLat): string | null {
  const s = strip(q)
  if (!/(taxi|bolt|uber|masina|ride|ma ia cineva)/.test(s)) return null
  const key = destKey(q)
  if (!key) {
    const r = taxiQuotes('constanta', live, pos), b = r.quotes[0]
    return `Acum ${b.partner} vine în ~${b.wait_min} min${b.surge > 1 ? `, cu preț x${b.surge}` : ', la preț normal'}, din zona de taxi de lângă Poarta A. ${r.tip} Spune-mi unde mergi (Constanța, Mangalia, Vama Veche, aeroport) și îți dau prețul exact.`
  }
  const r = taxiQuotes(key, live, pos)
  const [a, b] = r.quotes
  const walk = a.pickup.walk_min != null ? ` Până la zona de taxi de lângă Poarta A ai ${Math.max(1, a.pickup.walk_min)} min.` : ''
  return `Spre ${a.destination}: ${a.partner} vine în ~${a.wait_min} min, ${a.price_lo}-${a.price_hi} lei; ${b.partner} în ~${b.wait_min} min, ${b.price_lo}-${b.price_hi} lei. Drumul durează ~${a.ride_min} min.${walk} ${r.tip}`
}

/** Un rând pentru promptul modelului. */
export function taxiText(live: LiveCounts | null): string {
  const r = taxiQuotes('constanta', live)
  return `Taxi (parteneri Bolt și Uber, zona de taxi lângă Poarta A): acum ${r.quotes.map((q) => `${q.partner} ~${q.wait_min} min, preț x${q.surge}`).join(', ')}. Pentru taxi spre un loc anume, răspunsul exact îl dă aplicația; tu nu calculezi prețuri.`
}
