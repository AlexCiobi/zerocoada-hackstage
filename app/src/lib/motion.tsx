import { useEffect, useReducer, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Modal, Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';

// Arcurile din SwiftUI (response = cât durează, dampingFraction = cât sare), traduse pentru Animated.spring.
const spring = (response: number, dampingFraction: number) => ({
  stiffness: ((2 * Math.PI) / response) ** 2,
  damping: (4 * Math.PI * dampingFraction) / response,
  mass: 1,
});
export const springs = {
  /** foi și fișe care se deschid: un arc mic la capăt */
  open: spring(0.5, 0.8),
  /** închiderile nu sar niciodată */
  close: spring(0.36, 1),
  /** elemente care apar (benzi, carduri): sar vizibil */
  pop: spring(0.45, 0.65),
  /** apăsarea: scurtă, fără arc */
  press: spring(0.16, 1),
  /** eliberarea: revine cu arc */
  release: spring(0.42, 0.55),
  /** pastila taburilor: ajunge repede sub tabul apăsat (lentă, părea că sunt două taburi alese) */
  slide: spring(0.26, 0.86),
} as const;
export type Spring = keyof typeof springs;

// Arc pentru CSS (web): același arc ca release, eșantionat în linear().
export const CSS_SPRING = 'linear(0, 0.0263, 0.0955, 0.1943, 0.3107, 0.4348, 0.5586, 0.676, 0.7824, 0.8751, 0.9525, 1.0144, 1.0612, 1.0941, 1.1146, 1.1246, 1.126, 1.1207, 1.1105, 1.0972, 1.082, 1.0663, 1.0508, 1.0364, 1.0235, 1.0124, 1.0032, 0.996, 0.9907, 0.9871, 0.985, 0.9841, 0.9842, 0.9851, 0.9866, 0.9883, 0.9903, 0.9923, 0.9942, 0.996, 0.9975, 0.9988, 0.9999, 1.0007, 1.0013, 1.0017, 1.0019, 1.002, 1)';
export const CSS_SPRING_MS = 770;

let reduce = false;
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { reduce = v; }).catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => { reduce = v; });

/** Animated.spring cu arcul ales; cu „Reducere mișcare” devine o trecere scurtă, fără arc. */
export function animate(v: Animated.Value, toValue: number, preset: Spring = 'open', delay = 0, native = true) {
  if (reduce) return Animated.timing(v, { toValue, duration: 160, delay, useNativeDriver: native });
  return Animated.spring(v, { toValue, delay, useNativeDriver: native, ...springs[preset] });
}

// ---------- morph: ca deschiderea / închiderea unei aplicații în iOS ----------
// Butonul e „iconița”: foaia crește din el (scalată uniform, tăiată în forma lui, colțurile scad), iconița se topește în ea.
// La închidere: foaia se strânge înapoi în buton, iconița reapare peste ea, o sărire mică la capăt.
type Rect = { x: number; y: number; w: number; h: number };
type Source = Rect & { r: number; el: HTMLElement };
let last: { t: number; el: HTMLElement | null } | null = null;
/** Pe nativ nu avem forma butonului: foaia doar apare. Păstrat ca API pentru apelanți. */
export const rememberPress = (_e: GestureResponderEvent) => {};
const WEB = Platform.OS === 'web' && typeof document !== 'undefined';
if (WEB) {
  document.addEventListener('pointerdown', (e) => {
    last = { t: Date.now(), el: (e.target as Element | null)?.closest?.('[role="button"],[role="tab"],[role="link"],button,a') as HTMLElement | null };
  }, true);
}
// Pressable-ul e adesea doar o cutie; forma care se vede (fundal / colțuri) e la unul din primii copii.
function visualOf(el: HTMLElement): HTMLElement {
  let cur: HTMLElement | null = el;
  for (let i = 0; cur && i < 4; i++) {
    const cs = getComputedStyle(cur);
    if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(cs.borderTopLeftRadius) > 0) return cur;
    cur = cur.firstElementChild as HTMLElement | null;
  }
  return el;
}
function sourceOf(el: HTMLElement): Source | null {
  const v = visualOf(el);
  const r = v.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  return { x: r.left, y: r.top, w: r.width, h: r.height, r: Math.min(parseFloat(getComputedStyle(v).borderTopLeftRadius) || 12, r.height / 2, r.width / 2), el: v };
}
function takeSource(): Source | null {
  const l = last;
  last = null;
  return l?.el?.isConnected && Date.now() - l.t < 1500 ? sourceOf(l.el) : null; // deschis din cod: fără morph
}

