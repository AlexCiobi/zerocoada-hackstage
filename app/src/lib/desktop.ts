import { Platform, useWindowDimensions } from 'react-native';

/** De la lățimea asta, pe web, aplicația trece pe varianta de desktop: coloana aplicației în stânga, harta mare în dreapta. */
export const DESKTOP_MIN = 1024;
/** Lățimea coloanei aplicației pe desktop. */
export const DESKTOP_COLUMN = 430;

/** true pe web, pe ecran lat (laptop, monitor). Pe telefon și în aplicația nativă e mereu false. */
/** Varianta pentru demo: EXPO_PUBLIC_PHONE_ONLY=1 la build arată doar telefonul, centrat, și pe ecran lat. */
const PHONE_ONLY = process.env.EXPO_PUBLIC_PHONE_ONLY === '1';

export function useDesktop(): boolean {
  const { width } = useWindowDimensions();
  return !PHONE_ONLY && Platform.OS === 'web' && width >= DESKTOP_MIN;
}
