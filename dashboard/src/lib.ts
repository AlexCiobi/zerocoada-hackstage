import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Scenario, SimRun, Zone, ReportKind } from '../../shared/types'
export type {
  Alert, CompareResult, ForwardResult, Message, Place, PlanResponse as Plan, Scenario, SimState, Sos, Transport, Zone, ReportKind,
} from '../../shared/types'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
// Fără chei panoul merge în modul MOCK, cu date false care respectă contractul.
export const db: SupabaseClient | null = url && key ? createClient(url, key) : null
export const MAP_URL = (import.meta.env.VITE_MAP_URL as string | undefined) ?? '/harta/index.html' // construită din map/ de npm run build:map
export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'https://zerocoada-api.vercel.app'

export const SCENARIOS: { id: Scenario; label: string }[] = [
  { id: 'rain', label: 'Plouă' }, { id: 'delay', label: 'Artist întârziat' }, { id: 'bar_closed', label: 'Bar închis' },
  { id: 'finale', label: 'Final de concert' }, { id: 'heat', label: 'Caniculă' },
]
export const ZONES: { id: Zone | null; label: string }[] = [
  { id: null, label: 'Toată lumea' }, { id: 'main', label: 'Scena principală' }, { id: 'stage2', label: 'Scena 2' },
  { id: 'food', label: 'Zona de mâncare' }, { id: 'entrance', label: 'Intrare' },
]
export const REPORT_KINDS: { id: ReportKind; label: string }[] = [
  { id: 'long_queue', label: 'Coadă lungă' }, { id: 'out_of_stock', label: 'S-a terminat' }, { id: 'dirty', label: 'Murdar' },
  { id: 'no_water', label: 'Fără apă' }, { id: 'other', label: 'Altceva' },
]

export const clock = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' }) : '--:--'

// cere o rulare simulatorului și așteaptă rezultatul (rândul trece din pending în done)
export async function requestRun<T>(row: Pick<SimRun, 'kind' | 'scenario' | 'minutes' | 'params'>, timeoutMs = 15000): Promise<T> {
  if (!db) throw new Error('fără bază')
  const { data, error } = await db.from('sim_runs').insert({ ...row, status: 'pending' }).select('id').single()
  if (error) throw error
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    const r = await db.from('sim_runs').select('status,result').eq('id', data.id).single()
    if (r.data?.status === 'done') return r.data.result as T
    await new Promise(res => setTimeout(res, 400))
  }
  throw new Error('simulatorul nu a răspuns')
}
