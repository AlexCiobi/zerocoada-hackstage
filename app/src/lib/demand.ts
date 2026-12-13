import type { BarDemand, DemandItem, DemandSignal, MenuItem, Place, Product, SetDemandResult } from '../../../shared/types';
import { supabase } from './supabase';

/** Semnale de cerere (CONTRACT §3): clientul spune ce ar vrea, barul vede totalul pe ultimele 5 minute. Nu e comandă. */

export type Selection = Partial<Record<Product, number>>; // product -> cantitate
export const MAX_QTY = 10; // set_demand taie la 1..10

function db() {
  if (!supabase) throw new Error('Aplicația nu e conectată la bază (lipsesc cheile Supabase).');
  return supabase;
}

export async function fetchPlaceName(placeId: string): Promise<string> {
  const { data } = await db().from('places').select('name').eq('id', placeId).maybeSingle();
  return (data as Pick<Place, 'name'> | null)?.name ?? placeId;
}

/** Tot meniul locului, inclusiv produsele epuizate (rămân vizibile, cu eticheta „Epuizat”). */
export async function fetchMenu(placeId: string): Promise<MenuItem[]> {
  const { data, error } = await db().from('menu_items').select('*').eq('place_id', placeId).order('category').order('price_lei');
  if (error) throw new Error(error.message);
  return (data ?? []) as MenuItem[];
}

export const toItems = (s: Selection): DemandItem[] =>
  (Object.entries(s) as [Product, number][]).filter(([, q]) => q > 0).map(([product, qty]) => ({ product, qty }));

/** Trimite intenția COMPLETĂ pentru bar; [] = retragi semnalul. Întoarce doar ce a acceptat baza. */
export async function setDemand(userId: string, placeId: string, items: DemandItem[]): Promise<SetDemandResult> {
  const { data, error } = await db().rpc('set_demand', { p_user: userId, p_place: placeId, p_items: items });
  if (error) throw new Error(error.message);
  const r = data as SetDemandResult | null;
  if (!r?.ok) throw new Error('Barul nu a primit semnalul');
  return { ...r, items: r.items ?? [] };
}

/** Semnalele mele încă vizibile la bar (ultimele 5 minute). Citire simplă; scrierea merge doar prin set_demand. */
export async function fetchMySignals(userId: string): Promise<DemandSignal[]> {
  const since = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data, error } = await db().from('demand_signals').select('*').eq('user_id', userId).gt('updated_at', since).order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as DemandSignal[];
}

export async function fetchBarDemand(placeId: string): Promise<BarDemand[]> {
  const { data, error } = await db().from('bar_demand_5m').select('*').eq('place_id', placeId);
  if (error) throw new Error(error.message);
  return (data ?? []) as BarDemand[];
}

/** bar_demand_5m nu are realtime: ascultăm demand_signals și recitim view-ul. */
export function subscribeSignals(filter: string, onChange: () => void, onStatus?: (s: string) => void): () => void {
  if (!supabase) return () => {};
  const sb = supabase;
  const ch = sb
    .channel(`demand:${filter}:${Math.random().toString(36).slice(2, 7)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'demand_signals', filter }, () => onChange())
    .subscribe((s) => onStatus?.(s));
  return () => {
    sb.removeChannel(ch);
  };
}

// Numerale în română: „1 bere”, „4 beri”, „20 de beri”.
const UNITS: Record<Product, [string, string]> = {
  bere: ['bere', 'beri'],
  cola: ['cola', 'cola'],
  fanta: ['fanta', 'fanta'],
  apa: ['apă', 'ape'],
  pizza: ['pizza', 'pizza'],
  burger: ['burger', 'burgeri'],
  shaorma: ['shaorma', 'shaorme'],
  hotdog: ['hot dog', 'hot dogi'],
  cartofi: ['porție de cartofi', 'porții de cartofi'],
};
export function count(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const r = n % 100;
  return `${n} ${r === 0 || r >= 20 ? 'de ' : ''}${many}`;
}
export const countProduct = (n: number, p: Product) => count(n, ...(UNITS[p] ?? [p, p]));
export const countPeople = (n: number) => count(n, 'persoană', 'persoane');
