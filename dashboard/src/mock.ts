// Date false pentru modul MOCK (fără chei Supabase). Respectă forma din shared/types.ts.
import type { Place, Sos, Transport } from './lib'

const P = (id: string, type: Place['type'], name: string, zone: Place['zone'], servers: number, service_sec: number): Place =>
  ({ id, type, name, zone, servers, service_sec, covered: false, open: true, lng: 28.64, lat: 43.95 })

export const MOCK_PLACES: Place[] = [
  ...[1, 2, 3, 4, 5, 6].map(i => P(`bar-${i}`, 'bar', `Bar ${i}`, i <= 3 ? 'main' : i <= 5 ? 'stage2' : 'food', 4, 40)),
  ...[1, 2, 3, 4].map(i => P(`food-${i}`, 'food', `Mâncare ${i}`, i === 4 ? 'stage2' : 'food', 4, 90)),
  ...[1, 2, 3, 4].map(i => P(`wc-${i}`, 'wc', `Toalete ${i}`, (['main', 'food', 'stage2', 'entrance'] as const)[i - 1], 6, 60)),
  ...[1, 2, 3].map(i => P(`water-${i}`, 'water', `Apă ${i}`, 'main', 2, 20)),
  ...[1, 2].map(i => P(`topup-${i}`, 'topup', `Încărcare card ${i}`, 'entrance', 2, 60)),
]

const T = (h: number, m: number) => `2027-07-11T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+03:00`
export const MOCK_TRANSPORT: Transport[] = Array.from({ length: 17 }, (_, i) => {
  const min = 180 + i * 15
  const load = Math.round(60 + 900 * Math.exp(-(((min - 270) / 40) ** 2)))
  return {
    id: `mock-${i}`, mode: 'train', destination: 'Constanța', departs_at: T(Math.floor(min / 60), min % 60), from_place_id: 'station', capacity: 500, booked: 0, expected_load: load,
    line_no: `R ${8370 + i}`, operator: 'CFR Călători', from_stop: 'Costinești', stops: [{ name: 'Constanța', slug: 'constanta', arrives_at: null }],
    source_url: null, is_demo: true, schedule_date: null, capacity_estimated: true,
  }
})

export const MOCK_SOS: Sos[] = [{ id: 'sos-1', user_id: 'u1', lng: 28.64, lat: 43.95, kind: 'medical', status: 'open', created_at: '2027-07-10T23:10:00+03:00' }]
