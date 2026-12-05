// Personagens Sanrio — fan-art própria (uso pessoal). Personagens © Sanrio.
// Cada um tem:
//   bus    → cor do ÔNIBUS (a cor do personagem)
//   map    → cor associada usada no MAPA e na interface (escala de 50 a 900)
//   face   → arte 2D (SVG) para interface, etiquetas e janelas
//   figure → especificação do boneco 3D sentado no teto do ônibus
// O usuário pode trocar a arte 2D por uma imagem própria (fica salva só no aparelho).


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


// ---------- arte 2D (imagens recortadas da referência enviada; fundo transparente) ----------
const IMG = (id, kind) => new URL(`../img/chars/${id}-${kind}.webp`, import.meta.url).href;

// ---------- catálogo ----------
const DEF = [
  { id: 'kitty', name: 'Hello Kitty', outline: '#2b1b24', bus: { body: '#ffffff', lower: '#ffffff', stripe: '#e5135a' }, map: '#f14f87', accent: '#e5135a', busLabel: 'Ônibus branco · mapa rosa' },
  { id: 'melody', name: 'My Melody', outline: '#8a6555', bus: { body: '#f7a6c0', lower: '#ffffff', stripe: '#e9799e' }, map: '#f08db4', accent: '#e66592', busLabel: 'Ônibus rosa e branco · mapa rosa-bebê' },
  { id: 'kuromi', name: 'Kuromi', outline: '#1d1820', bus: { body: '#9263d8', lower: '#6a43ad', stripe: '#f7a3c0' }, map: '#3a2a4d', accent: '#f7a3c0', dark: true, busLabel: 'Ônibus roxo · mapa noite' },
  { id: 'cinnamoroll', name: 'Cinnamoroll', outline: '#7fc0ea', bus: { body: '#ffffff', lower: '#ffffff', stripe: '#7fc0ea' }, map: '#58ade6', accent: '#ffb8cb', busLabel: 'Ônibus branco · mapa céu' },
  { id: 'pompompurin', name: 'Pompompurin', outline: '#8c4a3a', bus: { body: '#fbe7a1', lower: '#f3d375', stripe: '#7b3a2c' }, map: '#a0662f', accent: '#7b3a2c', busLabel: 'Ônibus amarelo · mapa caramelo' },
  { id: 'pochacco', name: 'Pochacco', outline: '#2b1b24', bus: { body: '#ffffff', lower: '#ffffff', stripe: '#e8323c' }, map: '#3fb8a6', accent: '#e8323c', busLabel: 'Ônibus branco · mapa menta' },
  { id: 'keroppi', name: 'Keroppi', outline: '#4a2a1a', bus: { body: '#bcd63c', lower: '#9fbd2a', stripe: '#2f8a3a' }, map: '#4a9fd9', accent: '#f6a7b9', busLabel: 'Ônibus verde · mapa lagoa' },
  { id: 'badtzmaru', name: 'Badtz-Maru', outline: '#140b07', bus: { body: '#2a262e', lower: '#1d1a20', stripe: '#f8c62c' }, map: '#f2c230', accent: '#3a2114', busLabel: 'Ônibus marrom-escuro · mapa amarelo' },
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
  const faceUrl = IMG(c.id, 'face'), artUrl = IMG(c.id, 'art');
  return [c.id, { ...c, faceUrl, artUrl, face: `<img src="${faceUrl}" alt="">`, art: `<img src="${artUrl}" alt="">`, theme, bus }];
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
// corpinho inteiro (cartões de escolha, avisos); com imagem própria, usa a imagem
export const artHTML = (ch) => { const a = getCustomArt(ch.id); return a ? `<img src="${a}" alt="">` : ch.art; };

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
  const src = custom || ch.faceUrl;
  const p = loadImg(src).then((img) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'); const s = Math.min(size / img.width, size / img.height);
    g.drawImage(img, (size - img.width * s) / 2, (size - img.height * s) / 2, img.width * s, img.height * s);
    return c;
  });
  faceCache.set(key, p);
  return p;
}
