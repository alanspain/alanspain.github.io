// Mapa 3D: MapLibre (vetorial, inclinado, prédios extrudados) + Three.js (ônibus e bonecos 3D).
import * as THREE from '../vendor/three.module.js';
import { faceImage, getCustomArt } from './characters.js';
import { buildFigure, animateWalker } from './figures.js';

const maplibregl = window.maplibregl;
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
export const CUIABA = [-56.0974, -15.601];
const OUTLINE = '#2b1b24';
const SCREEN_PX = 40;   // comprimento aproximado do ônibus na tela
const MAX_ON_MAP = 40;  // limite de ônibus desenhados
const HI_ZOOM = 16.8, HI_COUNT = 6; // detalhe alto: zoom mínimo e quantos ônibus

// ======================================================================
// Repintura do estilo inteiro com a paleta do personagem
// ======================================================================
function paintStyle(map, t) {
  const set = (id, prop, val) => { try { map.setPaintProperty(id, prop, val); } catch { /* sem a propriedade */ } };
  const hide = (id) => { try { map.setLayoutProperty(id, 'visibility', 'none'); } catch { /* */ } };
  for (const layer of map.getStyle().layers) {
    const id = layer.id, low = id.toLowerCase();
    if (id.startsWith('kb-')) continue;
    switch (layer.type) {
      case 'background': set(id, 'background-color', t.land); break;
      case 'fill':
        if (/water|ocean|lake|river/.test(low)) set(id, 'fill-color', t.water);
        else if (/park|wood|forest|grass|landcover|cemetery|pitch|garden|green|scrub|wetland/.test(low)) { set(id, 'fill-color', t.park); set(id, 'fill-opacity', 0.9); }
        else if (/building/.test(low)) hide(id);
        else if (/aeroway|airport|runway/.test(low)) set(id, 'fill-color', t[200]);
        else set(id, 'fill-color', t.dark ? t.land : t[50]);
        set(id, 'fill-outline-color', 'rgba(0,0,0,0)');
        break;
      case 'fill-extrusion': hide(id); break;
      case 'line':
        if (/water|river|stream|canal/.test(low)) set(id, 'line-color', t.water);
        else if (/boundary|admin/.test(low)) set(id, 'line-color', t[400]);
        else if (/rail|transit/.test(low)) set(id, 'line-color', t[300]);
        else if (/casing|outline/.test(low)) set(id, 'line-color', t.roadCasing);
        else if (/motorway|trunk|primary|major/.test(low)) set(id, 'line-color', t.roadMajor);
        else if (/road|highway|street|bridge|tunnel|path|minor|service|track/.test(low)) set(id, 'line-color', t.road);
        else set(id, 'line-color', t[300]);
        break;
      case 'symbol':
        set(id, 'text-color', /water|ocean|lake|river/.test(low) ? t[700] : t.label);
        set(id, 'text-halo-color', t.halo); set(id, 'text-halo-width', 1.4);
        if (/poi/.test(low)) hide(id);
        break;
      case 'circle': set(id, 'circle-color', t[400]); break;
    }
  }
  if (map.getLayer('kb-buildings')) {
    set('kb-buildings', 'fill-extrusion-color', ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, t.building[0], 45, t.building[1]]);
  }
  try { map.setLight({ anchor: 'viewport', color: '#ffffff', intensity: t.dark ? 0.35 : 0.2, position: [1.3, 210, 35] }); } catch { /* */ }
  try {
    map.setSky({ 'sky-color': t.dark ? t[900] : t[200], 'horizon-color': t.dark ? t[700] : t[50], 'fog-color': t.dark ? t[800] : t[100], 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.4 });
  } catch { /* */ }
}

function addBuildings(map) {
  const firstSymbol = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  const src = Object.keys(map.getStyle().sources).find((s) => map.getSource(s).type === 'vector');
  if (!src || map.getLayer('kb-buildings')) return;
  map.addLayer({
    id: 'kb-buildings', type: 'fill-extrusion', source: src, 'source-layer': 'building', minzoom: 13.5,
    paint: {
      'fill-extrusion-color': '#ffc9dc',
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.9, 'fill-extrusion-vertical-gradient': true
    }
  }, firstSymbol);
}

// ======================================================================
// Geometrias compartilhadas
// ======================================================================
const L = 9, W = 4.2, H = 5, BELT = 2.7, ROOF = H + 0.14;

