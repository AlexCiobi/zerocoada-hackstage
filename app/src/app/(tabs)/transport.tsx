import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { BookResult, TaxiResponse, Transport, TransportBooking, TransportStop } from '../../../../shared/types';
import { Backdrop } from '@/components/v4/Backdrop';
import { Glass } from '@/components/v4/Glass';
import { LIT, LitFill } from '@/components/v4/Lit';
import { TopBar } from '@/components/v4/TopBar';
import { fastest, taxi } from '@/lib/api';
import { formatTime, useClock } from '@/lib/clock';
import { hidden } from '@/lib/hidden';
import { useTabBarSpace } from '@/lib/layout';
import { Appear, Morph, ZoomModal } from '@/lib/motion';
import { sendToMap } from '@/lib/map';
import { usePosition } from '@/lib/position';
import { useRoute } from '@/lib/route';
import { supabase } from '@/lib/supabase';
import { useUser } from '@/lib/user';
import { v4, v4fonts } from '@/theme';

const PHOTO = require('../../../assets/images/crowd-stage.jpg');
type IconName = ComponentProps<typeof Ionicons>['name'];
type Mode = Transport['mode'];
type Booking = Pick<TransportBooking, 'id' | 'code' | 'transport_id' | 'deposit'>;
type Wallet = { balance: number; held: number };
type Sheet = { kind: 'confirm'; t: Transport } | { kind: 'ticket' } | null;

// Regulile rezervării (aceleași ca în book_transport, shared/migrations/transport-book.sql).
const DEPOSIT = 5, CUTOFF_MIN = 60, APP_SHARE = 0.3;
// shortcut: câmpurile din d3ab6ad (changes_left, deposit_lost, reason no_changes) lipsesc încă din BookResult (shared/types.ts, Alex); scoate tipul local când apar acolo.
type BookReply = (Extract<BookResult, { ok: true }> | { ok: false; reason: string; message: string }) & { changes_left?: number; deposit_lost?: boolean };

const MODES: { key: Mode | 'all' | 'taxi'; label: string }[] = [
  { key: 'all', label: 'Toate' }, { key: 'train', label: 'Tren' }, { key: 'bus', label: 'Autobuz' }, { key: 'shuttle', label: 'Navetă' }, { key: 'taxi', label: 'Taxi' },
];
// destinațiile de taxi din CONTRACT §12 (cheie, nume afișat)
const TAXI_DEST: [string, string][] = [['constanta', 'Constanța'], ['mangalia', 'Mangalia'], ['eforie', 'Eforie'], ['bucuresti', 'București'], ['gara', 'Gara Costinești'],
  ['vama', 'Vama Veche'], ['mamaia', 'Mamaia'], ['neptun', 'Neptun'], ['aeroport', 'Aeroport'], ['costinesti', 'Costinești']];
const TAXI_APP: Record<string, string> = { Bolt: 'https://bolt.eu/ro-ro/', Uber: 'https://m.uber.com/' };
const POPULAR: [string, string][] = [['Constanța', 'Constanța'], ['Mangalia', 'Mangalia'], ['Eforie', 'Eforie'], ['București', 'București'], ['Gară', 'Gara Costinești']];
const ICON: Record<Mode, IconName> = { train: 'train', bus: 'bus', shuttle: 'car' };
// Spre București nu pleacă tren noaptea; navetele de aeroport (Otopeni, Băneasa) sunt cele mai apropiate.
const ALIAS: Record<string, string[]> = { bucuresti: ['bucuresti', 'otopeni', 'baneasa'] };
const MAX_ROWS = 40;

