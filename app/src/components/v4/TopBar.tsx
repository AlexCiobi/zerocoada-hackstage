import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatTime, useClock } from '@/lib/clock';
import { Glass } from '@/components/v4/Glass';
import { COLUMN_MAX, HEADER_TOP_GAP } from '@/lib/layout';
import { v4, v4fonts } from '@/theme';

/** Ora festivalului, sus (INTERFATA.md §2). Cu onBack apare în stânga o săgeată mică de înapoi, ca în aplicațiile iOS. */
export function TopBar({ onBack }: { right?: 'clock'; onBack?: () => void }) {
  const { top } = useSafeAreaInsets();
  const clock = useClock();
  const barTop = Math.max(top, 14) + HEADER_TOP_GAP;
  return (
    <>
    {/* Când derulezi, titlul trece pe sub butoane și se stinge în fundal (nu se suprapune peste ele). */}
    <LinearGradient pointerEvents="none" colors={[v4.ink, 'rgba(5,6,5,0.82)', 'rgba(5,6,5,0)']} locations={[0, 0.55, 1]} style={[styles.fade, { height: barTop + 48 + 22 }]} />
    <View style={[styles.wrap, { top: barTop }]} pointerEvents="box-none">
      {onBack ? (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Înapoi" hitSlop={8} style={({ pressed }) => [{ marginRight: 10 }, pressed && { transform: [{ scale: 0.96 }] }]}>
          <Glass style={styles.back}><Ionicons name="chevron-back" size={22} color={v4.text} /></Glass>
        </Pressable>
      ) : null}
      <View style={[styles.clockRow, onBack && { marginRight: 'auto' }]} accessible accessibilityLabel={`Ora festivalului ${formatTime(clock.simTime)}`}>
        <Text style={styles.clock}>{formatTime(clock.simTime)}</Text>
      </View>
    </View>
    </>
  );
}


const styles = StyleSheet.create({
  fade: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 9 },
  wrap: { position: 'absolute', left: 12, right: 12, maxWidth: COLUMN_MAX, marginHorizontal: 'auto', zIndex: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clockRow: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  clock: { fontFamily: v4fonts.display, fontSize: 30, letterSpacing: -0.8, color: v4.text, fontVariant: ['tabular-nums'], textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 12 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
