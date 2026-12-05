// Bonecos 3D dos personagens (fan-art, uso pessoal — personagens © Sanrio).
// Modelados peça por peça a partir de referências oficiais. Cada boneco fica sentado
// no teto do ônibus, de frente (-z), acenando. Dois níveis de detalhe: 'hi' e 'lo'.
import * as THREE from '../vendor/three.module.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ---------- geometrias por nível de detalhe ----------
const kits = {};
export function geoKit(level = 'lo') {
  if (kits[level]) return kits[level];
  const hi = level === 'hi', a = hi ? 36 : 14, b = hi ? 26 : 10;
  const star = (() => { const s = new THREE.Shape(); for (let k = 0; k < 10; k++) { const t = Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 0.48 : 1; k ? s.lineTo(Math.cos(t) * r, Math.sin(t) * r) : s.moveTo(Math.cos(t) * r, Math.sin(t) * r); } return s; })();
  kits[level] = {
    sphere: new THREE.SphereGeometry(1, a, b),
    hemi: new THREE.SphereGeometry(1, a, Math.ceil(b / 2), 0, Math.PI * 2, 0, Math.PI / 2),
    cone: new THREE.ConeGeometry(1, 1, a, 1),
    cyl: new THREE.CylinderGeometry(1, 1, 1, a, 1),
    capsule: new THREE.CapsuleGeometry(0.5, 1, hi ? 8 : 3, hi ? 20 : 8),
    torus: new THREE.TorusGeometry(1, 0.32, hi ? 14 : 6, hi ? 36 : 14),
    arc: new THREE.TorusGeometry(1, 0.1, hi ? 8 : 4, hi ? 28 : 12, Math.PI),
    box: new THREE.BoxGeometry(1, 1, 1),
    star: new THREE.ExtrudeGeometry(star, { depth: 0.3, bevelEnabled: hi, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2 }).translate(0, 0, -0.15),
    lathe: (pts) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), a)
  };
  return kits[level];
}

// ---------- kit de montagem ----------
class Kit {
  constructor(G, mat, olColor, olMat) { this.G = G; this.mat = mat; this.olMat = olMat(olColor); this.root = new THREE.Group(); }
  // peça genérica; o.ol = contorno (inverted hull), o.q = quaternion, o.parent
  p(geom, color, pos, scl = [1, 1, 1], rot = [0, 0, 0], o = {}) {
    const parent = o.parent || this.root;
    const m = new THREE.Mesh(geom, this.mat(color));
    m.position.set(...pos); m.scale.set(...scl);
    if (o.q) m.quaternion.copy(o.q); else m.rotation.set(...rot);
    parent.add(m);
    if (o.ol) {
      const w = typeof o.ol === 'number' ? o.ol : 0.065;
      const h = new THREE.Mesh(geom, this.olMat); h.position.copy(m.position); h.quaternion.copy(m.quaternion);
      h.scale.set(scl[0] + w, scl[1] + w, scl[2] + w); parent.add(h);
    }
    return m;
  }
  s(color, pos, scl, rot, o) { return this.p(this.G.sphere, color, pos, scl, rot, o); }
  // peça cilíndrica/cônica entre dois pontos
  between(geom, color, A, B, r, o = {}) {
    const a = V(...A), b = V(...B), d = b.clone().sub(a), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
    const mid = a.clone().add(b).multiplyScalar(0.5);
    return this.p(geom, color, [mid.x, mid.y, mid.z], [r, geom === this.G.capsule ? len / 1.5 : len, r], [0, 0, 0], { ...o, q });
  }
  limb(color, A, B, r, o = { ol: true }) { return this.between(this.G.capsule, color, A, B, r * 2, o); }
  // orelha pontuda com ponta arredondada
  ear(color, base, tip, r, o = { ol: true }) {
    this.between(this.G.cone, color, base, tip, r, o);
    const t = V(...tip), bb = V(...base), dir = t.clone().sub(bb).normalize();
    const c = t.clone().sub(dir.multiplyScalar(r * 0.42));
    this.s(color, [c.x, c.y, c.z], [r * 0.28, r * 0.28, r * 0.28], [0, 0, 0], o);
  }
  // ponto na frente de um elipsoide (cabeça)
  front(H, x, y, lift = 0) { const [cx, cy, cz] = H.c, [sx, sy, sz] = H.s; const k = 1 - (x / sx) ** 2 - (y / sy) ** 2; return [cx + x, cy + y, cz - sz * Math.sqrt(Math.max(0.03, k)) - lift]; }
  // rosto: olhos, nariz etc. ficam levemente achatados contra a superfície
  dot(color, H, x, y, scl, lift = 0, o) { return this.s(color, this.front(H, x, y, lift), scl, [0, Math.atan2(x, H.s[0] * 1.6) * -0.9, 0], o); }
}

