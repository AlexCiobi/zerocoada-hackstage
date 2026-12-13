import { useEffect, useState } from 'react';

import { supabase } from './supabase';

export type QueueRow = { place_id: string; people: number; wait_min: number; wait_min_15: number; trend: 'up' | 'down' | 'flat'; updated_at: string };

/** Cozile live din `queues` (scrise de simulator / camera), cu actualizări în timp real. */
export function useQueues(): Record<string, QueueRow> {
  const [rows, setRows] = useState<Record<string, QueueRow>>({});
  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    const load = () =>
      db.from('queues').select('*').then(({ data, error }) => {
        if (error) return console.warn('queues:', error.message);
        setRows(Object.fromEntries(((data ?? []) as QueueRow[]).map((q) => [q.place_id, q])));
      });
    load();
    const ch = db
      .channel(`queues:${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'queues' }, (p) => {
        const q = p.new as QueueRow;
        if (q?.place_id) setRows((r) => ({ ...r, [q.place_id]: q }));
      })
      .subscribe((s) => s === 'SUBSCRIBED' && load());
    return () => {
      db.removeChannel(ch);
    };
  }, []);
  return rows;
}

/** Pragurile de culoare de peste tot (PLAN.md): verde sub 5 min, galben 5-12, roșu peste 12. */
export function queueColor(min: number, c: { ok: string; mid: string; bad: string }): string {
  return min < 5 ? c.ok : min <= 12 ? c.mid : c.bad;
}
