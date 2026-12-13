import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { DemandItem, DemandSignal, MenuItem, Product } from '../../../../shared/types';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Backdrop } from '@/components/v4/Backdrop';
import { Glass } from '@/components/v4/Glass';
import { TopBar } from '@/components/v4/TopBar';
import { countProduct, fetchMenu, fetchMySignals, fetchPlaceName, MAX_QTY, type Selection, setDemand, subscribeSignals, toItems } from '@/lib/demand';
import { hidden } from '@/lib/hidden';
import { useHeaderBottom, useTabBarSpace } from '@/lib/layout';
import { setMapLayout } from '@/lib/mapLayout';
import { supabase } from '@/lib/supabase';
import { useUser } from '@/lib/user';
import { LIT, LitFill } from '@/components/v4/Lit';
import { v4, v4fonts } from '@/theme';

const PHOTO = require('../../../assets/images/crowd-confetti.jpg');
const CART_BAR = 68;

export default function OrdersTab() {
  const { place } = useLocalSearchParams<{ place?: string }>();
  return (
    <View style={styles.screen}>
      <Backdrop source={PHOTO} />
      <TopBar onBack={() => router.navigate('/harta')} />
      {place ? <MenuView key={place} placeId={place} /> : <MySignals />}
    </View>
  );
}

const itemsText = (items: DemandItem[]) => items.map((i) => countProduct(i.qty, i.product)).join(', ');
const sameItems = (a: DemandItem[], b: DemandItem[]) => {
  // jsonb întoarce cheile în altă ordine, deci comparăm pe valori, nu pe JSON.
  const k = (l: DemandItem[]) => l.map((i) => `${i.product}:${i.qty}`).sort().join(',');
  return k(a) === k(b);
};

// ---------------------------------------------------------------- meniul unui bar: „Anunță barul”
type Notice =
  | { kind: 'sent'; items: DemandItem[]; dropped: string[] }
  | { kind: 'cleared' }
  | { kind: 'error'; message: string }
  | null;

function MenuView({ placeId }: { placeId: string }) {
  const { user } = useUser();
  const headerBottom = useHeaderBottom();
  const tabSpace = useTabBarSpace();
  const [name, setName] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sel, setSel] = useState<Selection>({});
  const [sent, setSent] = useState<DemandItem[]>([]); // ce a acceptat barul ultima dată
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      const [n, m] = await Promise.all([fetchPlaceName(placeId), fetchMenu(placeId)]);
      setName(n);
      setMenu(m);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [placeId]);
  useEffect(() => {
    load();
    // Stocul se schimbă live (barmanul marchează „Epuizat”): reîncărcăm meniul.
    if (!supabase) return;
    const sb = supabase;
    const ch = sb
      .channel(`menu:${placeId}:${Math.random().toString(36).slice(2, 7)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items', filter: `place_id=eq.${placeId}` }, () => load())
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [placeId, load]);

  // Semnalul meu încă activ la acest bar: îl arătăm ca selecție, ca să-l poți schimba sau retrage.
  useEffect(() => {
    if (!user) return;
    fetchMySignals(user.id)
      .then((l) => {
        const mine = l.find((s) => s.place_id === placeId);
        if (!mine) return;
        setSent(mine.items);
        setSel((cur) => (Object.keys(cur).length ? cur : Object.fromEntries(mine.items.map((i) => [i.product, i.qty]))));
      })
      .catch(() => {});
  }, [user, placeId]);

  const items = toItems(sel);
  const count = items.reduce((a, i) => a + i.qty, 0);
  const dirty = !sameItems(items, sent);
  const showBar = count > 0 || sent.length > 0;
  useEffect(() => {
    setMapLayout({ screenBarSpace: showBar ? CART_BAR + 8 : 0 });
    return () => setMapLayout({ screenBarSpace: 0 });
  }, [showBar]);

  const change = (p: Product, d: number) => {
    if (inFlight.current) return;
    setNotice(null);
    setSel((c) => {
      const q = Math.max(0, Math.min(MAX_QTY, (c[p] ?? 0) + d));
      const next = { ...c };
      if (q) next[p] = q;
      else delete next[p];
      return next;
    });
  };

  const send = async () => {
    if (inFlight.current || !user || !dirty) return; // apăsările repetate cât cererea rulează nu trimit nimic
    inFlight.current = true;
    setSending(true);
    setNotice(null);
    const wanted = items;
    try {
      const r = await setDemand(user.id, placeId, wanted);
      // Confirmăm doar ce a întors baza; restul (epuizat sau scos din meniu) nu a fost transmis.
      const dropped = wanted.filter((w) => !r.items.some((i) => i.product === w.product));
      const label = (p: Product) => menu?.find((m) => m.product === p)?.name ?? p;
      setSent(r.items);
      setSel(Object.fromEntries(r.items.map((i) => [i.product, i.qty])));
      setNotice(wanted.length === 0 ? { kind: 'cleared' } : { kind: 'sent', items: r.items, dropped: dropped.map((d) => label(d.product)) });
    } catch (e) {
      // Selecția rămâne neatinsă pentru reîncercare.
      setNotice({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const label = sending
    ? 'Se trimite…'
    : notice?.kind === 'error'
      ? 'Încearcă din nou'
      : count === 0
        ? 'Retrage interesul'
        : sent.length === 0
          ? 'Anunță barul'
          : dirty
            ? 'Actualizează'
            : 'Interes transmis';

  return (
    <>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: headerBottom + 16, paddingBottom: tabSpace + CART_BAR + 32 }]} showsVerticalScrollIndicator={false}>
        <Text style={styles.h1} accessibilityRole="header" numberOfLines={2}>
          {name ?? 'Meniu'}
        </Text>
        <Text style={styles.meta}>
          SPUI CE VREI <Text style={styles.slash}>/</Text> BARUL SE PREGĂTEȘTE
        </Text>

        {notice ? <NoticeBox notice={notice} /> : null}

        {loadError ? (
          <Glass style={styles.stateBox}>
            <Text style={styles.stateTitle}>Nu am putut încărca meniul</Text>
            <Text style={styles.muted}>{loadError}</Text>
            <PrimaryButton label="Încearcă din nou" onPress={load} />
          </Glass>
        ) : !menu ? (
          <View style={styles.center}>
            <ActivityIndicator color={v4.text2} />
            <Text style={styles.muted}>Încărcăm meniul…</Text>
          </View>
        ) : menu.length === 0 ? (
          <Glass style={styles.stateBox}>
            <Text style={styles.stateTitle}>Meniul nu e disponibil acum</Text>
          </Glass>
        ) : (
          <Glass style={styles.list}>
            {menu.map((m, i) => {
              const q = sel[m.product] ?? 0;
              return (
                <View key={m.id} style={[styles.item, i > 0 && styles.itemSep, !m.in_stock && { opacity: 0.55 }]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.itemName}>{m.name}</Text>
                    <View style={styles.itemMetaRow}>
                      <Text style={styles.itemMeta}>{Number(m.price_lei)} lei</Text>
                      {!m.in_stock ? (
                        <View style={styles.soldOut}>
                          <Text style={styles.soldOutText}>Epuizat</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  {/* Un produs epuizat rămâne în selecție (îl poți scoate); barul îl ignoră și îți spunem clar. */}
                  {m.in_stock || q > 0 ? (
                    <View style={styles.stepper}>
                      {q > 0 ? (
                        <>
                          <Pressable onPress={() => change(m.product, -1)} disabled={sending} accessibilityRole="button" accessibilityLabel={`Scoate un ${m.name}`} style={styles.stepBtn}>
                            <Ionicons name="remove" size={18} color={v4.text} />
                          </Pressable>
                          <Text style={styles.qty} accessibilityLabel={`${q} alese`}>
                            {q}
                          </Text>
                        </>
                      ) : null}
                      {m.in_stock ? (
                        <Pressable
                          onPress={() => change(m.product, 1)}
                          disabled={sending || q >= MAX_QTY}
                          accessibilityRole="button"
                          accessibilityLabel={`Adaugă ${m.name}`}
                          style={[styles.stepBtn, styles.stepAdd, q >= MAX_QTY && { opacity: 0.4 }]}>
                          <LitFill />
                          <Ionicons name="add" size={20} color={v4.onAccent} />
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Glass>
        )}
      </ScrollView>

      {showBar ? (
        <View style={[styles.cartWrap, { bottom: tabSpace + 8 }]} pointerEvents="box-none">
          <Glass style={styles.cartBar}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.cartCount}>{count === 0 ? 'NIMIC ALES' : count === 1 ? '1 PRODUS' : `${count} PRODUSE`}</Text>
              <Text style={styles.cartTotal} numberOfLines={1}>
                {dirty ? 'Barul nu știe încă' : 'Barul vede 5 min'}
              </Text>
            </View>
            <PrimaryButton
              label={label}
              icon={!dirty && !sending && notice?.kind !== 'error' ? 'checkmark' : undefined}
              onPress={send}
              disabled={sending || (!dirty && notice?.kind !== 'error')}
              variant={count === 0 ? 'secondary' : 'primary'}
            />
          </Glass>
        </View>
      ) : null}
    </>
  );
}

function NoticeBox({ notice }: { notice: NonNullable<Notice> }) {
  if (notice.kind === 'sent') {
    const any = notice.items.length > 0;
    return (
      <Glass style={styles.notice} edge={any ? v4.softEdge : 'rgba(255,122,110,0.5)'}>
        <Ionicons name={any ? 'checkmark-circle-outline' : 'alert-circle'} size={20} color={any ? v4.ok : v4.bad} />
        <View style={{ flex: 1, gap: 4 }} accessibilityLiveRegion="polite">
          {any ? (
            <Text style={styles.noticeText}>
              <Text style={{ fontFamily: v4fonts.bold }}>Interes transmis</Text>: {itemsText(notice.items)}.
            </Text>
          ) : null}
          {notice.dropped.length ? (
            <Text style={styles.noticeText}>
              {notice.dropped.join(', ')} nu {notice.dropped.length === 1 ? 'a fost transmis' : 'au fost transmise'}: nu mai e disponibil la acest bar.
            </Text>
          ) : null}
        </View>
      </Glass>
    );
  }
  const cleared = notice.kind === 'cleared';
  return (
    <Glass style={styles.notice} edge={cleared ? v4.softEdge : 'rgba(255,122,110,0.5)'}>
      <Ionicons name={cleared ? 'close-circle' : 'cloud-offline'} size={20} color={cleared ? v4.text2 : v4.bad} />
      <Text style={styles.noticeText} accessibilityLiveRegion="polite">
        {cleared ? 'Interes retras. Barul nu te mai numără.' : `Semnalul nu a plecat (${notice.message}). Selecția e păstrată: încearcă din nou.`}
      </Text>
    </Glass>
  );
}

// ---------------------------------------------------------------- barurile anunțate (live)
function MySignals() {
  const { user } = useUser();
  const headerBottom = useHeaderBottom();
  const tabSpace = useTabBarSpace();
  const [signals, setSignals] = useState<DemandSignal[] | null>(null);
  const [places, setPlaces] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const list = await fetchMySignals(user.id);
      const names = await Promise.all(list.map((s) => fetchPlaceName(s.place_id)));
      setPlaces(Object.fromEntries(list.map((s, i) => [s.place_id, names[i]])));
      setSignals(list);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [user]);

  useEffect(() => {
    load();
    if (!user) return;
    const off = subscribeSignals(`user_id=eq.${user.id}`, load, (s) => s === 'SUBSCRIBED' && load());
    const t = setInterval(() => hidden() || load(), 10_000); // semnalele mai vechi de 5 min dispar singure
    return () => {
      off();
      clearInterval(t);
    };
  }, [user, load]);

  return (
    <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: headerBottom + 28, paddingBottom: tabSpace + 84 }]} showsVerticalScrollIndicator={false}>
      {!signals && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={v4.text2} />
          <Text style={styles.muted}>Încărcăm…</Text>
        </View>
      ) : error && !signals ? (
        <>
          <Text style={styles.h1}>Comenzi</Text>
          <Glass style={styles.stateBox}>
            <Text style={styles.stateTitle}>Nu am putut încărca</Text>
            <Text style={styles.muted}>{error}</Text>
            <PrimaryButton label="Încearcă din nou" onPress={load} />
          </Glass>
        </>
      ) : (
        <>
          <Text style={styles.h1} accessibilityRole="header">
            Spui ce vrei.{'\n'}
            <Text style={{ color: v4.text2 }}>Barul se pregătește.</Text>
          </Text>
          <Text style={[styles.muted, { textAlign: 'left', marginTop: 12 }]}>
            Alege un bar pe hartă și anunță-l ce ai vrea. Nu plătești și nu rezervi nimic: barul vede cererea timp de 5 minute.
          </Text>
          {signals?.length ? (
            <>
              <Text style={styles.sect}>Ai anunțat</Text>
              <View style={{ gap: 8 }}>
                {signals.map((s) => (
                  <Pressable key={s.place_id} onPress={() => router.setParams({ place: s.place_id })} accessibilityRole="button" accessibilityLabel={`Schimbă interesul la ${places[s.place_id] ?? s.place_id}`}>
                    <Glass style={styles.past}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.pastPlace}>{places[s.place_id] ?? s.place_id}</Text>
                        <Text style={styles.itemMeta} numberOfLines={2}>
                          {itemsText(s.items)}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={v4.text2} />
                    </Glass>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          <PrimaryButton label="Deschide harta" icon="map" onPress={() => router.navigate('/harta')} style={{ marginTop: 18, alignSelf: 'flex-start' }} />
          {error ? <Text style={[styles.muted, { marginTop: 10 }]}>Nu am putut actualiza acum. Reîncercăm singuri.</Text> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: v4.ink },
  scroll: { paddingHorizontal: 16, width: '100%', maxWidth: 560, alignSelf: 'center' },
  h1: { fontFamily: v4fonts.display, fontSize: 38, lineHeight: 42, letterSpacing: -1, color: v4.text, marginTop: 14 },
  meta: { fontFamily: v4fonts.bold, fontSize: 13, letterSpacing: 0.5, color: v4.text2, marginTop: 8 },
  slash: { color: v4.text3 },
  sect: { fontFamily: v4fonts.display, fontSize: 24, lineHeight: 28, letterSpacing: -0.4, color: v4.text, marginTop: 26, marginBottom: 12, marginHorizontal: 4 },
  center: { alignItems: 'center', gap: 10, paddingVertical: 40 },
  muted: { fontFamily: v4fonts.body, fontSize: 15, lineHeight: 21, color: v4.text2, textAlign: 'center' },
  stateBox: { borderRadius: 28, padding: 20, gap: 10, alignItems: 'center', marginTop: 18 },
  stateTitle: { fontFamily: v4fonts.display, fontSize: 22, letterSpacing: -0.3, color: v4.text, textAlign: 'center' },
  list: { borderRadius: 26, marginTop: 18 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 64 },
  itemSep: { borderTopWidth: 1, borderTopColor: v4.glassEdge },
  itemName: { fontFamily: v4fonts.bold, fontSize: 16, color: v4.text },
  itemMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 3 },
  itemMeta: { fontFamily: v4fonts.body, fontSize: 13, color: v4.text2 },
  soldOut: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2, backgroundColor: 'rgba(255,122,110,0.16)', borderWidth: 1, borderColor: 'rgba(255,122,110,0.45)' },
  soldOutText: { fontFamily: v4fonts.bold, fontSize: 11, letterSpacing: 0.4, color: v4.bad },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: v4.glassEdge },
  stepAdd: { ...LIT },
  qty: { fontFamily: v4fonts.display, fontSize: 22, letterSpacing: -0.3, color: v4.text, minWidth: 16, textAlign: 'center' },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 22, padding: 14, marginTop: 16 },
  noticeText: { flex: 1, fontFamily: v4fonts.medium, fontSize: 14, lineHeight: 20, color: v4.text },
  cartWrap: { position: 'absolute', left: 12, right: 12, maxWidth: 536, marginHorizontal: 'auto' },
  cartBar: { height: CART_BAR, borderRadius: 999, paddingLeft: 22, paddingRight: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
  cartCount: { fontFamily: v4fonts.bold, fontSize: 11, letterSpacing: 0.5, color: v4.text2 },
  cartTotal: { fontFamily: v4fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.4, color: v4.text },
  past: { borderRadius: 22, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pastPlace: { fontFamily: v4fonts.bold, fontSize: 15, color: v4.text },
});
