import type { FromMapMessage, LngLat, ToMapMessage } from '../../../shared/types';

// Puntea cu harta lui Andrei (contract §6). Un singur loc pentru ce trimitem și ce primim.

export const MAP_URL = (process.env.EXPO_PUBLIC_MAP_URL ?? '').replace(/\/$/, '');
/** Linkul hărții (contract §6). Inset-urile se citesc doar la încărcare: dacă se schimbă, harta se reîncarcă. */
export const mapSrc = (insetTop: number, insetBottom: number) =>
  `${MAP_URL}/?mode=user&inset_top=${Math.round(insetTop)}&inset_bottom=${Math.round(insetBottom)}`;

export const MAP_ORIGIN = (() => {
  try {
    return new URL(MAP_URL).origin;
  } catch {
    return '';
  }
})();

// Omit distributiv: păstrează legătura type ↔ payload pentru fiecare mesaj.
type Outgoing = ToMapMessage extends infer M ? (M extends unknown ? Omit<M, 'source'> : never) : never;
type Sender = (msg: ToMapMessage) => void;
// shortcut: placeOpened/placeClosed sunt în CONTRACT.md §6, dar încă nu în shared/types.ts (le adaugă Alexandru).
type PlaceSheetMessage =
  | { source: 'zerocoada'; type: 'placeOpened'; payload: { place_id: string } }
  | { source: 'zerocoada'; type: 'placeClosed'; payload?: undefined };
export type MapIncoming = FromMapMessage | PlaceSheetMessage;
type Listener = (msg: MapIncoming) => void;

let sender: Sender | null = null;
let ready = false;
let lastPosition: LngLat | null = null;
let queue: Outgoing[] = [];
const listeners = new Set<Listener>();

/** Trimite spre hartă. Până la `ready` mesajele așteaptă la coadă (ex. „Pornește” cât se încarcă harta). */
export function sendToMap<T extends Outgoing['type']>(
  type: T,
  ...payload: Extract<Outgoing, { type: T }>['payload'] extends undefined ? [] : [Extract<Outgoing, { type: T }>['payload']]
): void {
  const msg = { type, payload: payload[0] } as Outgoing;
  if (ready && sender) deliver(msg);
  else {
    // Doar ultimul traseu contează: showRoute/clearRoute vechi se înlocuiesc.
    if (type === 'showRoute' || type === 'clearRoute') queue = queue.filter((m) => m.type !== 'showRoute' && m.type !== 'clearRoute');
    queue.push(msg);
  }
}

function deliver(msg: Outgoing) {
  if (__DEV__) console.log('[hartă →]', msg.type, msg.payload ?? '');
  sender?.({ source: 'zerocoada', ...msg } as ToMapMessage);
}

/** MapView îl cheamă când se montează (cu funcția lui de trimitere) și cu null la demontare. */
export function attachMap(fn: Sender | null) {
  sender = fn;
  ready = false; // un iframe/WebView nou trebuie să trimită din nou `ready`
}

/** MapView îi dă tot ce vine de la hartă. Mesajele străine sunt ignorate. */
export function receiveFromMap(raw: unknown) {
  let data = raw;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      return;
    }
  }
  const msg = data as MapIncoming | null;
  if (!msg || msg.source !== 'zerocoada' || typeof msg.type !== 'string') return;
  if (__DEV__) console.log('[hartă ←]', msg.type, msg.payload ?? '');

  if (msg.type === 'ready') {
    ready = true;
    if (lastPosition) deliver({ type: 'setPosition', payload: lastPosition });
    const pending = queue;
    queue = [];
    pending.forEach(deliver);
  } else if (msg.type === 'positionChanged') {
    lastPosition = msg.payload;
  }
  listeners.forEach((l) => l(msg));
}

export function onMapMessage(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export const getLastPosition = (): LngLat | null => lastPosition;
