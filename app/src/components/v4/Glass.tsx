import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { v4 } from '@/theme';

/** Platoul din Control Center: blur 60, fundal glass, margine de un fir abia vizibilă. */
export function Glass({ children, style, edge }: { children?: ReactNode; style?: StyleProp<ViewStyle>; edge?: string }) {
  const flat = StyleSheet.flatten(style) ?? {};
  return (
    <View style={[styles.box, { borderRadius: flat.borderRadius ?? 0, borderColor: edge ?? v4.glassEdge }, style]}>
      {/* zIndex -1 în contextul cutiei: blur-ul stă sub conținut (altfel acoperă câmpurile de text pe web). */}
      <BlurView intensity={60} tint="dark" style={[StyleSheet.absoluteFill, { borderRadius: flat.borderRadius ?? 0, zIndex: -1 }]} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', backgroundColor: v4.glass, borderWidth: 1, zIndex: 0 },
});
