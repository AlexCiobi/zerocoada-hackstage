import { StyleSheet, Text, View } from 'react-native';

import { Glass } from '@/components/v4/Glass';
import { useRoute } from '@/lib/route';
import { v4, v4fonts } from '@/theme';

/** Pastilă scurtă sus pe hartă (jos e fișa locului): „În curând”, „Locul e închis acum”. */
export function MapNotice() {
  const { notice, active } = useRoute();
  if (!notice) return null;
  return (
    <View style={[styles.wrap, { top: active ? 88 : 64 }]} pointerEvents="none" accessibilityLiveRegion="polite">
      <Glass style={styles.pill}>
        <Text style={styles.text}>{notice}</Text>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignSelf: 'center' },
  pill: { borderRadius: 999, paddingHorizontal: 20, paddingVertical: 12 },
  text: { fontFamily: v4fonts.bold, fontSize: 14, color: v4.text },
});
