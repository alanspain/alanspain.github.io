import { CHARACTERS, DEFAULT_CHARACTER, applyTheme, avatarHTML, artHTML, getCustomArt, setCustomArtFromFile, clearCustomArt } from './characters.js';
import { loadRede, scheduledBuses, nearbyStops, nextArrivals, haversine, trajetoPoly, cuiabaNow, fetchLive } from './data.js';
import { KittyMap } from './map3d.js';
import { setupInstall, openInstall, isStandalone } from './install.js';
import { plan, loadPlaces, searchPlaces, searchAddress, walkRoute } from './planner.js';
import { Guide } from './guide.js';
import { downloadCity, offlineInfo } from './offline.js';
import { initFx, isSoundOn, setSound } from './fx.js';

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
// Tamanho da tela pelos dados do próprio aparelho (screen.*), atualizado ao girar ou redimensionar.
// No iPhone instalado, o iOS informa uma janela menor que a tela; aí usamos a altura física da tela.
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandaloneNow = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
function fitScreen() {
  const h = document.documentElement;
  if (h.classList.contains('typing')) return;
  const so = screen.orientation?.type;
  const portrait = so ? so.startsWith('portrait') : matchMedia('(orientation: portrait)').matches;
  const sw = screen.width, sh = screen.height;
  const fullH = portrait ? Math.max(sw, sh) : Math.min(sw, sh), fullW = portrait ? Math.min(sw, sh) : Math.max(sw, sh);
  const appH = isIOS && isStandaloneNow() ? fullH : innerHeight;
  h.style.setProperty('--app-h', appH + 'px');
  h.style.setProperty('--app-w', (isIOS && isStandaloneNow() ? fullW : innerWidth) + 'px');
  const w = Math.min(innerWidth, isIOS && isStandaloneNow() ? fullW : innerWidth);
  h.dataset.size = w < 360 ? 'compact' : w >= 700 ? 'wide' : 'regular';
  h.dataset.orient = portrait ? 'portrait' : 'landscape';
  h.dataset.short = Math.min(screen.width, screen.height) <= 520 ? '1' : '0';
  setTimeout(() => km?.map.resize(), 80);
}
fitScreen();
addEventListener('resize', fitScreen);
addEventListener('orientationchange', () => { setTimeout(fitScreen, 250); setTimeout(fitScreen, 800); });
matchMedia('(display-mode: standalone)').addEventListener?.('change', fitScreen);

// Teclado: enquanto digita no painel, ele sobe para o topo da tela (o teclado cobre a parte de baixo)
// No iPhone o teclado "rola" a página por baixo: o painel acompanha a área visível (offsetTop/height do visualViewport).
function syncViewport() {
  const h = document.documentElement, vv = window.visualViewport;
  h.style.setProperty('--vvh', (vv ? vv.height : innerHeight) + 'px');
  h.style.setProperty('--vvt', (vv ? Math.max(0, vv.offsetTop) : 0) + 'px');
}
function setTyping(on) {
  const h = document.documentElement;
  if (on) { syncViewport(); h.classList.add('typing'); [80, 300, 650].forEach((ms) => setTimeout(syncViewport, ms)); }
  else { h.classList.remove('typing'); h.style.setProperty('--vvt', '0px'); scrollTo(0, 0); }
}
window.visualViewport?.addEventListener('scroll', () => { if (document.documentElement.classList.contains('typing')) syncViewport(); });
document.addEventListener('focusin', (e) => { if (e.target.matches?.('#sheet input')) setTyping(true); });
document.addEventListener('focusout', (e) => { if (e.target.matches?.('#sheet input')) setTimeout(() => { if (!document.activeElement?.matches?.('#sheet input')) setTyping(false); }, 120); });
window.visualViewport?.addEventListener('resize', () => {
  const h = document.documentElement; if (!h.classList.contains('typing')) return;
  syncViewport();
  // teclado fechou (iOS nem sempre avisa com focusout): sai do modo digitação
  clearTimeout(setTyping._t);
  setTyping._t = setTimeout(() => { if (visualViewport.height > innerHeight * 0.85 && !document.activeElement?.matches?.('#sheet input')) setTyping(false); }, 350);
});
// rede de segurança: qualquer toque fora dos campos sem campo focado encerra o modo digitação
document.addEventListener('pointerdown', (e) => {
  if (!document.documentElement.classList.contains('typing')) return;
  if (e.target.closest?.('#sheet')) return;
  setTimeout(() => { if (!document.activeElement?.matches?.('#sheet input')) setTyping(false); }, 60);
}, true);
function stopTyping() { if (document.activeElement?.matches?.('input, textarea')) document.activeElement.blur(); setTyping(false); }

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

