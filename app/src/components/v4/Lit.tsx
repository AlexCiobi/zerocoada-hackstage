import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

/**
 * Verdele „aprins” (INTERFATA v7.4): nu umplem cu verde și nu strălucim mult.
 * O tastă de sticlă verde, cu volum: mai luminoasă sus, mai adâncă jos, o muchie de lumină sus,
 * umbră neagră dedesubt (stă deasupra suprafeței) și doar o urmă de halou verde. Textul și iconița sunt verzi.
 */
export const LIT = {
  backgroundColor: 'rgba(0,224,90,0.05)',
  borderWidth: 1,
  borderColor: 'rgba(0,224,90,0.28)',
  boxShadow: '0 1px 0 rgba(0,0,0,0.35), 0 4px 10px -4px rgba(0,0,0,0.5), 0 0 8px -4px rgba(0,224,90,0.08)',
} as const;

/** Volumul: primul copil al butonului, sub text și iconiță. */
/** Starea (coadă mică / medie / mare) pe un cerc: sticlă nuanțată în culoarea stării, nu umplută. Iconița ia culoarea. */
export const tint = (c: string) => ({ backgroundColor: c + '1A', borderWidth: 1, borderColor: c + '4D' });

export function LitFill({ radius = 999 }: { radius?: number }) {
  return (
    <>
      <LinearGradient pointerEvents="none" colors={['rgba(0,224,90,0.10)', 'rgba(0,224,90,0.045)', 'rgba(0,224,90,0.025)']} locations={[0, 0.55, 1]} style={[StyleSheet.absoluteFill, { borderRadius: radius }]} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: 'inset 0 1px 0 rgba(190,255,215,0.13), inset 0 -2px 3px -2px rgba(0,0,0,0.25)' }]} />
    </>
  );
}
