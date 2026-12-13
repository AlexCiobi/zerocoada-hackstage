import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import type { Optiune } from '../../../shared/types';
import { fastest, go, report } from './api';
import { clockStatus, waitForClock } from './clock';
import { onMapMessage, sendToMap } from './map';
import { usePosition } from './position';
import { useUser } from './user';

export type ActiveRoute = { place_id: string; name: string; walk_min: number; route: Optiune['route'] };

type Ctx = {
  active: ActiveRoute | null;
  /** id-ul locului pentru care „Du-mă acolo” încă lucrează (butonul se oprește). */
  starting: string | null;
  /** Funcția comună: Caută, fișa hărții și chatul („Arată pe hartă”) o folosesc pe aceeași. */
  startRoute: (option: Optiune) => Promise<void>;
  /** „Am ajuns” / X: șterge traseul de pe hartă. */
  endRoute: () => void;
  /** Mesaj scurt pe hartă („În curând”, „Locul e închis acum”). */
  notice: string | null;
};

const RouteContext = createContext<Ctx | null>(null);

export function RouteProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const [active, setActive] = useState<ActiveRoute | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const position = usePosition();
  const positionRef = useRef(position);
  positionRef.current = position;
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2500);
  }, []);
  const inFlight = useRef(false);
  const reserved = useRef<string | null>(null); // locul rezervat deja pentru traseul activ
  const activeRef = useRef<ActiveRoute | null>(null);
  activeRef.current = active;

  // Dacă harta se reîncarcă (nou `ready`), îi retrimitem traseul activ.
  useEffect(
    () =>
      onMapMessage((msg) => {
        const a = activeRef.current;
        if (msg.type === 'ready' && a) sendToMap('showRoute', { place_id: a.place_id, route: a.route });
      }),
    [],
  );

  const startRoute = useCallback(
    async (o: Optiune) => {
      if (inFlight.current) return; // apăsări repetate
      inFlight.current = true;
      setStarting(o.place_id);
      try {
        // Traseul întâi: puntea îl ține la coadă până trimite harta `ready`.
        sendToMap('showRoute', { place_id: o.place_id, route: o.route });
        setActive({ place_id: o.place_id, name: o.name, walk_min: o.walk_min, route: o.route });
        router.navigate('/harta');

        if (!user || reserved.current === o.place_id) return;
        // Ora festivalului din sim_state (așteptăm prima citire dacă omul a apăsat foarte repede).
        const simTime = await waitForClock(5000);
        if (!simTime) {
          // Fără sim_state nu avem ora festivalului: nu trimitem o rezervare cu oră inventată.
          const why = clockStatus() === 'no-config' ? 'lipsesc cheile Supabase din .env' : 'sim_state nu a răspuns în 5 s';
          console.warn(`/api/go sărit: ${why}`);
          return;
        }
        const eta = new Date(new Date(simTime).getTime() + o.walk_min * 60_000).toISOString();
        await go({ user_id: user.id, place_id: o.place_id, eta });
        reserved.current = o.place_id;
      } catch (e) {
        // Traseul rămâne pe hartă; doar rezervarea a eșuat.
        console.warn('/api/go:', e instanceof Error ? e.message : e);
      } finally {
        inFlight.current = false;
        setStarting(null);
      }
    },
    [user],
  );

  // Butoanele din fișa hărții (contract §6, placeAction). Harta doar anunță; aplicația face restul.
  const startRouteRef = useRef(startRoute);
  startRouteRef.current = startRoute;
  useEffect(
    () =>
      onMapMessage(async (msg) => {
        if (msg.type !== 'placeAction') return;
        const { place_id, action } = msg.payload;
        if (action === 'order') {
          router.navigate({ pathname: '/comenzi', params: { place: place_id } });
          return;
        }
        if (action === 'report') {
          if (!user) return;
          try {
            const r = await report({ user_id: user.id, place_id, kind: msg.payload.kind ?? 'other', ...(msg.payload.text ? { text: msg.payload.text.slice(0, 200) } : {}) });
            flash(r.duplicate ? 'Ai raportat deja, mulțumim' : r.alert_id ? 'Raportat, echipa e anunțată' : 'Raportat, mulțumim');
          } catch {
            flash('Nu am putut trimite raportarea');
          }
          return;
        }
        if (action !== 'go') return;
        const pos = positionRef.current;
        if (!user || !pos) {
          flash('Se încarcă poziția…');
          return;
        }
        // Harta a desenat deja traseul din engine/. API-ul doar îl rafinează (și rezervă locul), dacă răspunde repede.
        try {
          const late = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('/api/fastest > 4 s')), 4000));
          const [option] = await Promise.race([fastest({ user_id: user.id, position: pos, place_id }), late]);
          if (option) await startRouteRef.current(option);
          else flash('Locul e închis acum');
        } catch (e) {
          console.warn('placeAction go (rămâne traseul hărții):', e instanceof Error ? e.message : e);
        }
      }),
    [user, flash],
  );

  const endRoute = useCallback(() => {
    sendToMap('clearRoute');
    setActive(null);
    reserved.current = null;
  }, []);

  return <RouteContext.Provider value={{ active, starting, startRoute, endRoute, notice }}>{children}</RouteContext.Provider>;
}

export function useRoute(): Ctx {
  const ctx = useContext(RouteContext);
  if (!ctx) throw new Error('useRoute în afara RouteProvider');
  return ctx;
}