const OPEN = springCurve(0.52, 0.82); // aplicația se deschide din iconiță: o sărire abia simțită
const CLOSE = springCurve(0.46, 0.78); // se strânge în iconiță și sare puțin acolo, ca pe ecranul principal

/** Arcul ca funcție (nu ca easing): fiecare cadru al morph-ului îl calculăm noi, exact. */
function springCurve(response: number, dampingFraction: number) {
  const w = (2 * Math.PI) / response;
  const wd = w * Math.sqrt(1 - dampingFraction ** 2);
  const f = (t: number) => 1 - Math.exp(-dampingFraction * w * t) * (Math.cos(wd * t) + ((dampingFraction * w) / wd) * Math.sin(wd * t));
  let T = 0.1;
  while (T < 3 && [0, 0.05, 0.1, 0.2].some((d) => Math.abs(1 - f(T + d)) > 0.0015)) T += 0.01;
  return { f, ms: Math.round(T * 1000), T };
}
/** Același arc ca CSS: linear(...) + durata, pentru tranziții pe care le rulează browserul (nu blochează JS-ul). */
export function cssSpring(response: number, dampingFraction: number) {
  const c = springCurve(response, dampingFraction);
  const pts = Array.from({ length: 41 }, (_, i) => +c.f((c.T * i) / 40).toFixed(4));
  pts[40] = 1;
  return { easing: `linear(${pts.join(', ')})`, ms: c.ms };
}
const lerp = (a: number, b: number, e: number) => a + (b - a) * e;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Cadrele morph-ului, ca la o aplicație care se deschide din iconița ei în iOS. e = 0 butonul, 1 foaia.
 * Pe ecran, centrul merge pe un arc, mărimea și colțurile trec liniar de la buton la foaie; conținutul foii e scalat uniform
 * cât să acopere dreptunghiul (centrat), restul e tăiat. Iconița (copia butonului) stă centrată în dreptunghi,
 * scalată uniform (fără deformare), și se topește în primul cincime al drumului.
 */
