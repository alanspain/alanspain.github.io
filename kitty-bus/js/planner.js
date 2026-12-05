// Traçador de trajetos: RAPTOR simples sobre a tabela horária (até 3 ônibus),
// com caminhada no início, nas baldeações e no fim.
import { haversine, trajetoPoly, cuiabaNow } from './data.js';

const WALK_MPS = 1.2;        // ~4,3 km/h
const DETOUR = 1.25;         // ruas não são linha reta
const MAX_ACCESS = 1200;     // m até o 1º ponto / do último ponto
const MAX_TRANSFER = 300;    // m entre pontos numa baldeação
const TRANSFER_BUFFER = 60;  // s de folga para trocar de ônibus
const ROUNDS = 3;

export const walkSec = (m) => (m * DETOUR) / WALK_MPS;

// ---------- índices (uma vez por rede) ----------
let IDX = null;
function index(r) {
  if (IDX?.r === r) return IDX;
  // grade de ~250 m para achar pontos vizinhos rápido
  const cell = 0.0025, grid = new Map(), key = (la, ln) => `${Math.floor(la / cell)}:${Math.floor(ln / cell)}`;
  for (const s of r.stops) { const k = key(s.lat, s.lng); (grid.get(k) || grid.set(k, []).get(k)).push(s.i); }
  const near = (lat, lng, radius) => {
    const out = [], n = Math.ceil(radius / 270) + 1, ci = Math.floor(lat / cell), cj = Math.floor(lng / cell);
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
      for (const i of grid.get(`${ci + a}:${cj + b}`) || []) { const s = r.stops[i]; const d = haversine(lat, lng, s.lat, s.lng); if (d <= radius) out.push([i, d]); }
    }
    return out;
  };
  const transfers = new Map();
  const transfersOf = (i) => { if (!transfers.has(i)) { const s = r.stops[i]; transfers.set(i, near(s.lat, s.lng, MAX_TRANSFER).filter(([j]) => j !== i)); } return transfers.get(i); };
  IDX = { r, near, transfersOf, deps: new Map() };
  return IDX;
}

// viagens de um trajeto hoje ({d: saída em s desde a meia-noite, T: tempos por parada}), ordenadas;
// inclui as que começaram ontem e viraram a noite. maxT[pos] = maior tempo até cada parada.
function departures(ix, t, now) {
  const k = `${t.i}|${now.dayType}|${now.prevDayType}`;
  if (ix.deps.has(k)) return ix.deps.get(k);
  const list = [];
  for (const r of t.horarios?.[now.prevDayType] || []) if (r.d + r.T[r.T.length - 1] > 86400) list.push({ d: r.d - 86400, T: r.T });
  for (const r of t.horarios?.[now.dayType] || []) list.push(r);
  list.sort((a, b) => a.d - b.d);
  const maxT = t.stopsIdx.map((_, pos) => list.reduce((m, r) => Math.max(m, r.T[pos] ?? 0), 0));
  const out = { list, maxT };
  ix.deps.set(k, out);
  return out;
}
// viagem que passa mais cedo na parada pos a partir de "ready"
function firstTripAt(deps, pos, ready) {
  const { list, maxT } = deps, lim = ready - maxT[pos];
  let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].d < lim) lo = m + 1; else hi = m; }
  let best = null, bt = Infinity;
  for (let i = lo; i < list.length; i++) {
    const r = list[i]; if (r.d >= bt) break;
    const at = r.d + r.T[pos]; if (at >= ready && at < bt) { bt = at; best = r; }
  }
  return best;
}

