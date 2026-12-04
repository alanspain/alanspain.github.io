// Personagens Sanrio — fan-art própria (uso pessoal). Personagens © Sanrio.
// Cada um tem:
//   bus    → cor do ÔNIBUS (a cor do personagem)
//   map    → cor associada usada no MAPA e na interface (escala de 50 a 900)
//   face   → arte 2D (SVG) para interface, etiquetas e janelas
//   figure → especificação do boneco 3D sentado no teto do ônibus
// O usuário pode trocar a arte 2D por uma imagem própria (fica salva só no aparelho).

const O = '#2b1b24'; // traço de contorno

// ---------- cores ----------
const hex = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16));
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const A = hex(a), B = hex(b); return toHex(A.map((v, i) => v + (B[i] - v) * t)); };
export function makeScale(base) {
  return {
    50: mix(base, '#ffffff', 0.94), 100: mix(base, '#ffffff', 0.86), 200: mix(base, '#ffffff', 0.7),
    300: mix(base, '#ffffff', 0.5), 400: mix(base, '#ffffff', 0.25), 500: base,
    600: mix(base, '#000000', 0.15), 700: mix(base, '#000000', 0.32), 800: mix(base, '#000000', 0.5), 900: mix(base, '#000000', 0.68)
  };
}

// Silhueta com contorno único: desenha as formas em traço grosso e depois o preenchimento por cima.
const sil = (shapes, fill, o = O, w = 9) => `<g fill="${o}" stroke="${o}" stroke-width="${w}" stroke-linejoin="round">${shapes}</g><g fill="${fill}">${shapes}</g>`;
const svg = (vb, inner) => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
const flower = (cx, cy, r, petal, center, o = O) => {
  let p = '';
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * 2 * Math.PI / 5; p += `<circle cx="${(cx + Math.cos(a) * r * 1.05).toFixed(1)}" cy="${(cy + Math.sin(a) * r * 1.05).toFixed(1)}" r="${(r * 0.78).toFixed(1)}"/>`; }
  return `<g fill="${petal}" stroke="${o}" stroke-width="3.5">${p}</g><circle cx="${cx}" cy="${cy}" r="${(r * 0.55).toFixed(1)}" fill="${center}" stroke="${o}" stroke-width="3"/>`;
};
const star = (cx, cy, r, fill, o = O) => {
  let d = '';
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.48 : r; d += (k ? 'L' : 'M') + (cx + Math.cos(a) * rr).toFixed(1) + ' ' + (cy + Math.sin(a) * rr).toFixed(1); }
  return `<path d="${d}Z" fill="${fill}" stroke="${o}" stroke-width="3.5" stroke-linejoin="round"/>`;
};
const omega = (cx, cy, w, c, sw = 3.5) => `<path d="M${cx - 2 * w} ${cy - w * 0.4} Q${cx - w} ${cy + w} ${cx} ${cy - w * 0.2} Q${cx + w} ${cy + w} ${cx + 2 * w} ${cy - w * 0.4}" stroke="${c}" stroke-width="${sw}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

// Arte 2D conferida com as imagens de referência oficiais (fan-art redesenhada).
const F = {};
F.kitty = svg('0 0 200 170',
  sil(`<path d="M28 80 C20 46 24 20 40 16 C56 13 76 28 90 46 Z"/><path d="M172 80 C180 46 176 20 160 16 C144 13 124 28 110 46 Z"/><ellipse cx="100" cy="100" rx="80" ry="58"/>`, '#fff') +
  `<g fill="#e5135a" stroke="${O}" stroke-width="4.5" stroke-linejoin="round">
    <path d="M150 36 C140 12 112 12 113 32 C114 50 140 50 150 36 Z"/>
    <path d="M152 38 C166 22 194 32 186 54 C178 72 154 58 152 38 Z"/>
    <circle cx="151" cy="38" r="11"/></g>
   <ellipse cx="128" cy="32" rx="5" ry="6.5" fill="#b80e47"/><ellipse cx="172" cy="46" rx="5" ry="6.5" fill="#b80e47"/>
   <ellipse cx="64" cy="104" rx="7.5" ry="11" fill="${O}"/><ellipse cx="136" cy="104" rx="7.5" ry="11" fill="${O}"/>
   <ellipse cx="100" cy="121" rx="11" ry="7.5" fill="#ffcf33" stroke="${O}" stroke-width="4"/>
   <g stroke="${O}" stroke-width="4.5" stroke-linecap="round"><path d="M2 92 L38 100"/><path d="M0 114 L37 114"/><path d="M4 136 L39 126"/><path d="M198 92 L162 100"/><path d="M200 114 L163 114"/><path d="M196 136 L161 126"/></g>`);

const MO = '#8a6555';
F.melody = svg('0 -10 210 210',
  sil(`<ellipse cx="146" cy="44" rx="22" ry="50" transform="rotate(12 146 44)"/><path d="M50 60 C34 46 6 46 4 68 C2 86 30 88 58 80 Z"/><path d="M20 132 C20 76 58 54 104 54 C150 54 188 76 188 132 C188 178 154 196 104 196 C54 196 20 178 20 132 Z"/>`, '#f6a0b8', MO) +
  `<path d="M146 6 C152 26 152 56 144 78" stroke="#ffd3e0" stroke-width="10" fill="none" stroke-linecap="round"/>
   <path d="M42 144 C42 106 70 92 104 92 C138 92 166 106 166 144 C166 172 140 186 104 186 C68 186 42 172 42 144 Z" fill="#fff" stroke="${MO}" stroke-width="4.5"/>
   ${flower(52, 92, 13, '#ff6f9c', '#ffd23f', MO)}
   <ellipse cx="84" cy="142" rx="6.5" ry="9.5" fill="#3a2a2a"/><ellipse cx="124" cy="142" rx="6.5" ry="9.5" fill="#3a2a2a"/>
   <ellipse cx="104" cy="158" rx="9" ry="6.5" fill="#ffcf33" stroke="${MO}" stroke-width="3.5"/>
   <ellipse cx="66" cy="162" rx="10" ry="5.5" fill="#ffc2d4"/><ellipse cx="142" cy="162" rx="10" ry="5.5" fill="#ffc2d4"/>`);

F.kuromi = svg('0 -6 210 210',
  sil(`<path d="M46 106 C30 74 22 46 14 18 C44 30 68 54 84 72 Z"/><path d="M164 106 C180 74 188 46 196 18 C166 30 142 54 126 72 Z"/><circle cx="14" cy="16" r="9"/><circle cx="196" cy="16" r="9"/><ellipse cx="105" cy="124" rx="80" ry="68"/>`, '#2f2a35') +
  `<path d="M50 148 C50 118 74 102 105 102 C136 102 160 118 160 148 C160 174 136 188 105 188 C74 188 50 174 50 148 Z" fill="#fff" stroke="${O}" stroke-width="4.5"/>
   <circle cx="48" cy="166" r="9" fill="#f7a3c0" stroke="${O}" stroke-width="3.5"/><circle cx="162" cy="166" r="9" fill="#f7a3c0" stroke="${O}" stroke-width="3.5"/>
   <path d="M88 68 C88 50 122 50 122 68 C122 76 116 79 116 84 L94 84 C94 79 88 76 88 68 Z" fill="#f7a3c0" stroke="${O}" stroke-width="3.5"/>
   <path d="M98 84 L98 90 M105 84 L105 90 M112 84 L112 90" stroke="${O}" stroke-width="2.5"/>
   <ellipse cx="97" cy="67" rx="4.5" ry="5" fill="${O}"/><ellipse cx="113" cy="67" rx="4.5" ry="5" fill="${O}"/>
   <ellipse cx="84" cy="142" rx="6.5" ry="10" fill="${O}"/><ellipse cx="126" cy="142" rx="6.5" ry="10" fill="${O}"/>
   <path d="M72 134 L65 128 M74 130 L70 122 M138 134 L145 128 M136 130 L140 122" stroke="${O}" stroke-width="3.5" stroke-linecap="round"/>
   <ellipse cx="105" cy="156" rx="5.5" ry="4" fill="#f7a3c0" stroke="${O}" stroke-width="2.5"/>
   <path d="M92 168 Q104 176 118 164" stroke="${O}" stroke-width="4" fill="none" stroke-linecap="round"/>`);

const CO = '#7fc0ea';
F.cinnamoroll = svg('-16 0 262 170',
  sil(`<ellipse cx="34" cy="88" rx="52" ry="20" transform="rotate(10 34 88)"/><ellipse cx="196" cy="88" rx="52" ry="20" transform="rotate(-10 196 88)"/><ellipse cx="115" cy="98" rx="74" ry="62"/>`, '#fff', CO) +
  `<ellipse cx="91" cy="100" rx="8" ry="10.5" fill="#4f9fe0"/><ellipse cx="139" cy="100" rx="8" ry="10.5" fill="#4f9fe0"/>
   <circle cx="88.5" cy="96" r="3" fill="#fff"/><circle cx="136.5" cy="96" r="3" fill="#fff"/>
   ${omega(115, 122, 5, CO, 3.5)}
   <ellipse cx="70" cy="120" rx="12" ry="7" fill="#ffb8cb"/><ellipse cx="160" cy="120" rx="12" ry="7" fill="#ffb8cb"/>`);

const PO = '#8c4a3a';
F.pompompurin = svg('0 0 230 180',
  sil(`<ellipse cx="115" cy="104" rx="84" ry="62"/>`, '#fbe7a1', PO) +
  sil(`<path d="M40 76 C20 90 18 140 34 160 C50 166 60 134 58 96 Z"/><path d="M190 76 C210 90 212 140 196 160 C180 166 170 134 172 96 Z"/>`, '#fbe7a1', PO) +
  `<path d="M70 54 C70 30 162 26 166 50 C150 58 90 62 70 54 Z" fill="#7b3a2c" stroke="${PO}" stroke-width="4.5" stroke-linejoin="round"/>
   <path d="M120 30 L122 20" stroke="#7b3a2c" stroke-width="6" stroke-linecap="round"/>
   <ellipse cx="88" cy="104" rx="5.5" ry="6.5" fill="#3a2220"/><ellipse cx="142" cy="104" rx="5.5" ry="6.5" fill="#3a2220"/>
   <ellipse cx="115" cy="114" rx="5" ry="3.5" fill="${PO}"/>
   ${omega(115, 124, 5, PO, 3.5)}`);

F.pochacco = svg('-10 0 230 190',
  sil(`<ellipse cx="105" cy="104" rx="70" ry="64"/>`, '#fff') +
  sil(`<path d="M54 70 C30 52 0 56 -2 76 C-2 92 30 96 60 88 Z"/><path d="M156 70 C180 52 210 56 212 76 C212 92 180 96 150 88 Z"/>`, '#2b2326') +
  `<path d="M100 42 C96 30 106 22 114 28 C108 30 106 36 110 42" fill="#2b2326" stroke="${O}" stroke-width="3" stroke-linejoin="round"/>
   <ellipse cx="84" cy="106" rx="5" ry="6" fill="${O}"/><ellipse cx="126" cy="106" rx="5" ry="6" fill="${O}"/>
   <ellipse cx="105" cy="120" rx="8" ry="5.5" fill="${O}"/>
   <path d="M98 131 Q105 137 112 131" stroke="${O}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`);

