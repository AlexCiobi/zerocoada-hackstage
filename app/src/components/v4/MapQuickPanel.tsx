import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import type { AcasaResponse, FastestRequest, Optiune } from '../../../../shared/types';
import { Glass } from '@/components/v4/Glass';
import { fetchAcasa } from '@/lib/acasa';
import { fastest } from '@/lib/api';
import { formatTime, useClock } from '@/lib/clock';
import { hidden } from '@/lib/hidden';
import { usePosition } from '@/lib/position';
import { useRoute } from '@/lib/route';
import { useUser } from '@/lib/user';
import { animate } from '@/lib/motion';
import { v4, v4fonts } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
// Ca în prototip (app.html, loadQuick): Bere, Toaletă, Apă gratuită.
const QUICK: { name: string; icon: IconName; req: Pick<FastestRequest, 'products' | 'place_type'> }[] = [
  { name: 'Bere', icon: 'beer', req: { products: ['bere'] } },
  { name: 'Toaletă', icon: 'male-female', req: { place_type: 'wc' } },
  { name: 'Apă gratuită', icon: 'water', req: { place_type: 'water' } },
];
const REFRESH_MS = 30_000;

/** Foaia de jos de pe Hartă, compactă (~110 px, ca #sheet din app.html): 3 plăci „cel mai rapid” (apăsat = traseu) + următorul concert. */
export function MapQuickPanel({ visible, bottom, onHeight }: { visible: boolean; bottom: number; onHeight: (h: number) => void }) {
  const { user } = useUser();
  const position = usePosition();
  const { startRoute, starting } = useRoute();
  const clock = useClock();
  const [best, setBest] = useState<(Optiune | null)[]>([null, null, null]);
  const [acasa, setAcasa] = useState<AcasaResponse | null>(null);
  const y = useRef(new Animated.Value(visible ? 0 : 1)).current;

  useEffect(() => {
    animate(y, visible ? 0 : 1, visible ? 'open' : 'close').start();
  }, [visible, y]);

  const posRef = useRef(position);
  posRef.current = position;
  const load = useCallback(async () => {
    const pos = posRef.current;
    if (!pos || !user) return;
    const res = await Promise.all(QUICK.map((q) => fastest({ user_id: user.id, position: pos, ...q.req }).then((o) => o[0] ?? null).catch(() => null)));
    setBest(res);
    fetchAcasa(pos).then(setAcasa).catch(() => {});
  }, [user]);
  useEffect(() => {
    if (!position || !visible) return; // panoul ascuns nu sondează
    load();
    const t = setInterval(() => hidden() || load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [position?.lng, position?.lat, load, visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Artistul și ora din program (nu o numărătoare: fără ceas live, ora de bază vine din API doar la 30 s
  // și simulatorul merge x60, deci secundele înghețau pe „00”). Dacă nu mai urmează nimic: cine cântă acum.
  const show = acasa?.next ?? acasa?.live ?? null;
  const isLive = !!acasa && !acasa.next && !!acasa.live;
  void clock;

  return (
    <Animated.View
      onLayout={(e: LayoutChangeEvent) => onHeight(e.nativeEvent.layout.height)}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      aria-hidden={!visible}
      style={[styles.wrap, { bottom, opacity: y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 140] }) }] }]}>
      <Glass style={styles.sheet}>
        <View style={styles.quick} accessibilityRole="list" accessibilityLabel="Cel mai rapid lângă tine">
          {QUICK.map((q, i) => {
            const o = best[i];
            return (
              <Pressable
                key={q.name}
                onPress={() => o && startRoute(o)}
                disabled={!o || starting !== null}
                accessibilityRole="button"
                accessibilityLabel={o ? `${q.name}: ${o.name}, ${Math.round(o.total_min)} minute. Du-mă acolo.` : `${q.name}: se calculează`}
                style={({ pressed }) => [styles.qWrap, pressed && { transform: [{ scale: 0.96 }] }]}>
                <View style={styles.q}>
                  <View style={styles.minRow}>
                    <Ionicons name={q.icon} size={15} color={v4.text} style={{ marginRight: 6, marginBottom: 2 }} />
                    <Text style={styles.min}>{o ? Math.round(o.total_min) : '–'}</Text>
                    {o ? <Text style={styles.unit}>min</Text> : null}
                  </View>
                  <Text style={styles.label} numberOfLines={1}>
                    {o ? o.name : q.name}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
        {/* Rândul concertului e mereu rezervat: înălțimea panoului nu se schimbă când vin datele (inset_bottom se fixează o dată). */}
        {show ? (
          <View
            style={styles.count}
            accessible
            accessibilityLabel={isLive ? `Cântă acum ${show.artist}, până la ${formatTime(show.ends_at)}` : `Urmează ${show.artist}, la ${formatTime(show.starts_at)}`}>
            <Ionicons name="musical-notes" size={14} color={v4.soft} />
            <Text style={styles.countLabel} numberOfLines={1}>
              {isLive ? 'Acum' : 'Urmează'} · {show.artist}
            </Text>
            <Text style={styles.countNum}>{isLive ? `până la ${formatTime(show.ends_at)}` : formatTime(show.starts_at)}</Text>
          </View>
        ) : (
          <View style={[styles.count, styles.countEmpty]} accessible accessibilityLabel={acasa ? 'Niciun concert în program' : 'Se încarcă programul'}>
            <Ionicons name="musical-notes" size={14} color={v4.text3} />
            <Text style={[styles.countLabel, { color: v4.text3 }]} numberOfLines={1}>
              {acasa ? 'NICIUN CONCERT ÎN PROGRAM' : 'SE ÎNCARCĂ PROGRAMUL…'}
            </Text>
          </View>
        )}
      </Glass>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 8, right: 8, maxWidth: 560, marginHorizontal: 'auto', zIndex: 5 },
  sheet: { borderRadius: 24, padding: 8 },
  quick: { flexDirection: 'row', gap: 6 },
  qWrap: { flex: 1 },
  q: { minHeight: 52, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  minRow: { flexDirection: 'row', alignItems: 'flex-end' },
  min: { fontFamily: v4fonts.display, fontSize: 20, lineHeight: 21, letterSpacing: -0.3, color: v4.text, paddingRight: 3 },
  unit: { fontFamily: v4fonts.bold, fontSize: 11, color: v4.text2, marginBottom: 2 },
  label: { fontFamily: v4fonts.medium, fontSize: 11, color: v4.text2, marginTop: 3 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 34, paddingHorizontal: 12, borderRadius: 999, marginTop: 6, backgroundColor: 'rgba(255,255,255,0.06)' },
  countLabel: { flex: 1, fontFamily: v4fonts.bold, fontSize: 13, color: v4.soft },
  countNum: { fontFamily: v4fonts.display, fontSize: 16, letterSpacing: -0.2, color: v4.soft, fontVariant: ['tabular-nums'] },
  countEmpty: { backgroundColor: 'rgba(255,255,255,0.04)' },
});
