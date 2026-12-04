import { CHARACTERS, DEFAULT_CHARACTER, applyTheme, avatarHTML, getCustomArt, setCustomArtFromFile, clearCustomArt } from './characters.js';
import { loadRede, scheduledBuses, nearbyStops, nextArrivals, haversine, trajetoPoly, cuiabaNow, fetchLive } from './data.js';
import { KittyMap } from './map3d.js';
import { setupInstall, openInstall, isStandalone } from './install.js';
import { plan, loadPlaces, searchPlaces, searchAddress } from './planner.js';

// ---------------- estado ----------------
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('kb:' + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('kb:' + k, JSON.stringify(v)); }
};
const S = {
  ch: CHARACTERS[store.get('character', DEFAULT_CHARACTER)] || CHARACTERS[DEFAULT_CHARACTER],
  radius: store.get('radius', 600),
  liveUrl: store.get('liveUrl', ''),
  roof: store.get('roof', 'figure'), // 'figure' = boneco 3D · 'image' = imagem própria em pé no teto
  tab: 'mapa', trip: { from: null, to: null, results: null, sel: 0, pick: null }, me: null, rede: null, buses: [], live: null, liveErr: null, selected: null
};

const $ = (s) => document.querySelector(s);
const sheet = $('#sheet'), body = $('#sheetBody');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDist = (m) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const walkMin = (m) => Math.max(1, Math.round(m / 75));
const toast = (msg, ms = 2600) => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms); };
const ICON_STOP = '<svg viewBox="0 0 24 24"><path d="M7 21V3m0 0h9l-2 3.5 2 3.5H7"/></svg>';

// ---------------- altura real da tela (iPhone instalado) ----------------
// No app instalado o iOS às vezes informa uma altura menor que a tela; compensamos a diferença.
function fixViewport() {
  let gap = 0;
  if (navigator.standalone === true) {
    const portrait = innerHeight >= innerWidth;
    const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    gap = Math.max(0, Math.min(120, full - innerHeight));
  }
  document.documentElement.style.setProperty('--gap', gap + 'px');
}
fixViewport(); addEventListener('resize', () => { fixViewport(); setTimeout(() => km?.map.resize(), 50); });

// ---------------- tema ----------------
function paintChrome() {
  applyTheme(S.ch);
  $('#avatarBtn').innerHTML = avatarHTML(S.ch);
  $('#brandName').textContent = 'Kitty Bus';
}
paintChrome();
async function refreshCharacter() { paintChrome(); await km.setCharacter(S.ch, S.roof); tick(); }

// ---------------- mapa ----------------
const km = new KittyMap($('#map'), S.ch, S.roof);
km.ready.then(() => boot()).catch((e) => { console.error(e); toast('Não consegui carregar o mapa. Verifique a internet.', 5000); });

async function boot() {
  try {
    S.rede = await loadRede();
  } catch (e) { console.error(e); toast('Não consegui carregar as linhas. Tente de novo mais tarde.', 5000); return; }
  km.setStops(S.rede.stops);
  tick(); setInterval(tick, 2000);
  if (S.liveUrl) pollLive();
  setInterval(() => S.liveUrl && pollLive(), 10000);
  if (!store.get('welcomed', false)) $('#welcome').hidden = false; else if (store.get('gps', false)) startGps(false);
}

km.addEventListener('stopclick', (e) => { if (S.trip.pick) return pickPoint(S.rede.stops[+e.detail.i]); openStop(S.rede.stops[+e.detail.i]); });
km.addEventListener('mapclick', (e) => {
  if (S.trip.pick) return pickPoint({ nome: 'Ponto escolhido no mapa', lat: e.detail.lat, lng: e.detail.lng });
  closeSheet();
});
km.addEventListener('busclick', (e) => { const b = S.buses.find((x) => x.id === e.detail.id); if (b) openBus(b); });
km.map.on('moveend', () => { if (S.rede) tick(); });

// ---------------- ônibus (tabela ou ao vivo) ----------------
function refPoint() { return S.me || (() => { const c = km.map.getCenter(); return { lat: c.lat, lng: c.lng }; })(); }