function roundedRect(x0, y0, x1, y1, rTL, rTR, rBR, rBL) {
  const s = new THREE.Shape();
  s.moveTo(x0 + rBL, y0); s.lineTo(x1 - rBR, y0);
  if (rBR) s.quadraticCurveTo(x1, y0, x1, y0 + rBR);
  s.lineTo(x1, y1 - rTR); if (rTR) s.quadraticCurveTo(x1, y1, x1 - rTR, y1);
  s.lineTo(x0 + rTL, y1); if (rTL) s.quadraticCurveTo(x0, y1, x0, y1 - rTL);
  s.lineTo(x0, y0 + rBL); if (rBL) s.quadraticCurveTo(x0, y0, x0 + rBL, y0);
  return s;
}
function sideExtrude(shape, depth) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -depth / 2); g.rotateY(Math.PI / 2); // frente do perfil (+x) vira -z (sentido de marcha)
  return g;
}
function starShape(r) {
  const s = new THREE.Shape();
  for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; k ? s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  return s;
}

let GEO = null;
function geo() {
  if (GEO) return GEO;
  const petals = [];
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; const g = new THREE.CircleGeometry(0.3, 14); g.translate(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0); petals.push(g); }
  const vShape = new THREE.Shape([
    new THREE.Vector2(-W / 2 + 0.15, BELT + 0.15), new THREE.Vector2(-W / 2 + 0.75, BELT + 0.15), new THREE.Vector2(0, 1.45),
    new THREE.Vector2(W / 2 - 0.75, BELT + 0.15), new THREE.Vector2(W / 2 - 0.15, BELT + 0.15), new THREE.Vector2(0, 0.95)
  ]);
  GEO = {
    lower: sideExtrude(roundedRect(-L / 2, 0.55, L / 2, BELT, 0, 0, 0.55, 0.55), W),
    upper: sideExtrude(roundedRect(-L / 2, BELT, L / 2, H, 1.3, 1.9, 0, 0), W),
    belt: sideExtrude(roundedRect(-L / 2 - 0.06, BELT - 0.18, L / 2 + 0.06, BELT + 0.18, 0, 0, 0, 0), W + 0.12),
    pane: new THREE.PlaneGeometry(1, 1), vee: new THREE.ShapeGeometry(vShape),
    petals, petalCenter: new THREE.CircleGeometry(0.27, 16),
    wheel: new THREE.CylinderGeometry(0.78, 0.78, 0.55, 20).rotateZ(Math.PI / 2),
    hub: new THREE.CylinderGeometry(0.34, 0.34, 0.58, 14).rotateZ(Math.PI / 2),
    bumper: new THREE.BoxGeometry(W + 0.3, 0.38, 0.45), rack: new THREE.BoxGeometry(W - 0.4, 0.18, L - 2.4),
    mirror: new THREE.SphereGeometry(0.42, 14, 10), arm: new THREE.BoxGeometry(0.6, 0.12, 0.12),
    light: new THREE.CircleGeometry(0.22, 12), shadow: new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2),
    // peças dos bonecos
    sphere: new THREE.SphereGeometry(1, 24, 16), hemi: new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    cone: new THREE.ConeGeometry(1, 1, 18), capsule: new THREE.CapsuleGeometry(0.5, 1, 4, 12),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 24), box: new THREE.BoxGeometry(1, 1, 1),
    arc: new THREE.TorusGeometry(1, 0.09, 6, 24, Math.PI), ring: new THREE.TorusGeometry(1, 0.38, 8, 20),
    star: new THREE.ExtrudeGeometry(starShape(1), { depth: 0.25, bevelEnabled: false }).translate(0, 0, -0.125)
  };
  return GEO;
}

