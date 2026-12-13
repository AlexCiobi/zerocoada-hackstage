import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import type { LngLat } from '../../../shared/types';
import { getLastPosition, onMapMessage } from './map';
import { supabase } from './supabase';
import { useUser } from './user';

const SAVE_EVERY_MS = 10_000;
const PositionContext = createContext<LngLat | null>(null);

/** Poziția omului, într-un singur loc. Vine din `positionChanged` (harta) și rămâne la schimbarea tabului. */
export function PositionProvider({ children }: { children: ReactNode }) {
  const [position, setPosition] = useState<LngLat | null>(getLastPosition);
  const { user } = useUser();
  const lastSave = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () =>
      onMapMessage((msg) => {
        if (msg.type === 'positionChanged') setPosition({ lng: msg.payload.lng, lat: msg.payload.lat });
      }),
    [],
  );

  // În `users` cel mult o dată la 10 s; ultima poziție se scrie oricum (la capătul intervalului).
  useEffect(() => {
    if (!supabase || !user || !position) return;
    const db = supabase;
    const save = () => {
      lastSave.current = Date.now();
      db.from('users')
        .update({ lng: position.lng, lat: position.lat, updated_at: new Date().toISOString() })
        .eq('id', user.id)
        .then(({ error }) => error && console.warn('users poziție:', error.message));
    };
    const wait = SAVE_EVERY_MS - (Date.now() - lastSave.current);
    if (timer.current) clearTimeout(timer.current);
    if (wait <= 0) save();
    else timer.current = setTimeout(save, wait);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [position, user]);

  return <PositionContext.Provider value={position}>{children}</PositionContext.Provider>;
}

/** null până trimite harta prima poziție. */
export function usePosition(): LngLat | null {
  return useContext(PositionContext);
}