// ---------- busca ----------
export function plan(r, from, to, opts = {}) {
  const ix = index(r), now = opts.now || cuiabaNow(), t0 = opts.startSec ?? now.sec;
  const N = r.stops.length;
  const direct = haversine(from.lat, from.lng, to.lat, to.lng);
  const egress = new Map(ix.near(to.lat, to.lng, MAX_ACCESS).map(([i, d]) => [i, d]));

  const tau = [], par = [], best = new Float64Array(N).fill(Infinity);
  tau[0] = new Float64Array(N).fill(Infinity); par[0] = new Array(N);
  let marked = new Set();
  for (const [i, d] of ix.near(from.lat, from.lng, MAX_ACCESS)) {
    const a = t0 + walkSec(d); tau[0][i] = a; best[i] = a; par[0][i] = { type: 'access', dist: d }; marked.add(i);
  }
  let bestTarget = direct < 3500 ? t0 + walkSec(direct) : Infinity;

  for (let k = 1; k <= ROUNDS && marked.size; k++) {
    tau[k] = new Float64Array(N).fill(Infinity); par[k] = new Array(N);
    // rotas que passam por pontos marcados, a partir da 1ª posição marcada
    const routes = new Map();
    for (const s of marked) for (const { t, pos } of r.stops[s].refs) if (!routes.has(t) || routes.get(t) > pos) routes.set(t, pos);
    const reached = new Set();
    for (const [ti, p0] of routes) {
      const t = r.trajetos[ti];
      if (!t.horarios || t.times.length < 2) continue;
      const deps = departures(ix, t, now);
      if (!deps.list.length) continue;
      let dep = null, board = -1; // dep = viagem em que estamos
      for (let pos = p0; pos < t.stopsIdx.length; pos++) {
        const s = t.stopsIdx[pos];
        if (dep != null) {
          const arr = dep.d + dep.T[pos];
          if (arr < best[s] && arr < bestTarget) {
            tau[k][s] = arr; best[s] = arr; par[k][s] = { type: 'bus', t: ti, board, alight: pos, dep }; reached.add(s);
          }
        }
        const prev = tau[k - 1][s];
        const ready = prev + (k > 1 ? TRANSFER_BUFFER : 0);
        if (prev < Infinity && (dep == null || ready <= dep.d + dep.T[pos])) {
          const nd = firstTripAt(deps, pos, ready);
          if (nd && (dep == null || nd.d + nd.T[pos] < dep.d + dep.T[pos])) { dep = nd; board = pos; }
        }
      }
    }
    // caminhada entre pontos próximos (baldeação a pé)
    const next = new Set(reached);
    for (const s of reached) for (const [j, d] of ix.transfersOf(s)) {
      const a = tau[k][s] + walkSec(d);
      if (a < best[j] && a < tau[k][j]) { tau[k][j] = a; best[j] = a; par[k][j] = { type: 'walk', from: s, dist: d }; next.add(j); }
    }
    for (const s of next) { const d = egress.get(s); if (d != null) bestTarget = Math.min(bestTarget, tau[k][s] + walkSec(d)); }
    marked = next;
  }

  // melhores chegadas por número de ônibus (fronteira de Pareto)
  const journeys = [];
  let lastArr = Infinity;
  for (let k = 1; k < tau.length; k++) {
    let bs = -1, ba = Infinity;
    for (const [s, d] of egress) { const a = tau[k][s] + walkSec(d); if (a < ba) { ba = a; bs = s; } }
    if (bs < 0 || ba >= lastArr - 60) continue;
    lastArr = ba;
    journeys.push(rebuild(r, tau, par, k, bs, egress.get(bs), from, to, t0));
  }
  if (direct < 3500 && (walkSec(direct) <= 25 * 60 || !journeys.length)) journeys.push(walkOnly(from, to, direct, t0));
  return journeys.sort((a, b) => a.arrive - b.arrive);
}

