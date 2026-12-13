import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Capsula de taburi (INTERFATA.md §4): 66 înălțime, 22 de jos.
export const TAB_BAR_HEIGHT = 64;
export const TAB_BAR_BOTTOM = 16;

/** Cât spațiu lasă ecranele jos ca să nu intre conținutul sub capsula care plutește. */
export function useTabBarSpace(): number {
  const { bottom } = useSafeAreaInsets();
  return TAB_BAR_HEIGHT + TAB_BAR_BOTTOM + Math.max(bottom - 8, 0) + 8;
}

// Butoanele care plutesc sus (TopBar, MapTopBar): 8 sub zona sigură, 48 înălțime.
export const HEADER_TOP_GAP = 8;
export const HEADER_HEIGHT = 48;
/** Lățimea coloanei aplicației pe ecrane late (antet, capsulă). */
export const COLUMN_MAX = 520;

/** Unde se termină antetul plutitor. Titlurile încep la +28, butoanele mici (ex. „Altceva”) la +16. */
export function useHeaderBottom(): number {
  const { top } = useSafeAreaInsets();
  return Math.max(top, 14) + HEADER_TOP_GAP + HEADER_HEIGHT;
}