function tick() {
  if (!S.rede) return;
  const all = S.live ? S.live : scheduledBuses(S.rede, cuiabaNow());
  const c = km.map.getCenter(), ref = refPoint();
  for (const b of all) { b.dist = haversine(ref.lat, ref.lng, b.lat, b.lng); b.distView = haversine(c.lat, c.lng, b.lat, b.lng); }
  S.buses = all;
  const onMap = all.filter((b) => b.distView < 4500).sort((a, b) => a.distView - b.distView).slice(0, 70);
  km.setBuses(onMap);
  if (S.tab === 'onibus' && !S.selected) renderBuses(false);
}

async function pollLive() {
  try {
    S.live = await fetchLive(S.liveUrl, AbortSignal.timeout(9000)); S.liveErr = null; tick();
  } catch (e) {
    S.live = null; if (S.liveErr !== e.message) toast('Fonte ao vivo indisponível — usando a tabela horária.'); S.liveErr = e.message; tick();
  }
}

// ---------------- GPS ----------------
let meMarker = null, watchId = null, firstFix = true;
function startGps(fly = true) {
  if (!('geolocation' in navigator)) return toast('Seu aparelho não oferece GPS ao navegador.');
  if (watchId != null) { if (S.me && fly) km.flyTo(S.me.lng, S.me.lat); return; }
  firstFix = fly;
  watchId = navigator.geolocation.watchPosition((p) => {
    S.me = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    store.set('gps', true);
    if (!meMarker) { const el = document.createElement('div'); el.className = 'me'; el.innerHTML = '<b>Você</b><i></i>'; meMarker = new maplibregl.Marker({ element: el }).setLngLat([S.me.lng, S.me.lat]).addTo(km.map); }
    else meMarker.setLngLat([S.me.lng, S.me.lat]);
    if (firstFix) { firstFix = false; km.flyTo(S.me.lng, S.me.lat, 16); if (S.tab === 'pontos') renderStops(); if (S.tab === 'onibus') renderBuses(true); }
  }, (err) => {
    watchId = null;
    if (err.code === 1) { store.set('gps', false); toast('Localização bloqueada. Libere nas configurações do navegador 💗', 4500); }
    else toast('Não consegui achar sua localização agora.');
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}

$('#allowGps').onclick = () => { store.set('welcomed', true); $('#welcome').hidden = true; startGps(true); maybeSuggestInstall(); };
$('#skipGps').onclick = () => { store.set('welcomed', true); $('#welcome').hidden = true; maybeSuggestInstall(); };
function maybeSuggestInstall() { if (!isStandalone() && !store.get('installShown', false)) { store.set('installShown', true); setTimeout(openInstall, 600); } }

// ---------------- abas ----------------
document.querySelectorAll('.tabbar button').forEach((b) => b.addEventListener('click', () => selectTab(b.dataset.tab)));
$('#sheetGrab').onclick = () => closeSheet();
$('#routeBtn').onclick = () => selectTab('rota');
// tocar fora fecha janelas
for (const id of ['#install', '#welcome']) $(id).addEventListener('click', (e) => { if (e.target === e.currentTarget) (id === '#welcome' ? $('#skipGps') : $('#closeInstall')).click(); });
function closeSheet() {
  if (!sheet.classList.contains('open')) return;
  sheet.classList.remove('open'); S.selected = null; S.tab = 'mapa';
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === 'mapa'));
}
$('#avatarBtn').onclick = () => selectTab('ajustes');

function selectTab(tab) {
  if (tab === 'local') { startGps(true); if (S.me) km.flyTo(S.me.lng, S.me.lat); return; }
  S.tab = tab; S.selected = null; S.trip.pick = null; km.showRoute(null);
  if (tab !== 'rota') km.showTrip(null);
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'mapa') { sheet.classList.remove('open'); km.highlightStops([]); return; }
  if (tab === 'rota') { km.highlightStops([]); renderPlanner(); }
  if (tab === 'onibus') renderBuses(true);
  if (tab === 'pontos') renderStops();
  if (tab === 'ajustes') renderSettings();
  sheet.classList.add('open');
}

function whereLabel() { return S.me ? 'perto de você' : 'perto do centro do mapa'; }
function gpsHint() { return S.me ? '' : `<button class="btn soft" id="gpsHint">📍 Usar minha localização</button>`; }
function bindGpsHint() { const b = $('#gpsHint'); if (b) b.onclick = () => startGps(true); }

