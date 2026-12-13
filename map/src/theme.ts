// Toate culorile hărții, într-un singur loc. Se potrivesc cu aplicația: negru, alb și verde, fără mov.
// Stil Apple Maps dark: gri cărbune (nu negru), straturi care se despart prin luminozitate, culoarea apare doar unde înseamnă ceva.
export const THEME = {
  // fundal și teren: gri cărbune, ca uscatul din Apple Maps pe întuneric; festivalul e o „zonă” abia mai deschisă, aleile pietonale deschise
  bg: '#1C1E1C',
  ground: '#252725',        // terenul festivalului
  zone: '#2C2E2C',          // zonele cu public
  path: '#474A47',          // aleile
  water: '#0E2438',         // marea și lacurile: albastru închis, ca la Apple
  // harta orașului de dedesubt
  base: { landuse: '#202220', park: '#1B2A20', building: '#2A2C2A', buildingTop: '#313331', minor: '#343634', major: '#454845', highway: '#555855', rail: '#3A3C3A' },
  // clădiri și decor: gri mat neutru; pereți mai închiși, acoperișuri deschise, volumele se citesc din contrast
  building: '#555855', building2: '#3A3C3A', buildingLight: '#B4B7B4', canopy: '#8A8D8A', steel: '#2E302E', closed: '#262826',
  // pereți gri (aceiași peste tot), acoperișul poartă culoarea categoriei: pastel, aceeași luminozitate, fără mov
  kinds: {
    'stage-main': { wall: '#2E302E', roof: '#9A9D9A', trim: '#C9CCC9' },
    'stage-small': { wall: '#2E302E', roof: '#6E8C94', trim: '#A3BCC2' },
    bar: { wall: '#3A3C3A', roof: '#B07C7C', trim: '#D4A9A9' },
    food: { wall: '#3A3C3A', roof: '#A88A64', trim: '#D2B892' },
    wc: { wall: '#3A3C3A', roof: '#6A86A4', trim: '#A3B8CE' },
    water: { wall: '#3A3C3A', roof: '#5E929E', trim: '#9CC4CC' },
    topup: { wall: '#3A3C3A', roof: '#8E9670', trim: '#BCC29E' },
    gate: { wall: '#3A3C3A', roof: '#6E716E', trim: '#A9ACA9' },
    medical: { wall: '#C8CAC6', roof: '#E8EAE6', trim: '#FF3B30' },
    station: { wall: '#3A3C3A', roof: '#7E817E', trim: '#B3B6B3' },
  } as Record<string, { wall: string; roof: string; trim: string }>,
  cars: ['#3A3F4C', '#6B6F7A', '#9A9CA3', '#2A2C33', '#5A3A3A', '#3A4A5E', '#C9C9CC'],
  tree: '#4F7A63',          // verde de brad, ușor stins
  // text și sticlă
  text: '#F6F7F4', text2: 'rgba(246,247,244,0.64)', text3: 'rgba(246,247,244,0.40)', muted: '#6C706C',
  halo: 'rgba(20,22,20,0.9)',
  glass: 'rgba(18,20,18,0.5)', glassSolid: 'rgba(18,20,18,0.94)', glassEdge: 'rgba(255,255,255,0.12)', line: 'rgba(255,255,255,0.08)',
  // accent (selecție, traseu, buton principal): verdele aplicației
  accent: '#00E05A', onAccent: '#001A0A',
  // cozile și poziția mea: aceleași valori ca în aplicație (docs/design/INTERFATA.md, v6)
  ok: '#00E05A', mid: '#F2D16B', bad: '#FF7A6E', me: '#3DA9FF',
  // mulțimea: gri deschis spre alb
  crowdCalm: '#9A9D9A', crowdDense: '#F2F3F0',
  // prietenii: aceeași luminozitate, departe de albastrul meu, de verdele accentului și de semaforul cozilor
  friends: ['#FF9F80', '#6FD6B3', '#F4C66A', '#F08DB8', '#7CCBE0', '#D9D9D4'],
}

/** HTML: text sigur și butonul ✕ al fișelor. */
export const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
export const xBtn = (label: string) => `<button class="x" type="button" aria-label="${label}"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1 1l12 12M13 1L1 13"/></svg></button>`
