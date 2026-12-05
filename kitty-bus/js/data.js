// Dados da rede de Cuiabá/VG + estimativa de posição pela tabela horária.
// Fonte: GTFS oficial da MTU convertido por tools/build_rede.py em data/rede.json (hospedado junto com o app).
// Cada viagem tem o seu próprio tempo até cada parada (varia com o horário: pico, entrepico, noite).

export const REDE_URL = new URL('../data/rede.json', import.meta.url).href;
const TZ = 'America/Cuiaba';

let rede = null;

export async function loadRede() {
  if (rede) return rede;
  const res = await fetch(REDE_URL, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Falha ao carregar a rede (' + res.status + ')');
  const raw = await res.json();

  const lines = raw.lines.map(([id, numero, nome]) => ({ id, numero, nome }));
  const stops = raw.stops.map(([id, nome, lat, lng, endereco], i) => ({ i, id, nome, lat, lng, endereco, refs: [] }));
  const trajetos = raw.trajetos.map((t, i) => {
    // viagens: { d: saída da 1ª parada (s desde 0h), T: segundos até cada parada }
    const runs = {}, use = new Map();
    for (const [k, v] of Object.entries(t.h || {})) runs[k] = v.map(([d, pi]) => { use.set(pi, (use.get(pi) || 0) + 1); return { d, T: t.pf[pi] }; });
    const main = [...use].sort((a, b) => b[1] - a[1])[0];
    const times = main ? t.pf[main[0]] : [];
    return {
      i, id: t.id, line: lines[t.l], sentido: t.s, headsign: t.headsign || '',
      stopsIdx: t.p || [], dist: t.d || [], times, len: t.len || 0, minutos: Math.round((times[times.length - 1] || 0) / 60),
      horarios: Object.keys(runs).length ? runs : null, polyStr: t.poly, _poly: null
    };
  });
  for (const t of trajetos) t.stopsIdx.forEach((si, pos) => stops[si]?.refs.push({ t: t.i, pos }));

  rede = { builtAt: raw.builtAt, validade: raw.validade, lines, stops, trajetos };
  return rede;
}

// ---------- Geometria ----------
export function decodePolyline(str) {
  const pts = []; let i = 0, lat = 0, lng = 0;
  while (i < str.length) {
    for (const which of [0, 1]) {
      let b, shift = 0, result = 0;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d; else lng += d;
    }
    pts.push([lng / 1e5, lat / 1e5]);
  }
  return pts;
}

const R = 6371000, rad = Math.PI / 180;
export function haversine(aLat, aLng, bLat, bLng) {
  const dLat = (bLat - aLat) * rad, dLng = (bLng - aLng) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export function bearing(aLat, aLng, bLat, bLng) {
  const y = Math.sin((bLng - aLng) * rad) * Math.cos(bLat * rad);
  const x = Math.cos(aLat * rad) * Math.sin(bLat * rad) - Math.sin(aLat * rad) * Math.cos(bLat * rad) * Math.cos((bLng - aLng) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

export function trajetoPoly(t) {
  if (t._poly) return t._poly;
  const coords = t.polyStr ? decodePolyline(t.polyStr) : [];
  const cum = [0];
  for (let k = 1; k < coords.length; k++) cum.push(cum[k - 1] + haversine(coords[k - 1][1], coords[k - 1][0], coords[k][1], coords[k][0]));
  t._poly = { coords, cum, total: cum[cum.length - 1] || 0 };
  return t._poly;
}

function pointAt(t, meters) {
  const p = trajetoPoly(t);
  if (p.coords.length < 2) return null;
  const m = Math.max(0, Math.min(p.total, meters));
  let lo = 0, hi = p.cum.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p.cum[mid] <= m) lo = mid; else hi = mid; }
  const seg = p.cum[hi] - p.cum[lo] || 1, f = (m - p.cum[lo]) / seg;
  const [x1, y1] = p.coords[lo], [x2, y2] = p.coords[hi];
  return { lng: x1 + (x2 - x1) * f, lat: y1 + (y2 - y1) * f, heading: bearing(y1, x1, y2, x2) };
}

// ---------- Tempo (sempre no fuso de Cuiabá) ----------
export function cuiabaNow(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const sec = (+parts.hour) * 3600 + (+parts.minute) * 60 + (+parts.second);
  const dayType = parts.weekday === 'Sun' ? 'd' : parts.weekday === 'Sat' ? 's' : 'u';
  const prevDayType = parts.weekday === 'Mon' ? 'd' : parts.weekday === 'Sun' ? 's' : 'u';
  return { sec, dayType, prevDayType };
}

// Viagens em andamento agora, com posição interpolada entre as paradas.
export function scheduledBuses(r, now = cuiabaNow()) {
  const out = [];
  for (const t of r.trajetos) {
    if (!t.horarios || t.times.length < 2) continue;
    const runs = [[t.horarios[now.dayType], now.sec], [t.horarios[now.prevDayType], now.sec + 86400]];
    for (const [deps, nowSec] of runs) {
      if (!deps) continue;
      for (const run of deps) {
        const T = run.T, total = T[T.length - 1], elapsed = nowSec - run.d, dep = run.d;
        if (elapsed < 0 || elapsed > total) continue;
        let k = 0; while (k < T.length - 2 && T[k + 1] < elapsed) k++;
        const span = T[k + 1] - T[k] || 1;
        const f = Math.min(1, Math.max(0, (elapsed - T[k]) / span));
        const along = t.dist[k] + f * (t.dist[k + 1] - t.dist[k]);
        const poly = trajetoPoly(t);
        const meters = t.len ? along / t.len * poly.total : along;
        const pt = pointAt(t, meters);
        if (!pt) continue;
        out.push({
          id: `${t.id}@${dep}`, trajeto: t, line: t.line, lat: pt.lat, lng: pt.lng, heading: pt.heading,
          proximaParada: r.stops[t.stopsIdx[Math.min(k + 1, t.stopsIdx.length - 1)]]?.nome || '',
          progresso: elapsed / total, live: false
        });
      }
    }
  }
  return out;
}

// Próximas chegadas numa parada (pela tabela).
export function nextArrivals(r, stop, now = cuiabaNow(), limit = 8) {
  const res = [];
  for (const { t: ti, pos } of stop.refs) {
    const t = r.trajetos[ti];
    if (!t.horarios || t.times[pos] == null) continue;
    for (const [deps, nowSec] of [[t.horarios[now.dayType], now.sec], [t.horarios[now.prevDayType], now.sec + 86400]]) {
      for (const run of deps || []) {
        const eta = run.d + run.T[pos] - nowSec;
        if (eta >= -30 && eta < 3 * 3600) res.push({ trajeto: t, line: t.line, etaMin: Math.max(0, Math.round(eta / 60)) });
      }
    }
  }
  res.sort((a, b) => a.etaMin - b.etaMin);
  const seen = new Map();
  for (const a of res) { const k = a.trajeto.id; if (!seen.has(k)) seen.set(k, { ...a, depois: [] }); else if (seen.get(k).depois.length < 2) seen.get(k).depois.push(a.etaMin); }
  return [...seen.values()].slice(0, limit);
}

export function nearbyStops(r, lat, lng, radius) {
  const out = [];
  const dLat = radius / 111000, dLng = radius / (111000 * Math.cos(lat * rad));
  for (const s of r.stops) {
    if (Math.abs(s.lat - lat) > dLat || Math.abs(s.lng - lng) > dLng) continue;
    const d = haversine(lat, lng, s.lat, s.lng);
    if (d <= radius) out.push({ stop: s, dist: d });
  }
  return out.sort((a, b) => a.dist - b.dist);
}

// ---------- Fonte ao vivo opcional (formato {data:[...]} igual ao do pontoos) ----------
export async function fetchLive(url, signal) {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  const arr = Array.isArray(j) ? j : Array.isArray(j?.data) ? j.data : [];
  return arr.map((v) => {
    const g = v.gps || {};
    const s = v.sinotico || {};
    const lat = g.latitude ?? g.coordinates?.[1], lng = g.longitude ?? g.coordinates?.[0];
    if (lat == null || lng == null) return null;
    return {
      id: String(v.id ?? v.idVeiculo), lat, lng, heading: v.orientacaoInt ?? 0, live: true,
      line: { numero: s.numeroLinha || '?', nome: s.nomeLinha || '' }, headsign: s.nomeTrajeto || '',
      placa: v.placaVeiculo, velocidade: v.velocidadeAtual, proximaParada: v.pontoMaisProximo || ''
    };
  }).filter(Boolean);
}
