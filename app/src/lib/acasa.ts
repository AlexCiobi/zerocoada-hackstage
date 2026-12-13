import type { AcasaResponse, LngLat } from '../../../shared/types';

import { API_URL } from './api';

/** GET /api/acasa?lng=&lat= (prima pagină). */
export async function fetchAcasa(pos: LngLat, signal?: AbortSignal): Promise<AcasaResponse> {
  if (!API_URL) throw new Error('Lipsește EXPO_PUBLIC_API_URL în app/.env');
  const res = await fetch(`${API_URL}/api/acasa?lng=${pos.lng}&lat=${pos.lat}`, { signal });
  if (!res.ok) throw new Error(`/api/acasa: HTTP ${res.status}`);
  const data = (await res.json()) as AcasaResponse & { error?: string };
  if (data.error) throw new Error(data.error);
  return data;
}
