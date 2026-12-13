import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import type { ComponentProps } from 'react';
import { useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { LIT, LitFill } from '@/components/v4/Lit';
import { animate } from '@/lib/motion';
import { v4, v4fonts } from '@/theme';

type Props = {
  label?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

/** Principal = verdele aprins (LitFill + halou); secundar = sticlă. Apăsat: scade la 0,96 repede, revine cu arc. */
export function PrimaryButton({ label, icon, onPress, disabled, variant = 'primary', style, accessibilityLabel }: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => animate(scale, v, v < 1 ? 'press' : 'release').start();
  const primary = variant === 'primary';
  const fg = primary ? v4.onAccent : v4.text;
  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => to(0.96)}
        onPressOut={() => to(1)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: !!disabled }}
        style={[styles.base, primary ? styles.primary : styles.secondary, !label && styles.iconOnly, disabled && styles.off]}>
        {primary && !disabled ? <LitFill /> : null}
        {!primary ? <BlurView intensity={40} tint="dark" style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} /> : null}
        {icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
        {label ? <Text style={[styles.text, { color: fg }]}>{label}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 50,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
    overflow: 'hidden',
  },
  primary: {
    ...LIT,
    overflow: 'visible',
  },
  secondary: { backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: v4.glassEdge },
  iconOnly: { paddingHorizontal: 18 },
  off: { opacity: 0.35, boxShadow: 'none' },
  text: { fontFamily: v4fonts.bold, fontSize: 16, letterSpacing: -0.16 },
});