/** „4 h 09 drum” / „47 min drum”. */
const trip = (m: number) => (m < 60 ? `${m} min drum` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} drum`);
/** Mai sunt locuri pentru aplicație: cel mult 30% din capacitate și fără să treacă de ea. */
const bookable = (t: Transport) => t.booked + 1 <= Math.floor(t.capacity * APP_SHARE) && t.booked + 1 + t.expected_load <= t.capacity;

/** Fără diacritice, litere mici: „Eforie” = „eforie”, „București” = „bucuresti”. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const minutes = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 60_000);

/** Oprirea căutată (sau capătul de linie când nu cauți nimic). null = nu oprește acolo. */
function matchStop(t: Transport, q: string) {
  const stops = t.stops ?? [];
  if (!q) return stops[stops.length - 1] ?? { name: t.destination, slug: '', arrives_at: null };
  const terms = ALIAS[q] ?? [q];
  return stops.find((s) => terms.some((x) => fold(s.name).includes(x))) ?? (terms.some((x) => fold(t.destination).includes(x)) ? stops[stops.length - 1] ?? null : null);
}

export default function TransportTab() {
  const { user } = useUser();
  const position = usePosition();
  const { startRoute } = useRoute();
  const { simTime } = useClock();
  const { top, bottom } = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const [rows, setRows] = useState<Transport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<Mode | 'all' | 'taxi'>('all');
  const [walk, setWalk] = useState<Record<string, number>>({});
  const [booking, setBooking] = useState<Booking | null>(null);
  const [wallet, setWallet] = useState<Wallet>({ balance: 100, held: 0 });
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [sheetMsg, setSheetMsg] = useState<string | null>(null);
  const [changesLeft, setChangesLeft] = useState<number | null>(null); // din răspunsul book_transport
  const [pageMsg, setPageMsg] = useState<string | null>(null); // după anulare foaia se închide: mesajul stă pe pagină
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  // cât foaia coboară, păstrăm conținutul ultimei foi (altfel s-ar goli înainte să dispară)
  const lastSheet = useRef<Sheet>(null);
  if (sheet) lastSheet.current = sheet;
  const shownSheet = sheet ?? lastSheet.current;
  const heroTop = Math.max(top, 14) + 8 + 48 + 28;

  // Plecările, live: simulatorul schimbă expected_load, rezervările schimbă booked.
  useEffect(() => {
    if (!supabase) { setError('Lipsesc cheile Supabase din app/.env'); return; }
    const db = supabase;
    let alive = true;
    db.from('transport').select('*').order('departs_at').then(({ data, error: e }) => {
      if (!alive) return;
      if (e) setError(e.message); else setRows((data ?? []) as Transport[]);
    });
    const ch = db.channel('transport-tab').on('postgres_changes', { event: '*', schema: 'public', table: 'transport' }, (p) => {
      setRows((cur) => {
        if (!cur) return cur;
        if (p.eventType === 'DELETE') return cur.filter((r) => r.id !== (p.old as Transport).id);
        const n = p.new as Transport, i = cur.findIndex((r) => r.id === n.id);
        if (i < 0) return [...cur, n].sort((a, b) => a.departs_at.localeCompare(b.departs_at));
        const next = cur.slice(); next[i] = { ...cur[i], ...n }; return next;
      });
    }).subscribe();
    return () => { alive = false; db.removeChannel(ch); };
  }, []);

  // Rezervarea activă și soldul, din bază: rămân după refresh.
  useEffect(() => {
    if (!supabase || !user) return;
    const db = supabase;
    db.from('transport_bookings').select('id,code,transport_id,deposit').eq('user_id', user.id).eq('status', 'active').limit(1)
      .then(({ data }) => setBooking(((data ?? [])[0] as Booking | undefined) ?? null));
    db.from('wallets').select('balance,held').eq('user_id', user.id).limit(1)
      .then(({ data }) => { const w = (data ?? [])[0] as Wallet | undefined; if (w) setWallet(w); });
  }, [user]);

  // Minutele de mers până la fiecare stație de plecare (sunt doar câteva), din /api/fastest.
  const placeIds = useMemo(() => [...new Set((rows ?? []).map((r) => r.from_place_id))].sort().join(','), [rows]);
  const hasPos = !!position;
  const posRef = useRef(position); posRef.current = position;
  useEffect(() => {
    const pos = posRef.current;
    if (!user || !pos || !placeIds) return;
    let alive = true;
    Promise.all(placeIds.split(',').map(async (id) => {
      try { const [o] = await fastest({ user_id: user.id, position: pos, place_id: id }); return [id, o?.walk_min] as const; } catch { return [id, undefined] as const; }
    })).then((res) => alive && setWalk(Object.fromEntries(res.filter((r) => r[1] != null).map(([id, m]) => [id, Math.round(m as number)]))));
    return () => { alive = false; };
  }, [user, hasPos, placeIds]);

  const q = fold(query);
  const now = Date.parse(simTime);
  const list = useMemo(() => {
    if (!rows) return [];
    const out = new Map<string, { t: Transport; stop: NonNullable<ReturnType<typeof matchStop>>; also: TransportStop[] }>();
    for (const t of rows) {
      if (Date.parse(t.departs_at) < now || (mode !== 'all' && t.mode !== mode)) continue;
      const stop = matchStop(t, q);
      if (!stop) continue;
      // Un tren care oprește în ambele gări din Costinești apare o dată: gara rezervată, altfel cea mai aproape de tine.
      const key = t.mode === 'train' && t.line_no ? t.line_no + t.departs_at.slice(0, 10) : t.id;
      const prev = out.get(key);
      const terms = ALIAS[q] ?? [q];
      const also = q ? (t.stops ?? []).filter((s) => s !== stop && terms.some((x) => fold(s.name).includes(x))) : [];
      const better = !prev || t.id === booking?.transport_id || (prev.t.id !== booking?.transport_id && (walk[t.from_place_id] ?? 99) < (walk[prev.t.from_place_id] ?? 99));
      if (better) out.set(key, { t, stop, also });
    }
    return [...out.values()].sort((a, b) => a.t.departs_at.localeCompare(b.t.departs_at));
  }, [rows, now, mode, q, walk, booking?.transport_id]);

  // Recomandarea: prima plecare cu locuri la care apuci să ajungi pe jos.
  // Fără căutare: naveta spre gară sau prima spre Constanța (nu un autobuz de aeroport).
  const rec = useMemo(() => {
    const ok = ({ t }: (typeof list)[number]) => t.capacity - t.expected_load > 0 && Date.parse(t.departs_at) >= now + (walk[t.from_place_id] ?? 0) * 60_000;
    const home = ({ t }: (typeof list)[number]) => t.mode === 'shuttle' || fold(t.destination).includes('constanta');
    return list.find((x) => ok(x) && (q || home(x))) ?? null;
  }, [list, now, walk, q]);

  const reserved = booking ? rows?.find((r) => r.id === booking.transport_id) ?? null : null;

  // apelul RPC comun: ocupat cât durează; eroarea sau refuzul serverului ajung ca mesaj în foaie
  async function call(fn: string, args: object, fail: string) {
    setBusy(true); setSheetMsg(null);
    const { data, error: e } = await supabase!.rpc(fn, args);
    setBusy(false);
    const r = e ? null : (data as BookReply | null);
    setSheetMsg(r ? (r.ok ? null : r.message) : e?.message ?? fail);
    return r;
  }

  async function confirmBook(t: Transport) {
    if (!supabase || !user || busy) return;
    setPageMsg(null);
    const r = await call('book_transport', { p_user: user.id, p_transport: t.id }, 'Rezervarea nu a mers. Încearcă din nou.');
    if (!r) return;
    if (!r.ok) { if (r.reason === 'no_changes') setChangesLeft(0); return; }
    setChangesLeft(r.changes_left ?? null);
    setBooking({ id: r.booking_id ?? '', code: r.code ?? '', transport_id: t.id, deposit: DEPOSIT });
    setWallet({ balance: r.balance, held: r.held });
    setSheet({ kind: 'ticket' });
  }

  async function cancel() {
    if (!supabase || !user || !booking || busy) return;
    setPageMsg(null);
    const r = await call('cancel_booking', { p_user: user.id, p_booking: booking.id }, 'Anularea nu a mers.');
    if (!r?.ok) return;
    setWallet({ balance: r.balance, held: r.held });
    if (r.changes_left != null) setChangesLeft(r.changes_left);
    if (r.deposit_lost === true) {
      setPageMsg(`Ai pierdut garanția de ${DEPOSIT} lei`);
      scrollRef.current?.scrollTo({ y: 0, animated: true }); // mesajul e lângă sold, sus
    }
    setBooking(null); setSheet(null);
  }

  // Demo: în realitate codul se scanează la urcare. Aici, apăsare lungă pe cod.
  async function board() {
    if (!supabase || !booking || busy) return;
    const r = await call('board_booking', { p_code: booking.code }, 'Nu a mers.');
    if (!r?.ok) return;
    setWallet({ balance: r.balance, held: r.held });
    setBooking(null); setSheet(null);
  }

  const openBook = (t: Transport) => { setSheetMsg(null); setSheet({ kind: 'confirm', t }); };
  const openTicket = () => { setSheetMsg(null); setSheet({ kind: 'ticket' }); };
  // traseul spre stație ca la orice loc; dacă nu se poate calcula, măcar arătăm stația pe hartă
  const showOnMap = async (t: Transport) => {
    try {
      const [o] = user && position ? await fastest({ user_id: user.id, position, place_id: t.from_place_id }) : [];
      if (o) return await startRoute(o);
    } catch (e) { console.warn('traseu stație:', e instanceof Error ? e.message : e); }
    sendToMap('focusPlace', { place_id: t.from_place_id }); router.navigate('/harta');
  };
  const shown = list.slice(0, MAX_ROWS);
  const cardProps = { now, booking, onBook: openBook, onTicket: openTicket, onMap: showOnMap };

  return (
    <View style={styles.screen}>
      <Backdrop source={PHOTO} />
      <TopBar right="clock" />
      {/* Lasă loc jos pentru butonul rotund de chat, ca să nu acopere butoanele cardurilor. */}
      <ScrollView ref={scrollRef} contentContainerStyle={[styles.scroll, { paddingTop: heroTop, paddingBottom: tabSpace + 96 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Text style={styles.meta}>10–11 iulie · Trenuri și autobuze reale</Text>
        <Text style={styles.h1} accessibilityRole="header">Pleci acasă{'\n'}<Text style={{ color: v4.text2 }}>la timp.</Text></Text>
        <View style={styles.wallet} accessible accessibilityLabel={`Sold ${wallet.balance} lei, ${wallet.held} lei blocați`}>
          <Ionicons name="wallet" size={14} color={v4.soft} />
          <Text style={styles.walletText}>{wallet.balance} lei{wallet.held ? ` · ${wallet.held} blocați` : ''}</Text>
        </View>
        {pageMsg ? (
          <View style={styles.lost} accessibilityLiveRegion="polite">
            <Ionicons name="alert-circle" size={18} color={v4.bad} />
            <Text style={styles.lostText}>{pageMsg}</Text>
            <Pressable onPress={() => setPageMsg(null)} accessibilityRole="button" accessibilityLabel="Închide mesajul" hitSlop={10}>
              <Ionicons name="close" size={18} color={v4.text2} />
            </Pressable>
          </View>
        ) : null}

        <Glass style={styles.field}>
          <Ionicons name="search" size={19} color={v4.text} />
          <TextInput value={query} onChangeText={setQuery} placeholder="Unde mergi? Eforie, Constanța…" placeholderTextColor={v4.text3}
            style={styles.fieldInput} accessibilityLabel="Caută o stație" autoCorrect={false} autoCapitalize="none" />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Șterge căutarea" hitSlop={10}>
              <Ionicons name="close-circle" size={20} color={v4.text3} />
            </Pressable>
          ) : null}
        </Glass>

        {!query ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {POPULAR.map(([label, value]) => (
              <Pressable key={label} onPress={() => setQuery(value)} accessibilityRole="button">
                <Glass style={styles.chip}><Text style={styles.chipText}>{label}</Text></Glass>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <View style={styles.seg} accessibilityRole="tablist">
          {MODES.map((m) => {
            const on = mode === m.key;
            return (
              <Pressable key={m.key} onPress={() => setMode(m.key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[styles.segBtn, on && styles.segOn]}>
                <Text style={[styles.segText, on && { color: v4.text }]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {mode === 'taxi' ? <TaxiPanel q={q} /> : <>
        {error ? <Text style={styles.err}>{error}</Text> : null}
        {!rows && !error ? <ActivityIndicator color={v4.text2} size="large" style={{ marginTop: 40 }} /> : null}
        {rows && !list.length ? (
          <Glass style={styles.emptyBox}>
            <Ionicons name="moon" size={28} color={v4.text} />
            <Text style={styles.emptyTitle}>{q ? `Nimic spre „${query.trim()}” în noaptea asta` : 'Nu mai sunt plecări în noaptea asta'}</Text>
            <Text style={styles.emptyText}>Încearcă altă stație sau scoate filtrul.</Text>
          </Glass>
        ) : null}

        {rec ? (
          <>
            <Text style={styles.sect}>Recomandat</Text>
            <DepartureCard t={rec.t} stop={rec.stop} also={rec.also} walk={walk[rec.t.from_place_id]} first {...cardProps} />
          </>
        ) : null}
        {shown.length ? <Text style={styles.sect}>{q ? 'Toate plecările' : 'Următoarele plecări'}</Text> : null}
        {shown.filter((x) => x !== rec).map(({ t, stop, also }) => (
          <DepartureCard key={t.id} t={t} stop={stop} also={also} walk={walk[t.from_place_id]} {...cardProps} />
        ))}
        {list.length > MAX_ROWS ? <Text style={styles.note}>Încă {list.length - MAX_ROWS} plecări. Caută o stație ca să le vezi.</Text> : null}
        </>}
        {mode !== 'taxi' ? <Text style={styles.note}>Trenuri: mersul oficial 2026–2027 (data.gov.ro). Autobuze: autogari.ro. Navetele festivalului sunt demo. Locurile libere sunt estimate. Soldul e demo, nu bani reali.</Text> : null}
      </ScrollView>

      <ZoomModal visible={!!sheet} onClose={() => setSheet(null)} kind="sheet" radius={34} style={styles.sheetBox}>
        <View style={[styles.sheet, { paddingBottom: Math.max(bottom, 16) + 12 }]}>
          <View style={styles.grabber} />
          <Morph>
          <Appear key={shownSheet?.kind}>
          {shownSheet?.kind === 'confirm' ? (
            <Confirm t={shownSheet.t} wallet={wallet} busy={busy} msg={sheetMsg} onConfirm={() => confirmBook(shownSheet.t)} onClose={() => setSheet(null)} />
          ) : shownSheet?.kind === 'ticket' && booking ? (
            <Ticket b={booking} t={reserved} now={now} busy={busy} msg={sheetMsg} changesLeft={changesLeft} onCancel={cancel} onBoard={board} onClose={() => setSheet(null)} />
          ) : null}
          </Appear>
          </Morph>
        </View>
      </ZoomModal>
    </View>
  );
}

type CardProps = {
  t: Transport; stop: NonNullable<ReturnType<typeof matchStop>>; also: TransportStop[]; walk?: number; first?: boolean;
  now: number; booking: Booking | null; onBook: (t: Transport) => void; onTicket: () => void; onMap: (t: Transport) => void;
};

const DepartureCard = memo(function DepartureCard({ t, stop, also, walk, first, now, booking, onBook, onTicket, onMap }: CardProps) {
  const free = Math.max(0, t.capacity - t.expected_load);
  const load = t.capacity ? Math.min(1, t.expected_load / t.capacity) : 0;
  const level = load < 0.6 ? v4.ok : load < 0.9 ? v4.mid : v4.bad;
  const dur = stop.arrives_at ? minutes(t.departs_at, stop.arrives_at) : null;
  const mine = booking?.transport_id === t.id;
  const left = Math.round((Date.parse(t.departs_at) - now) / 60_000);
  // Ordinea contează: biletul tău, apoi regulile din book_transport.
  const [label, enabled] = mine ? [`Rezervat · ${booking!.code}`, true]
    : booking ? ['Ai deja un loc rezervat', false]
    : left < CUTOFF_MIN ? ['Rezervări închise', false]
    : !bookable(t) ? ['Fără locuri', false]
    : ['Rezervă loc', true];
  return (
    <Glass style={[styles.card, (first || mine) && { borderColor: v4.edgeStrong }]}>
      <View style={styles.row}>
        <Text style={styles.time}>{formatTime(t.departs_at)}</Text>
        <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-end' }}>
          <View style={styles.lineRow}>
            <Ionicons name={ICON[t.mode]} size={16} color={v4.text} />
            <Text style={styles.line} numberOfLines={2}>{t.line_no ?? t.destination}</Text>
          </View>
          <Text style={styles.op} numberOfLines={1}>{t.operator ?? ''}{t.is_demo && !/demo/i.test(t.operator ?? '') ? ' · demo' : ''}</Text>
        </View>
      </View>

      <Text style={styles.dest} numberOfLines={1}>{stop.name}{stop.arrives_at ? <Text style={styles.arr}>  {formatTime(stop.arrives_at)}</Text> : null}</Text>
      {also.map((s) => (
        <Text key={s.name + s.arrives_at} style={styles.also}>{s.name}{s.arrives_at ? <Text style={styles.arr}>  {formatTime(s.arrives_at)}</Text> : null}</Text>
      ))}
      <Text style={styles.sub} numberOfLines={2}>din {t.from_stop ?? 'Costinești'}</Text>
      <View style={styles.facts}>
        {walk != null ? <View style={styles.fact}><Ionicons name="walk" size={14} color={v4.text2} /><Text style={styles.factText}>{walk} min pe jos</Text></View> : null}
        {dur != null ? <View style={styles.fact}><Ionicons name="time" size={14} color={v4.text2} /><Text style={styles.factText}>{trip(dur)}</Text></View> : null}
      </View>

      <View style={styles.bar}><View style={[styles.barFill, { width: `${Math.round(load * 100)}%`, backgroundColor: level, opacity: 0.55 }]} /></View>
      <Text style={styles.seats}>{free ? `~${free} locuri libere` : 'Plin'}{t.capacity_estimated !== false ? ' · estimat' : ''}</Text>

      <View style={styles.actions}>
        <Pressable onPress={() => (mine ? onTicket() : onBook(t))} disabled={!enabled} accessibilityRole="button" accessibilityState={{ disabled: !enabled }}
          style={({ pressed }) => [styles.btn, enabled && !mine && styles.lit, mine && styles.btnMine, !enabled && styles.btnOff, pressed && { transform: [{ scale: 0.96 }] }]}>
          {enabled && !mine ? <LitFill /> : null}
          <Text style={[styles.btnText, mine && { color: v4.ink }, !enabled && { color: v4.text2 }]} numberOfLines={1}>{label}</Text>
        </Pressable>
        <Pressable onPress={() => onMap(t)} accessibilityRole="button" accessibilityLabel={`Du-mă la stația ${t.from_stop ?? ''}`}>
          <Glass style={styles.btn2}><Ionicons name="navigate" size={18} color={v4.text} /><Text style={styles.btn2Text}>Drum</Text></Glass>
        </Pressable>
      </View>
    </Glass>
  );
});

/** Taxi Bolt și Uber (CONTRACT §12): prețul și așteptarea vin din /api/taxi, din câți pleacă acum. */
function TaxiPanel({ q }: { q: string }) {
  const position = usePosition();
  const [dest, label] = TAXI_DEST.find(([k, l]) => q && (fold(l).includes(q) || q.includes(k))) ?? TAXI_DEST[0];
  const [res, setRes] = useState<TaxiResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const posRef = useRef(position); posRef.current = position;
  useEffect(() => {
    let alive = true;
    const load = () => hidden() ? undefined : taxi(dest, posRef.current).then((r) => { if (alive) { setRes(r); setErr(null); } }, (e: Error) => alive && setErr(e.message));
    setRes(null); load();
    const t = setInterval(load, 30_000); // prețul crește singur la final de concert
    return () => { alive = false; clearInterval(t); };
  }, [dest]);
  const pickup = res?.quotes[0]?.pickup;
  return (
    <>
      <Text style={styles.sect}>Taxi spre {label}</Text>
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {!res && !err ? <ActivityIndicator color={v4.text2} size="large" style={{ marginTop: 24 }} /> : null}
      {res?.quotes.map((x, i) => (
        <Glass key={x.partner} style={[styles.card, i === 0 && { borderColor: v4.edgeStrong }]}>
          <View style={styles.row}>
            <Text style={styles.time}>{x.price_lo}–{x.price_hi}<Text style={styles.taxiLei}> lei</Text></Text>
            <View style={{ flex: 1, minWidth: 0, alignItems: 'flex-end' }}>
              <View style={styles.lineRow}><Ionicons name="car" size={16} color={v4.text} /><Text style={styles.line}>{x.partner}</Text></View>
              <Text style={styles.op}>{x.surge > 1 ? `cerere mare · ×${x.surge.toFixed(1)}` : 'preț normal'}</Text>
            </View>
          </View>
          <View style={styles.facts}>
            <View style={styles.fact}><Ionicons name="hourglass" size={14} color={v4.text2} /><Text style={styles.factText}>vine în {x.wait_min} min</Text></View>
            <View style={styles.fact}><Ionicons name="time" size={14} color={v4.text2} /><Text style={styles.factText}>{trip(x.ride_min)}</Text></View>
          </View>
          <View style={styles.actions}>
            <Pressable onPress={() => Linking.openURL(TAXI_APP[x.partner])} accessibilityRole="link" accessibilityLabel={`Comandă ${x.partner} spre ${label}`}
              style={({ pressed }) => [styles.btn, styles.lit, pressed && { transform: [{ scale: 0.96 }] }]}>
              <LitFill />
              <Text style={styles.btnText}>Comandă în {x.partner}</Text>
            </Pressable>
          </View>
        </Glass>
      ))}
      {pickup ? (
        <View style={styles.fact}><Ionicons name="location" size={14} color={v4.text} /><Text style={styles.factText}>Urci din {pickup.name}{pickup.walk_min != null ? ` · ${pickup.walk_min} min pe jos` : ''}</Text></View>
      ) : null}
      {res?.tip ? <Text style={styles.note}>{res.tip}</Text> : null}
      <Text style={styles.note}>Prețuri estimate de parteneri, plătești în aplicația lor.</Text>
    </>
  );
}

/** Înainte de rezervare: garanția se spune clar. */
function Confirm({ t, wallet, busy, msg, onConfirm, onClose }: { t: Transport; wallet: Wallet; busy: boolean; msg: string | null; onConfirm: () => void; onClose: () => void }) {
  return (
    <View>
      <Text style={styles.sheetKicker}>REZERVĂ LOC</Text>
      <Text style={styles.sheetTitle}>{t.line_no ?? t.destination} · {formatTime(t.departs_at)}</Text>
      <Text style={styles.sheetText}>din {t.from_stop ?? 'Costinești'}</Text>
      <View style={styles.deposit}>
        <Ionicons name="lock-closed" size={18} color={v4.soft} />
        <Text style={styles.depositText}>Blocăm {DEPOSIT} lei garanție. Îi primești înapoi când urci.</Text>
      </View>
      <Text style={styles.sheetSmall}>Dacă nu urci, garanția se pierde. Poți anula cu cel puțin {CUTOFF_MIN} de minute înainte. Sold: {wallet.balance} lei (demo).</Text>
      {msg ? <Text style={styles.sheetErr}>{msg}</Text> : null}
      <Pressable onPress={onConfirm} disabled={busy} accessibilityRole="button" style={({ pressed }) => [styles.sheetBtn, busy && styles.btnOff, pressed && { transform: [{ scale: 0.96 }] }]}>
        {busy ? null : <LitFill />}
        {busy ? <ActivityIndicator color={v4.onAccent} /> : <Text style={styles.btnText}>Rezervă cu {DEPOSIT} lei garanție</Text>}
      </Pressable>
      <Pressable onPress={onClose} accessibilityRole="button" style={styles.sheetLink}><Text style={styles.sheetLinkText}>Renunță</Text></Pressable>
    </View>
  );
}

/** Biletul (INTERFATA.md): lila plin, colțuri 30, cod uriaș. Apăsare lungă pe cod = „Simulează urcarea” (demo). */
function Ticket({ b, t, now, busy, msg, changesLeft, onCancel, onBoard, onClose }: {
  b: Booking; t: Transport | null; now: number; busy: boolean; msg: string | null; changesLeft: number | null; onCancel: () => void; onBoard: () => void; onClose: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const left = t ? Math.round((Date.parse(t.departs_at) - now) / 60_000) : null;
  const canCancel = left != null && left >= CUTOFF_MIN;
  return (
    <View>
      <View style={styles.ticket} accessible accessibilityLabel={`Loc rezervat, cod ${b.code.split('').join(' ')}`}>
        <LitFill radius={30} />
        <View style={styles.row}>
          <Text style={styles.tKicker}>LOC REZERVAT</Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Închide biletul" hitSlop={10}>
            <Ionicons name="close" size={20} color={v4.onAccent} />
          </Pressable>
        </View>
        <Pressable onLongPress={onBoard} delayLongPress={1200} accessibilityHint="Demo: apasă lung ca să simulezi urcarea">
          <Text style={styles.tCode}>{b.code}</Text>
        </Pressable>
        <View style={styles.tCut}><View style={[styles.notch, { left: -32 }]} /><View style={styles.dash} /><View style={[styles.notch, { right: -32 }]} /></View>
        {t ? <Text style={styles.tLine}>{t.line_no ?? t.destination} · {formatTime(t.departs_at)}</Text> : null}
        {t ? <Text style={styles.tSub}>din {t.from_stop ?? 'Costinești'}. Arată codul la urcare.</Text> : null}
        <View style={styles.tDeposit}><Ionicons name="lock-closed" size={14} color={v4.onAccent} /><Text style={styles.tDepositText}>Garanție {b.deposit || DEPOSIT} lei blocată</Text></View>
      </View>

      {changesLeft != null ? (
        <View style={styles.changes} accessibilityLiveRegion="polite">
          <Ionicons name="swap-horizontal" size={16} color={v4.soft} />
          <Text style={styles.changesText}>{changesLeft === 1 ? '1 schimbare rămasă' : changesLeft === 0 ? 'Nicio schimbare rămasă' : `${changesLeft} schimbări rămase`}</Text>
        </View>
      ) : null}
      {msg ? <Text style={styles.sheetErr}>{msg}</Text> : null}
      {asking && canCancel ? (
        <View style={styles.askRow}>
          {/* Fără schimbări rămase = a doua rezervare: anularea ei pierde garanția (CONTRACT §3). */}
          <Text style={styles.sheetText}>{changesLeft === 0
            ? `Sigur? Pierzi garanția de ${DEPOSIT} lei și locul.`
            : `Primești înapoi ${DEPOSIT} lei, dar locul se eliberează și îl poate lua altcineva. ${changesLeft === 1 ? 'E singura ta schimbare: dacă anulezi și rezervarea următoare, pierzi garanția.' : 'Ca să schimbi, rezervă imediat altă plecare.'}`}</Text>
          <View style={styles.actions}>
            <Pressable onPress={onCancel} disabled={busy} accessibilityRole="button" style={[styles.btn, styles.btnDanger]}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[styles.btnText, { color: '#FFFFFF' }]}>Da, anulează</Text>}
            </Pressable>
            <Pressable onPress={() => setAsking(false)} accessibilityRole="button"><Glass style={styles.btn2}><Text style={styles.btn2Text}>Nu</Text></Glass></Pressable>
          </View>
        </View>
      ) : (
        <Pressable onPress={() => setAsking(true)} disabled={!canCancel} accessibilityRole="button" accessibilityState={{ disabled: !canCancel }}>
          <Glass style={[styles.cancel, !canCancel && { opacity: 0.55 }]}>
            <Text style={styles.btn2Text}>{canCancel ? 'Anulează rezervarea' : `Nu mai poți anula, pleacă în ${Math.max(left ?? 0, 0)} min`}</Text>
          </Glass>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: v4.ink },
  scroll: { paddingHorizontal: 16, width: '100%', maxWidth: 430, alignSelf: 'center' },
  meta: { fontFamily: v4fonts.medium, fontSize: 15, color: v4.text2, marginBottom: 10 },
  h1: { fontFamily: v4fonts.display, fontSize: 38, lineHeight: 42, letterSpacing: -1, color: v4.text },
  field: { marginTop: 22, height: 54, borderRadius: 999, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 10 },
  fieldInput: { flex: 1, height: '100%', fontFamily: v4fonts.body, fontSize: 16, color: v4.text, outlineStyle: 'none' } as never,
  chips: { gap: 8, paddingTop: 12 },
  chip: { height: 44, borderRadius: 999, paddingHorizontal: 16, justifyContent: 'center' },
  chipText: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.text },
  seg: { flexDirection: 'row', marginTop: 14, padding: 4, borderRadius: 999, backgroundColor: v4.glass, borderWidth: 1, borderColor: v4.glassEdge },
  segBtn: { flex: 1, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: 'rgba(255,255,255,0.24)' },
  segText: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.text2 },
  taxiLei: { fontFamily: v4fonts.bold, fontSize: 16, letterSpacing: 0, color: v4.text2 },
  sect: { fontFamily: v4fonts.display, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: v4.text, marginTop: 26, marginBottom: 12, marginHorizontal: 4 },
  card: { borderRadius: 28, padding: 18, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  time: { fontFamily: v4fonts.display, fontSize: 44, lineHeight: 48, letterSpacing: -1.1, color: v4.text },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  // rutele lungi de autobuz („Costinești - Aeroport Băneasa”) trec pe al doilea rând, nu se taie
  line: { fontFamily: v4fonts.bold, fontSize: 15, lineHeight: 19, color: v4.text, flexShrink: 1, textAlign: 'right' },
  op: { fontFamily: v4fonts.body, fontSize: 13, color: v4.text2, marginTop: 2 },
  dest: { fontFamily: v4fonts.display, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: v4.text, marginTop: 10 },
  arr: { color: v4.text },
  also: { fontFamily: v4fonts.bold, fontSize: 16, color: v4.text, marginTop: 2 },
  sub: { fontFamily: v4fonts.body, fontSize: 14, lineHeight: 19, color: v4.text2, marginTop: 4 },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(246,247,244,0.12)', marginTop: 14, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  seats: { fontFamily: v4fonts.medium, fontSize: 13, color: v4.text2, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  btn: { flex: 1, height: 50, borderRadius: 999, ...LIT, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: v4fonts.bold, fontSize: 16, color: v4.onAccent },
  btn2: { height: 50, borderRadius: 999, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8 },
  btn2Text: { fontFamily: v4fonts.bold, fontSize: 16, color: v4.text },
  btnMine: { backgroundColor: v4.soft },
  btnOff: { backgroundColor: 'rgba(246,247,244,0.10)', borderColor: 'transparent', boxShadow: 'none' },
  lit: LIT,
  btnDanger: { backgroundColor: v4.bad },
  wallet: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, paddingHorizontal: 12, height: 30, borderRadius: 999, backgroundColor: v4.softBg, borderWidth: 1, borderColor: v4.softEdge },
  walletText: { fontFamily: v4fonts.bold, fontSize: 13, color: v4.soft },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  factText: { fontFamily: v4fonts.medium, fontSize: 14, color: v4.text2 },
  sheetBox: { position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', maxWidth: 430, alignSelf: 'center', marginHorizontal: 'auto' },
  sheet: { backgroundColor: '#1A1C1A', borderTopLeftRadius: 34, borderTopRightRadius: 34, borderWidth: 1, borderColor: v4.glassEdge, paddingHorizontal: 18, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(246,247,244,0.25)', marginBottom: 14 },
  sheetKicker: { fontFamily: v4fonts.bold, fontSize: 13, letterSpacing: 0.6, color: v4.text2 },
  sheetTitle: { fontFamily: v4fonts.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.8, color: v4.text, marginTop: 6 },
  sheetText: { fontFamily: v4fonts.body, fontSize: 16, lineHeight: 22, color: v4.text2, marginTop: 4 },
  sheetSmall: { fontFamily: v4fonts.body, fontSize: 13, lineHeight: 18, color: v4.text3, marginTop: 10 },
  sheetErr: { fontFamily: v4fonts.medium, fontSize: 14, lineHeight: 19, color: v4.bad, marginTop: 12 },
  changes: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 12, paddingHorizontal: 12, height: 32, borderRadius: 999, backgroundColor: v4.softBg, borderWidth: 1, borderColor: v4.softEdge },
  changesText: { fontFamily: v4fonts.bold, fontSize: 13, color: v4.soft },
  lost: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, backgroundColor: 'rgba(255,122,110,0.12)', borderWidth: 1, borderColor: 'rgba(255,122,110,0.45)' },
  lostText: { flex: 1, fontFamily: v4fonts.bold, fontSize: 14, color: v4.text },
  sheetBtn: { height: 54, borderRadius: 999, ...LIT, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  sheetLink: { alignSelf: 'center', paddingVertical: 14 },
  sheetLinkText: { fontFamily: v4fonts.bold, fontSize: 15, color: v4.text2 },
  deposit: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, padding: 14, borderRadius: 18, backgroundColor: v4.softBg, borderWidth: 1, borderColor: v4.softEdge },
  depositText: { flex: 1, fontFamily: v4fonts.bold, fontSize: 15, lineHeight: 20, color: v4.soft },
  cancel: { height: 50, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginTop: 14, paddingHorizontal: 16 },
  askRow: { marginTop: 12 },
  tDeposit: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  tDepositText: { fontFamily: v4fonts.bold, fontSize: 13, color: v4.onAccent },
  emptyBox: { borderRadius: 28, padding: 24, alignItems: 'center', gap: 8, marginTop: 24 },
  emptyTitle: { fontFamily: v4fonts.display, fontSize: 22, letterSpacing: -0.3, lineHeight: 26, color: v4.text, textAlign: 'center' },
  emptyText: { fontFamily: v4fonts.body, fontSize: 15, color: v4.text2, textAlign: 'center' },
  err: { fontFamily: v4fonts.body, fontSize: 13, color: v4.bad, marginTop: 16 },
  note: { fontFamily: v4fonts.body, fontSize: 12, lineHeight: 17, color: v4.text3, marginTop: 14, textAlign: 'center' },
  ticket: { borderRadius: 30, padding: 20, ...LIT, overflow: 'hidden' },
  tKicker: { fontFamily: v4fonts.bold, fontSize: 13, letterSpacing: 0.6, color: v4.onAccent },
  tCode: { fontFamily: v4fonts.display, fontSize: 96, lineHeight: 100, letterSpacing: -2.4, color: v4.onAccent, marginTop: 4 },
  tCut: { height: 24, justifyContent: 'center', marginVertical: 6 },
  dash: { borderTopWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(0,26,10,0.35)' },
  notch: { position: 'absolute', width: 24, height: 24, borderRadius: 12, backgroundColor: v4.ink },
  tLine: { fontFamily: v4fonts.display, fontSize: 22, letterSpacing: -0.3, color: v4.onAccent },
  tSub: { fontFamily: v4fonts.body, fontSize: 14, color: v4.onAccent, opacity: 0.75, marginTop: 4 },
});