const toonRamp = (() => {
  const d = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();

// ======================================================================
// Ônibus estilo Kombi da ilustração
// ======================================================================
function buildBusBody(M, faceMat) {
  const G = geo(), g = new THREE.Group();
  const add = (geom, mat, x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1) => { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); m.rotation.y = ry; m.scale.set(sx, sy, 1); g.add(m); return m; };
  const sh = add(G.shadow, M.shadow, 0, 0.05, 0); sh.scale.set(W * 0.75, 1, L * 0.62);
  for (const [geom, mat] of [[G.lower, M.lower], [G.upper, M.upper]]) { add(geom, mat); const o = new THREE.Mesh(geom, M.outline); o.scale.set(1.045, 1.03, 1.03); o.position.y = -0.07; g.add(o); }
  add(G.belt, M.stripe); add(G.rack, M.bumper, 0, H + 0.05, 0.3);
  const fz = -L / 2 - 0.02, bz = L / 2 + 0.02;
  add(G.pane, M.glass, -0.95, 3.75, fz, Math.PI, 1.55, 1.25); add(G.pane, M.glass, 0.95, 3.75, fz, Math.PI, 1.55, 1.25); add(G.pane, M.glass, 0, 3.75, bz, 0, 2.9, 1.0);
  for (const side of [-1, 1]) for (const z of [-2.2, 0, 2.2]) add(G.pane, M.glass, side * (W / 2 + 0.02), 3.75, z, side * Math.PI / 2, 1.7, 1.15);
  add(G.vee, M.stripe, 0, 0, fz - 0.01, Math.PI);
  for (const x of [-1.35, 1.35]) { for (const p of G.petals) add(p, M.petal, x, 1.85, fz - 0.03, Math.PI); add(G.petalCenter, M.petalCenter, x, 1.85, fz - 0.05, Math.PI); }
  for (const x of [-1.5, 1.5]) add(G.light, M.tail, x, 1.8, bz + 0.01, 0);
  add(G.bumper, M.bumper, 0, 0.75, -L / 2 - 0.15); add(G.bumper, M.bumper, 0, 0.75, L / 2 + 0.15);
  for (const x of [-(W / 2 - 0.15), W / 2 - 0.15]) for (const z of [-(L / 2 - 1.8), L / 2 - 1.8]) { add(G.wheel, M.wheel, x, 0.78, z); add(G.hub, M.hub, x, 0.78, z); }
  for (const s of [-1, 1]) { add(G.arm, M.bumper, s * (W / 2 + 0.25), 3.3, -L / 2 + 0.6); add(G.mirror, M.bumper, s * (W / 2 + 0.6), 3.3, -L / 2 + 0.6); }
  // personagem também aparece ao volante (para-brisa) e nas janelas dianteiras
  add(G.pane, faceMat, -0.95, 3.8, fz - 0.04, Math.PI, 1.6, 1.45);
  add(G.pane, faceMat, -(W / 2 + 0.05), 3.8, -2.2, -Math.PI / 2, 1.6, 1.45);
  add(G.pane, faceMat, W / 2 + 0.05, 3.8, -2.2, Math.PI / 2, 1.6, 1.45);
  return g;
}

// Funde as malhas de um grupo por material (bem menos chamadas de desenho por ônibus)
function mergeByMaterial(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of buckets) {
    const attrs = mat.map ? ['position', 'normal', 'uv'] : ['position', 'normal'];
    const merged = new THREE.BufferGeometry();
    for (const a of attrs) {
      const size = geos[0].getAttribute(a).itemSize, total = geos.reduce((n, g) => n + g.getAttribute(a).count, 0);
      const arr = new Float32Array(total * size); let off = 0;
      for (const g of geos) { const at = g.getAttribute(a); arr.set(at.array, off); off += at.count * size; }
      merged.setAttribute(a, new THREE.BufferAttribute(arr, size));
    }
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, mat); m.frustumCulled = false; m.renderOrder = mat.transparent ? 2 : 0; out.add(m);
  }
  return out;
}

