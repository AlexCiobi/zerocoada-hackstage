import { useSyncExternalStore } from 'react';

/** Ce ocupă aplicația jos pe Hartă: panoul „Cel mai rapid” (când e vizibil) și înălțimea lui de la marginea de jos. */
type MapLayout = { panelVisible: boolean; /** fișa locului e deschisă pe hartă: ea stă peste capsulă */ sheetOpen: boolean; panelBottomSpace: number; /** bară proprie a ecranului peste capsulă (ex. coșul) */ screenBarSpace: number };

let state: MapLayout = { panelVisible: true, sheetOpen: false, panelBottomSpace: 0, screenBarSpace: 0 };
const listeners = new Set<() => void>();

export function setMapLayout(next: Partial<MapLayout>) {
  const merged = { ...state, ...next };
  if (merged.panelVisible === state.panelVisible && merged.sheetOpen === state.sheetOpen && merged.panelBottomSpace === state.panelBottomSpace && merged.screenBarSpace === state.screenBarSpace) return;
  state = merged;
  listeners.forEach((l) => l());
}

export function useMapLayout(): MapLayout {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
}
