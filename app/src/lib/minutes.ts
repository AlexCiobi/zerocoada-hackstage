import type { Optiune } from '../../../shared/types';

export type Minutes = { walk: number; queue: number; prep: number; total: number };

/**
 * Minute întregi care se adună exact: drum + coadă + preparare = total.
 * Metoda resturilor celor mai mari: total = round(suma reală), iar minutele rămase
 * merg la părțile cu cea mai mare fracție. Așa nu apare „3 + 0 + 1 = 3”.
 */
export function splitMinutes(o: Pick<Optiune, 'walk_min' | 'queue_min' | 'prep_min'>): Minutes {
  const parts = [o.walk_min, o.queue_min, o.prep_min].map((v) => Math.max(0, v));
  const total = Math.round(parts.reduce((a, b) => a + b, 0));
  const floors = parts.map(Math.floor);
  let left = total - floors.reduce((a, b) => a + b, 0);
  const order = parts.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return { walk: floors[0], queue: floors[1], prep: floors[2], total };
}

/** Pragurile din DESIGN.md: sub 5 ok, 5-12 mid, peste 12 bad. */
export function queueLevel(queueMin: number): 'ok' | 'mid' | 'bad' {
  return queueMin < 5 ? 'ok' : queueMin <= 12 ? 'mid' : 'bad';
}