km.addEventListener('stopclick', (e) => { if (guide) return; if (S.trip.pick) return pickPoint(S.rede.stops[+e.detail.i]); openStop(S.rede.stops[+e.detail.i]); });
km.addEventListener('mapclick', (e) => {
  if (guide) return;
  if (S.trip.pick) return pickPoint({ nome: 'Ponto escolhido no mapa', lat: e.detail.lat, lng: e.detail.lng });
  closeSheet();
});
km.addEventListener('busclick', (e) => { if (guide) return; const b = S.buses.find((x) => x.id === e.detail.id); if (b) openBus(b); });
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
  if (!guide) km.setBuses(onMap);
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
  stopTyping(); endPick();
  if (!sheet.classList.contains('open')) return;
  sheet.classList.remove('open'); S.selected = null; S.tab = 'mapa';
  if (!guide) { km.showRoute(null); km.showTrip(null); km.highlightStops([]); }
  markTabs('mapa');
}
function markTabs(tab) {
  document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('#routeBtn').classList.toggle('on', tab === 'rota');
}
// modo "escolher no mapa": faixa com cancelar, e nada fica pendente ao sair
function endPick() {
  if (!S.trip.pick) return;
  S.trip.pick = null; $('#pickBar')?.remove(); $('#toast').classList.remove('show');
}
function startPick(field) {
  stopTyping(); S.trip.pick = field; sheet.classList.remove('open');
  $('#pickBar')?.remove();
  const bar = document.createElement('div'); bar.id = 'pickBar'; bar.className = 'pickbar glass';
  bar.innerHTML = `<span>📍 Toque no mapa para marcar ${field === 'from' ? 'a origem' : 'o destino'}</span><button type="button">Cancelar</button>`;
  bar.querySelector('button').onclick = () => { endPick(); selectTab('rota'); };
  document.body.appendChild(bar);
}
$('#avatarBtn').onclick = () => selectTab('ajustes');

function selectTab(tab) {
  if (guide) return;
  stopTyping(); endPick();
  if (tab === 'local') { startGps(true); if (S.me) km.flyTo(S.me.lng, S.me.lat); return; }
  S.tab = tab; S.selected = null; km.showRoute(null);
  if (tab !== 'rota') km.showTrip(null);
  markTabs(tab);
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
const shortAddr = (a) => [...new Set((a || '').split(',').map((x) => x.trim()).filter(Boolean))].slice(0, 2).join(', ');
const empty = (msg) => `<div class="empty"><div class="face">${artHTML(S.ch)}</div><p class="muted">${esc(msg)}</p></div>`;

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
  if (T.results) renderTrips(); else if (T.to) computeTrips();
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
  stopTyping();
  if (p.special === 'me') { T.from = null; }
  else if (p.special === 'map') { startPick(field); return; }
  else T[field] = { nome: p.nome, lat: p.lat, lng: p.lng };
  T.results = null; renderPlanner();
}
function pickPoint(p) {
  const T = S.trip, f = T.pick; endPick();
  if (!f) return;
  T[f] = { nome: p.nome, lat: p.lat, lng: p.lng }; T.results = null;
  S.tab = 'rota'; markTabs('rota'); renderPlanner();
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
    T.results = uniq.sort((a, b) => a.arrive - b.arrive).slice(0, 5); T.sel = 0; T.view = 'list'; T.at = now.sec;
    renderTrips();
  }, 30);
}
const sig = (l) => (l.type === 'bus' ? l.line.numero : 'w');