// ---------- lista: ônibus perto ----------
function renderBuses(fit) {
  if (!S.rede) return;
  const max = Math.max(1500, S.radius * 3);
  const near = S.buses.filter((b) => b.dist <= max).sort((a, b) => a.dist - b.dist).slice(0, 25);
  body.innerHTML = `<h3>Ônibus ${whereLabel()} <small>${S.live ? 'ao vivo' : 'pela tabela'} · até ${fmtDist(max)}</small></h3>` + (near.length ? `<ul class="list">${near.map((b, i) => `
    <li><button class="item" data-i="${i}">
      <span class="badge">${esc(b.line?.numero)}</span>
      <span class="txt"><div class="t1">${esc(b.trajeto?.headsign || b.headsign || b.line?.nome)}</div><div class="t2">${esc(b.line?.nome)}${b.proximaParada ? ' · próx.: ' + esc(b.proximaParada) : ''}</div></span>
      <span class="end">${fmtDist(b.dist)}<small>${b.live ? 'agora' : 'estimado'}</small></span>
    </button></li>`).join('')}</ul>` : empty(`Nenhum ônibus ${whereLabel()} neste horário.`)) + gpsHint();
  body.querySelectorAll('.item').forEach((el) => el.onclick = () => openBus(near[+el.dataset.i]));
  bindGpsHint();
  if (fit && near.length) { const r = refPoint(); km.fitPoints([[r.lng, r.lat], ...near.slice(0, 8).map((b) => [b.lng, b.lat])]); }
}

// ---------- lista: pontos perto ----------
function renderStops() {
  if (!S.rede) return;
  const r = refPoint(), list = nearbyStops(S.rede, r.lat, r.lng, S.radius).slice(0, 30);
  km.highlightStops(list.map((x) => x.stop));
  body.innerHTML = `<h3>Pontos ${whereLabel()} <small>até ${fmtDist(S.radius)}</small></h3>` + (list.length ? `<ul class="list">${list.map(({ stop, dist }, i) => `
    <li><button class="item" data-i="${i}">
      <span class="badge stop">${ICON_STOP}</span>
      <span class="txt"><div class="t1">${esc(stop.nome)}</div><div class="t2">${new Set(stop.refs.map((x) => S.rede.trajetos[x.t].line.numero)).size} linhas · ${esc(shortAddr(stop.endereco))}</div></span>
      <span class="end">${fmtDist(dist)}<small>${walkMin(dist)} min a pé</small></span>
    </button></li>`).join('')}</ul>` : empty(`Nenhum ponto em ${fmtDist(S.radius)}. Aumente o raio nos Ajustes.`)) + gpsHint();
  body.querySelectorAll('.item').forEach((el) => el.onclick = () => openStop(list[+el.dataset.i].stop));
  bindGpsHint();
  if (list.length) km.fitPoints([[r.lng, r.lat], ...list.slice(0, 10).map((x) => [x.stop.lng, x.stop.lat])]);
}
const shortAddr = (a) => (a || '').split(',').slice(0, 2).join(',');
const empty = (msg) => `<div class="empty"><div class="face">${avatarHTML(S.ch)}</div><p class="muted">${esc(msg)}</p></div>`;

// ---------- detalhe: parada ----------
function openStop(stop) {
  if (!stop) return;
  S.selected = { type: 'stop', stop };
  const arr = nextArrivals(S.rede, stop, cuiabaNow());
  const d = S.me ? haversine(S.me.lat, S.me.lng, stop.lat, stop.lng) : null;
  km.highlightStops([stop]); km.flyTo(stop.lng, stop.lat, 16.8);
  body.innerHTML = `<h3>${ICON_STOP.replace('<svg', '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2"')} ${esc(stop.nome)}</h3>
    <p class="muted" style="margin:-4px 2px 10px">${esc(shortAddr(stop.endereco))}${d != null ? ` · ${fmtDist(d)} (${walkMin(d)} min a pé)` : ''}</p>
    <div class="field">Próximos ônibus (pela tabela)</div>` + (arr.length ? `<ul class="list">${arr.map((a, i) => `
      <li><button class="item" data-i="${i}">
        <span class="badge">${esc(a.line.numero)}</span>
        <span class="txt"><div class="t1">${esc(a.trajeto.headsign || a.line.nome)}</div><div class="t2">${a.depois.length ? 'depois: ' + a.depois.map((m) => m + ' min').join(', ') : esc(a.line.nome)}</div></span>
        <span class="end">${a.etaMin === 0 ? 'agora' : a.etaMin + ' min'}<small>${a.etaMin === 0 ? 'chegando' : 'previsto'}</small></span>
      </button></li>`).join('')}</ul>` : empty('Sem ônibus previstos nas próximas 3 horas.'));
  body.querySelectorAll('.item').forEach((el) => el.onclick = () => showTrajeto(arr[+el.dataset.i].trajeto));
  sheet.classList.add('open');
}

