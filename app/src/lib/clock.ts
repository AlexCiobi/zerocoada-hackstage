import { useSyncExternalStore } from 'react';

import type { SimState } from '../../../shared/types';
import { supabase } from './supabase';

// Contract §1: ora vine din sim_state.sim_time, nu din ceasul telefonului.
export const FESTIVAL_START = '2027-07-10T20:00:00+03:00';

type ClockState = { simTime: string; live: boolean };

let state: ClockState = { simTime: FESTIVAL_START, live: false };
const listeners = new Set<() => void>();
let started = false;

/** De ce nu e (încă) live: pentru mesaje clare, nu „lipsește Supabase” la orice. */
export type ClockStatus = 'no-config' | 'loading' | 'live' | 'error';
let status: ClockStatus = supabase ? 'loading' : 'no-config';
export const clockStatus = () => status;

function set(next: ClockState) {
  state = next;
  if (next.live) status = 'live';
  listeners.forEach((l) => l());
}

const RETRY_MS = [1000, 2000, 4000, 8000, 15000];

async function fetchSimTime(attempt = 0): Promise<void> {
  if (!supabase) return;
  const { data, error } = await supabase.from('sim_state').select('sim_time').eq('id', 1).single();
  if (!error && data?.sim_time) {
    set({ simTime: data.sim_time as string, live: true });
    return;
  }
  console.warn('sim_state:', error?.message ?? 'fără rând');
  if (!state.live) status = 'error';
  // Reîncercăm: o rețea proastă la pornire nu trebuie să oprească rezervările pentru toată sesiunea.
  const wait = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)];
  setTimeout(() => fetchSimTime(attempt + 1), wait);
}

/** Pornește ceasul o singură dată pe sesiune (îl cheamă layout-ul rădăcină, indiferent de tab). */
export function startClock() {
  if (started || !supabase) return;
  started = true;
  fetchSimTime();
  supabase
    .channel('clock')
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'sim_state', filter: 'id=eq.1' }, (p) => {
      const row = p.new as Partial<SimState>;
      if (row.sim_time) set({ simTime: row.sim_time, live: true });
    })
    .subscribe((s) => {
      // după o reconectare citim din nou, ca să nu rămânem cu o oră veche
      if (s === 'SUBSCRIBED' && state.live) fetchSimTime();
    });
}
const start = startClock;

/** Ultima oră validă a festivalului; așteaptă prima citire cel mult `timeoutMs`. null = nu avem oră reală. */
export function waitForClock(timeoutMs = 5000): Promise<string | null> {
  startClock();
  if (state.live) return Promise.resolve(state.simTime);
  if (!supabase) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = (v: string | null) => {
      clearTimeout(timer);
      listeners.delete(onChange);
      resolve(v);
    };
    const onChange = () => state.live && done(state.simTime);
    const timer = setTimeout(() => done(null), timeoutMs);
    listeners.add(onChange);
  });
}

// Doar în dezvoltare: testele pot porni un ceas „live” fără Supabase (nu există în build-ul publicat).
if (__DEV__ && typeof window !== 'undefined') {
  (window as unknown as { __zerocoadaSetSimTime?: (iso: string) => void }).__zerocoadaSetSimTime = (iso) =>
    set({ simTime: iso, live: true });
}


function subscribe(l: () => void) {
  start();
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Ora festivalului, live. `live = false` cât timp lipsește Supabase (rămâne la 20:00). */
export function useClock(): ClockState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/** Pentru cod din afara componentelor (de ex. eta la /api/go). */
export function now(): string {
  start();
  return state.simTime;
}

/** Ora festivalului + câteva minute, ca ISO (eta, pickup_at). */
export function etaAfter(minutes: number): string {
  return new Date(new Date(now()).getTime() + minutes * 60_000).toISOString();
}

/** „23:41” în ora României. */
export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' });
}