function renderTrips() {
  const T = S.trip, res = $('#pRes'), now = cuiabaNow().sec;
  if (!T.results.length) { res.innerHTML = empty('Não achei ônibus para esse trajeto agora. Tente outro ponto perto ou mais tarde.'); km.showTrip(null); return; }
  if (T.view === 'detail') return renderTripDetail();
  const chips = (j) => j.legs.map((l) => l.type === 'bus' ? `<span class="leg bus">${ICON_BUS}${esc(l.line.numero)}</span>` : `<span class="leg walk">${ICON_WALK}${mins(l.sec)}</span>`).join('<span class="sep">›</span>');
  res.innerHTML = `<div class="trips">${T.results.map((x, i) => {
      const fb = x.legs.find((l) => l.type === 'bus');
      return `<button class="trip" data-i="${i}">
        <div class="trip-top"><b>${hhmm(x.leave)} → ${hhmm(x.arrive)}</b><span>${mins(x.arrive - x.leave)} min</span></div>
        <div class="chips">${chips(x)}</div>
        <div class="t2">${fb ? `ônibus ${esc(fb.line.numero)} passa às ${hhmm(fb.depart)} (em ${mins(fb.depart - now)} min) no ponto ${esc(fb.fromStop.nome)}` : 'só caminhada'}</div>
        <div class="more">Ver passo a passo ›</div>
      </button>`; }).join('')}</div>
    <button class="btn soft" id="pAgain">↻ Atualizar horários</button>`;
  res.querySelectorAll('.trip').forEach((el) => el.onclick = () => { T.sel = +el.dataset.i; T.view = 'detail'; renderTripDetail(); });
  $('#pAgain').onclick = computeTrips;
  showTripOnMap(T.results[0]);
}

function showTripOnMap(j) {
  km.showTrip(j);
  const pts = j.legs.flatMap(legCoords);
  km.fitPoints(pts, 70);
}
const legCoords = (l) => (l.type === 'bus' ? l.coords : l.route?.coords || [[l.from.lng, l.from.lat], [l.to.lng, l.to.lat]]);