// Painel sempre virado para a câmera (etiqueta e "standee" de imagem própria)
function billboard(tex, w, h, y) {
  const m = new THREE.Mesh(geo().pane, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  m.scale.set(w, h, 1); m.position.y = y; m.renderOrder = 10; return m;
}

const badgeCache = new Map();
function badgeTexture(ch, faceCanvas, numero, live) {
  const key = `${ch.id}|${numero}|${live}|${faceCanvas.dataset?.v || ''}`;
  if (badgeCache.has(key)) return badgeCache.get(key);
  const c = document.createElement('canvas'); c.width = 340; c.height = 140;
  const g = c.getContext('2d'), t = ch.theme;
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  g.fillStyle = 'rgba(0,0,0,.2)'; rr(10, 18, 320, 110, 55); g.fill();
  g.fillStyle = t[500]; rr(6, 8, 320, 110, 55); g.fill(); g.lineWidth = 8; g.strokeStyle = '#fff'; g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(62, 63, 50, 0, Math.PI * 2); g.fill();
  g.drawImage(faceCanvas, 16, 17, 92, 92);
  g.fillStyle = '#fff'; g.font = '800 60px ui-rounded, "Nunito", system-ui, sans-serif'; g.textBaseline = 'middle'; g.fillText(numero, 124, 66);
  if (live) { g.fillStyle = '#3ee07a'; g.beginPath(); g.arc(306, 28, 15, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  badgeCache.set(key, tex); return tex;
}

// ======================================================================
// Camada customizada do MapLibre que renderiza a cena Three.js
// ======================================================================
class BusLayer {
  constructor() { this.id = 'kb-buses'; this.type = 'custom'; this.renderingMode = '3d'; this.items = new Map(); this.roofMode = 'figure'; }
  onAdd(map, gl) {
    this.map = map;
    this.camera = new THREE.Camera(); this.scene = new THREE.Scene();
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(-0.4, 1, -0.7); this.scene.add(sun);
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true }); this.renderer.autoClear = false;
    this.ref = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0); this.unit = this.ref.meterInMercatorCoordinateUnits();
  }
  async setCharacter(ch, roofMode = this.roofMode) {
    this.ch = ch; this.roofMode = roofMode;
    this.faceCanvas = await faceImage(ch, 256);
    this.faceCanvas.dataset.v = String(Date.now());
    const faceTex = new THREE.CanvasTexture(this.faceCanvas); faceTex.colorSpace = THREE.SRGBColorSpace;
    const b = ch.bus, mats = new Map();
    const toon = (c) => { if (!mats.has(c)) mats.set(c, new THREE.MeshToonMaterial({ color: c, gradientMap: toonRamp })); return mats.get(c); };
    const M = {
      upper: toon(b.body), lower: toon(b.lower), stripe: toon(b.stripe), wheel: toon(b.wheel), hub: toon('#e9e4ec'), bumper: toon(b.bumper),
      glass: new THREE.MeshBasicMaterial({ color: b.glass, side: THREE.DoubleSide }),
      petal: new THREE.MeshBasicMaterial({ color: ch.theme[200], side: THREE.DoubleSide }),
      petalCenter: new THREE.MeshBasicMaterial({ color: '#a8e0cf', side: THREE.DoubleSide }),
      tail: new THREE.MeshBasicMaterial({ color: '#ff5468', side: THREE.DoubleSide }),
      outline: new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide }),
      shadow: new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.18, depthWrite: false })
    };
    const faceMat = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide });

    this.useStandee = roofMode === 'image' && !!getCustomArt(ch.id);
    const olMats = new Map();
    const olMat = (c) => { if (!olMats.has(c)) olMats.set(c, new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide })); return olMats.get(c); };
    const make = (level) => {
      const tpl = buildBusBody(M, faceMat);
      let top = ROOF;
      if (!this.useStandee) {
        const fig = buildFigure(ch.id, level, toon, olMat, ch.outline || OUTLINE);
        const fs = ch.id === 'gudetama' ? 2.4 : 1.22; fig.scale.setScalar(fs); fig.position.set(0, ROOF, -0.7);
        top = ROOF + fig.userData.height * fs; tpl.add(fig);
      }
      return { group: mergeByMaterial(tpl), top };
    };
    this._toon = toon; this._olMat = olMat;
    this.buildWalker();
    const lo = make('lo'), hi = make('hi');
    this.templates = { lo: lo.group, hi: hi.group }; this.template = lo.group; this.figureTop = lo.top;
    this.standeeTex = this.useStandee ? faceTex : null;
    for (const it of this.items.values()) { this.scene.remove(it.group); this.scene.remove(it.bb); }
    this.items.clear();
    this.map?.triggerRepaint();
  }
  // ---- bonequinho do guia (anda saltitando; no ônibus vira o ônibus com a personagem no teto) ----
  buildWalker() {
    if (this.walkerObj) { this.scene?.remove(this.walkerObj.root); }
    const ch = this.ch, root = new THREE.Group();
    const fig = buildFigure(ch.id, 'hi', this._toon, this._olMat, ch.outline || OUTLINE, { pose: 'walk' });
    const H = fig.userData.height || 3;
    const inner = new THREE.Group(); inner.add(fig);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.22, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02;
    root.add(shadow); root.add(inner); root.visible = false;
    this.walkerObj = { root, inner, shadow, H, bus: null, fig, phase: 0, blend: 0, heading: null, lastT: performance.now() };
    this.scene?.add(root);
  }
  setWalker(w) {
    this.walker = w;
    if (!this.walkerObj && this.scene && this._toon) this.buildWalker();
    if (this.walkerObj && !this.walkerObj.root.parent && this.scene) this.scene.add(this.walkerObj.root);
    this.map?.triggerRepaint();
  }
  renderWalker(k, mpp) {
    const W = this.walkerObj, w = this.walker;
    if (!W) return false;
    if (!w) { W.root.visible = false; if (W.bus) W.bus.visible = false; return false; }
    const mc = maplibregl.MercatorCoordinate.fromLngLat([w.lng, w.lat], 0);
    const x = (mc.x - this.ref.x) / this.unit, zz = (mc.y - this.ref.y) / this.unit;
    if (w.mode === 'bus') {
      W.root.visible = false;
      if (!W.bus) { W.bus = this.templates.hi.clone(); this.scene.add(W.bus); }
      W.bus.visible = true; W.bus.position.set(x, 0, zz); W.bus.rotation.y = -w.heading * Math.PI / 180; W.bus.scale.setScalar(k * 1.35);
      return true;
    }
    if (W.bus) W.bus.visible = false;
    W.root.visible = true;
    const now = performance.now(), dt = Math.min(0.1, (now - W.lastT) / 1000); W.lastT = now;
    const kw = Math.max(0.6, 78 * mpp / W.H);
    W.root.position.set(x, 0, zz); W.root.scale.setScalar(kw);
    // vira suavemente para a direção do caminho (figuras olham para -z, como o ônibus)
    if (W.heading == null) W.heading = w.heading || 0;
    const dh = (((w.heading || 0) - W.heading + 540) % 360) - 180; W.heading += dh * Math.min(1, dt * 6);
    W.root.rotation.y = -W.heading * Math.PI / 180;
    // andando ↔ parado com transição suave; o passo avança conforme a velocidade
    const moving = w.mode === 'walk' && (w.speed ?? 1) > 0.15;
    W.blend += ((moving ? 1 : 0) - W.blend) * Math.min(1, dt * 5);
    const cadence = Math.min(2.6, Math.max(1.5, 1.4 + (w.speed ?? 1.25) * 0.4));   // passos por segundo
    W.phase += dt * cadence * Math.PI * W.blend;
    if (W.blend < 0.02) W.phase += (Math.round(W.phase / Math.PI) * Math.PI - W.phase) * Math.min(1, dt * 6); // para com os pés juntos
    animateWalker(W.fig, W.phase, W.blend, now / 1000);
    W.shadow.scale.setScalar(1 - Math.abs(Math.sin(W.phase)) * 0.08 * W.blend);
    return true;
  }
  setBuses(list) {
    if (!this.template || !this.scene) return;
    const now = performance.now(), seen = new Set();
    list.forEach((b, rank) => {
      seen.add(b.id);
      let it = this.items.get(b.id);
      if (!it) {
        const group = this.template.clone();
        const bb = new THREE.Group();
        let top = this.figureTop;
        if (this.useStandee) { bb.add(billboard(this.standeeTex, 5.2, 5.2, ROOF + 2.6)); top = ROOF + 5.2; }
        bb.add(billboard(badgeTexture(this.ch, this.faceCanvas, b.line?.numero ?? '?', b.live), 6.8, 2.8, top + 2.0));
        this.scene.add(group); this.scene.add(bb);
        it = { group, bb, from: b, to: b, t0: now, level: 'lo' };
        this.items.set(b.id, it);
      } else { it.from = this.current(it, now); it.to = b; it.t0 = now; }
      it.rank = rank;
    });
    for (const [id, it] of this.items) if (!seen.has(id)) { this.scene.remove(it.group); this.scene.remove(it.bb); this.items.delete(id); }
    this.map.triggerRepaint();
  }
  current(it, now) {
    const f = Math.min(1, (now - it.t0) / 1000), dh = ((it.to.heading - it.from.heading + 540) % 360) - 180;
    return { lng: it.from.lng + (it.to.lng - it.from.lng) * f, lat: it.from.lat + (it.to.lat - it.from.lat) * f, heading: it.from.heading + dh * f, f };
  }
  render(gl, args) {
    if (!this.template) return;
    const map = this.map, now = performance.now();
    const z = map.getZoom(), lat = map.getCenter().lat;
    const mpp = 78271.517 * Math.cos(lat * Math.PI / 180) / 2 ** z;
    const k = Math.max(1, SCREEN_PX * mpp / L);
    const yaw = -map.getBearing() * Math.PI / 180, tilt = -(Math.PI / 2 - map.getPitch() * Math.PI / 180);
    let animating = false;
    for (const it of this.items.values()) {
      // nível de detalhe: malha detalhada só para os mais próximos quando há zoom
      const want = z >= HI_ZOOM && it.rank < HI_COUNT ? 'hi' : 'lo';
      if (want !== it.level) { this.scene.remove(it.group); it.group = this.templates[want].clone(); it.level = want; this.scene.add(it.group); }
      const c = this.current(it, now); if (c.f < 1) animating = true;
      const mc = maplibregl.MercatorCoordinate.fromLngLat([c.lng, c.lat], 0);
      const x = (mc.x - this.ref.x) / this.unit, zz = (mc.y - this.ref.y) / this.unit;
      it.group.position.set(x, 0, zz); it.group.rotation.y = -c.heading * Math.PI / 180; it.group.scale.setScalar(k);
      it.bb.position.set(x, 0, zz); it.bb.scale.setScalar(k);
      for (const p of it.bb.children) p.rotation.set(tilt, yaw, 0, 'YXZ');
    }
    if (this.renderWalker(k, mpp)) animating = true;
    const m = new THREE.Matrix4().fromArray(args.defaultProjectionData.mainMatrix);
    const l = new THREE.Matrix4().makeTranslation(this.ref.x, this.ref.y, this.ref.z).scale(new THREE.Vector3(this.unit, -this.unit, this.unit)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    this.camera.projectionMatrix = m.multiply(l);
    this.renderer.resetState(); this.renderer.render(this.scene, this.camera);
    if (animating) map.triggerRepaint();
  }
}

