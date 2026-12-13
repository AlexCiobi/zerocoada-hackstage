import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { LngLat, Message, Place, Zone } from '../../../shared/types';
import { usePosition } from './position';
import { supabase } from './supabase';

type PlaceZone = Pick<Place, 'id' | 'lng' | 'lat' | 'zone'>;

type Ctx = {
  /** Cel mai nou mesaj care privește omul (zone gol sau zona lui) și pe care nu l-a închis. */
  current: Message | null;
  zone: Zone | null;
  dismiss: (id: string) => void;
};

const MessagesContext = createContext<Ctx | null>(null);

/** Contract §2: zona omului = zona locului cel mai apropiat de el. */
export function nearestZone(pos: LngLat | null, places: PlaceZone[]): Zone | null {
  if (!pos || places.length === 0) return null;
  const k = Math.cos((pos.lat * Math.PI) / 180); // grade de longitudine mai scurte la latitudinea noastră
  let best: PlaceZone | null = null;
  let bestD = Infinity;
  for (const p of places) {
    const d = ((p.lng - pos.lng) * k) ** 2 + (p.lat - pos.lat) ** 2;
    if (d < bestD) (bestD = d), (best = p);
  }
  return best?.zone ?? null;
}

export const isForZone = (m: Pick<Message, 'zone'>, zone: Zone | null) => !m.zone || m.zone === zone;

export function MessagesProvider({ children }: { children: ReactNode }) {
  const position = usePosition();
  const [places, setPlaces] = useState<PlaceZone[]>([]);
  // după id: o reconectare care aduce din nou aceleași rânduri nu face dubluri
  const [byId, setById] = useState<Record<string, Message>>({});
  const [dismissed, setDismissed] = useState<Record<string, true>>({});
  const merge = useRef((rows: Message[]) => setById((prev) => ({ ...prev, ...Object.fromEntries(rows.map((m) => [m.id, m])) })));

  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    let alive = true;

    const loadPlaces = async (attempt = 0) => {
      const { data, error } = await db.from('places').select('id,lng,lat,zone');
      if (!alive) return;
      if (data && !error) setPlaces(data as PlaceZone[]);
      else setTimeout(() => alive && loadPlaces(attempt + 1), Math.min(15000, 1000 * 2 ** attempt));
    };
    const loadMessages = async () => {
      const { data, error } = await db.from('messages').select('*').order('created_at', { ascending: false }).limit(20);
      if (alive && data && !error) merge.current(data as Message[]);
      if (error) console.warn('messages:', error.message);
    };

    loadPlaces();
    const channel = db
      .channel('messages')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => merge.current([p.new as Message]))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (p) => {
        const id = (p.old as Partial<Message>).id;
        if (id) setById(({ [id]: _gone, ...rest }) => rest);
      })
      .subscribe((status) => {
        // La fiecare (re)conectare citim din nou ultimele mesaje: ce a venit cât eram offline nu se pierde.
        if (status === 'SUBSCRIBED') loadMessages();
      });

    return () => {
      alive = false;
      db.removeChannel(channel); // la închiderea sesiunii (provider demontat) nu rămâne abonamentul agățat
    };
  }, []);

  // Doar în dezvoltare: testele pot trimite un mesaj pe același drum ca Realtime (nu există în build-ul publicat).
  useEffect(() => {
    if (!__DEV__ || typeof window === 'undefined') return;
    const w = window as unknown as { __zerocoadaInjectMessage?: (m: Message) => void; __zerocoadaSetPlaces?: (p: PlaceZone[]) => void };
    w.__zerocoadaInjectMessage = (m) => merge.current([m]);
    w.__zerocoadaSetPlaces = (p) => setPlaces(p);
    return () => {
      delete w.__zerocoadaInjectMessage;
      delete w.__zerocoadaSetPlaces;
    };
  }, []);

  const zone = useMemo(() => nearestZone(position, places), [position, places]);

  const current = useMemo(() => {
    const list = Object.values(byId)
      .filter((m) => !dismissed[m.id] && isForZone(m, zone))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return list[0] ?? null;
  }, [byId, dismissed, zone]);

  const dismiss = useCallback((id: string) => setDismissed((d) => ({ ...d, [id]: true })), []);

  return <MessagesContext.Provider value={{ current, zone, dismiss }}>{children}</MessagesContext.Provider>;
}

export function useMessages(): Ctx {
  const ctx = useContext(MessagesContext);
  if (!ctx) throw new Error('useMessages în afara MessagesProvider');
  return ctx;
}
