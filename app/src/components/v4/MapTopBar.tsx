import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/components/v4/Glass';
import { useChatSheet } from '@/lib/chatSheet';
import { formatTime, useClock } from '@/lib/clock';
import { v4, v4fonts } from '@/theme';

/** Antetul hărții (app.html #mapNav): simbol, butonul rotund Prieteni, pastila lila cu ceasul festivalului. */
export function MapTopBar({ onFriends, hideClock = false }: { onFriends?: () => void; /** desktop: ceasul e deja în coloana din stânga */ hideClock?: boolean }) {
  const clock = useClock();
  const chat = useChatSheet();

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      {hideClock ? <View /> : <Pressable
        onPress={() => chat.open()}
        accessibilityRole="button"
        accessibilityLabel={`Ora festivalului ${formatTime(clock.simTime)}${clock.live ? '' : ', nu e live'}. Deschide chatul.`}
        style={styles.clockRow}>
        <Text style={styles.clock}>{formatTime(clock.simTime)}</Text>
      </Pressable>}
      <View style={styles.right}>
        {onFriends ? (
          <Pressable onPress={onFriends} accessibilityRole="button" accessibilityLabel="Prieteni">
            <Glass style={styles.round}>
              <Ionicons name="people" size={20} color={v4.text} />
            </Glass>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const shadow = { shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 6 };

const styles = StyleSheet.create({
  // top 8: harta își coboară zoom-ul la 84px când e în aplicație (map/src/style.css)
  wrap: { position: 'absolute', top: 8, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  clockRow: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  clock: { fontFamily: v4fonts.display, fontSize: 30, letterSpacing: -0.8, color: v4.text, fontVariant: ['tabular-nums'], textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 12 },
});
