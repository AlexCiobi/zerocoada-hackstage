import { View } from 'react-native';

/** Simbolul (#mark din app.html): o coadă de puncte care se micșorează și o săgeată. Desenat din View-uri, fără SVG. */
export function Mark({ size = 24, color }: { size?: number; color: string }) {
  const u = size / 24;
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no">
      <View style={{ position: 'absolute', left: 1.9 * u, top: 10.4 * u, width: 3.2 * u, height: 3.2 * u, borderRadius: 2 * u, backgroundColor: color, opacity: 0.45 }} />
      <View style={{ position: 'absolute', left: 6.3 * u, top: 9.8 * u, width: 4.4 * u, height: 4.4 * u, borderRadius: 3 * u, backgroundColor: color, opacity: 0.7 }} />
      <View
        style={{
          position: 'absolute',
          left: 9.4 * u,
          top: 7.4 * u,
          width: 9.2 * u,
          height: 9.2 * u,
          borderTopWidth: 3 * u,
          borderRightWidth: 3 * u,
          borderColor: color,
          borderTopRightRadius: 1.5 * u,
          transform: [{ rotate: '45deg' }],
        }}
      />
    </View>
  );
}