function rebuild(r, tau, par, k, s, egressDist, from, to, t0) {
  const legs = [];
  const st = (i) => r.stops[i];
  legs.unshift({ type: 'walk', from: { lat: st(s).lat, lng: st(s).lng, nome: st(s).nome }, to: { ...to }, dist: egressDist, sec: walkSec(egressDist), end: true });
  let round = k;
  while (round > 0) {
    const p = par[round][s];
    if (p.type === 'walk') {
      legs.unshift({ type: 'walk', from: { lat: st(p.from).lat, lng: st(p.from).lng, nome: st(p.from).nome }, to: { lat: st(s).lat, lng: st(s).lng, nome: st(s).nome }, dist: p.dist, sec: walkSec(p.dist) });
      s = p.from; continue;
    }
    const t = r.trajetos[p.t], bStop = t.stopsIdx[p.board];
    legs.unshift({
      type: 'bus', trajeto: t, line: t.line, headsign: t.headsign,
      fromStop: st(bStop), toStop: st(s), board: p.board, alight: p.alight,
      depart: p.dep.d + p.dep.T[p.board], arrive: p.dep.d + p.dep.T[p.alight], stops: p.alight - p.board, times: p.dep.T,
      coords: slice(t, p.board, p.alight)
    });
    s = bStop; round--;
  }
  const a = par[0][s];
  legs.unshift({ type: 'walk', from: { ...from }, to: { lat: st(s).lat, lng: st(s).lng, nome: st(s).nome }, dist: a.dist, sec: walkSec(a.dist), start: true });
  // horários de cada perna e espera no ponto
  let clock = t0;
  for (const l of legs) {
    if (l.type === 'walk') { l.depart = clock; clock += l.sec; l.arrive = clock; }
    else { l.wait = Math.max(0, l.depart - clock); clock = l.arrive; }
  }
  // sai de casa o mais tarde possível sem perder o 1º ônibus
  const firstBus = legs.find((l) => l.type === 'bus');
  const lead = firstBus ? Math.max(0, firstBus.wait - 120) : 0;
  if (lead) { legs[0].depart += lead; legs[0].arrive += lead; firstBus.wait -= lead; }
  const clean = legs.filter((l) => l.type === 'bus' || l.dist > 25 || l.start || l.end);
  const busLegs = clean.filter((l) => l.type === 'bus');
  return {
    legs: clean, leave: clean[0].depart, arrive: clock, buses: busLegs.length,
    walkTotal: clean.filter((l) => l.type === 'walk').reduce((a, l) => a + l.dist, 0)
  };
}

function walkOnly(from, to, d, t0) {
  return { legs: [{ type: 'walk', from: { ...from }, to: { ...to }, dist: d, sec: walkSec(d), depart: t0, arrive: t0 + walkSec(d), start: true, end: true }], leave: t0, arrive: t0 + walkSec(d), buses: 0, walkTotal: d };
}

// trecho do traçado entre duas paradas do trajeto
function slice(t, a, b) {
  const p = trajetoPoly(t);
  if (p.coords.length < 2) return [];
  const toM = (pos) => (t.len ? (t.dist[pos] / t.len) * p.total : t.dist[pos]);
  const m1 = toM(a), m2 = toM(b), out = [];
  const at = (m) => {
    let lo = 0, hi = p.cum.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p.cum[mid] <= m) lo = mid; else hi = mid; }
    const f = (m - p.cum[lo]) / ((p.cum[hi] - p.cum[lo]) || 1), [x1, y1] = p.coords[lo], [x2, y2] = p.coords[hi];
    return { pt: [x1 + (x2 - x1) * f, y1 + (y2 - y1) * f], lo };
  };
  const A = at(m1), B = at(m2);
  out.push(A.pt);
  for (let i = A.lo + 1; i <= B.lo; i++) out.push(p.coords[i]);
  out.push(B.pt);
  return out;
}

