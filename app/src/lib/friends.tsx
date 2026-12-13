import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import type { Friend, Meetup } from '../../../shared/types';
import { now } from './clock';
import { onMapMessage, sendToMap } from './map';
import { usePosition } from './position';
import { supabase } from './supabase';
import { useUser } from './user';

// Prieteni pe hartă, varianta demo (CONTRACT §6, §11): doar cei 4 prieteni simulați, scriși de sim/ în friend_positions.
// Omul NU își publică poziția: aplicația doar citește friend_positions. Întâlnirea rămâne locală (nu se scrie în meetups).

export const DEMO_FRIENDS = ['sim-ana', 'sim-vlad', 'sim-ioana', 'sim-tudor'];
const SHOWN_KEY = 'zerocoada.showFriends';
const OLD_SHARING_KEY = 'zerocoada.sharing'; // setare din varianta veche; nu mai e folosită

type Ctx = {
  friends: Friend[];
  meetup: Meetup | null;
  shown: boolean;
  error: string | null;
  setShown: (v: boolean) => void;
  focus: (userId: string) => void;
  pickMeetup: () => void;
  cancelMeetup: () => void;
};
const FriendsContext = createContext<Ctx | null>(null);

const byName = (a: Friend, b: Friend) => a.name.localeCompare(b.name, 'ro');

/** Ora întâlnirii: ora festivalului + drumul, rotunjită în sus la 5 min (ca harta când e singură). */
function meetAt(walkMin: number): string {
  const t = new Date(now()).getTime() + Math.max(walkMin, 5) * 60_000;
  return new Date(Math.ceil(t / 300_000) * 300_000).toISOString();
}

export function FriendsProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const position = usePosition();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [meetup, setMeetup] = useState<Meetup | null>(null);
  const [shown, setShownState] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(SHOWN_KEY).then((v) => v != null && setShownState(v === '1'));
    AsyncStorage.removeItem(OLD_SHARING_KEY); // o sesiune veche cu „Arată-mă” pornit nu mai contează
  }, []);

  // Pozițiile prietenilor demo, live (doar citire).
  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase.from('friend_positions').select('*').in('user_id', DEMO_FRIENDS);
    if (e) return setError(e.message);
    setError(null);
    setFriends(((data ?? []) as Friend[]).sort(byName));
  }, []);
  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    load();
    const ch = db
      .channel(`friend_positions:demo:${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_positions' }, (p) => {
        const row = (p.new ?? p.old) as Partial<Friend>;
        if (!row.user_id || !DEMO_FRIENDS.includes(row.user_id)) return; // în client ajung doar personajele demo
        if (p.eventType === 'DELETE') return setFriends((l) => l.filter((f) => f.user_id !== row.user_id));
        const f = p.new as Friend;
        setFriends((l) => {
          const i = l.findIndex((x) => x.user_id === f.user_id);
          if (i < 0) return [...l, f].sort(byName);
          const next = l.slice();
          next[i] = f;
          return next;
        });
      })
      .subscribe((s) => s === 'SUBSCRIBED' && load()); // după reconectare recitim tot
    return () => {
      db.removeChannel(ch);
    };
  }, [load]);

  // Spre hartă: toată lista la fiecare schimbare; la un `ready` nou (hartă reîncărcată) retrimitem tot.
  useEffect(() => {
    sendToMap('setFriends', { friends });
  }, [friends]);
  useEffect(() => {
    sendToMap('setMeetup', { meetup });
  }, [meetup]);
  useEffect(() => {
    sendToMap('showFriends', { visible: shown });
  }, [shown]);
  const latest = useRef({ friends, meetup, shown, position, user });
  latest.current = { friends, meetup, shown, position, user };
  useEffect(
    () =>
      onMapMessage((msg) => {
        const cur = latest.current;
        if (msg.type === 'ready') {
          sendToMap('setFriends', { friends: cur.friends });
          sendToMap('setMeetup', { meetup: cur.meetup });
          sendToMap('showFriends', { visible: cur.shown });
        } else if (msg.type === 'friendAction' && msg.payload.action === 'meet') {
          // „Ne vedem”: omul alege locul pe hartă; harta propune locul bun pentru tot grupul.
          sendToMap('pickMeetup', { active: true });
        } else if (msg.type === 'meetupPicked') {
          const pt = msg.payload;
          const far = cur.position ? Math.max(5, Math.round(distM(cur.position, pt) / 70)) : 15; // ~70 m/min pe jos
          setMeetup({
            id: `local-${Date.now()}`,
            created_by: cur.user?.id ?? 'me',
            members: cur.friends.filter((f) => f.sharing && f.lng != null).map((f) => f.user_id),
            place_id: pt.place_id,
            lng: pt.lng,
            lat: pt.lat,
            at: meetAt(far),
            note: null,
            status: 'open',
            created_at: new Date().toISOString(),
          });
        }
        // friendAction go: harta desenează singură traseul (CONTRACT §11).
      }),
    [],
  );

  const setShown = useCallback((v: boolean) => {
    setShownState(v);
    AsyncStorage.setItem(SHOWN_KEY, v ? '1' : '0');
  }, []);
  const focus = useCallback(
    (userId: string) => {
      if (!shown) setShown(true);
      sendToMap('focusFriend', { user_id: userId });
    },
    [shown, setShown],
  );
  const pickMeetup = useCallback(() => {
    if (!shown) setShown(true);
    sendToMap('pickMeetup', { active: true });
  }, [shown, setShown]);
  const cancelMeetup = useCallback(() => setMeetup(null), []);

  return <FriendsContext.Provider value={{ friends, meetup, shown, error, setShown, focus, pickMeetup, cancelMeetup }}>{children}</FriendsContext.Provider>;
}

/** Distanța în metri (suficient de exactă pe un festival). */
function distM(a: { lng: number; lat: number }, b: { lng: number; lat: number }): number {
  const k = 111_320;
  const dx = (a.lng - b.lng) * k * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  const dy = (a.lat - b.lat) * k;
  return Math.hypot(dx, dy);
}

export function useFriends(): Ctx {
  const c = useContext(FriendsContext);
  if (!c) throw new Error('useFriends în afara FriendsProvider');
  return c;
}