// ======================================================================
// Fachada usada pelo app
// ======================================================================
export class KittyMap extends EventTarget {
  constructor(container, ch, roofMode = 'figure') {
    super();
    this.ch = ch; this.roofMode = roofMode; this.busLayer = new BusLayer();
    this.ready = new Promise((resolve, reject) => {
      this.map = new maplibregl.Map({ container, style: STYLE_URL, center: CUIABA, zoom: 15.2, pitch: 58, bearing: -18, maxPitch: 75, attributionControl: false, fadeDuration: 0 });
      this.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
      this.map.on('error', (e) => { if (!this._loaded) reject(e.error || e); else console.warn(e.error || e); });
      this.map.on('load', async () => {
        this._loaded = true; addBuildings(this.map); this.addOwnLayers(); this.map.addLayer(this.busLayer);
        await this.setCharacter(ch, roofMode); resolve();
      });
    });
  }
  addOwnLayers() {
    const map = this.map, empty = { type: 'FeatureCollection', features: [] };
    for (const s of ['kb-stops', 'kb-near', 'kb-route', 'kb-bus-hit', 'kb-trip', 'kb-trip-pts']) map.addSource(s, { type: 'geojson', data: empty });
    map.addLayer({ id: 'kb-route-casing', type: 'line', source: 'kb-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 11 } });
    map.addLayer({ id: 'kb-route', type: 'line', source: 'kb-route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f14f87', 'line-width': 6, 'line-dasharray': [1.6, 1.1] } });
    // trajeto planejado: ônibus em linha cheia, caminhada pontilhada
    map.addLayer({ id: 'kb-trip-casing', type: 'line', source: 'kb-trip', filter: ['==', ['get', 'k'], 'bus'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 12 } });
    map.addLayer({ id: 'kb-trip-bus', type: 'line', source: 'kb-trip', filter: ['==', ['get', 'k'], 'bus'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#f14f87', 'line-width': 7 } });
    map.addLayer({ id: 'kb-trip-walk', type: 'line', source: 'kb-trip', filter: ['==', ['get', 'k'], 'walk'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#5e1631', 'line-width': 4.5, 'line-dasharray': [0.1, 1.9] } });
    map.addLayer({ id: 'kb-trip-pts', type: 'circle', source: 'kb-trip-pts', filter: ['!=', ['get', 'k'], 'dest'], paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-width': 4, 'circle-stroke-color': '#f14f87', 'circle-pitch-alignment': 'map' } });
    // pontos de ônibus: abrigo 3D renderizado com a paleta do personagem
    map.addLayer({ id: 'kb-stops', type: 'symbol', source: 'kb-stops', minzoom: 13.5, layout: { 'icon-image': 'kb-stop', 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 13.5, 0.26, 15, 0.38, 16.5, 0.55, 18.5, 0.8], 'icon-allow-overlap': ['step', ['zoom'], false, 15.5, true], 'icon-pitch-alignment': 'viewport', 'symbol-z-order': 'viewport-y' } });
    map.addLayer({ id: 'kb-near', type: 'symbol', source: 'kb-near', layout: { 'icon-image': 'kb-stop', 'icon-size': ['interpolate', ['linear'], ['zoom'], 13, 0.5, 17, 0.75], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'symbol-z-order': 'viewport-y', 'text-field': ['get', 'nome'], 'text-size': 11, 'text-offset': [0, 0.4], 'text-anchor': 'top', 'text-optional': true, 'text-font': ['Noto Sans Bold'] }, paint: { 'text-halo-width': 1.6 } });
    map.addLayer({ id: 'kb-trip-dest', type: 'symbol', source: 'kb-trip-pts', filter: ['==', ['get', 'k'], 'dest'], layout: { 'icon-image': 'kb-pin', 'icon-size': 0.6, 'icon-anchor': 'bottom', 'icon-allow-overlap': true } });
    map.addLayer({ id: 'kb-bus-hit', type: 'circle', source: 'kb-bus-hit', paint: { 'circle-radius': 28, 'circle-opacity': 0.001 } });
    const click = (layer, type) => map.on('click', layer, (e) => { const f = e.features?.[0]; if (f) this.dispatchEvent(new CustomEvent(type, { detail: f.properties })); });
    click('kb-stops', 'stopclick'); click('kb-near', 'stopclick'); click('kb-bus-hit', 'busclick');
    map.on('click', (e) => {
      const hit = map.queryRenderedFeatures(e.point, { layers: ['kb-stops', 'kb-near', 'kb-bus-hit'] });
      if (!hit.length) this.dispatchEvent(new CustomEvent('mapclick', { detail: { lng: e.lngLat.lng, lat: e.lngLat.lat } }));
    });
    for (const l of ['kb-stops', 'kb-near', 'kb-bus-hit']) { map.on('mouseenter', l, () => map.getCanvas().style.cursor = 'pointer'); map.on('mouseleave', l, () => map.getCanvas().style.cursor = ''); }
  }
  async setCharacter(ch, roofMode = this.roofMode) {
    this.ch = ch; this.roofMode = roofMode;
    const t = ch.theme, map = this.map;
    paintStyle(map, t);
    const s = (id, p, v) => map.getLayer(id) && map.setPaintProperty(id, p, v);
    s('kb-route', 'line-color', t[600]); s('kb-route-casing', 'line-color', t.dark ? t[900] : '#fff');
    s('kb-trip-bus', 'line-color', t[500]); s('kb-trip-casing', 'line-color', t.dark ? t[900] : '#fff');
    s('kb-trip-walk', 'line-color', t.dark ? t[100] : t[800]); s('kb-trip-pts', 'circle-stroke-color', t[600]);
    s('kb-near', 'text-color', t.label); s('kb-near', 'text-halo-color', t.halo);
    if (map.hasImage('kb-pin')) map.removeImage('kb-pin');
    map.addImage('kb-pin', await pinImage(ch), { pixelRatio: 2 });
    if (map.hasImage('kb-stop')) map.removeImage('kb-stop');
    map.addImage('kb-stop', await stopImage(ch), { pixelRatio: 2 });
    await this.busLayer.setCharacter(ch, roofMode);
  }
  setBuses(list) {
    const shown = list.slice(0, MAX_ON_MAP);
    this.busLayer.setBuses(shown);
    this.map.getSource('kb-bus-hit')?.setData({ type: 'FeatureCollection', features: shown.map((b) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [b.lng, b.lat] }, properties: { id: b.id } })) });
  }
  setStops(stops) { this.map.getSource('kb-stops')?.setData(fc(stops)); }
  highlightStops(stops) { this.map.getSource('kb-near')?.setData(fc(stops)); }
  showRoute(coords) { this.map.getSource('kb-route')?.setData(coords ? { type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} } : { type: 'FeatureCollection', features: [] }); }
  showTrip(j) {
    const line = (k, c) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: { k } });
    const pt = (k, c) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { k } });
    const lines = [], pts = [];
    for (const l of j?.legs || []) {
      if (l.type === 'bus') { lines.push(line('bus', l.coords)); pts.push(pt('stop', [l.fromStop.lng, l.fromStop.lat]), pt('stop', [l.toStop.lng, l.toStop.lat])); }
      else lines.push(line('walk', l.route?.coords ? [[l.from.lng, l.from.lat], ...l.route.coords, [l.to.lng, l.to.lat]] : [[l.from.lng, l.from.lat], [l.to.lng, l.to.lat]]));
    }
    if (j) { const last = j.legs[j.legs.length - 1]; pts.push(pt('dest', [last.to.lng, last.to.lat])); }
    this.map.getSource('kb-trip')?.setData({ type: 'FeatureCollection', features: lines });
    this.map.getSource('kb-trip-pts')?.setData({ type: 'FeatureCollection', features: pts });
  }
  setWalker(w) { this.busLayer.setWalker(w); }
  setGuideMode(on) {
    try { this.map.setPaintProperty('kb-buildings', 'fill-extrusion-opacity', on ? 0.28 : 0.9); } catch { /* */ }
    if (on) this.setBuses([]);
  }
  // trajeto restante (o que já foi andado some: "papando as léguas")
  showTripLines(lines, pts) {
    this.map.getSource('kb-trip')?.setData({ type: 'FeatureCollection', features: lines.map(([k, c]) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: { k } })) });
    if (pts) this.map.getSource('kb-trip-pts')?.setData({ type: 'FeatureCollection', features: pts.map(([k, c]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: { k } })) });
  }
  flyTo(lng, lat, zoom = 16.3) { this.map.flyTo({ center: [lng, lat], zoom, pitch: 58, speed: 1.2 }); }
  fitPoints(points, pad = 90) {
    if (!points.length) return;
    const b = new maplibregl.LngLatBounds(); points.forEach((p) => b.extend(p));
    this.map.fitBounds(b, { padding: { top: pad, bottom: pad * 3.2, left: pad / 1.5, right: pad / 1.5 }, maxZoom: 16.5, pitch: 55 });
  }
}
const fc = (stops) => ({ type: 'FeatureCollection', features: stops.map((s) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [s.lng, s.lat] }, properties: { i: s.i, nome: s.nome } })) });

