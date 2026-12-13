import Ionicons from '@expo/vector-icons/Ionicons';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/components/v4/Glass';
import { useRoute } from '@/lib/route';
import { useExit } from '@/lib/motion';
import { v4, v4fonts } from '@/theme';

/** Banda de traseu v4 (app.html #routeBar): „Mergi spre” + locul, minutele de mers în lila, X = clearRoute. */
export function RouteBanner() {
  const { active: now, endRoute } = useRoute();
  // intră de sus cu arc și, la X, se ridică înapoi (nu dispare dintr-odată)
  const { shown: active, p } = useExit(now);

  if (!active) return null;
  const minutes = Math.max(1, Math.round(active.walk_min));
  return (
    <Animated.View
      pointerEvents={now ? 'auto' : 'none'}
      style={[styles.wrap, { opacity: p.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [-90, 0] }) }, { scale: p.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}
      accessibilityLiveRegion="polite">
      <Glass style={styles.band}>
        <View style={styles.textBox}>
          <Text style={styles.small}>MERGI SPRE</Text>
          <Text style={styles.name} numberOfLines={1}>
            {active.name}
          </Text>
        </View>
        <View style={styles.minBox} accessible accessibilityLabel={`${minutes} minute de mers`}>
          <Text style={styles.min}>{minutes}</Text>
          <Text style={styles.minUnit}>min</Text>
        </View>
        <Pressable onPress={endRoute} accessibilityRole="button" accessibilityLabel="Oprește traseul" hitSlop={8} style={styles.close}>
          <Ionicons name="close" size={22} color={v4.text} />
        </Pressable>
      </Glass>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // top 8 + înălțime 72 = 80 < 84, unde începe zoom-ul hărții în aplicație
  wrap: { position: 'absolute', top: 8, left: 12, right: 12 },
  band: { height: 72, borderRadius: 30, paddingLeft: 20, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  textBox: { flex: 1, minWidth: 0 },
  small: { fontFamily: v4fonts.bold, fontSize: 12, letterSpacing: 0.5, color: v4.text2 },
  name: { fontFamily: v4fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.4, color: v4.text },
  minBox: { flexDirection: 'row', alignItems: 'flex-end' },
  min: { fontFamily: v4fonts.display, fontSize: 44, lineHeight: 46, letterSpacing: -1.1, color: v4.accent, paddingRight: 3 },
  minUnit: { fontFamily: v4fonts.bold, fontSize: 12, color: v4.accent, marginBottom: 7 },
  close: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: v4.glassEdge,
  },
});