// ---------- busca de lugares ----------
const LUGARES_URL = 'https://pontoos.com.br/data/lugares.json';
let places = null, placesP = null;
export function loadPlaces(r) {
  if (places) return Promise.resolve(places);
  placesP ||= fetch(LUGARES_URL).then((res) => (res.ok ? res.json() : { p: [] })).catch(() => ({ p: [] })).then((j) => {
    const list = [];
    for (const [nome, la, ln, , , rua, alias] of j.p || []) list.push({ nome, sub: rua || '', lat: la / 1e5, lng: ln / 1e5, kind: 'lugar', key: norm(`${nome} ${alias || ''} ${rua || ''}`) });
    for (const s of r.stops) list.push({ nome: s.nome, sub: (s.endereco || '').split(',').slice(0, 2).join(','), lat: s.lat, lng: s.lng, kind: 'ponto', key: norm(`${s.nome} ${s.endereco || ''}`) });
    places = list; return list;
  });
  return placesP;
}
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function searchPlaces(q, ref, limit = 8) {
  const words = norm(q).split(' ').filter(Boolean);
  if (!places || !words.length) return [];
  const out = [];
  for (const p of places) {
    let ok = true, score = 0;
    for (const w of words) { const i = p.key.indexOf(w); if (i < 0) { ok = false; break; } score += i === 0 || p.key[i - 1] === ' ' ? 2 : 1; }
    if (!ok) continue;
    if (p.key.startsWith(words.join(' '))) score += 3;
    if (p.kind === 'lugar') score += 0.5;
    const d = ref ? haversine(ref.lat, ref.lng, p.lat, p.lng) : 0;
    out.push({ ...p, score: score - d / 15000, dist: d });
  }
  out.sort((a, b) => b.score - a.score);
  const seen = new Set();
  return out.filter((p) => { const k = p.nome + '|' + Math.round(p.lat * 2000); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, limit);
}

// endereços (rua, número) pelo Photon/OSM, restrito à Grande Cuiabá
export async function searchAddress(q, signal) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=default&limit=6&bbox=-56.35,-15.85,-55.85,-15.4`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const j = await res.json();
  return (j.features || []).map((f) => {
    const p = f.properties || {}, [lng, lat] = f.geometry.coordinates;
    const nome = p.name || [p.street, p.housenumber].filter(Boolean).join(', ');
    const sub = [p.name && p.street, p.housenumber && p.name ? p.housenumber : '', p.district || p.locality, p.city].filter(Boolean).join(', ');
    return { nome, sub, lat, lng, kind: 'endereco' };
  }).filter((p) => p.nome);
}

// ---------- caminhada pelas ruas (OSRM a pé, servidor público da FOSSGIS) ----------
const walkCache = new Map();
const DIRS = { left: 'à esquerda', right: 'à direita', 'slight left': 'levemente à esquerda', 'slight right': 'levemente à direita', 'sharp left': 'acentuadamente à esquerda', 'sharp right': 'acentuadamente à direita', straight: 'em frente', uturn: 'e retorne' };
const CARD = (b) => ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'][Math.round(b / 45) % 8];
function stepText(s, i) {
  const m = s.maneuver || {}, rua = s.name ? `<b>${escH(s.name)}</b>` : '', dir = DIRS[m.modifier] || '';
  if (m.type === 'depart') return rua ? `Saia sentido ${CARD(m.bearing_after || 0)} pela ${rua}` : `Saia sentido ${CARD(m.bearing_after || 0)}`;
  if (m.type === 'arrive') return null;
  if (m.type === 'roundabout' || m.type === 'rotary') return `Na rotatória, pegue a ${m.exit || 1}ª saída${rua ? ' para a ' + rua : ''}`;
  if (m.modifier === 'straight' || m.type === 'new name' || m.type === 'continue') return rua ? `Continue pela ${rua}` : 'Continue em frente';
  if (m.type === 'end of road' || m.type === 'turn' || m.type === 'fork' || m.type === 'merge' || m.type === 'on ramp' || m.type === 'off ramp')
    return `Vire ${dir}${rua ? ' na ' + rua : ''}`;
  return rua ? `Siga ${dir} pela ${rua}` : `Siga ${dir}`.trim();
}
const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function walkRoute(a, b) {
  const key = [a.lng, a.lat, b.lng, b.lat].map((v) => v.toFixed(5)).join(',');
  if (walkCache.has(key)) return walkCache.get(key);
  const p = (async () => {
    const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson&steps=true`;
    const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const r = (await res.json()).routes?.[0];
    if (!r) throw new Error('sem rota');
    const steps = [];
    for (const [i, s] of (r.legs?.[0]?.steps || []).entries()) {
      const text = stepText(s, i);
      if (!text) continue;
      const prev = steps[steps.length - 1];
      if (prev && s.distance < 8 && !s.name) { prev.dist += s.distance; continue; } // junta pedacinhos sem nome
      steps.push({ text, dist: s.distance });
    }
    return { coords: r.geometry.coordinates, dist: r.distance, sec: r.duration, steps };
  })();
  walkCache.set(key, p);
  p.catch(() => walkCache.delete(key));
  return p;
}