// Alfinete das paradas próximas, com a arte do personagem
async function pinImage(ch) {
  const t = ch.theme, c = document.createElement('canvas'); c.width = 96; c.height = 120;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(48, 114, 16, 5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = t[500]; g.strokeStyle = '#fff'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(48, 112); g.bezierCurveTo(20, 76, 8, 60, 8, 44); g.arc(48, 44, 40, Math.PI, 0); g.bezierCurveTo(88, 60, 76, 76, 48, 112); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(48, 44, 28, 0, Math.PI * 2); g.fill();
  g.drawImage(await faceImage(ch, 128), 20, 16, 56, 56);
  return g.getImageData(0, 0, 96, 120);
}

// Ícone do ponto de ônibus: abrigo 3D (Three.js) com placa da personagem, renderizado uma vez por tema
export async function stopImage(ch) {
  const t = ch.theme, W = 224, H = 208;
  const gl = document.createElement('canvas'); gl.width = W; gl.height = H;
  const r = new THREE.WebGLRenderer({ canvas: gl, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, H, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color(t[300]), 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(2, 4, 3); scene.add(sun);
  const OL = new THREE.MeshBasicMaterial({ color: t.dark ? '#120a18' : t[900], side: THREE.BackSide });
  const add = (geo, color, pos, rot, extra = {}) => {
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, ...extra }));
    m.position.set(...pos); if (rot) m.rotation.set(...rot); scene.add(m);
    if (!extra.transparent) { const o = new THREE.Mesh(geo, OL); o.position.copy(m.position); o.rotation.copy(m.rotation); o.scale.setScalar(1.06); scene.add(o); }
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const light = t.dark ? t[300] : t[100], frame = t.dark ? t[200] : t[700];
  add(box(3.6, 0.18, 1.7), light, [0, 0.09, 0]);                                   // calçada
  for (const x of [-1.55, 1.55]) add(new THREE.CylinderGeometry(0.09, 0.09, 2.3, 12), frame, [x, 1.3, -0.62]); // colunas
  add(box(3.1, 1.45, 0.06), t[200], [0, 1.05, -0.62], null, { transparent: true, opacity: 0.55 }); // vidro
  add(box(3.1, 0.1, 0.1), frame, [0, 1.8, -0.62]);
  const roof = add(box(3.9, 0.32, 1.9), t[500], [0, 2.5, -0.05], [0.12, 0, 0]);       // cobertura
  add(box(3.92, 0.12, 0.14), '#ffffff', [0, 2.42, 0.9], [0.12, 0, 0]);
  add(box(0.06, 1.45, 1.0), t[200], [1.55, 1.05, -0.15], null, { transparent: true, opacity: 0.5 }); // vidro lateral             // friso
  add(box(2.2, 0.12, 0.5), '#ffffff', [0.1, 0.66, -0.32]);                          // banco
  for (const x of [-0.8, 1.0]) add(box(0.1, 0.48, 0.1), frame, [x, 0.38, -0.32]);
  add(new THREE.CylinderGeometry(0.09, 0.09, 3.5, 12), frame, [-2.15, 1.75, 0.45]);  // poste da placa
  // placa redonda com o rosto, virada para a câmera
  const sign = new THREE.Group(); sign.position.set(-2.15, 3.75, 0.45); sign.rotation.y = 0.75; scene.add(sign);
  const plateG = new THREE.CylinderGeometry(0.92, 0.92, 0.16, 48);
  const plate = new THREE.Mesh(plateG, new THREE.MeshLambertMaterial({ color: t[500] })); plate.rotation.x = Math.PI / 2; sign.add(plate);
  const plateO = new THREE.Mesh(plateG, OL); plateO.rotation.x = Math.PI / 2; plateO.scale.setScalar(1.06); sign.add(plateO);
  const face = await faceImage(ch, 128);
  const tex = new THREE.CanvasTexture(face); tex.colorSpace = THREE.SRGBColorSpace;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.76, 48), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  disc.position.z = 0.09; sign.add(disc);
  const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.22), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  decal.position.z = 0.1; sign.add(decal);
  void roof;
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 100);
  cam.position.set(6.4, 5.0, 9.6); cam.lookAt(-0.5, 2.0, 0);
  r.render(scene, cam);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(0,0,0,.16)'; g.beginPath(); g.ellipse(W / 2 + 8, H - 22, 74, 10, 0, 0, Math.PI * 2); g.fill();
  g.drawImage(gl, 0, 4);
  r.dispose(); r.forceContextLoss();
  scene.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); tex.dispose();
  return g.getImageData(0, 0, W, H);
}

// Vitrine (página de teste dev-vitrine.html): ônibus + boneco de um personagem, fora do mapa
export async function renderShowroom(canvas, ch, angle = -0.6, close = false) {
  const layer = new BusLayer();
  layer.map = { triggerRepaint() {} };
  await layer.setCharacter(ch, 'figure');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.setPixelRatio(2); r.setSize(canvas.clientWidth, canvas.clientHeight, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(-0.4, 1, -0.7); scene.add(sun);
  const bus = layer.templates.hi.clone(); bus.rotation.y = angle; scene.add(bus);
  const cam = new THREE.PerspectiveCamera(32, canvas.clientWidth / canvas.clientHeight, 0.1, 200);
  if (close) { cam.position.set(0, 9.5, -13); cam.lookAt(0, 8.2, -0.7); } else { cam.position.set(0, 11, -27); cam.lookAt(0, 6.2, 0); }
  r.render(scene, cam);
}