// corpo sentado padrão: tronco, pernas para a frente, braço esquerdo apoiado e direito acenando
function seated(k, { body, limbs, arm = limbs, hand = limbs, trunk = [0.8, 0.78, 0.7], dress = null, feet = limbs, waveArm = true }) {
  if (k.pose === 'walk' && !k.walkLegs) {
    // em pé (proporção chibi): tronco redondinho, braços curtos em articulação no ombro
    if (dress) k.p(k.G.lathe(dress.profile), dress.color, [0, 0.32, 0], [1.08, 0.96, 1.08], [0, 0, 0], { ol: true });
    else k.s(body, [0, 0.88, 0], [trunk[0] * 1.1, trunk[1] * 0.98, trunk[2]], [0, 0, 0], { ol: true });
    k.walkLegs = { limbs, feet };
    k.arms = [];
    for (const sd of [-1, 1]) {
      const g = new THREE.Group(); g.position.set(sd * 0.66, 1.28, 0); k.root.add(g);
      k.limb(arm, [0, 0, 0], [sd * 0.2, -0.36, 0], 0.24, { ol: true, parent: g });
      k.s(hand, [sd * 0.23, -0.44, -0.02], [0.27, 0.26, 0.27], [0, 0, 0], { ol: true, parent: g });
      k.arms.push(g);
    }
    return;
  }
  if (dress) k.p(k.G.lathe(dress.profile), dress.color, [0, 0.32, 0], [1, 1, 1], [0, 0, 0], { ol: true });
  else k.s(body, [0, 0.9, 0], trunk, [0, 0, 0], { ol: true });
  for (const s of [-1, 1]) { k.limb(limbs, [s * 0.34, 0.42, -0.15], [s * 0.36, 0.38, -0.78], 0.25); k.s(feet, [s * 0.37, 0.4, -0.92], [0.27, 0.25, 0.3], [0, 0, 0], { ol: true }); }
  k.limb(arm, [-0.62, 1.32, 0], [-1.0, 0.82, -0.12], 0.2); k.s(hand, [-1.05, 0.74, -0.14], [0.22, 0.22, 0.22], [0, 0, 0], { ol: true });
  if (waveArm) { k.limb(arm, [0.62, 1.32, 0], [1.0, 1.95, -0.1], 0.2); k.s(hand, [1.05, 2.06, -0.12], [0.23, 0.23, 0.23], [0, 0, 0], { ol: true }); }
  else { k.limb(arm, [0.62, 1.32, 0], [1.0, 0.82, -0.12], 0.2); k.s(hand, [1.05, 0.74, -0.14], [0.22, 0.22, 0.22], [0, 0, 0], { ol: true }); }
}
const whiskers = (k, H, color) => { for (const s of [-1, 1]) for (const [y, a] of [[0.0, 0.14], [-0.17, 0], [-0.34, -0.14]]) { const x0 = s * H.s[0] * 0.86, y0 = H.c[1] + y; k.between(k.G.cyl, color, [x0, y0, -H.s[2] * 0.38], [x0 + s * 0.62, y0 + a * s * s * 0.62 * (s > 0 ? 1 : 1), -H.s[2] * 0.3], 0.032); } };
const omega = (k, H, y, color, w = 0.09) => { for (const s of [-1, 1]) k.p(k.G.arc, color, k.front(H, s * w, y, 0.01), [w, w, 0.25], [0, 0, Math.PI]); };
const flower = (k, c, petal, center, r = 0.17, ol = true) => {
  for (let i = 0; i < 5; i++) { const t = Math.PI / 2 + i * 2 * Math.PI / 5; k.s(petal, [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r, c[2]], [r * 0.78, r * 0.78, r * 0.42], [0, 0, 0], { ol: ol ? 0.05 : 0 }); }
  k.s(center, [c[0], c[1], c[2] - r * 0.3], [r * 0.5, r * 0.5, r * 0.35]);
};