function morphFrames(S: Source, D: Rect, corners: number[], curve: ReturnType<typeof springCurve>, closing: boolean) {
  const N = 72;
  const sheet: Keyframe[] = [], icon: Keyframe[] = [], shade: Keyframe[] = [];
  const sx = S.x + S.w / 2, sy = S.y + S.h / 2, dx = D.x + D.w / 2, dy = D.y + D.h / 2;
  // Drumul: o singură curbă lină, fără întoarceri. Centrul pleacă din buton spre mijlocul ecranului (pe orizontală mai repede),
  // pe verticală uniform: Bézier pătratic cu punctul de control la (dx, mijlocul pe verticală), deci arcul se curbează spre interior.
  // Poziția merge pe un arc fără sărire (amortizat critic), ca să nu treacă de loc și să se întoarcă; doar mărimea păstrează săritura mică.
  // Așa marginile foii nu ies din ecran (pe verticală e o medie între buton și foaie, pe orizontală se îndepărtează de marginea butonului).
  const w = (2 * Math.PI) / (closing ? 0.46 : 0.52), crit = (t: number) => 1 - Math.exp(-w * t) * (1 + w * t);
  const vw = window.innerWidth, vh = window.innerHeight;
  const mx = Math.max(0, Math.min(8, D.x, vw - D.x - D.w)), my = Math.max(0, Math.min(8, D.y, vh - D.y - D.h));
  const geo = Array.from({ length: N + 1 }, (_, i) => {
    const t = (curve.T * i) / N, s = curve.f(t), q = i === N ? 1 : Math.min(1, crit(t) / crit(curve.T));
    const e = i === N ? (closing ? 0 : 1) : closing ? 1 - s : s;
    const pe = closing ? 1 - q : q, u = 1 - pe, cyMid = (sy + dy) / 2;
    const cx = u * u * sx + 2 * u * pe * dx + pe * pe * dx, cy = u * u * sy + 2 * u * pe * cyMid + pe * pe * dy;
    // săritura de la capăt poate folosi doar marginea foii, nu iese din ecran
    // mărimea (nu drumul) e limitată cât să nu iasă din ecran în jurul centrului; drumul rămâne aceeași curbă
    const V = { w: Math.min(D.w + 2 * mx, 2 * cx, 2 * (vw - cx), Math.max(1, lerp(S.w, D.w, e))), h: Math.min(D.h + 2 * my, 2 * cy, 2 * (vh - cy), Math.max(1, lerp(S.h, D.h, e))) };
    return { e, cx, cy, V };
  });
  for (let i = 0; i <= N; i++) {
    const { e, V, cx, cy } = geo[i];
    const k = Math.max(V.w / D.w, V.h / D.h);
    const ix = (D.w - V.w / k) / 2, iy = (D.h - V.h / k) / 2;
    const rad = corners.map((c) => `${(lerp(S.r, c, Math.min(1, Math.max(0, e))) / k).toFixed(2)}px`).join(' ');
    // butoanele noastre nu sunt iconițe pline (contur + text): crescute mult arătau ca un inel uriaș peste foaie
    const g = Math.min(V.w / S.w, V.h / S.h, 1.3);
    const ghost = 1 - smooth(0.03, 0.18, e); // scurt: iconița nu apucă să crească mult (SOS, prieteni)
    const offset = i / N;
    sheet.push({ offset, transform: `translate(${(cx - (k * D.w) / 2 - D.x).toFixed(2)}px, ${(cy - (k * D.h) / 2 - D.y).toFixed(2)}px) scale(${k.toFixed(4)})`, clipPath: `inset(${iy.toFixed(2)}px ${ix.toFixed(2)}px round ${rad})`, opacity: closing ? smooth(0.0, 0.12, e) : 1 });
    shade.push({ offset, opacity: Math.min(1, Math.max(0, e)) }); // fundalul se întunecă exact cât a crescut foaia
    icon.push({ offset, transform: `translate(${(cx - (g * S.w) / 2 - S.x).toFixed(2)}px, ${(cy - (g * S.h) / 2 - S.y).toFixed(2)}px) scale(${g.toFixed(4)})`, opacity: closing ? Math.max(ghost, e < 0.05 ? 1 : 0) : ghost });
  }
  if (!closing) { sheet[N] = { offset: 1, transform: 'none', clipPath: `inset(0px 0px round ${corners.map((c) => c + 'px').join(' ')})`, opacity: 1 }; icon[N].opacity = 0; }
  return { sheet, icon, shade, ms: curve.ms };
}
// „Iconița”: o copie a butonului peste foaie, care se topește în aplicație (deschidere) sau reapare (închidere).
function iconGhost(s: Source) {
  const g = s.el.cloneNode(true) as HTMLElement;
  Object.assign(g.style, { position: 'fixed', left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px`, margin: '0', zIndex: '2147483647', pointerEvents: 'none', transformOrigin: '0 0', boxSizing: 'border-box', visibility: 'visible', opacity: '0' });
  g.setAttribute('aria-hidden', 'true');
  document.body.appendChild(g);
  return g;
}
/**
 * Blur-ul sticlei (backdrop-filter) e pe un copil al foii. Cât timp foaia are clip-path / transform / opacity animate,
 * browserul îi dă copilului doar „fundalul” din interiorul foii: sticla apare transparentă și blur-ul sare la final.
 * Pe durata morph-ului mutăm blur-ul pe foaia însăși (ea vede pagina de dedesubt), apoi îl dăm înapoi.
 */
function liftBlur(el: HTMLElement) {
  const kids = Array.from(el.querySelectorAll<HTMLElement>('*')).slice(0, 600).filter((n) => { const f = getComputedStyle(n).backdropFilter; return !!f && f !== 'none'; });
  if (!kids.length) return () => {};
  const f = getComputedStyle(kids[0]).backdropFilter;
  const saved = kids.map((k) => k.style.backdropFilter);
  kids.forEach((k) => { k.style.backdropFilter = 'none'; k.style.setProperty('-webkit-backdrop-filter', 'none'); });
  el.style.backdropFilter = f;
  el.style.setProperty('-webkit-backdrop-filter', f);
  return () => {
    kids.forEach((k, i) => { k.style.backdropFilter = saved[i]; k.style.removeProperty('-webkit-backdrop-filter'); });
    el.style.backdropFilter = '';
    el.style.removeProperty('-webkit-backdrop-filter');
  };
}
const cornersOf = (el: HTMLElement) => radiusOf(el).split(' ').map((v) => parseFloat(v) || 0);

function radiusOf(el: HTMLElement) {
  const face = parseFloat(getComputedStyle(el).borderTopLeftRadius) > 0 ? el : ((el.firstElementChild as HTMLElement | null) ?? el);
  const fs = getComputedStyle(face);
  return `${fs.borderTopLeftRadius} ${fs.borderTopRightRadius} ${fs.borderBottomRightRadius} ${fs.borderBottomLeftRadius}`;
}

/**
 * kind 'zoom' / 'sheet': foaia stă unde e (jos / pe tot ecranul), forma ei crește din butonul apăsat.
 * kind 'popover': foaia se pune lângă butonul apăsat (meniu), `anchor` = poziția ei.
 * Fără apăsare, pe nativ sau cu „Reducere mișcare”: foaia urcă de jos (sheet) sau apare.
 */
export function useZoom(visible: boolean, opts: { kind?: 'zoom' | 'sheet' | 'popover' } = {}) {
  const { kind = 'zoom' } = opts;
  const p = useRef(new Animated.Value(0)).current; // fundalul întunecat și varianta fără morph
  const zoomRef = useRef<ComponentRef<typeof View>>(null);
  const shadeRef = useRef<ComponentRef<typeof View>>(null); // fundalul întunecat: urmează morph-ul cadru cu cadru
  const [mounted, setMounted] = useState(visible);
  const [morph, setMorph] = useState<'none' | 'hidden' | 'on'>('none');
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number } | null>(null);
  const [h, setH] = useState(900);
  const src = useRef<Source | null>(null);
  const running = useRef<Animation[]>([]);
  const first = useRef(true);
  const want = useRef(visible); // ce s-a cerut ultima dată: o animație anulată nu trebuie să lase modalul montat (strat invizibil peste aplicație)
  const unlift = useRef<() => void>(() => {});
  const stop = () => { running.current.forEach((a) => a.cancel()); running.current = []; unlift.current(); unlift.current = () => {}; };

  useEffect(() => {
    want.current = visible;
    if (first.current) { first.current = false; if (!visible) return; }
    p.stopAnimation();
    const node = () => zoomRef.current as unknown as HTMLElement | null;
    if (visible) {
      setMounted(true);
      const s = WEB && !reduce ? takeSource() : null;
      src.current = s;
      let placed: { top: number; left: number; width: number } | null = null;
      if (kind === 'popover') {
        const W = Dimensions.get('window').width;
        const width = Math.min(W - 16, 414);
        const ref = s ?? { x: W - 60, y: 100, w: 44, h: 44 };
        // meniul se lipește de butonul apăsat: de marginea lui din stânga sau din dreapta, după partea ecranului
        const left = ref.x + ref.w / 2 < W / 2 ? ref.x - 4 : ref.x + ref.w + 4 - width;
        placed = { top: Math.max(8, ref.y - 4), left: Math.min(Math.max(8, left), W - width - 8), width };
        setAnchor(placed);
      }
      if (s) setMorph('hidden');
      Animated.timing(p, { toValue: 1, duration: 260, useNativeDriver: false }).start();
      // două cadre: foaia e montată și pusă la locul ei (și lângă buton, la popover) înainte s-o măsurăm
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const el = node();
        if (!s || !el) {
          setMorph('none');
          if (el && WEB) { setH(el.getBoundingClientRect().height); unlift.current(); unlift.current = liftBlur(el); }
          animate(p, 1, 'open', 0, false).start(() => { unlift.current(); unlift.current = () => {}; });
          return;
        }
        stop();
        el.style.visibility = '';
        // meniul la locul lui înainte de măsurare: dacă React n-a apucat să-l mute (prima deschidere, aplicația ocupată),
        // tot morph-ul se calcula de la locul provizoriu și sărea ~90 px în sus la jumătate (ieșea din ecran)
        const box = el.parentElement;
        if (placed && box) Object.assign(box.style, { top: placed.top + 'px', left: placed.left + 'px', width: placed.width + 'px', right: 'auto' });
        // măsurăm foaia fără scale(0.94) de la varianta fără morph, dacă React n-a apucat s-o scoată (altfel D iese mai mic și mutat ~12 px)
        const was = el.style.transform;
        el.style.transform = 'none';
        const r = el.getBoundingClientRect();
        el.style.transform = was;
        const D = { x: r.left, y: r.top, w: r.width, h: r.height };
        const g = iconGhost(s);
        s.el.style.visibility = 'hidden'; // ca la iOS: locul iconiței rămâne gol cât e aplicația deschisă
        el.style.transformOrigin = '0 0';
        unlift.current = liftBlur(el);
        const fr = morphFrames(s, D, cornersOf(el), OPEN, false);
        const shade = shadeRef.current as unknown as HTMLElement | null;
        const o = { duration: fr.ms, easing: 'linear', fill: 'both' as const };
        running.current = [el.animate(fr.sheet, o), g.animate(fr.icon, o), ...(shade ? [shade.animate(fr.shade, o)] : [])];
        const done = running.current;
        // fără randare React cât rulează: o randare aici (foaia + chatul) oprea pagina ~120 ms și morph-ul sărea peste început.
        // Animațiile țin cadrul final (fill both) până trece React pe 'on', abia apoi le scoatem (efectul de mai jos).
        done[0].finished.then(() => { g.remove(); if (running.current === done) setMorph('on'); }, () => g.remove());
      }));
    } else {
      const s = src.current;
      const el = node();
      Animated.timing(p, { toValue: 0, duration: 240, useNativeDriver: false }).start();
      let g: HTMLElement | null = null;
      const end = () => {
        // ascundem foaia ÎNAINTE să scoatem animațiile: altfel apare un cadru întreagă (clipirea de la final)
        if (el) el.style.visibility = 'hidden';
        if (s) s.el.style.visibility = '';
        g?.remove();
        stop();
        src.current = null;
        setMorph('none');
        setMounted(false);
      };
      if (WEB && s && el && s.el.isConnected && !reduce) {
        stop();
        const r = el.getBoundingClientRect();
        const D = { x: r.left, y: r.top, w: r.width, h: r.height };
        const S = sourceOf(s.el) ?? s; // butonul s-ar fi putut muta (scroll)
        g = iconGhost({ ...S, el: s.el });
        el.style.transformOrigin = '0 0';
        unlift.current = liftBlur(el);
        const fr = morphFrames(S as Source, D, cornersOf(el), CLOSE, true);
        const shade = shadeRef.current as unknown as HTMLElement | null;
        const o = { duration: fr.ms, easing: 'linear', fill: 'forwards' as const };
        const geo = el.animate(fr.sheet, o);
        running.current = [geo, g.animate(fr.icon, o), ...(shade ? [shade.animate(fr.shade, o)] : [])];
        // anulată (de alt stop) tot închidem, dacă între timp nu s-a cerut deschiderea din nou
        geo.finished.then(end, () => { if (!want.current) end(); });
      } else {
        if (el && WEB) { unlift.current(); unlift.current = liftBlur(el); }
        animate(p, 0, 'close', 0, false).start(() => { if (!want.current) end(); });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  useEffect(() => {
    if (morph !== 'on' || !running.current.length) return;
    const id = requestAnimationFrame(() => { if (want.current) stop(); }); // nu anula închiderea, dacă s-a apăsat „Închide” chiar acum // React a scos opacity 0: scoatem animațiile fără clipire
    return () => cancelAnimationFrame(id);
  }, [morph]);
  useEffect(() => () => { stop(); if (src.current) src.current.el.style.visibility = ''; }, []);

  const fade = p.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  const zoom =
    morph === 'hidden'
      ? { opacity: 0 }
      : morph === 'on'
        ? {}
        : kind === 'sheet'
          ? { transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : h + 40, 0] }) }], opacity: reduce ? fade : 1 }
          : { opacity: fade, transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 1 : 0.94, 1] }) }] };
  return { p, zoomRef, shadeRef, mounted, fade, zoom, anchor };
}

/**
 * Modal cu foaia care se deschide din butonul apăsat (vezi useZoom). Rămâne montat cât se închide.
 * popover = meniu lângă buton, fundal abia întunecat (ca meniurile iOS); sheet / zoom = foaie, fundal întunecat.
 */
export function ZoomModal({ visible, onClose, kind = 'zoom', style, children, closeLabel = 'Închide' }: {
  visible: boolean;
  onClose: () => void;
  kind?: 'zoom' | 'sheet' | 'popover';
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  closeLabel?: string;
  /** @deprecated forma vine acum din foaie */
  bg?: string;
  /** @deprecated forma vine acum din foaie */
  radius?: number;
}) {
  const z = useZoom(visible, { kind });
  if (!visible && !z.mounted) return null;
  const pos = kind === 'popover' ? [styles.pop, z.anchor ?? { top: 100, left: 8, right: 8 }] : style;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View ref={z.shadeRef} pointerEvents={visible ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, kind === 'popover' ? styles.shadeLight : styles.shade, { opacity: z.fade }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} />
      </Animated.View>
      <View style={[pos, kind === 'popover' ? style : null]} pointerEvents={visible ? 'box-none' : 'none'} accessibilityViewIsModal>
        <Animated.View ref={z.zoomRef} style={z.zoom}>{children}</Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: { backgroundColor: 'rgba(2,3,2,0.6)' },
  shadeLight: { backgroundColor: 'rgba(2,3,2,0.28)' },
  pop: { position: 'absolute' },
});

/**
 * Morph: cutia își schimbă înălțimea cu arc când se schimbă conținutul (pas nou în SOS, rezervare → bilet, se încarcă → răspuns),
 * în loc să sară. Conținutul se măsoară la mărimea lui naturală, cutia îl decupează cât crește sau scade.
 */
export function Morph({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const h = useRef(new Animated.Value(0)).current;
  const known = useRef<number | null>(null);
  const [, force] = useReducer((n: number) => n + 1, 0);
  return (
    <Animated.View style={[style, known.current === null ? null : { height: h, overflow: 'hidden' }]}>
      <View
        onLayout={(e) => {
          const v = e.nativeEvent.layout.height;
          if (known.current === null) { known.current = v; h.setValue(v); force(); return; }
          if (Math.abs(v - known.current) < 1) return;
          known.current = v;
          if (reduce) h.setValue(v);
          else Animated.spring(h, { toValue: v, useNativeDriver: false, ...springs.open }).start();
        }}>
        {children}
      </View>
    </Animated.View>
  );
}

/** Apare: conținut nou se ridică ușor și se aprinde (arcul pop). Pune-i un key ca să se repete la fiecare stare nouă. */
export function Appear({ children, style, delay = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number }) {
  const p = useRef(new Animated.Value(0)).current;
  useEffect(() => { animate(p, 1, 'pop', delay).start(); }, [p, delay]);
  return (
    <Animated.View
      style={[style, { opacity: p.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ translateY: p.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : 10, 0] }) }, { scale: p.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 1 : 0.98, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/**
 * Ieșire lină pentru ceva care dispare din stare (banda de traseu, mesajul organizatorului):
 * ține ultima valoare montată cât se joacă ieșirea, apoi o scoate. `p` merge 1 → 0.
 */
export function useExit<T>(value: T | null | undefined) {
  const [shown, setShown] = useState(value ?? null);
  const p = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    if (value) { setShown(value); animate(p, 1, 'pop').start(); }
    else animate(p, 0, 'close').start(({ finished }) => finished && setShown(null));
  }, [value, p]);
  return { shown: value ?? shown, p };
}