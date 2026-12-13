// Valorile fixe din docs/DESIGN.md. Nu le schimba aici, schimbă-le în DESIGN.md întâi.
// Valorile din docs/design/INTERFATA.md (v4). `colors`/`fonts` sunt aliasuri vechi, ca ecranele rămase să nu iasă din temă.
export const colors = {
  bg: '#050605',
  // ca în foile iOS: foaia #1A1C1A, rândurile un ton mai sus, fără margini
  surface: '#262826',
  surface2: '#2E302E',
  line: 'rgba(255,255,255,0.08)',
  text: '#F6F7F4',
  muted: 'rgba(246,247,244,0.66)',
  accent: '#00E05A',
  /** text pe o suprafață „aprinsă” (LIT): verde, nu negru pe verde */
  accentText: '#00E05A',
  hot: '#FF3B30',
  ok: '#00E05A',
  mid: '#F2D16B',
  bad: '#FF7A6E',
  me: '#3DA9FF',
} as const;

export const fonts = {
  title: 'Inter_700Bold',
  body: 'Inter_400Regular',
  bodyBold: 'Inter_600SemiBold',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { card: 28, pill: 999, field: 16 } as const;

// ---------- v4 (docs/design/INTERFATA.md): deocamdată doar Caută și rezultatele ----------
export const v4 = {
  ink: '#050605',
  accent: '#00E05A',
  /** text pe o suprafață „aprinsă” (LIT): verde, nu negru pe verde */
  onAccent: '#00E05A',
  text: '#F6F7F4',
  text2: 'rgba(246,247,244,0.66)',
  text3: 'rgba(246,247,244,0.55)',
  // platourile din Control Center: alb translucid peste blur, margine abia vizibilă
  glass: 'rgba(38,40,38,0.5)',
  glassEdge: 'rgba(255,255,255,0.08)',
  /** umplerea unui buton rotund oprit (ca în Control Center) */
  fill: 'rgba(255,255,255,0.14)',
  soft: '#FFFFFF',
  softBg: 'rgba(255,255,255,0.06)',
  softEdge: 'rgba(255,255,255,0.16)',
  /** marginea cardului ales / primul rezultat: alb mai aprins, nu verde */
  edgeStrong: 'rgba(255,255,255,0.34)',
  ok: '#00E05A',
  mid: '#F2D16B',
  bad: '#FF7A6E',
  me: '#3DA9FF',
} as const;

// Litere ca în iOS (SF Pro): Inter, cea mai apropiată literă liberă. Titluri 700, etichete și butoane 600 (semibold, ca la Apple).
export const v4fonts = {
  display: 'Inter_700Bold',
  body: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  bold: 'Inter_600SemiBold',
} as const;

/** Pragurile cozii (ok sub 5, mid 5-12, bad peste 12) în culorile v4. */
export const v4queue = { ok: v4.ok, mid: v4.mid, bad: v4.bad } as const;