// tela de detalhes de uma opção: cada trecho explicado, com ruas e paradas
function renderTripDetail() {
  const T = S.trip, j = T.results[T.sel], now = cuiabaNow().sec;
  const origemNome = T.from?.nome || 'sua localização', destNome = T.to?.nome || 'destino';
  const nBus = j.legs.filter((l) => l.type === 'bus');
  const walkMinTotal = mins(j.legs.filter((l) => l.type === 'walk').reduce((a, l) => a + l.sec, 0));
  const turns = (l) => l.route ? `<ol class="turns">${l.route.steps.map((st) => `<li><em>${st.text}</em><span>${fmtDist(st.dist)}</span></li>`).join('')}</ol>`
    : l.routeErr ? `<p class="muted turns-note">Siga a linha pontilhada no mapa.</p>` : `<p class="muted turns-note">Carregando o caminho pelas ruas…</p>`;
  const items = [];
  j.legs.forEach((l, i) => {
    if (l.type === 'walk') {
      const alvo = l.end ? `<b>${esc(destNome)}</b>` : `o ponto <b>${esc(l.to.nome)}</b>`;
      const de = l.start ? `de ${esc(origemNome)} ` : `do ponto ${esc(l.from.nome)} `;
      items.push(`<li class="walk" data-leg="${i}"><span class="ic">${ICON_WALK}</span><div>
        <div class="st">Ande <b>${mins(l.sec)} min</b> (${fmtDist(l.route?.dist || l.dist)}) ${l.start || !l.end ? '' : de}até ${alvo}</div>
        <small>${l.start ? `Saia às <b>${hhmm(l.depart)}</b> · ` : ''}chega às ${hhmm(l.arrive)}</small>
        ${l.dist > 25 ? turns(l) : ''}</div></li>`);
      return;
    }
    const t = l.trajeto;
    if (l.wait > 30) items.push(`<li class="wait" data-leg="${i}"><span class="ic">⏱</span><div><div class="st">Espere <b>~${mins(l.wait)} min</b> no ponto <b>${esc(l.fromStop.nome)}</b></div><small>O ${esc(l.line.numero)} está previsto para ${hhmm(l.depart)} (em ${mins(l.depart - now)} min)</small></div></li>`);
    const paradas = t.stopsIdx.slice(l.board, l.alight + 1).map((si, k) => {
      const st = S.rede.stops[si], hora = hhmm(l.depart + ((l.times || t.times)[l.board + k] - (l.times || t.times)[l.board]));
      return `<li class="${k === 0 ? 'first' : k === l.alight - l.board ? 'last' : ''}"><span>${hora}</span>${esc(st?.nome || '')}</li>`;
    }).join('');
    items.push(`<li class="bus" data-leg="${i}"><span class="ic">${ICON_BUS}</span><div>
      <div class="st">Pegue a linha <span class="badge sm">${esc(l.line.numero)}</span> <b>${esc(l.line.nome)}</b></div>
      <small>Sentido <b>${esc(l.headsign || t.sentido)}</b> · embarque às <b>${hhmm(l.depart)}</b> no ponto ${esc(l.fromStop.nome)}</small>
      <details class="stops-det"><summary>${l.stops} parada${l.stops > 1 ? 's' : ''} · ${mins(l.arrive - l.depart)} min de viagem</summary><ol class="stoplist">${paradas}</ol></details></div></li>`);
    items.push(`<li class="alight" data-leg="${i}"><span class="ic">⬇</span><div><div class="st">Desça no ponto <b>${esc(l.toStop.nome)}</b></div>
      <small>Por volta das ${hhmm(l.arrive)} · é a ${l.stops}ª parada depois do embarque${l.toStop.endereco ? ' · ' + esc(shortAddr(l.toStop.endereco)) : ''}</small></div></li>`);
  });
  items.push(`<li class="end"><span class="ic">★</span><div><div class="st">Você chegou em <b>${esc(destNome)}</b></div><small>Chegada prevista ${hhmm(j.arrive)}</small></div></li>`);

  body.innerHTML = `<div class="trip-head"><button class="back" id="tBack" aria-label="Voltar às opções">‹ Opções</button>
      <div class="trip-sum"><b>${hhmm(j.leave)} → ${hhmm(j.arrive)}</b><span>${mins(j.arrive - j.leave)} min</span></div></div>
    <p class="muted trip-sub">${esc(origemNome)} → ${esc(destNome)} · ${nBus.length ? `${nBus.length} ônibus (${nBus.map((l) => esc(l.line.numero)).join(' + ')})` : 'a pé'} · ${walkMinTotal} min andando</p>
    <button class="btn primary guide-start" id="tGuide">▶ Iniciar guia com ${esc(S.ch.name)}</button>
    <ol class="steps-list detail">${items.join('')}</ol>
    <p class="muted" style="margin:4px 2px 0;font-size:12px">Horários da tabela oficial; o ônibus real pode adiantar ou atrasar. Toque num passo para vê-lo no mapa.</p>`;
  $('#tBack').onclick = () => { T.view = 'list'; renderPlanner(); };
  $('#tGuide').onclick = () => startGuide(j);
  body.querySelectorAll('.steps-list.detail > li[data-leg]').forEach((el) => el.onclick = (e) => {
    if (e.target.closest('details')) return;
    const l = j.legs[+el.dataset.leg];
    if (el.classList.contains('alight')) km.flyTo(l.toStop.lng, l.toStop.lat, 17.2);
    else if (el.classList.contains('wait')) km.flyTo(l.fromStop.lng, l.fromStop.lat, 17.2);
    else km.fitPoints(legCoords(l), 60);
  });
  sheet.classList.add('open'); sheet.querySelector('.sheet-body').scrollTop = 0;
  showTripOnMap(j);
  // busca o caminho a pé pelas ruas de cada trecho de caminhada
  for (const l of j.legs) {
    if (l.type !== 'walk' || l.route || l.routeErr || l.dist <= 25 || l._loading) continue;
    l._loading = true;
    walkRoute(l.from, l.to).then((r) => {
      l.route = r;
      if (guide) return; // o guia já usa esta opção: não mexe nos horários dela
      // tempo pela distância real nas ruas: na ida, sai mais cedo; no fim, chega mais tarde
      const sec = r.dist * 1.0 / 1.2;
      if (l.start) { l.sec = sec; l.arrive = l.depart + sec; const fb = j.legs.find((x) => x.type === 'bus'); if (fb) { const lead = Math.max(0, fb.depart - l.arrive - 90); l.depart += lead; l.arrive += lead; fb.wait = fb.depart - l.arrive; } j.leave = l.depart; }
      else if (l.end) { l.sec = sec; l.arrive = l.depart + sec; j.arrive = l.arrive; }
    }).catch(() => { l.routeErr = true; }).finally(() => {
      l._loading = false;
      if (S.tab === 'rota' && T.view === 'detail' && T.results?.[T.sel] === j) {
        const sc = sheet.querySelector('.sheet-body').scrollTop; renderTripDetail(); sheet.querySelector('.sheet-body').scrollTop = sc;
      }
    });
  }
}

