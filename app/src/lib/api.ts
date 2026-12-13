import type {
  FastestRequest,
  FastestResponse,
  GoRequest,
  Optiune,
  ReportRequest,
  ReportResponse,
  TaxiResponse,
} from '../../../shared/types';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');
const TIMEOUT_MS = 15000;

async function post<T>(path: string, body: unknown): Promise<T> {
  if (!API_URL) throw new Error('Lipsește EXPO_PUBLIC_API_URL în app/.env');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error(`${path}: fără răspuns în ${TIMEOUT_MS / 1000} s`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Cele mai rapide 3 variante (drum + coadă + preparare). Ora o pune API-ul din sim_state. */
export async function fastest(req: FastestRequest): Promise<Optiune[]> {
  return (await post<FastestResponse>('/api/fastest', req)).options ?? [];
}

/** Rezervă locul la sosire. eta = ora festivalului + walk_min (vezi clock.etaAfter). */
export function go(req: GoRequest): Promise<{ ok: boolean }> {
  return post('/api/go', req);
}

export function report(req: ReportRequest): Promise<ReportResponse> {
  return post('/api/report', req);
}

/** Taxi Bolt și Uber spre o destinație (CONTRACT §12). dest = cheia din contract, ex. „constanta”. */
export async function taxi(dest: string, at: { lng: number; lat: number } | null): Promise<TaxiResponse> {
  if (!API_URL) throw new Error('Lipsește EXPO_PUBLIC_API_URL în app/.env');
  const pos = at ? `&lng=${at.lng}&lat=${at.lat}` : '';
  const res = await fetch(`${API_URL}/api/taxi?dest=${encodeURIComponent(dest)}${pos}`);
  if (!res.ok) throw new Error(`/api/taxi: HTTP ${res.status}`);
  return (await res.json()) as TaxiResponse;
}