// ---------- detalhe: ônibus ----------
function openBus(b) {
  S.selected = { type: 'bus', bus: b };
  const t = b.trajeto;
  body.innerHTML = `<h3><span class="badge">${esc(b.line?.numero)}</span> ${esc(t?.headsign || b.headsign || '')}</h3>
    <p class="muted" style="margin:-4px 2px 10px">${esc(b.line?.nome)}</p>
    <ul class="list">
      ${b.proximaParada ? `<li class="item"><span class="txt"><div class="t2">Próxima parada</div><div class="t1">${esc(b.proximaParada)}</div></span></li>` : ''}
      ${b.dist != null ? `<li class="item"><span class="txt"><div class="t2">Distância ${whereLabel()}</div><div class="t1">${fmtDist(b.dist)}</div></span></li>` : ''}
      ${b.progresso != null ? `<li class="item"><span class="txt"><div class="t2">Percurso</div><div class="t1">${Math.round(b.progresso * 100)}% concluído · ${t?.sentido === 'ida' ? 'ida' : 'volta'}</div></span></li>` : ''}
      ${b.placa ? `<li class="item"><span class="txt"><div class="t2">Placa</div><div class="t1">${esc(b.placa)}</div></span></li>` : ''}
    </ul>
    <p class="muted" style="margin:10px 2px 0">${b.live ? 'Posição ao vivo.' : 'Posição estimada pela tabela horária — o ônibus real pode estar adiantado ou atrasado.'}</p>
    ${t ? '<button class="btn primary" id="seeRoute">Ver trajeto no mapa</button>' : ''}`;
  if (t) $('#seeRoute').onclick = () => showTrajeto(t);
  km.flyTo(b.lng, b.lat, 16.5);
  sheet.classList.add('open');
}

function showTrajeto(t) {
  const p = trajetoPoly(t);
  km.showRoute(p.coords); km.fitPoints(p.coords, 60);
  toast(`Linha ${t.line.numero} · ${t.headsign || t.sentido}`);
}