// ======================================================================
const BUILD = {
  kitty(k) {
    const W = '#ffffff', INK = '#2b1b24';
    // blusa vermelha + macacão azul com botões amarelos (como na referência)
    const RED = '#e8303f', BLUE = '#2f6fd6';
    seated(k, { body: RED, limbs: BLUE, feet: W, arm: W, trunk: [0.84, 0.8, 0.72] });
    const wk = k.pose === 'walk';
    k.s(BLUE, [0, wk ? 0.7 : 0.72, 0], [wk ? 0.88 : 0.87, 0.5, 0.74], [0, 0, 0], { ol: 0.04 });       // calça do macacão
    k.s(BLUE, [0, 1.12, -0.6], [0.4, 0.3, 0.14], [0, 0, 0], { ol: 0.03 });                                  // peitilho
    for (const s2 of [-1, 1]) { k.between(k.G.cyl, BLUE, [s2 * 0.3, 1.3, -0.62], [s2 * 0.46, 1.6, -0.3], 0.07); k.s('#ffd23f', [s2 * 0.26, 1.24, -0.72], [0.07, 0.07, 0.04], [0, 0, 0], { ol: 0.02 }); }
    const H = { c: [0, 2.48, 0], s: [1.45, 1.08, 1.1] };
    k.s(W, H.c, H.s, [0, 0, 0], { ol: true });
    for (const s of [-1, 1]) k.ear(W, [s * 0.82, 3.18, 0.05], [s * 1.12, 3.82, 0.02], 0.5);
    for (const s of [-1, 1]) k.dot(INK, H, s * 0.58, -0.02, [0.105, 0.16, 0.06]);
    k.dot('#ffcf33', H, 0, -0.24, [0.15, 0.1, 0.08], 0, { ol: 0.035 });
    whiskers(k, H, INK);
    // laço vermelho sobre a orelha esquerda dela (lado -x)
    const c = [-0.98, 3.42, -0.3];
    for (const s of [-1, 1]) { k.s('#e5135a', [c[0] + s * 0.36, c[1] + s * 0.02, c[2]], [0.38, 0.3, 0.18], [0, 0, s * 0.18], { ol: 0.05 }); k.s('#b80e47', [c[0] + s * 0.36, c[1] + s * 0.02, c[2] - 0.13], [0.13, 0.1, 0.06]); }
    k.s('#e5135a', c, [0.17, 0.17, 0.17], [0, 0, 0], { ol: 0.05 });
    return 3.95;
  },
  melody(k) {
    const P = '#f5a0b8', W = '#ffffff', INK = '#3a2a2a';
    seated(k, { body: W, limbs: W, trunk: [0.82, 0.82, 0.72] });
    k.s(W, [0, 0.7, 0.62], [0.2, 0.2, 0.2], [0, 0, 0], { ol: true }); // rabinho
    const H = { c: [0, 2.5, 0], s: [1.32, 1.2, 1.18] };
    k.s(P, H.c, H.s, [0, 0, 0], { ol: true }); // capuz
    k.s(W, [0, 2.36, -0.56], [1.02, 0.88, 0.7]); // rosto
    const F = { c: [0, 2.36, -0.56], s: [1.02, 0.88, 0.7] };
    // orelhas do capuz: esquerda em pé, direita dobrada para trás
    k.s(P, [-0.52, 4.05, 0.1], [0.32, 0.95, 0.26], [0.1, 0, 0.12], { ol: true });
    k.s('#ffd3e0', [-0.52, 4.05, -0.14], [0.16, 0.7, 0.08], [0.1, 0, 0.12]);
    k.s(P, [0.52, 3.72, 0.1], [0.32, 0.62, 0.26], [0, 0, -0.18], { ol: true });
    k.s(P, [0.92, 4.08, 0.45], [0.3, 0.55, 0.24], [0.9, 0, -0.9], { ol: true });
    flower(k, [0.92, 3.28, -0.62], '#ffffff', '#ffd23f', 0.17);
    for (const s of [-1, 1]) k.dot(INK, F, s * 0.4, 0.02, [0.09, 0.14, 0.05]);
    k.dot('#ffcf33', F, 0, -0.2, [0.13, 0.09, 0.07], 0, { ol: 0.03 });
    for (const s of [-1, 1]) k.dot('#ffb8cc', F, s * 0.62, -0.26, [0.15, 0.08, 0.03]);
    return 4.9;
  },
  kuromi(k) {
    const B = '#2f2a35', W = '#ffffff', PK = '#f7a3c0', INK = '#1d1820';
    seated(k, { body: W, limbs: W, trunk: [0.8, 0.8, 0.7] });
    // rabo de diabinho
    k.p(k.G.arc, B, [0, 0.62, 0.78], [0.42, 0.42, 1.6], [0, Math.PI / 2, 0]);
    k.between(k.G.cone, B, [0, 1.0, 0.9], [0, 1.32, 1.12], 0.22, { ol: 0.04 });
    const H = { c: [0, 2.5, 0], s: [1.34, 1.2, 1.18] };
    k.s(B, H.c, H.s, [0, 0, 0], { ol: true }); // capuz de bobo da corte
    const F = { c: [0, 2.3, -0.58], s: [0.98, 0.82, 0.68] };
    k.s(W, F.c, F.s);
    for (const s of [-1, 1]) {
      k.ear(B, [s * 0.75, 3.2, 0.05], [s * 1.75, 4.25, 0.1], 0.46);
      k.s(B, [s * 1.82, 4.32, 0.1], [0.17, 0.17, 0.17], [0, 0, 0], { ol: 0.04 }); // bolinha na ponta
      k.s(PK, [s * 0.92, 1.72, -0.72], [0.15, 0.15, 0.15], [0, 0, 0], { ol: 0.04 }); // pompons rosa
    }
    // caveira rosa na testa
    const sk = k.front(H, 0, 0.6, 0.02);
    k.s(PK, sk, [0.3, 0.26, 0.1], [0, 0, 0], { ol: 0.03 });
    k.s(PK, [sk[0], sk[1] - 0.2, sk[2] + 0.02], [0.17, 0.1, 0.08]);
    for (const s of [-1, 1]) k.s(INK, [sk[0] + s * 0.11, sk[1] + 0.02, sk[2] - 0.08], [0.06, 0.065, 0.03]);
    for (const s of [-1, 1]) { k.dot(INK, F, s * 0.38, 0.04, [0.09, 0.13, 0.05]); k.p(k.G.box, INK, k.front(F, s * 0.5, 0.17, 0.01), [0.14, 0.03, 0.03], [0, 0, -s * 0.5]); }
    k.dot(PK, F, 0, -0.16, [0.085, 0.06, 0.05], 0, { ol: 0.025 });
    k.p(k.G.arc, INK, k.front(F, 0.02, -0.3, 0.01), [0.12, 0.08, 0.25], [0, 0, Math.PI + 0.25]);
    return 4.6;
  },
  cinnamoroll(k) {
    const W = '#ffffff', BL = '#4f9fe0';
    seated(k, { body: W, limbs: W, trunk: [0.82, 0.8, 0.74] });
    // rabinho em forma de rolinho de canela
    k.p(k.G.torus, W, [0, 0.9, 0.78], [0.24, 0.24, 0.4], [0, Math.PI / 2, 0], { ol: 0.04 });
    k.s(W, [0, 0.9, 0.78], [0.12, 0.12, 0.12]);
    const H = { c: [0, 2.42, 0], s: [1.3, 1.08, 1.12] };
    k.s(W, H.c, H.s, [0, 0, 0], { ol: true });
    for (const s of [-1, 1]) k.s(W, [s * 1.75, 2.58, 0.05], [1.22, 0.27, 0.55], [0, 0, -s * 0.16], { ol: true });
    for (const s of [-1, 1]) { k.dot(BL, H, s * 0.45, 0.0, [0.1, 0.135, 0.06]); k.dot('#ffffff', H, s * 0.45 - 0.03, 0.05, [0.035, 0.035, 0.02], 0.04); }
    for (const s of [-1, 1]) k.dot('#ffb3c6', H, s * 0.82, -0.2, [0.17, 0.09, 0.04]);
    omega(k, H, -0.24, '#7fb7e0', 0.07);
    return 3.6;
  },
  pompompurin(k) {
    const Y = '#fbe7a1', BR = '#7b3a2c';
    seated(k, { body: Y, limbs: Y, trunk: [0.92, 0.88, 0.8] });
    k.s(Y, [0, 0.55, 0.62], [0.32, 0.3, 0.3], [0, 0, 0], { ol: true }); // bumbum/rabinho
    const H = { c: [0, 2.5, 0], s: [1.38, 1.05, 1.12] };
    k.s(Y, H.c, H.s, [0, 0, 0], { ol: true });
    for (const s of [-1, 1]) k.s(Y, [s * 1.32, 2.2, 0.0], [0.33, 0.78, 0.3], [0, 0, s * 0.12], { ol: true }); // orelhas caídas
    k.s(BR, [0.08, 3.42, 0.05], [0.95, 0.24, 0.9], [0, 0, 0.12], { ol: 0.05 }); // boina
    k.between(k.G.cyl, BR, [0.15, 3.6, 0.05], [0.2, 3.82, 0.05], 0.06);
    for (const s of [-1, 1]) k.dot('#3a2220', H, s * 0.5, 0.02, [0.075, 0.085, 0.05]);
    k.dot(BR, H, 0, -0.14, [0.07, 0.05, 0.04]);
    omega(k, H, -0.28, BR, 0.09);
    return 3.95;
  },
  pochacco(k) {
    const W = '#ffffff', B = '#2b2326', R = '#e8323c';
    seated(k, { body: R, limbs: W, arm: W, trunk: [0.8, 0.74, 0.68] });
    const H = { c: [0, 2.4, 0], s: [1.2, 1.1, 1.1] };
    k.s(W, H.c, H.s, [0, 0, 0], { ol: true });
    k.s(B, [-1.45, 2.85, 0.05], [0.72, 0.24, 0.3], [0, 0, 0.32], { ol: true }); // orelhas pretas para os lados
    k.s(B, [1.45, 2.85, 0.05], [0.72, 0.24, 0.3], [0, 0, -0.32], { ol: true });
    k.p(k.G.arc, B, [0.05, 3.52, 0], [0.16, 0.2, 0.5], [0, Math.PI / 2, -0.3]); // topete
    for (const s of [-1, 1]) k.dot(B, H, s * 0.4, 0.0, [0.075, 0.09, 0.05]);
    k.dot(B, H, 0, -0.2, [0.1, 0.07, 0.05]);
    k.p(k.G.arc, B, k.front(H, 0, -0.32, 0.01), [0.08, 0.06, 0.25], [0, 0, Math.PI]);
    return 3.6;
  },
  keroppi(k) {
    const G = '#bcd63c', INK = '#4a2a1a';
    seated(k, { body: G, limbs: G, arm: G, trunk: [0.82, 0.76, 0.7] });
    k.s('#eaf7c9', [0, 0.86, -0.5], [0.5, 0.5, 0.3]); // barriga clarinha
    const H = { c: [0, 2.3, 0], s: [1.48, 0.9, 1.1] };
    k.s(G, H.c, H.s, [0, 0, 0], { ol: true });
    for (const s of [-1, 1]) {
      k.s('#ffffff', [s * 0.58, 3.05, -0.32], [0.55, 0.55, 0.5], [0, 0, 0], { ol: true });
      k.s(INK, [s * 0.52, 3.0, -0.78], [0.25, 0.27, 0.12]);
      k.s('#ffffff', [s * 0.47, 3.08, -0.88], [0.07, 0.07, 0.03]);
      k.dot('#f6a7b9', H, s * 0.95, -0.15, [0.22, 0.2, 0.05]);
    }
    for (const s of [-1, 1]) k.between(k.G.cyl, INK, k.front(H, 0, -0.32, 0.01), k.front(H, s * 0.2, -0.18, 0.01), 0.035);
    return 3.65;
  },
  badtzmaru(k) {
    const B = '#26222a', Y = '#f8c62c', W = '#ffffff', INK = '#140b07';
    seated(k, { body: B, limbs: B, hand: B, feet: Y, trunk: [0.86, 0.84, 0.74] });
    k.s(W, [0, 0.85, -0.42], [0.58, 0.62, 0.4]); // barriga branca
    const H = { c: [0, 2.45, 0], s: [1.2, 1.12, 1.1] };
    k.s(B, H.c, H.s, [0, 0, 0], { ol: true });
    const spikes = [[-0.9, 3.15, 0.55, -0.55], [-0.55, 3.35, 0.72, -0.3], [-0.18, 3.45, 0.82, -0.1], [0.18, 3.45, 0.82, 0.1], [0.55, 3.35, 0.72, 0.3], [0.9, 3.15, 0.55, 0.55], [0, 3.35, 0.7, 0]];
    for (const [x, y, h, t] of spikes) { const z = x === 0 ? 0.5 : 0.08; k.between(k.G.cone, B, [x, y, z], [x + Math.sin(t) * h, y + Math.cos(t) * h, z], 0.24, { ol: 0.04 }); }
    for (const s of [-1, 1]) { // olhos brancos semicerrados, olhando para cima
      const e = k.dot(W, H, s * 0.38, 0.12, [0.3, 0.24, 0.1], 0.02, { ol: 0.035 });
      k.p(k.G.box, B, [e.position.x, e.position.y + 0.15, e.position.z - 0.02], [0.66, 0.2, 0.16]);
      k.s(INK, [e.position.x - s * 0.02, e.position.y + 0.02, e.position.z - 0.08], [0.09, 0.09, 0.04]);
    }
    k.between(k.G.cone, Y, k.front(H, 0, -0.2, -0.05), k.front(H, 0, -0.42, 0.38), 0.3, { ol: 0.04 }); // bico
    return 4.1;
  },
  littletwinstars(k) {
    const Y = '#ffd84a';
    k.p(k.G.star, Y, [0, 0.38, 0], [1.55, 1.55, 0.9], [-Math.PI / 2, 0, 0], { ol: 0.05 }); // estrela-assento
    const twin = (x, hair, robe, long) => {
      const g = new THREE.Group(); g.position.set(x, 0.55, 0); g.scale.setScalar(0.66); g.rotation.y = -x * 0.12; k.root.add(g);
      const kk = Object.create(k); kk.root = g;
      seated(kk, { body: robe, limbs: '#ffe9de', arm: robe, hand: '#ffe9de', trunk: [0.78, 0.8, 0.7] });
      const H = { c: [0, 2.4, 0], s: [1.08, 1.04, 1.04] };
      kk.s('#ffe9de', H.c, H.s, [0, 0, 0], { ol: true });
      kk.p(kk.G.hemi, hair, [0, 2.5, 0.08], [1.16, 1.12, 1.14], [0.6, 0, 0], { ol: true });
      if (long) for (const s of [-1, 1]) kk.s(hair, [s * 0.92, 1.95, 0.3], [0.38, 1.05, 0.5], [0, 0, s * 0.12], { ol: true });
      else kk.s(hair, [0, 3.5, 0.3], [0.24, 0.24, 0.24], [0, 0, 0], { ol: true });
      for (const s of [-1, 1]) { kk.dot('#2b1b24', H, s * 0.36, -0.06, [0.075, 0.1, 0.04]); kk.dot('#ffb3c6', H, s * 0.62, -0.28, [0.13, 0.07, 0.03]); }
      kk.p(kk.G.star, Y, [long ? 0.55 : -0.55, 3.45, -0.1], [0.24, 0.24, 0.24], [0, 0, 0.2], { ol: 0.04 });
    };
    twin(-0.92, '#9fd6f2', '#ffffff', false); // Kiki
    twin(0.92, '#f7b2cf', '#ffd0e2', true);   // Lala
    return 3.0;
  },
  gudetama(k) {
    const Y = '#f5b52e', INK = '#3a2220';
    k.s('#fbfaf6', [0.1, 0.16, 0], [1.55, 0.16, 1.15], [0, 0.3, 0], { ol: 0.05 }); // clara
    k.s(Y, [0, 0.46, 0], [1.25, 0.36, 0.68], [0, 0.12, 0.04], { ol: 0.05 }); // gema deitada, alongada
    k.s(Y, [-0.62, 0.5, -0.08], [0.6, 0.4, 0.58], [0, 0, 0], { ol: 0.05 });   // "cabeça" mais alta
    k.s(Y, [1.05, 0.5, 0.1], [0.34, 0.27, 0.34], [0, 0, 0], { ol: 0.04 });     // bumbum
    k.between(k.G.cyl, '#d98f17', [1.36, 0.5, 0.1], [1.36, 0.62, 0.1], 0.02);
    const H = { c: [-0.62, 0.5, -0.08], s: [0.6, 0.4, 0.58] };
    for (const s of [-1, 1]) k.p(k.G.arc, INK, k.front(H, s * 0.2 - 0.05, 0.02, 0.01), [0.09, 0.05, 0.25], [0, 0, Math.PI]);
    k.s(INK, k.front(H, -0.05, -0.14, 0.0), [0.045, 0.032, 0.03]);
    return 1.0;
  },
  tuxedosam(k) {
    const BL = '#3a9ee0', W = '#ffffff', Y = '#f8c62c', INK = '#16223a';
    // pinguim bem gordinho: cabeça e corpo quase numa peça só
    k.s(BL, [0, 1.55, 0], [1.48, 1.58, 1.32], [0, 0, 0], { ol: true });
    k.s(W, [0, 1.25, -0.52], [1.08, 1.12, 0.92]);
    for (const s of [-1, 1]) {
      k.s(BL, [s * 1.38, 1.4, 0], [0.26, 0.75, 0.42], [0, 0, s * 0.55], { ol: true }); // nadadeiras
      k.s(Y, [s * 0.5, 0.18, -0.78], [0.4, 0.15, 0.5], [0, s * 0.2, 0], { ol: 0.04 }); // pés
    }
    const H = { c: [0, 1.72, 0], s: [1.48, 1.4, 1.32] };
    for (const s of [-1, 1]) { k.dot(INK, H, s * 0.42, 0.42, [0.1, 0.12, 0.05]); k.dot(W, H, s * 0.42 - 0.03, 0.47, [0.03, 0.03, 0.02], 0.04); }
    k.s(Y, k.front(H, 0, 0.1, 0.16), [0.52, 0.18, 0.34], [0, 0, 0], { ol: 0.04 }); // bico largo
    for (const s of [-1, 1]) k.between(k.G.cone, '#e8323c', [s * 0.46, 1.38, -1.42], [0, 1.38, -1.52], 0.22, { ol: 0.04 }); // gravata-borboleta
    k.s('#e8323c', [0, 1.38, -1.55], [0.1, 0.1, 0.08], [0, 0, 0], { ol: 0.03 });
    // chapéu de marinheiro branco com faixa azul
    k.p(k.G.cyl, W, [0.15, 3.12, 0.1], [0.62, 0.42, 0.62], [-0.1, 0, -0.18], { ol: 0.04 });
    k.p(k.G.cyl, '#2e5aa8', [0.16, 2.98, 0.1], [0.65, 0.13, 0.65], [-0.1, 0, -0.18]);
    k.p(k.G.hemi, W, [0.2, 3.32, 0.12], [0.6, 0.22, 0.6], [-0.1, 0, -0.18]);
    return 3.55;
  },
  hangyodon(k) {
    const T = '#5fc3c9', BL = '#3d8fd8', PK = '#f2a1b6', INK = '#2b2730';
    seated(k, { body: T, limbs: T, trunk: [0.86, 0.82, 0.74] });
    k.s('#a8e3e3', [0, 0.85, -0.45], [0.55, 0.55, 0.36]);
    const H = { c: [0, 2.45, 0], s: [1.3, 1.18, 1.1] };
    k.s(T, H.c, H.s, [0, 0, 0], { ol: true });
    for (let i = -1; i <= 1; i++) k.s(BL, [i * 0.32, 3.55 - Math.abs(i) * 0.08, 0.2], [0.24, 0.42, 0.16], [0, 0, -i * 0.35], { ol: 0.04 }); // crista
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.s(BL, [s * (1.35 + i * 0.05), 2.3 + (i - 1) * 0.22, 0.05], [0.32, 0.12, 0.12], [0, 0, s * (i - 1) * 0.35], { ol: 0.035 }); // barbatanas
    for (const s of [-1, 1]) { const e = k.dot('#ffffff', H, s * 0.42, 0.28, [0.3, 0.34, 0.12], 0.02, { ol: 0.04 }); k.s('#4a2a1a', [e.position.x - s * 0.04, e.position.y - 0.04, e.position.z - 0.1], [0.12, 0.13, 0.05]); }
    k.s(PK, k.front(H, 0, -0.38, 0.06), [0.78, 0.24, 0.3], [0, 0, 0], { ol: 0.04 }); // lábios grandes
    k.p(k.G.box, '#c97089', k.front(H, 0, -0.38, 0.32), [1.2, 0.03, 0.03]);
    return 4.0;
  }
};

