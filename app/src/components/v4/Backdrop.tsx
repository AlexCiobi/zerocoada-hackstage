import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';

import { v4 } from '@/theme';

/** Poza de festival (deja virată în indigo, cu granulație) + gradientul spre ink, ca textul să se citească. */
export function Backdrop({ source }: { source: ImageSourcePropType }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Image source={source} style={s.img} resizeMode="cover" />
      <LinearGradient
        colors={['rgba(5,6,5,0.15)', 'rgba(5,6,5,0.35)', 'rgba(5,6,5,0.92)', v4.ink]}
        locations={[0, 0.3, 0.58, 0.75]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

// width/height explicite: pe web absoluteFill singur lasă poza la mărimea ei (900 px).
const s = StyleSheet.create({ img: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } });
