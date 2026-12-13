import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs';
import type { ComponentProps } from 'react';
import { usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatTabButton } from '@/components/v4/ChatSheet';
import { Glass } from '@/components/v4/Glass';
import { useDesktop } from '@/lib/desktop';
import { TAB_BAR_BOTTOM, TAB_BAR_HEIGHT } from '@/lib/layout';
import { useMapLayout } from '@/lib/mapLayout';
import { animate, cssSpring } from '@/lib/motion';
import { v4, v4fonts } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
export const TAB_ICONS: Record<string, IconName> = {
  index: 'pulse',
  harta: 'map',
  transport: 'bus',
};

/** Bara de taburi ca în iOS: sticlă, iconiță + etichetă; tabul activ = pastilă luminoasă, iconiță și etichetă verzi. */
export function CapsuleTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { bottom } = useSafeAreaInsets();
  const { sheetOpen } = useMapLayout();
  const desktop = useDesktop();
  const path = usePathname();
  // pastila tabului activ alunecă între taburi cu arc (ca în iOS), nu sare
  const [spots, setSpots] = useState<Record<string, number>>({});
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  // pe Hartă fișa locului coboară peste capsulă, ca în Apple Maps: capsula coboară și ea (nu dispare dintr-odată)
  const hidden = !desktop && path === '/harta' && sheetOpen;
  const hide = useRef(new Animated.Value(hidden ? 1 : 0)).current;
  useEffect(() => { animate(hide, hidden ? 1 : 0, hidden ? 'close' : 'open').start(); }, [hidden, hide]);
  // tabul apăsat se aprinde la atingere (ca în iOS), nu după ce se schimbă ecranul (150–340 ms mai târziu)
  const [pending, setPending] = useState<string | null>(null);
  const pendingRef = useRef<string | null>(null);
  const routeKey = state.routes[state.index]?.key;
  useEffect(() => { setPending(null); pendingRef.current = null; }, [routeKey]);
  const activeKey = pending ?? routeKey;
  const target = activeKey ? spots[activeKey] : undefined;
  useEffect(() => {
    if (target === undefined || WEB) return;
    if (!placed.current) { x.setValue(target); placed.current = true; }
    else animate(x, target, 'slide').start();
  }, [target, x]);
  return (
    <Animated.View
      style={[styles.wrap, { bottom: TAB_BAR_BOTTOM + Math.max(bottom - 8, 0), opacity: hide.interpolate({ inputRange: [0, 1], outputRange: [1, 0], extrapolate: 'clamp' }), transform: [{ translateY: hide.interpolate({ inputRange: [0, 1], outputRange: [0, 120] }) }] }]}
      pointerEvents={hidden ? 'none' : 'box-none'}
      aria-hidden={hidden}>
      <Glass style={styles.capsule}>
        <View style={styles.row} accessibilityRole="tablist">
          {target === undefined ? null : WEB ? (
            // pe web pastila o mută browserul (tranziție CSS): nu se oprește cât React randează ecranul nou
            <View pointerEvents="none" style={[styles.pill, styles.pillOn, { transform: [{ translateX: target }] }, PILL_WEB]} />
          ) : (
            <Animated.View pointerEvents="none" style={[styles.pill, styles.pillOn, { transform: [{ translateX: x }] }]} />
          )}
          {state.routes.map((route, i) => {
            if (!TAB_ICONS[route.name]) return null; // pagini fără tab (Caută)
            if (desktop && route.name === 'harta') return null; // pe desktop harta e mereu în dreapta
            const focused = activeKey === route.key;
            const title = descriptors[route.key].options.title ?? route.name;
            const onPress = () => {
              if (route.key === routeKey || pendingRef.current === route.key) return;
              const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (e.defaultPrevented) return;
              pendingRef.current = route.key;
              setPending(route.key);
              // întâi se desenează tabul aprins, abia apoi schimbăm ecranul (randarea lui e grea)
              requestAnimationFrame(() => setTimeout(() => navigateToTab(route.key), 0));
            };
            return (
              <Tab
                key={route.key}
                title={title}
                icon={TAB_ICONS[route.name] ?? 'ellipse'}
                focused={focused}
                onPress={onPress}
                onX={(px) => setSpots((s) => (s[route.key] === px ? s : { ...s, [route.key]: px }))}
              />
            );
          })}
          <ChatTabButton />
        </View>
      </Glass>
    </Animated.View>
  );
}

function Tab({ title, icon, focused, onPress, onX }: { title: string; icon: IconName; focused: boolean; onPress: () => void; onX: (x: number) => void }) {
  return (
    <Pressable
      onPressIn={onPress}
      {...NO_DELAY}
      onPress={onPress} // tastatura (Enter) nu trece prin onPressIn; a doua chemare nu mai face nimic
      accessibilityRole="tab"
      accessibilityLabel={title}
      accessibilityState={{ selected: focused }}
      aria-selected={focused}
      onLayout={(e) => onX(Math.round(e.nativeEvent.layout.x + (e.nativeEvent.layout.width - PILL_W) / 2))}
      style={({ pressed }) => [styles.tab, pressed && { transform: [{ scale: 0.96 }] }]}>
      {/* tabul activ: pastila (desenată o dată în bară, alunecă) în spate, iconița și eticheta verzi */}
      <View style={styles.cell}>
        <Ionicons name={icon} size={21} color={focused ? v4.accent : v4.text} />
        <Text style={[styles.label, focused && { color: v4.accent }]} numberOfLines={1}>{title}</Text>
      </View>
    </Pressable>
  );
}

const PILL_W = 76;
const WEB = Platform.OS === 'web';
const SLIDE = cssSpring(0.26, 0.86);
const PILL_WEB = { transitionProperty: 'transform', transitionDuration: `${SLIDE.ms}ms`, transitionTimingFunction: SLIDE.easing } as object;
// react-native-web așteaptă implicit 50 ms până „apasă” (delayPressIn, lipsește din tipurile RN)
const NO_DELAY = { delayPressIn: 0 } as object;

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 12, right: 12, maxWidth: 520, marginHorizontal: 'auto' },
  // v6 (INTERFATA.md §4): doar iconițe, butonul de chat e ultimul, în capătul din dreapta
  capsule: { height: TAB_BAR_HEIGHT, borderRadius: 999, paddingLeft: 6, paddingRight: 6, borderColor: 'rgba(255,255,255,0.14)' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cell: { width: PILL_W, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pill: { position: 'absolute', left: 0, top: '50%', marginTop: -26, width: PILL_W, height: 52, borderRadius: 999 },
  pillOn: { backgroundColor: 'rgba(255,255,255,0.12)' },
  label: { fontFamily: v4fonts.bold, fontSize: 11, color: v4.text },
});