// ---------- guia passo a passo ----------
let guide = null;
function startGuide(j) {
  const T = S.trip;
  if (!S.me) startGps(false);
  stopTyping(); endPick();
  sheet.classList.remove('open'); S.tab = 'guia'; markTabs('guia');
  guide = new Guide({
    km, getMe: () => S.me, getRede: () => S.rede, stopName: (i) => S.rede.stops[i]?.nome || '',
    hhmm, fmtDist, esc, toast, charName: () => S.ch.name,
    clock: (sec) => (sec >= 90 ? `${Math.round(sec / 60)} min` : `${Math.max(0, Math.round(sec))} s`),
    vibrate: (p) => { try { navigator.vibrate?.(p); } catch { /* */ } },
    onStop: (jj) => { guide = null; S.tab = 'rota'; markTabs('rota'); T.view = 'detail'; if (jj && !T.results.includes(jj)) { T.results.unshift(jj); T.sel = 0; } renderPlanner(); }
  });
  guide.start(j, T.to, T.from?.nome || 'sua localização');
}

// ---------- ajustes ----------
function renderSettings() {
  const chars = Object.values(CHARACTERS);
  body.innerHTML = `<h3>Ajustes</h3>
    <div class="field">Quem dirige o ônibus?</div>
    <div class="chars">${chars.map((c) => `
      <button class="char ${c.id === S.ch.id ? 'on' : ''}" data-id="${c.id}" title="${esc(c.busLabel)}">
        <span class="face">${artHTML(c)}</span><b>${esc(c.name)}</b>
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
    <div class="field">Sons fofos</div>
    <div class="seg" id="soundSeg"><button data-s="1" class="${isSoundOn() ? 'on' : ''}">🔔 Ligados</button><button data-s="0" class="${isSoundOn() ? '' : 'on'}">🔕 Desligados</button></div>
    <div class="field">Usar sem internet</div>
    <button class="btn soft" id="offBtn">📥 Baixar mapa de Cuiabá e VG</button>
    <p class="muted" style="margin:6px 2px 0" id="offInfo">Guarda o mapa, as linhas, os horários e os lugares neste aparelho (cerca de 30 MB). Use no Wi-Fi.</p>
    ${isStandalone() ? '' : '<button class="btn soft" id="howInstall">📲 Como instalar na tela inicial</button>'}
    <p class="muted" style="margin:14px 2px 0;font-size:11px">Projeto pessoal, sem fins comerciais. Personagens © Sanrio. Linhas e horários: GTFS oficial da MTU (tempo de cada viagem em cada parada).</p>`;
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
  body.querySelectorAll('#soundSeg button').forEach((el) => el.onclick = () => { setSound(el.dataset.s === '1'); renderSettings(); });
  offlineInfo().then((n) => { const st = store.get('offlineAt', null); if (n && st && $('#offInfo')) { $('#offInfo').textContent = `Mapa guardado neste aparelho em ${new Date(st).toLocaleDateString('pt-BR')} (${n} arquivos). Toque para atualizar.`; $('#offBtn').textContent = '🔄 Atualizar mapa offline'; } });
  $('#offBtn').onclick = async () => {
    const b = $('#offBtn'); if (b.disabled) return; b.disabled = true;
    try {
      const r = await downloadCity((d, t) => { b.textContent = `Baixando… ${Math.round(d / t * 100)}%`; });
      store.set('offlineAt', Date.now());
      toast(r.fail ? `Mapa guardado (${r.fail} arquivos falharam — tente de novo no Wi-Fi)` : 'Pronto! O mapa da cidade funciona sem internet 💕', 4500);
    } catch (e) { toast('Não consegui baixar agora: ' + e.message, 4500); }
    if (S.tab === 'ajustes') renderSettings();
  };
}

// ---------------- PWA ----------------
setupInstall();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e)));
}

// animações e sons
initFx();
