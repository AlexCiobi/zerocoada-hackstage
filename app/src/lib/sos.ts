import type { LngLat, Sos } from '../../../shared/types';
import { supabase } from './supabase';

export type SosKind = Sos['kind'];

/** Contract: aplicația scrie în `sos` (user_id, lng, lat, kind); status = open și created_at le pune baza. */
export async function sendSos(userId: string | null, position: LngLat | null, kind: SosKind): Promise<void> {
  if (!supabase) throw new Error('Aplicația nu e conectată la bază (lipsesc cheile Supabase).');
  // Fără .select(): panoul citește rândurile, aplicația doar le scrie (cheia anon poate să nu aibă voie să citească).
  const { error } = await supabase.from('sos').insert({
    user_id: userId,
    lng: position?.lng ?? null,
    lat: position?.lat ?? null,
    kind,
  });
  if (error) throw new Error(error.message);
}
