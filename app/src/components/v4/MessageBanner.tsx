import Ionicons from '@expo/vector-icons/Ionicons';
import { usePathname } from 'expo-router';
import type { ComponentProps } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '@/components/v4/Glass';
import { useTabBarSpace } from '@/lib/layout';
import { useMessages } from '@/lib/messages';
import { useRoute } from '@/lib/route';
import { useExit } from '@/lib/motion';
import { v4, v4fonts } from '@/theme';

const ICON: Record<string, ComponentProps<typeof Ionicons>['name']> = { info: 'megaphone', offer: 'pricetag', warning: 'warning' };
const LABEL: Record<string, string> = { info: 'DE LA ORGANIZATORI', offer: 'OFERTĂ', warning: 'ATENȚIE' };

/** Banda cu mesajul organizatorului (contract: messages). Intră de sus, se închide cu X. */
export function MessageBanner() {
  const { current: now, dismiss } = useMessages();
  const { active } = useRoute();
  const { top } = useSafeAreaInsets();
  const path = usePathname();
  const onMap = path === '/harta';
  const tabSpace = useTabBarSpace();
  // intră cu arc, iar la X se strânge și se stinge (ține ultimul mesaj cât iese)
  const { shown: current, p } = useExit(now);

  if (!current) return null;

  // Pe Hartă: sub antet (56) sau sub banda de traseu (80); în stânga stă butonul SOS, în dreapta zoom-ul hărții.
  // În rest (Acum, Caută, Comenzi, Plecare): jos, deasupra capsulei, lăsând loc în dreapta pentru butonul de chat.
  const pos = onMap ? { top: top + (active ? 88 : 64), left: 68, right: 60 } : { bottom: tabSpace + 4, left: 12, right: 86 };
  const warning = current.kind === 'warning';

  return (
    <Animated.View
      key={current.id}
      pointerEvents={now ? 'auto' : 'none'}
      style={[styles.wrap, pos, { opacity: p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [onMap ? -24 : 24, 0] }) }, { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}
      accessibilityLiveRegion="polite">
      <Glass style={styles.band} edge={warning ? 'rgba(255,59,48,0.55)' : v4.softEdge}>
        <View style={[styles.tint, warning && { backgroundColor: 'rgba(255,59,48,0.10)' }]} pointerEvents="none" />
        <Ionicons name={ICON[current.kind] ?? 'megaphone'} size={20} color={warning ? v4.bad : v4.text} style={{ marginTop: 2 }} />
        <View style={styles.textBox} accessible accessibilityLabel={`${LABEL[current.kind] ?? 'Mesaj'}: ${current.title}. ${current.body ?? ''}`}>
          <Text style={[styles.label, warning && { color: v4.bad }]}>{LABEL[current.kind] ?? 'MESAJ'}</Text>
          <Text style={styles.title}>{current.title}</Text>
          {current.body ? (
            <Text style={styles.body} numberOfLines={3}>
              {current.body}
            </Text>
          ) : null}
        </View>
        <Pressable onPress={() => dismiss(current.id)} accessibilityRole="button" accessibilityLabel="Închide mesajul" hitSlop={10} style={styles.close}>
          <Ionicons name="close" size={18} color={v4.text} />
        </Pressable>
      </Glass>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', zIndex: 30 },
  band: { borderRadius: 24, padding: 14, paddingRight: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  tint: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: v4.softBg },
  textBox: { flex: 1, minWidth: 0 },
  label: { fontFamily: v4fonts.bold, fontSize: 11, letterSpacing: 0.5, color: v4.text2 },
  title: { fontFamily: v4fonts.bold, fontSize: 16, lineHeight: 21, color: v4.text, marginTop: 2 },
  body: { fontFamily: v4fonts.body, fontSize: 14, lineHeight: 19, color: v4.text2, marginTop: 2 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.07)' },
});