export function buildFigure(id, level, mat, outlineMat, outlineColor, opts = {}) {
  const k = new Kit(geoKit(level), mat, outlineColor, outlineMat);
  if (opts.pose === 'walk' && !NO_WALK.has(id)) k.pose = 'walk';
  const height = BUILD[id](k);
  if (!k.walkLegs) { k.root.userData.height = height; return k.root; }
  // monta a figura em pé: pernas curtinhas e gordinhas (chibi), com articulação no quadril
  const LEG = 0.27, outer = new THREE.Group();
  const body = new THREE.Group(); body.position.y = LEG; body.add(k.root); outer.add(body);
  const legs = [];
  for (const sd of [-1, 1]) {
    const hip = LEG + 0.36;
    const g = new THREE.Group(); g.position.set(sd * 0.34, hip, 0.02); outer.add(g);
    k.limb(k.walkLegs.limbs, [0, 0, 0], [0, -(hip - 0.28), 0], 0.3, { ol: true, parent: g });
    k.s(k.walkLegs.feet, [0, -(hip - 0.2), -0.1], [0.34, 0.24, 0.44], [0, 0, 0], { ol: true, parent: g });
    g.userData.hip = hip;
    legs.push(g);
  }
  outer.userData = { height: height + LEG, legs, arms: k.arms, body };
  return outer;
}
const NO_WALK = new Set(['gudetama', 'littletwinstars']);