const KO = '#4a2a1a';
F.keroppi = svg('0 0 230 170',
  sil(`<circle cx="76" cy="56" r="36"/><circle cx="154" cy="56" r="36"/><ellipse cx="115" cy="112" rx="94" ry="52"/>`, '#bcd63c', KO) +
  `<circle cx="76" cy="56" r="27" fill="#fff"/><circle cx="154" cy="56" r="27" fill="#fff"/>
   <ellipse cx="80" cy="60" rx="12" ry="14" fill="${KO}"/><ellipse cx="150" cy="60" rx="12" ry="14" fill="${KO}"/>
   <circle cx="84" cy="55" r="4" fill="#fff"/><circle cx="154" cy="55" r="4" fill="#fff"/>
   <circle cx="44" cy="114" r="14" fill="#f6a7b9"/><circle cx="186" cy="114" r="14" fill="#f6a7b9"/>
   <path d="M96 116 L115 132 L134 116" stroke="${KO}" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);

const BO = '#140b07';
F.badtzmaru = svg('0 0 200 200',
  sil(`<path d="M30 92 L22 44 L48 62 L44 16 L72 46 L88 6 L104 44 L124 8 L134 48 L160 18 L158 62 L180 46 L172 92 Z"/><ellipse cx="100" cy="124" rx="76" ry="70"/>`, '#3a2114', BO) +
  `<path d="M54 112 C54 140 94 142 94 112 Z" fill="#fff" stroke="${BO}" stroke-width="4" stroke-linejoin="round"/>
   <path d="M106 112 C106 140 146 142 146 112 Z" fill="#fff" stroke="${BO}" stroke-width="4" stroke-linejoin="round"/>
   <path d="M50 112 L98 112 M102 112 L150 112" stroke="${BO}" stroke-width="5" stroke-linecap="round"/>
   <circle cx="78" cy="118" r="6" fill="${BO}"/><circle cx="126" cy="118" r="6" fill="${BO}"/>
   <path d="M76 148 C84 140 116 140 124 148 L100 172 Z" fill="#f8c62c" stroke="${BO}" stroke-width="4" stroke-linejoin="round"/>
   <path d="M88 150 L100 156 L112 150" stroke="${BO}" stroke-width="2.5" fill="none"/>`);

F.littletwinstars = svg('0 0 250 180',
  sil(`<circle cx="72" cy="106" r="54"/>`, '#ffe9de') + sil(`<circle cx="178" cy="106" r="54"/>`, '#ffe9de') +
  `<path d="M18 106 C14 52 128 46 126 106 C112 82 92 74 72 74 C52 74 32 82 18 106 Z" fill="#9fd6f2" stroke="${O}" stroke-width="4"/>
   <circle cx="104" cy="56" r="10" fill="#9fd6f2" stroke="${O}" stroke-width="3.5"/>
   <path d="M120 150 C104 70 132 46 178 46 C224 46 252 70 236 150 C230 114 222 86 178 78 C134 86 126 114 120 150 Z" fill="#f7b2cf" stroke="${O}" stroke-width="4"/>
   ${star(44, 52, 15, '#ffd84a')}${star(210, 50, 13, '#ffd84a')}
   <ellipse cx="58" cy="112" rx="5" ry="6.5" fill="${O}"/><ellipse cx="86" cy="112" rx="5" ry="6.5" fill="${O}"/>
   <ellipse cx="164" cy="112" rx="5" ry="6.5" fill="${O}"/><ellipse cx="192" cy="112" rx="5" ry="6.5" fill="${O}"/>
   <path d="M67 128 Q72 132 77 128 M173 128 Q178 132 183 128" stroke="${O}" stroke-width="3" fill="none" stroke-linecap="round"/>
   <ellipse cx="44" cy="126" rx="8" ry="5" fill="#ffb3c6"/><ellipse cx="100" cy="126" rx="8" ry="5" fill="#ffb3c6"/>
   <ellipse cx="150" cy="126" rx="8" ry="5" fill="#ffb3c6"/><ellipse cx="206" cy="126" rx="8" ry="5" fill="#ffb3c6"/>`);

const GO = '#5a3a2a';
F.gudetama = svg('0 10 240 140',
  sil(`<path d="M8 118 C2 92 30 82 52 88 C66 64 150 60 176 82 C206 76 234 98 222 124 C214 140 186 142 116 142 C46 142 14 136 8 118 Z"/>`, '#fdfcf8', '#9a9a9a', 6) +
  sil(`<path d="M44 122 C40 90 70 76 112 78 C150 78 176 90 186 104 C200 102 206 118 194 124 Z"/>`, '#f5b52e', GO, 8) +
  `<path d="M70 102 Q78 108 86 102 M100 102 Q108 108 116 102" stroke="${GO}" stroke-width="4" fill="none" stroke-linecap="round"/>
   <ellipse cx="93" cy="112" rx="3.5" ry="2.5" fill="${GO}"/>
   <path d="M188 108 Q192 116 188 122" stroke="${GO}" stroke-width="3" fill="none"/>`);

const TO = '#16223a';
F.tuxedosam = svg('0 0 210 220',
  sil(`<ellipse cx="105" cy="130" rx="88" ry="76"/>`, '#3a9ee0', TO) +
  `<path d="M42 150 C42 116 72 106 105 106 C138 106 168 116 168 150 C168 182 140 202 105 202 C70 202 42 182 42 150 Z" fill="#fff" stroke="${TO}" stroke-width="4"/>
   <path d="M64 66 C62 26 148 26 146 66 Z" fill="#fff" stroke="${TO}" stroke-width="4.5"/><rect x="58" y="60" width="94" height="15" rx="6" fill="#2e5aa8" stroke="${TO}" stroke-width="4"/>
   <path d="M146 70 L166 94 L154 96 Z" fill="#2e5aa8" stroke="${TO}" stroke-width="3"/>
   <circle cx="80" cy="118" r="7.5" fill="${TO}"/><circle cx="130" cy="118" r="7.5" fill="${TO}"/>
   <circle cx="77" cy="115" r="2.4" fill="#fff"/><circle cx="127" cy="115" r="2.4" fill="#fff"/>
   <path d="M70 140 C70 126 140 126 140 140 C140 152 70 152 70 140 Z" fill="#f8c62c" stroke="${TO}" stroke-width="4"/>
   <path d="M74 140 L136 140" stroke="${TO}" stroke-width="2.5"/>
   <path d="M76 182 L105 170 L134 182 L134 158 L105 170 L76 158 Z" fill="#e8323c" stroke="${TO}" stroke-width="4" stroke-linejoin="round"/>
   <circle cx="105" cy="170" r="7" fill="#e8323c" stroke="${TO}" stroke-width="3.5"/>`);

const HO = '#2b3a4a';
F.hangyodon = svg('-6 0 232 200',
  sil(`<path d="M70 42 C66 18 92 10 98 30 C102 6 132 8 128 32 C140 16 160 30 148 48 Z"/><path d="M40 96 C14 76 0 98 10 116 C18 130 36 124 46 112 Z"/><path d="M180 96 C206 76 220 98 210 116 C202 130 184 124 174 112 Z"/>`, '#3d8fd8', HO) +
  sil(`<ellipse cx="110" cy="112" rx="76" ry="70"/>`, '#5fc3c9', HO) +
  `<ellipse cx="82" cy="98" rx="17" ry="20" fill="#fff" stroke="${HO}" stroke-width="4"/><ellipse cx="138" cy="98" rx="17" ry="20" fill="#fff" stroke="${HO}" stroke-width="4"/>
   <ellipse cx="86" cy="102" rx="7" ry="8" fill="#4a2a1a"/><ellipse cx="134" cy="102" rx="7" ry="8" fill="#4a2a1a"/>
   <path d="M66 140 C66 118 154 118 154 140 C154 160 66 160 66 140 Z" fill="#f2a1b6" stroke="${HO}" stroke-width="4"/>
   <path d="M70 140 C96 146 124 146 150 140" stroke="#c97089" stroke-width="3" fill="none"/>`);

// ---------- catálogo ----------
const DEF = [
  { id: 'kitty', name: 'Hello Kitty', outline: '#2b1b24', bus: { body: '#ffffff', lower: '#ffffff', stripe: '#e5135a' }, map: '#f14f87', accent: '#e5135a', busLabel: 'Ônibus branco · mapa rosa' },
  { id: 'melody', name: 'My Melody', outline: '#8a6555', bus: { body: '#f7a6c0', lower: '#ffffff', stripe: '#e9799e' }, map: '#f08db4', accent: '#e66592', busLabel: 'Ônibus rosa e branco · mapa rosa-bebê' },
  { id: 'kuromi', name: 'Kuromi', outline: '#1d1820', bus: { body: '#9263d8', lower: '#6a43ad', stripe: '#f7a3c0' }, map: '#3a2a4d', accent: '#f7a3c0', dark: true, busLabel: 'Ônibus roxo · mapa noite' },
  { id: 'cinnamoroll', name: 'Cinnamoroll', outline: '#7fc0ea', bus: { body: '#ffffff', lower: '#ffffff', stripe: '#7fc0ea' }, map: '#58ade6', accent: '#ffb8cb', busLabel: 'Ônibus branco · mapa céu' },
  { id: 'pompompurin', name: 'Pompompurin', outline: '#8c4a3a', bus: { body: '#fbe7a1', lower: '#f3d375', stripe: '#7b3a2c' }, map: '#a0662f', accent: '#7b3a2c', busLabel: 'Ônibus amarelo · mapa caramelo' },
  { id: 'pochacco', name: 'Pochacco', outline: '#2b1b24', bus: { body: '#ffffff', lower: '#ffffff', stripe: '#e8323c' }, map: '#3fb8a6', accent: '#e8323c', busLabel: 'Ônibus branco · mapa menta' },
  { id: 'keroppi', name: 'Keroppi', outline: '#4a2a1a', bus: { body: '#bcd63c', lower: '#9fbd2a', stripe: '#2f8a3a' }, map: '#4a9fd9', accent: '#f6a7b9', busLabel: 'Ônibus verde · mapa lagoa' },
  { id: 'badtzmaru', name: 'Badtz-Maru', outline: '#140b07', bus: { body: '#3a2114', lower: '#2a170e', stripe: '#f8c62c' }, map: '#f2c230', accent: '#3a2114', busLabel: 'Ônibus marrom-escuro · mapa amarelo' },
  { id: 'littletwinstars', name: 'Little Twin Stars', outline: '#2b1b24', bus: { body: '#f7b2cf', lower: '#ef9bbd', stripe: '#ffd84a' }, map: '#7ec8f2', accent: '#f7b2cf', busLabel: 'Ônibus rosa · mapa céu estrelado' },
  { id: 'gudetama', name: 'Gudetama', outline: '#5a3a2a', bus: { body: '#f5b52e', lower: '#e39d1c', stripe: '#ffffff' }, map: '#e8c9a0', accent: '#f08a24', busLabel: 'Ônibus gema · mapa clara de ovo' },
  { id: 'tuxedosam', name: 'Tuxedosam', outline: '#16223a', bus: { body: '#3a9ee0', lower: '#2b84c4', stripe: '#e8323c' }, map: '#8fd3ea', accent: '#e8323c', busLabel: 'Ônibus azul · mapa gelo' },
  { id: 'hangyodon', name: 'Hangyodon', outline: '#2b3a4a', bus: { body: '#5fc3c9', lower: '#47aab0', stripe: '#3d8fd8' }, map: '#2f6fb3', accent: '#f2a1b6', busLabel: 'Ônibus verde-água · mapa oceano' }
];

export const CHARACTERS = Object.fromEntries(DEF.map((c) => {
  const s = makeScale(c.map);
  const theme = { ...s, accent: c.accent, dark: !!c.dark };
  if (c.dark) {
    Object.assign(theme, {
      land: mix(c.map, '#000000', 0.35), water: mix(c.map, '#000000', 0.6), park: mix(c.map, '#000000', 0.15),
      road: mix(c.map, '#ffffff', 0.25), roadMajor: c.accent, roadCasing: mix(c.map, '#000000', 0.55),
      building: [mix(c.map, '#ffffff', 0.15), mix(c.map, '#ffffff', 0.45)], label: '#f6eefe', halo: mix(c.map, '#000000', 0.5),
      ink: '#f6eefe', surface: mix(c.map, '#000000', 0.25), glass: 'rgba(40,28,54,.82)'
    });
  } else {
    Object.assign(theme, {
      land: s[50], water: s[300], park: s[100], road: '#ffffff', roadMajor: s[200], roadCasing: s[300],
      building: [s[100], s[400]], label: s[900], halo: '#ffffff',
      ink: s[900], surface: '#ffffff', glass: 'rgba(255,255,255,.8)'
    });
  }
  const bus = { body: c.bus.body, lower: c.bus.lower, stripe: c.bus.stripe, roof: mix(c.bus.body, '#ffffff', 0.35), glass: mix(c.map, '#ffffff', 0.7), wheel: '#3b3540', bumper: '#cfc9d2' };
  return [c.id, { ...c, face: F[c.id], theme, bus }];
}));

export const DEFAULT_CHARACTER = 'kitty';

// ---------- imagem própria (salva só no aparelho) ----------
const artKey = (id) => 'kb:art:' + id;
export const getCustomArt = (id) => { try { return localStorage.getItem(artKey(id)); } catch { return null; } };
export function clearCustomArt(id) { localStorage.removeItem(artKey(id)); faceCache.forEach((_, k) => k.startsWith(id + '|') && faceCache.delete(k)); }
export async function setCustomArtFromFile(id, file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    const max = 384, s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    localStorage.setItem(artKey(id), c.toDataURL('image/png'));
    faceCache.forEach((_, k) => k.startsWith(id + '|') && faceCache.delete(k));
  } finally { URL.revokeObjectURL(url); }
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

// HTML do avatar (imagem própria ou arte SVG)
export const avatarHTML = (ch) => { const a = getCustomArt(ch.id); return a ? `<img src="${a}" alt="">` : ch.face; };

export function applyTheme(ch) {
  const r = document.documentElement.style, t = ch.theme;
  for (const k of [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]) r.setProperty(`--p${k}`, t[k]);
  r.setProperty('--accent', t.accent); r.setProperty('--ink', t.ink);
  r.setProperty('--surface', t.surface); r.setProperty('--glass', t.glass);
  r.setProperty('--bus', ch.bus.body); r.setProperty('--bus-stripe', ch.bus.stripe);
  document.documentElement.dataset.character = ch.id;
  document.documentElement.dataset.dark = t.dark ? '1' : '0';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.dark ? t[800] : t[400]);
}

// Arte rasterizada num canvas quadrado (texturas 3D, etiquetas, alfinetes)
const faceCache = new Map();
export function faceImage(ch, size = 256) {
  const key = ch.id + '|' + size;
  if (faceCache.has(key)) return faceCache.get(key);
  const custom = getCustomArt(ch.id);
  const src = custom || 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ch.face.replace('<svg ', '<svg width="500" height="440" '));
  const p = loadImg(src).then((img) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'); const s = Math.min(size / img.width, size / img.height);
    g.drawImage(img, (size - img.width * s) / 2, (size - img.height * s) / 2, img.width * s, img.height * s);
    return c;
  });
  faceCache.set(key, p);
  return p;
}
