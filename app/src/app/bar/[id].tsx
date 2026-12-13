import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { BarDemand, MenuItem } from '../../../../shared/types';
import { Glass } from '@/components/v4/Glass';
import { countPeople, countProduct, fetchBarDemand, fetchMenu, fetchPlaceName, subscribeSignals } from '@/lib/demand';
import { queueColor, useQueues } from '@/lib/queues';
import { hidden } from '@/lib/hidden';
import { supabase } from '@/lib/supabase';
import { LIT } from '@/components/v4/Lit';
import { v4, v4fonts, v4queue } from '@/theme';

/** Ecranul barmanilor (web, laptop la bar): cererea din ultimele 5 minute pe produs și stocul. */
export default function BarScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const placeId = String(id ?? '');
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  const [name, setName] = useState<string>(placeId);
  const [demand, setDemand] = useState<BarDemand[] | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const busy = useRef(new Set<string>()); // o acțiune pe rând pentru fiecare produs
  const [, force] = useState(0);

  const load = useCallback(async (withMenu = true) => {
    if (!supabase) {
      setError('Ecranul nu e conectat la bază (lipsesc cheile Supabase).');
      return;
    }
    try {
      const [d, m] = await Promise.all([fetchBarDemand(placeId), withMenu ? fetchMenu(placeId) : null]);
      if (m) setMenu(m);
      setDemand(d.sort((a, b) => b.qty - a.qty));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [placeId]);

  useEffect(() => {
    if (!placeId) return;
    fetchPlaceName(placeId).then(setName).catch(() => {});
    load();
    // bar_demand_5m nu are realtime: ascultăm demand_signals, plus o recitire la 10 s ca semnalele expirate să dispară singure.
    const offSignals = subscribeSignals(`place_id=eq.${placeId}`, () => load(false), (s) => {
      setLive(s === 'SUBSCRIBED');
      if (s === 'SUBSCRIBED') load();
    });
    let offMenu = () => {};
    if (supabase) {
      const sb = supabase;
      const ch = sb
        .channel(`bar-menu:${placeId}:${Math.random().toString(36).slice(2, 7)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items', filter: `place_id=eq.${placeId}` }, () => load())
        .subscribe();
      offMenu = () => sb.removeChannel(ch);
    }
    const tick = setInterval(() => hidden() || load(false), 10_000); // meniul vine live prin menu_items, aici doar cererea care expiră
    return () => {
      clearInterval(tick);
      offSignals();
      offMenu();
    };
  }, [placeId, load]);

  const run = async (key: string, fn: () => Promise<{ error: { message: string } | null }>) => {
    if (busy.current.has(key)) return;
    busy.current.add(key);
    force((n) => n + 1);
    try {
      const { error: e } = await fn();
      if (e) setError(e.message);
      await load();
    } finally {
      busy.current.delete(key);
      force((n) => n + 1);
    }
  };
  const setStock = (m: MenuItem, in_stock: boolean) => run(m.id, async () => await supabase!.from('menu_items').update({ in_stock }).eq('id', m.id));

  const menuName = (p: BarDemand['product']) => menu.find((m) => m.product === p)?.name ?? p;
  const pieces = demand?.reduce((a, d) => a + d.qty, 0) ?? 0;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.head}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/bar' as never))} accessibilityRole="button" accessibilityLabel="Toate barurile" style={styles.logo}>
            <Ionicons name="grid" size={22} color={v4.onAccent} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Text style={styles.kicker} numberOfLines={1}>
              Ecranul barmanilor · {live ? 'live' : 'se conectează…'}
            </Text>
            <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
              {name}
            </Text>
          </View>
          <View style={styles.counts}>
            <Count n={pieces} label="Bucăți cerute" strong />
            <Count n={demand?.length ?? 0} label="Produse" />
          </View>
        </View>

        <LivePanel placeId={placeId} name={name} />

        {error ? (
          <Glass style={styles.err} edge="rgba(255,122,110,0.5)">
            <Ionicons name="cloud-offline" size={20} color={v4.bad} />
            <Text style={styles.errText}>{error}</Text>
            <Pressable onPress={() => load()} accessibilityRole="button" style={styles.errBtn}>
              <Text style={styles.errBtnText}>Reîncarcă</Text>
            </Pressable>
          </Glass>
        ) : null}

        <View style={[styles.cols, wide && { flexDirection: 'row' }]}>
          <View style={{ flex: wide ? 3 : undefined, gap: 12 }}>
            <Text style={styles.sect}>Cerere în ultimele 5 minute</Text>
            {!demand ? (
              <View style={styles.center}>
                <ActivityIndicator color={v4.text2} />
                <Text style={styles.muted}>Încărcăm cererea…</Text>
              </View>
            ) : demand.length === 0 ? (
              <Glass style={styles.empty}>
                <Text style={styles.emptyTitle}>Nicio cerere acum</Text>
                <Text style={styles.muted}>Ce anunță oamenii apare aici singur, fără refresh.</Text>
              </Glass>
            ) : (
              <View style={styles.grid}>
                {demand.map((d) => (
                  <DemandCard key={d.product} d={d} name={menuName(d.product)} wide={wide} soldOut={menu.find((m) => m.product === d.product)?.in_stock === false} />
                ))}
              </View>
            )}
          </View>

          <View style={{ flex: wide ? 1.2 : undefined }}>
            <Text style={styles.sect}>Stoc</Text>
            <Glass style={styles.stock}>
              {menu.map((m, i) => (
                <View key={m.id} style={[styles.stockRow, i > 0 && styles.sep]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.stockName, !m.in_stock && { color: v4.text3 }]}>{m.name}</Text>
                    <Text style={[styles.stockState, { color: m.in_stock ? v4.ok : v4.bad }]}>{m.in_stock ? 'Disponibil' : 'Epuizat'}</Text>
                  </View>
                  <Pressable
                    onPress={() => setStock(m, !m.in_stock)}
                    disabled={busy.current.has(m.id)}
                    accessibilityRole="button"
                    accessibilityLabel={m.in_stock ? `Marchează ${m.name} ca epuizat` : `Marchează ${m.name} ca disponibil`}
                    style={[styles.stockBtn, !m.in_stock && styles.stockBtnBack]}>
                    <Text style={[styles.stockBtnText, !m.in_stock && { color: v4.onAccent }]}>{m.in_stock ? 'Epuizat' : 'Din nou disponibil'}</Text>
                  </Pressable>
                </View>
              ))}
              {menu.length === 0 ? <Text style={[styles.muted, { padding: 16 }]}>Fără produse în meniu.</Text> : null}
            </Glass>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

type Help = { kind: 'long_queue' | 'out_of_stock' | 'other'; label: string; icon: React.ComponentProps<typeof Ionicons>['name']; title: (n: string) => string };
const HELP: Help[] = [
  { kind: 'long_queue', label: 'Ne trebuie încă un om', icon: 'person-add', title: (n) => `${n} cere încă un om la bar` },
  { kind: 'out_of_stock', label: 'Se termină stocul', icon: 'cube', title: (n) => `${n}: se termină stocul` },
  { kind: 'other', label: 'Problemă la bar', icon: 'alert-circle', title: (n) => `${n} are o problemă` },
];

/** Coada live a barului (acum și peste 15 minute) și butoanele prin care barul cere ajutor organizatorului (ajung în `alerts`, în panou). */
function LivePanel({ placeId, name }: { placeId: string; name: string }) {
  const q = useQueues()[placeId];
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState<string | null>(null);
  const ask = async (h: Help) => {
    if (!supabase || sent[h.kind]) return;
    setSent((s) => ({ ...s, [h.kind]: true }));
    const { error } = await supabase.from('alerts').insert({ kind: h.kind, place_id: placeId, title: h.title(name), detail: 'Trimis de la ecranul barului', status: 'open' });
    if (error) {
      setErr(error.message);
      setSent((s) => ({ ...s, [h.kind]: false }));
    }
  };
  const now = q?.wait_min ?? 0;
  const later = q?.wait_min_15 ?? 0;
  const trend = later > now + 1 ? 'crește' : later < now - 1 ? 'scade' : 'stabilă';
  return (
    <View style={styles.live}>
      <Glass style={styles.liveCard}>
        <Text style={styles.modTitle}>Coada acum</Text>
        <Text style={[styles.liveN, { color: queueColor(now, v4queue) }]}>
          {Math.round(now)}
          <Text style={styles.liveU}> min</Text>
        </Text>
        <Text style={styles.liveMeta}>{q ? `${q.people} oameni la coadă` : 'fără date încă'}</Text>
      </Glass>
      <Glass style={styles.liveCard}>
        <Text style={styles.modTitle}>Peste 15 minute</Text>
        <Text style={[styles.liveN, { color: queueColor(later, v4queue) }]}>
          {Math.round(later)}
          <Text style={styles.liveU}> min</Text>
        </Text>
        <Text style={styles.liveMeta}>{q ? `coada ${trend}` : ' '}</Text>
      </Glass>
      <Glass style={[styles.liveCard, { flexGrow: 2 }]}>
        <Text style={styles.modTitle}>Anunță organizatorul</Text>
        <View style={styles.helpRow}>
          {HELP.map((h) => (
            <Pressable key={h.kind} onPress={() => ask(h)} disabled={sent[h.kind]} accessibilityRole="button" style={[styles.help, sent[h.kind] && styles.helpSent]}>
              <Ionicons name={sent[h.kind] ? 'checkmark' : h.icon} size={17} color={sent[h.kind] ? v4.onAccent : v4.text} />
              <Text style={[styles.helpText, sent[h.kind] && { color: v4.onAccent }]}>{sent[h.kind] ? 'Trimis' : h.label}</Text>
            </Pressable>
          ))}
        </View>
        {err ? <Text style={[styles.liveMeta, { color: v4.bad }]}>{err}</Text> : <Text style={styles.liveMeta}>Apare imediat în panoul organizatorului, la Alerte.</Text>}
      </Glass>
    </View>
  );
}

function Count({ n, label, strong }: { n: number; label: string; strong?: boolean }) {
  return (
    <View style={styles.count} accessible accessibilityLabel={`${n} ${label.toLowerCase()}`}>
      <Text style={[styles.countN, strong && { color: v4.accent }]}>{n}</Text>
      <Text style={styles.countL}>{label}</Text>
    </View>
  );
}

/** Un produs: cantitatea totală și câți oameni o cer (oamenii nu se adună între produse). */
function DemandCard({ d, name, wide, soldOut }: { d: BarDemand; name: string; wide: boolean; soldOut: boolean }) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(d.last_at).getTime()) / 60_000));
  return (
    <Glass style={[styles.card, wide && styles.cardWide]} edge={v4.edgeStrong}>
      <View style={styles.cardTop}>
        <View style={[styles.chip, styles.chipNew]}>
          <Text style={[styles.chipText, { color: v4.onAccent }]}>{name.toUpperCase()}</Text>
        </View>
        <Text style={styles.eta}>{mins === 0 ? 'acum' : `acum ${mins} min`}</Text>
      </View>
      <Text style={[styles.line, { marginTop: 12 }]} accessibilityLabel={`${countProduct(d.qty, d.product)}, ${countPeople(d.users)}`}>
        <Text style={styles.lineQty}>{countProduct(d.qty, d.product)}</Text> · {countPeople(d.users)}
      </Text>
      {soldOut ? <Text style={[styles.client, { color: v4.bad }]}>Marcat epuizat: cererile noi pentru el sunt ignorate.</Text> : null}
    </Glass>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: v4.ink },
  page: { padding: 20, gap: 16, width: '100%', maxWidth: 1400, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  logo: { width: 52, height: 52, borderRadius: 26, ...LIT, alignItems: 'center', justifyContent: 'center' },
  modTitle: { fontFamily: v4fonts.bold, fontSize: 15, color: v4.text },
  kicker: { fontFamily: v4fonts.medium, fontSize: 15, color: v4.text2 },
  title: { fontFamily: v4fonts.display, fontSize: 38, lineHeight: 42, letterSpacing: -1, color: v4.text },
  counts: { flexDirection: 'row', gap: 18 },
  count: { alignItems: 'flex-end' },
  countN: { fontFamily: v4fonts.display, fontSize: 44, letterSpacing: -1.1, lineHeight: 46, color: v4.text },
  countL: { fontFamily: v4fonts.medium, fontSize: 13, color: v4.text2 },
  err: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 20, padding: 14 },
  errText: { flex: 1, fontFamily: v4fonts.medium, fontSize: 14, color: v4.text },
  errBtn: { paddingHorizontal: 14, height: 44, borderRadius: 999, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  errBtnText: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.text },
  cols: { gap: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  center: { alignItems: 'center', gap: 10, paddingVertical: 40 },
  muted: { fontFamily: v4fonts.body, fontSize: 15, color: v4.text2, textAlign: 'center' },
  empty: { borderRadius: 28, padding: 28, alignItems: 'center', gap: 6 },
  emptyTitle: { fontFamily: v4fonts.display, fontSize: 28, letterSpacing: -0.7, color: v4.text },
  card: { borderRadius: 28, padding: 18, width: '100%' },
  cardWide: { width: '48.8%', minWidth: 300, flexGrow: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  chipNew: { ...LIT },
  chipText: { fontFamily: v4fonts.bold, fontSize: 12, letterSpacing: 0.5, color: v4.ok },
  eta: { fontFamily: v4fonts.medium, fontSize: 15, color: v4.text2 },
  line: { fontFamily: v4fonts.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.8, color: v4.text },
  lineQty: { color: v4.accent },
  client: { fontFamily: v4fonts.medium, fontSize: 15, color: v4.text2, marginTop: 10 },
  sect: { fontFamily: v4fonts.display, fontSize: 26, letterSpacing: -0.4, color: v4.text, marginBottom: 10 },
  stock: { borderRadius: 24 },
  stockRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  sep: { borderTopWidth: 1, borderTopColor: v4.glassEdge },
  stockName: { fontFamily: v4fonts.bold, fontSize: 17, color: v4.text },
  stockState: { fontFamily: v4fonts.bold, fontSize: 12, letterSpacing: 0.4, marginTop: 2 },
  stockBtn: { height: 44, paddingHorizontal: 16, borderRadius: 999, justifyContent: 'center', backgroundColor: 'rgba(255,122,110,0.16)' },
  stockBtnBack: { ...LIT },
  live: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  liveCard: { flexGrow: 1, flexBasis: 220, borderRadius: 26, padding: 18, gap: 6 },
  liveN: { fontFamily: v4fonts.display, fontSize: 52, letterSpacing: -1.3, lineHeight: 56 },
  liveU: { fontFamily: v4fonts.bold, fontSize: 18, color: v4.text2 },
  liveMeta: { fontFamily: v4fonts.medium, fontSize: 14, color: v4.text2 },
  helpRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 },
  help: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: v4.fill },
  helpSent: { ...LIT },
  helpText: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.text },
  stockBtnText: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.bad },
});