// ---------- animação de caminhada (usada no mapa e nos testes) ----------
// phase: ciclo do passo em radianos (avança conforme a distância andada); blend: 0 parado … 1 andando
export function animateWalker(fig, phase, blend, t = 0) {
  const u = fig.userData, legs = u.legs || [], arms = u.arms || [], body = u.body || fig;
  const s = Math.sin(phase), c = Math.cos(phase);
  // pernas: balanço no quadril + levanta o pé que está indo à frente
  legs.forEach((g, i) => {
    const sd = i ? -1 : 1, sw = s * sd;
    g.rotation.x = -sw * 0.72 * blend;
    g.position.y = g.userData.hip + Math.max(0, -c * sd) * 0.14 * blend;
  });
  // quique de dois tempos (a cada passo), gingado e torção leve do tronco
  const bob = (1 - Math.cos(phase * 2)) * 0.5;
  const breathe = Math.sin(t * 2.1) * 0.012 * (1 - blend);
  if (body !== fig) {
    body.position.y = 0.27 + bob * 0.1 * blend;
    body.rotation.set(-0.07 * blend + Math.sin(phase * 2) * 0.02 * blend, s * 0.09 * blend, -s * 0.06 * blend + Math.sin(t * 1.3) * 0.02 * (1 - blend));
    body.scale.set(1 - breathe * 0.5, 1 + breathe, 1 - breathe * 0.5);
  } else {
    // personagens sem pernas (Gudetama, Little Twin Stars, Tuxedosam): passinhos gingados
    fig.position.y = bob * 0.18 * blend;
    fig.rotation.set(-0.05 * blend, 0, -s * 0.1 * blend);
  }
  // braços: balançam ao contrário das pernas, com leve abertura; parados, ficam soltos
  arms.forEach((g, i) => {
    const sd = i ? -1 : 1;
    g.rotation.x = s * sd * 0.7 * blend;
    g.rotation.z = -sd * (0.1 + 0.06 * blend) + (1 - blend) * Math.sin(t * 2.1 + i) * 0.03 * -sd;
  });
}