// ---------- traçador de trajetos ----------
const hhmm = (sec) => { const m = Math.round(((sec % 86400) + 86400) % 86400 / 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const mins = (sec) => Math.max(1, Math.round(sec / 60));
const ICON_WALK = '<svg viewBox="0 0 24 24"><circle cx="13" cy="4.5" r="2"/><path d="m9 21 2.5-6.5L14 17v4M8 11l2.5-3.5h3L16 11l2.5 1M10.5 7.5 9.5 13l2 1.5"/></svg>';
const ICON_BUS = '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="15" rx="4"/><path d="M4 11h16M8 18v2.5M16 18v2.5"/></svg>';
let addrCtl = null, addrTimer = null;

function placeLabel(p, fallback) { return p ? p.nome : fallback; }
function renderPlanner() {
  const T = S.trip;
  body.innerHTML = `<h3>Como chegar <small>pela tabela horária</small></h3>
    <div class="od">
      <div class="od-row"><i class="dot a"></i><input id="pFrom" type="search" autocomplete="off" placeholder="${S.me ? 'Minha localização' : 'De onde? (digite ou toque no mapa)'}" value="${esc(T.from ? T.from.nome : '')}"></div>
      <div class="od-row"><i class="dot b"></i><input id="pTo" type="search" autocomplete="off" placeholder="Para onde?" value="${esc(T.to ? T.to.nome : '')}"></div>
      <button class="swap" id="pSwap" aria-label="Inverter origem e destino"><svg viewBox="0 0 24 24"><path d="M8 4v16M8 20l-3.5-3.5M8 20l3.5-3.5M16 20V4M16 4l-3.5 3.5M16 4l3.5 3.5"/></svg></button>
    </div>
    <ul class="list sugg" id="pSugg"></ul>
    <div id="pRes"></div>`;
  const from = $('#pFrom'), to = $('#pTo');
  from.oninput = () => suggest('from', from.value); to.oninput = () => suggest('to', to.value);
  from.onfocus = () => suggest('from', from.value); to.onfocus = () => suggest('to', to.value);
  $('#pSwap').onclick = () => { const f = T.from; T.from = T.to; T.to = f; T.results = null; renderPlanner(); };
  if (S.rede) loadPlaces(S.rede);
  if (T.results) renderTrips(); else if (T.to) computeTrips(); else to.focus({ preventScroll: true });
  sheet.classList.add('open');
}

async function suggest(field, q) {
  const box = $('#pSugg'); if (!box) return;
  const ref = S.me || refPoint();
  const opts = [];
  if (field === 'from' && S.me) opts.push({ special: 'me', nome: 'Minha localização', sub: 'GPS' });
  opts.push({ special: 'map', nome: 'Escolher no mapa', sub: 'toque no mapa ou num ponto' });
  const draw = (extra = []) => {
    const list = [...opts, ...(q.trim().length >= 2 ? searchPlaces(q, ref, 7) : []), ...extra];
    box.innerHTML = list.map((p, i) => `<li><button class="item" data-i="${i}">
      <span class="badge stop">${p.special === 'me' ? '◎' : p.special === 'map' ? '✦' : p.kind === 'ponto' ? ICON_STOP : p.kind === 'endereco' ? '⌂' : '★'}</span>
      <span class="txt"><div class="t1">${esc(p.nome)}</div><div class="t2">${esc(p.sub || (p.kind === 'ponto' ? 'Ponto de ônibus' : ''))}</div></span>
      ${p.dist != null && !p.special ? `<span class="end">${fmtDist(p.dist)}</span>` : ''}</button></li>`).join('');
    box.querySelectorAll('.item').forEach((el) => el.onmousedown = el.onclick = (e) => { e.preventDefault(); choose(field, list[+el.dataset.i]); });
  };
  if (S.rede) await loadPlaces(S.rede);
  draw();
  clearTimeout(addrTimer); addrCtl?.abort();
  if (q.trim().length >= 4) addrTimer = setTimeout(async () => {
    addrCtl = new AbortController();
    try { const a = await searchAddress(q, addrCtl.signal); if (a.length && document.activeElement?.id === (field === 'from' ? 'pFrom' : 'pTo')) draw(a.slice(0, 4)); } catch { /* sem rede */ }
  }, 350);
}

function choose(field, p) {
  const T = S.trip;
  if (p.special === 'me') { T.from = null; }
  else if (p.special === 'map') {
    T.pick = field; sheet.classList.remove('open');
    toast(field === 'from' ? 'Toque no mapa para marcar a origem' : 'Toque no mapa para marcar o destino', 3500); return;
  } else T[field] = { nome: p.nome, lat: p.lat, lng: p.lng };
  T.results = null; renderPlanner();
}
function pickPoint(p) {
  const T = S.trip, f = T.pick; T.pick = null;
  T[f] = { nome: p.nome, lat: p.lat, lng: p.lng }; T.results = null;
  S.tab = 'rota'; renderPlanner();
}

function computeTrips() {
  const T = S.trip, res = $('#pRes');
  const origin = T.from || S.me;
  if (!origin) { res.innerHTML = `<p class="muted" style="margin:10px 2px">Ative a localização ou digite de onde você sai.</p>` + gpsHint(); bindGpsHint(); return; }
  if (!S.rede) return;
  res.innerHTML = '<p class="muted" style="margin:10px 2px">Procurando os melhores ônibus…</p>';
  setTimeout(() => {
    const now = cuiabaNow(), o = { lat: origin.lat, lng: origin.lng }, d = { lat: T.to.lat, lng: T.to.lng };
    let list = plan(S.rede, o, d, { now });
    // mais opções: repete a busca saindo logo depois do 1º ônibus da melhor opção
    for (let n = 0; n < 2 && list.filter((j) => j.buses).length < 4; n++) {
      const last = list.filter((j) => j.buses).sort((a, b) => b.leave - a.leave)[0];
      if (!last) break;
      const more = plan(S.rede, o, d, { now, startSec: last.leave + 120 });
      for (const j of more) if (j.buses && !list.some((x) => x.legs.map(sig).join() === j.legs.map(sig).join() && Math.abs(x.leave - j.leave) < 60)) list.push(j);
    }
    // mesma sequência de linhas chegando no mesmo horário = mesma viagem; fica a mais curta
    const uniq = [];
    for (const j of list.sort((a, b) => (a.arrive - a.leave) - (b.arrive - b.leave))) {
      if (!uniq.some((x) => x.legs.map(sig).filter((k) => k !== 'w').join() === j.legs.map(sig).filter((k) => k !== 'w').join() && Math.abs(x.arrive - j.arrive) < 180)) uniq.push(j);
    }
    T.results = uniq.sort((a, b) => a.arrive - b.arrive).slice(0, 5); T.sel = 0; T.at = now.sec;
    renderTrips();
  }, 30);
}
const sig = (l) => (l.type === 'bus' ? l.line.numero : 'w');

function renderTrips() {
  const T = S.trip, res = $('#pRes'), now = cuiabaNow().sec;
  if (!T.results.length) { res.innerHTML = empty('Não achei ônibus para esse trajeto agora. Tente outro ponto perto ou mais tarde.'); km.showTrip(null); return; }
  const chips = (j) => j.legs.map((l) => l.type === 'bus' ? `<span class="leg bus">${ICON_BUS}${esc(l.line.numero)}</span>` : `<span class="leg walk">${ICON_WALK}${mins(l.sec)}</span>`).join('<span class="sep">›</span>');
  const j = T.results[T.sel];
  res.innerHTML = `<div class="trips">${T.results.map((x, i) => {
      const fb = x.legs.find((l) => l.type === 'bus');
      return `<button class="trip ${i === T.sel ? 'on' : ''}" data-i="${i}">
        <div class="trip-top"><b>${hhmm(x.leave)} → ${hhmm(x.arrive)}</b><span>${mins(x.arrive - x.leave)} min</span></div>
        <div class="chips">${chips(x)}</div>
        <div class="t2">${fb ? `ônibus ${fb.line.numero} passa às ${hhmm(fb.depart)} (em ${mins(fb.depart - now)} min)` : 'só caminhada'}</div>
      </button>`; }).join('')}</div>
    <div class="field">Passo a passo</div>
    <ol class="steps-list">${j.legs.map((l, i) => {
      if (l.type === 'walk') {
        const dest = l.end ? (T.to?.nome || 'destino') : `ponto <b>${esc(l.to.nome)}</b>`;
        return `<li class="walk"><span class="ic">${ICON_WALK}</span><div>Ande <b>${mins(l.sec)} min</b> (${fmtDist(l.dist)}) até ${l.end ? `<b>${esc(dest)}</b>` : dest}<small>${hhmm(l.depart)}${l.start && i === 0 ? ' · saia nesse horário' : ''}</small></div></li>`;
      }
      return `<li class="bus"><span class="ic">${ICON_BUS}</span><div>${l.wait > 30 ? `Espere ~${mins(l.wait)} min. ` : ''}Pegue o <span class="badge sm">${esc(l.line.numero)}</span> sentido <b>${esc(l.headsign || l.line.nome)}</b> às <b>${hhmm(l.depart)}</b><small>Desça em <b>${esc(l.toStop.nome)}</b> · ${l.stops} parada${l.stops > 1 ? 's' : ''} · ${mins(l.arrive - l.depart)} min · ${hhmm(l.arrive)}</small></div></li>`;
    }).join('')}<li class="end"><span class="ic">★</span><div>Chegada prevista <b>${hhmm(j.arrive)}</b><small>Horários da tabela; o ônibus real pode adiantar ou atrasar.</small></div></li></ol>
    <button class="btn soft" id="pAgain">↻ Atualizar horários</button>`;
  res.querySelectorAll('.trip').forEach((el) => el.onclick = () => { T.sel = +el.dataset.i; renderTrips(); });
  $('#pAgain').onclick = computeTrips;
  km.showTrip(j);
  const pts = j.legs.flatMap((l) => (l.type === 'bus' ? l.coords : [[l.from.lng, l.from.lat], [l.to.lng, l.to.lat]]));
  km.fitPoints(pts, 70);
}

// ---------- ajustes ----------
function renderSettings() {
  const chars = Object.values(CHARACTERS);
  body.innerHTML = `<h3>Ajustes</h3>
    <div class="field">Quem dirige o ônibus?</div>
    <div class="chars">${chars.map((c) => `
      <button class="char ${c.id === S.ch.id ? 'on' : ''}" data-id="${c.id}" title="${esc(c.busLabel)}">
        <span class="face">${avatarHTML(c)}</span><b>${esc(c.name)}</b>
        <span class="sw"><i style="background:${c.bus.body}"></i><i style="background:${c.theme[500]}"></i></span>
      </button>`).join('')}</div>
    <p class="muted" style="margin:8px 2px 0" id="charHint">${esc(S.ch.busLabel)}</p>
    <div class="field">Arte de ${esc(S.ch.name)}</div>
    <div class="art-row">
      <span class="art-prev">${avatarHTML(S.ch)}</span>
      <label class="btn soft art-btn">🖼️ Usar minha imagem<input type="file" id="artFile" accept="image/*" hidden></label>
      ${getCustomArt(S.ch.id) ? '<button class="btn ghost art-btn" id="artClear">Voltar ao desenho</button>' : ''}
    </div>
    <p class="muted" style="margin:6px 2px 0">PNG com fundo transparente fica melhor. A imagem fica salva só neste aparelho.</p>
    <div class="field">No teto do ônibus</div>
    <div class="seg" id="roofSeg">
      <button data-roof="figure" class="${S.roof === 'figure' ? 'on' : ''}">Boneco 3D</button>
      <button data-roof="image" class="${S.roof === 'image' ? 'on' : ''}" ${getCustomArt(S.ch.id) ? '' : 'disabled title="Escolha uma imagem primeiro"'}>Minha imagem</button>
    </div>
    <div class="field">Raio de busca</div>
    <div class="seg" id="radiusSeg">${[300, 600, 1000, 1500].map((r) => `<button data-r="${r}" class="${r === S.radius ? 'on' : ''}">${fmtDist(r)}</button>`).join('')}</div>
    <div class="field">Fonte ao vivo (opcional)</div>
    <input type="url" id="liveUrl" inputmode="url" placeholder="https://… (JSON com {data:[veículos]})" value="${esc(S.liveUrl)}">
    <p class="muted" style="margin:6px 2px 0">Sem fonte ao vivo, os ônibus são estimados pela tabela horária oficial.</p>
    ${isStandalone() ? '' : '<button class="btn soft" id="howInstall">📲 Como instalar na tela inicial</button>'}
    <p class="muted" style="margin:14px 2px 0;font-size:11px">Projeto pessoal, sem fins comerciais. Personagens © Sanrio. Dados de linhas e horários: rede pública de Cuiabá/VG.</p>`;
  body.querySelectorAll('.char').forEach((el) => el.onclick = async () => {
    S.ch = CHARACTERS[el.dataset.id]; store.set('character', S.ch.id);
    renderSettings(); await refreshCharacter();
  });
  $('#artFile').onchange = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    try { await setCustomArtFromFile(S.ch.id, f); S.roof = 'image'; store.set('roof', S.roof); toast('Imagem salva neste aparelho 💕'); }
    catch { toast('Não consegui abrir essa imagem.'); }
    renderSettings(); await refreshCharacter();
  };
  const ac = $('#artClear'); if (ac) ac.onclick = async () => { clearCustomArt(S.ch.id); renderSettings(); await refreshCharacter(); };
  body.querySelectorAll('#roofSeg button').forEach((el) => el.onclick = async () => {
    if (el.disabled) return; S.roof = el.dataset.roof; store.set('roof', S.roof); renderSettings(); await refreshCharacter();
  });
  body.querySelectorAll('#radiusSeg button').forEach((el) => el.onclick = () => { S.radius = +el.dataset.r; store.set('radius', S.radius); renderSettings(); });
  $('#liveUrl').onchange = (e) => { S.liveUrl = e.target.value.trim(); store.set('liveUrl', S.liveUrl); S.live = null; if (S.liveUrl) pollLive(); else tick(); };
  const hi = $('#howInstall'); if (hi) hi.onclick = openInstall;
}

// ---------------- PWA ----------------
setupInstall();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e)));
}
