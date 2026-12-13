import { createClient } from '@supabase/supabase-js'
import type { Stare, Place, MenuItem, Queue, Reservation } from '../../shared/types'
import { FESTIVAL_START } from '../../shared/types'
import { applyQueueRule } from './cozi'
import { getLive } from './live'

// Cheia service_role: doar pe server (api/.env.local și setările Vercel). Nu ajunge niciodată în aplicație.
export const db = createClient(process.env.SUPABASE_URL ?? '', process.env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
  auth: { persistSession: false },
})

export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' })
export const STAGE: Record<string, string> = { 'stage-main': 'scena mare', 'stage-2': 'scena 2', 'stage-3': 'scena plajă' }
export const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Ora festivalului (sim_state.sim_time), nu ora reală. Contract, secțiunea 1. */
let nowCache: { at: number; v: string } | null = null
export async function simNow(): Promise<string> {
  if (nowCache && Date.now() - nowCache.at < 1000) return nowCache.v
  const v = await simNowDb()
  nowCache = { at: Date.now(), v }
  return v
}
/** Viteza simulatorului (minute de festival pe minut real), citită odată cu ora. Pragul de prospețime depinde de ea. */
let speed = 60
export const simSpeed = () => speed
async function simNowDb(): Promise<string> {
  const { data, error } = await db.from('sim_state').select('sim_time,speed').eq('id', 1).maybeSingle()
  if (error || !data) return FESTIVAL_START
  speed = Number(data.speed) || 60
  return data.sim_time as string
}

/** Tot ce îi trebuie lui engine.fastest. Rezervările vechi (eta < now) nu mai contează. */
let stareCache: { at: number; now: string; s: Stare } | null = null
export async function loadStare(now: string): Promise<Stare> {
  // 2 secunde de cache pe instanță: la mii de cereri pe secundă, Supabase primește câteva, nu mii.
  if (stareCache && stareCache.now === now && Date.now() - stareCache.at < 2000) return stareCache.s
  const s = await loadStareDb(now)
  stareCache = { at: Date.now(), now, s }
  return s
}

// locurile și meniul (partea grea) se schimbă rar: 20 s de cache; cozile și rezervările se citesc la fiecare reîmprospătare
let staticCache: { at: number; places: Place[]; menu: MenuItem[] } | null = null
async function loadStatic() {
  if (staticCache && Date.now() - staticCache.at < 20_000) return staticCache
  const [places, menu] = await Promise.all([db.from('places').select('*'), db.from('menu_items').select('*')])
  for (const r of [places, menu]) if (r.error) throw new Error(r.error.message)
  return (staticCache = { at: Date.now(), places: (places.data ?? []) as Place[], menu: (menu.data ?? []) as MenuItem[] })
}

async function loadStareDb(now: string): Promise<Stare> {
  const [st, queues, res, live] = await Promise.all([
    loadStatic(),
    db.from('queues').select('*'),
    db.from('reservations').select('*').gte('eta', now),
    getLive(),
  ])
  for (const r of [queues, res]) if (r.error) throw new Error(r.error.message)
  // regula cozilor (CONTRACT §14): cameră expirată, simulator înghețat, estimare lipsă
  const v = applyQueueRule((queues.data ?? []) as Queue[], st.places, { nowMs: Date.now(), speed, live, simTime: now })
  return {
    places: st.places,
    menu_items: st.menu,
    queues: v.queues,
    reservations: (res.data ?? []) as Reservation[],
    queue_src: v.src,
  }
}

/** Minute adăugate la o oră ISO. */
export const addMin = (iso: string, min: number) => new Date(new Date(iso).getTime() + min * 60_000).toISOString()

export const json = (data: unknown, status = 200) => Response.json(data, { status })
export const bad = (msg: string, status = 400) => Response.json({ error: msg }, { status })
