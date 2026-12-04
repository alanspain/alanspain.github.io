// Guia passo a passo: a personagem em 3D anda pelo trajeto (GPS real ou simulação),
// o mapa acompanha como num navegador, e em cada ônibus o app pergunta se deu para pegar.
import { haversine, bearing, cuiabaNow } from './data.js';
import { plan, walkRoute, walkSec } from './planner.js';

const WALK_MPS = 1.25;
const NEAR_GPS = 70;       // m: até essa distância do caminho, segue o GPS
const ASK_BEFORE = 60;     // s: pergunta a partir de 1 min antes do horário previsto

// ---------- geometria de um caminho ----------
function mkPath(coords) {
  const c = coords.filter((p, i) => i === 0 || p[0] !== coords[i - 1][0] || p[1] !== coords[i - 1][1]);
  if (c.length === 1) c.push(c[0]);
  const cum = [0];
  for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + haversine(c[i - 1][1], c[i - 1][0], c[i][1], c[i][0]));
  return { c, cum, total: cum[cum.length - 1] };
}
function at(P, m) {
  m = Math.max(0, Math.min(P.total, m));
  let i = 1; while (i < P.cum.length - 1 && P.cum[i] < m) i++;
  const a = P.c[i - 1], b = P.c[i], seg = P.cum[i] - P.cum[i - 1] || 1, f = (m - P.cum[i - 1]) / seg;
  const lng = a[0] + (b[0] - a[0]) * f, lat = a[1] + (b[1] - a[1]) * f;
  return { lng, lat, heading: bearing(a[1], a[0], b[1], b[0]), i };
}
function rest(P, m) { const p = at(P, m); return [[p.lng, p.lat], ...P.c.slice(p.i)]; }
// projeção de um ponto no caminho, a partir de "desde" metros
function project(P, lat, lng, since = 0) {
  let best = { d: Infinity, m: since };
  for (let i = 1; i < P.c.length; i++) {
    if (P.cum[i] < since - 40) continue;
    const [x1, y1] = P.c[i - 1], [x2, y2] = P.c[i];
    const kx = Math.cos(lat * Math.PI / 180);
    const dx = (x2 - x1) * kx, dy = y2 - y1, px = (lng - x1) * kx, py = lat - y1;
    const L2 = dx * dx + dy * dy || 1e-12, f = Math.max(0, Math.min(1, (px * dx + py * dy) / L2));
    const qx = x1 + (x2 - x1) * f, qy = y1 + (y2 - y1) * f, d = haversine(lat, lng, qy, qx);
    if (d < best.d) best = { d, m: P.cum[i - 1] + f * (P.cum[i] - P.cum[i - 1]) };
  }
  return best;
}

export class Guide {
  constructor(ctx) { this.x = ctx; this.ui = null; this.raf = 0; }

  // ---------------- início / fim ----------------
  async start(journey, dest, originName) {
    this.dest = dest; this.originName = originName;
    this.speed = 1; this.follow = true; this.camBearing = null; this.delay = 0;
    const me = this.x.getMe();
    const first = journey.legs[0];
    this.useGps = !!me && haversine(me.lat, me.lng, first.from.lat, first.from.lng) < 200;
    this.simBase = cuiabaNow().sec; this.realBase = performance.now();
    this.buildUI();
    this.setBanner('⏳', 'Preparando o guia…', 'Carregando o caminho pelas ruas');
    await this.load(journey);
    document.documentElement.classList.add('guiding'); this.x.km.setGuideMode(true);
    this.x.onStart?.();
    try { this.wake = await navigator.wakeLock?.request('screen'); } catch { /* sem wake lock */ }
    this.onDrag = (e) => { if (e.originalEvent) { this.follow = false; this.ui.center.hidden = false; } };
    this.x.km.map.on('dragstart', this.onDrag);
    this.last = performance.now(); this.lastLines = 0;
    const loop = () => { this.raf = requestAnimationFrame(loop); this.frame(); };
    loop();
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.x.km.map.off('dragstart', this.onDrag);
    this.x.km.setWalker(null);
    this.x.km.map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    this.wake?.release?.().catch(() => {});
    this.ui?.root.remove(); this.ui = null;
    document.documentElement.classList.remove('guiding'); this.x.km.setGuideMode(false);
    this.x.onStop?.(this.journey);
  }

  // monta os trechos (caminhada pelas ruas, espera, ônibus) de uma opção
  async load(journey) {
    this.journey = journey;
    await Promise.allSettled(journey.legs.filter((l) => l.type === 'walk' && l.dist > 25 && !l.route).map((l) => walkRoute(l.from, l.to).then((r) => { l.route = r; })));
    const segs = [];
    for (const l of journey.legs) {
      if (l.type === 'walk') {
        const coords = l.route ? [[l.from.lng, l.from.lat], ...l.route.coords, [l.to.lng, l.to.lat]] : [[l.from.lng, l.from.lat], [l.to.lng, l.to.lat]];
        const P = mkPath(coords);
        // fronteiras das instruções de rua ao longo do caminho
        let acc = 0; const bounds = (l.route?.steps || []).map((st) => (acc += st.dist));
        const k = l.route ? P.total / (l.route.dist || P.total) : 1;
        segs.push({ type: 'walk', leg: l, P, steps: l.route?.steps || [], bounds: bounds.map((b) => b * k) });
      } else {
        const P = mkPath(l.coords.length > 1 ? l.coords : [[l.fromStop.lng, l.fromStop.lat], [l.toStop.lng, l.toStop.lat]]);
        const t = l.trajeto, d0 = t.dist[l.board], d1 = t.dist[l.alight] || d0 + 1;
        const stops = [];
        for (let pos = l.board + 1; pos <= l.alight; pos++) stops.push({ nome: this.x.stopName(t.stopsIdx[pos]), m: ((t.dist[pos] - d0) / (d1 - d0 || 1)) * P.total });
        segs.push({ type: 'wait', leg: l, at: [l.fromStop.lng, l.fromStop.lat] });
        segs.push({ type: 'bus', leg: l, P, stops });
      }
    }
    this.segs = segs; this.idx = 0; this.m = 0; this.answered = false; this.warned = 0;
    this.enter();
  }

  // ---------------- relógio (real ou simulado) ----------------
  now() { return this.useGps || this.speed === 1 ? cuiabaNow().sec + (this.simShift || 0) : this.simBase + (performance.now() - this.realBase) / 1000 * this.speed; }
  setSpeed(v) {
    const n = this.now(); this.speed = v; this.simBase = n; this.realBase = performance.now();
    this.simShift = v === 1 && !this.useGps ? n - cuiabaNow().sec : 0;
  }

  get seg() { return this.segs[this.idx]; }
  enter() {
    const s = this.seg;
    this.m = 0; this.target = null; this.answered = false; this.warned = 0; this.hideCard();
    if (!s) return this.finish();
    if (s.type === 'walk' && s.P.total < 8) return this.next();
    if (s.type === 'bus') { this.busStart = this.now(); this.delay = Math.max(this.delay, this.busStart - s.leg.depart); }
    this.updateLines(true);
  }
  next() { this.idx++; this.enter(); }

  // ---------------- quadro a quadro ----------------
  frame() {
    const t = performance.now(), dt = Math.min(0.5, (t - this.last) / 1000); this.last = t;
    const s = this.seg; if (!s) return;
    const me = this.x.getMe(), now = this.now();
    let pos;
    if (s.type === 'walk') {
      let v;
      if (this.useGps && me) {
        // alvo = sua posição projetada no caminho; a personagem anda até lá e para quando você para
        const pr = project(s.P, me.lat, me.lng, this.target ?? this.m);
        this.offRoute = pr.d >= NEAR_GPS;
        if (!this.offRoute && pr.m > (this.target ?? 0)) this.target = pr.m;
        const gap = (this.target ?? this.m) - this.m;
        v = gap > 0.3 ? Math.min(3, Math.max(0.6, gap * 0.8)) : 0;
        this.m += Math.min(gap, v * dt);
      } else { v = WALK_MPS * this.speed; this.m += v * dt; this.offRoute = false; }
      pos = at(s.P, this.m);
      this.x.km.setWalker({ mode: 'walk', speed: v, ...pos });
      this.walkBanner(s);
      if (s.P.total - this.m < (this.useGps ? 15 : 1)) this.next();
    } else if (s.type === 'wait') {
      pos = { lng: s.at[0], lat: s.at[1], heading: this.lastHeading || 0 };
      this.x.km.setWalker({ mode: 'wait', ...pos });
      const l = s.leg, left = l.depart - now;
      this.setBanner('⏱', `Aguarde o ${l.line.numero} no ponto ${l.fromStop.nome}`, left > 0 ? `Previsto às ${this.x.hhmm(l.depart)} · em ${this.x.clock(left)}` : `Previsto às ${this.x.hhmm(l.depart)} · deveria estar passando`);
      if (left <= ASK_BEFORE && !this.answered && !this.cardOpen) this.askBus(l);
    } else if (s.type === 'bus') {
      const l = s.leg, dur = Math.max(60, l.arrive - l.depart);
      let m = ((now - this.busStart) / dur) * s.P.total;
      if (this.useGps && me) { const pr = project(s.P, me.lat, me.lng, this.m); if (pr.d < 120) m = pr.m; }
      this.m = Math.max(this.m, Math.min(s.P.total, m));
      pos = at(s.P, this.m);
      this.x.km.setWalker({ mode: 'bus', ...pos });
      const ahead = s.stops.filter((st) => st.m > this.m + 5), nextStop = ahead[0];
      const left = ahead.length;
      this.setBanner('🚌', left <= 1 ? `Desça no próximo ponto: ${l.toStop.nome}` : `No ${l.line.numero} · desça em ${l.toStop.nome}`,
        left ? `${left === 1 ? 'É a próxima parada!' : `Faltam ${left} paradas`}${nextStop && left > 1 ? ' · próxima: ' + nextStop.nome : ''}` : 'Chegando…');
      if (left === 1 && this.warned < 1) { this.warned = 1; this.x.vibrate([200, 100, 200]); this.x.toast(`Prepare-se: desça em ${l.toStop.nome} 🎀`, 4000); }
      if (this.m >= s.P.total - 2) {
        if (this.warned < 2) { this.warned = 2; this.x.vibrate([300, 120, 300, 120, 300]); this.alight(l); }
      }
    }
    if (pos) {
      this.lastHeading = pos.heading;
      if (this.follow) this.camera(pos, s.type === 'bus');
      if (t - this.lastLines > 400) { this.lastLines = t; this.updateLines(); }
    }
    this.updateEta(now);
  }

  // câmera atrás da personagem (vista de costas), como um navegador
  camera(pos, bus) {
    const target = pos.heading;
    if (this.camBearing == null) this.camBearing = target;
    const d = ((target - this.camBearing + 540) % 360) - 180;
    this.camBearing = (this.camBearing + d * 0.05 + 360) % 360;
    const h = this.x.km.map.getContainer().clientHeight;
    this.x.km.map.jumpTo({ center: [pos.lng, pos.lat], bearing: this.camBearing, pitch: 64, zoom: bus ? 16.6 : 18.3, padding: { top: Math.round(h * 0.42), bottom: Math.round(h * 0.12), left: 0, right: 0 } });
  }

  // trajeto que falta: o que já passou some
  updateLines() {
    const lines = [], pts = [];
    this.segs.forEach((s, i) => {
      if (i < this.idx || s.type === 'wait') return;
      const coords = i === this.idx ? rest(s.P, this.m) : s.P.c;
      lines.push([s.type === 'bus' ? 'bus' : 'walk', coords]);
      if (s.type === 'bus') pts.push(['stop', [s.leg.fromStop.lng, s.leg.fromStop.lat]], ['stop', [s.leg.toStop.lng, s.leg.toStop.lat]]);
    });
    pts.push(['dest', [this.dest.lng, this.dest.lat]]);
    this.x.km.showTripLines(lines, pts);
  }

  // instrução de rua da caminhada
  walkBanner(s) {
    const l = s.leg, left = s.P.total - this.m, alvo = l.end ? this.dest.nome : `ponto ${l.to.nome}`;
    let main, ic = '🚶';
    if (this.offRoute) { main = 'Volte para a linha pontilhada'; ic = '↩'; }
    else if (this.m < 12 && s.steps[0]) main = stripTags(s.steps[0].text);
    else {
      const i = s.bounds.findIndex((b) => b > this.m + 3);
      const nxt = i >= 0 ? s.steps[i + 1] : null;
      if (nxt && i >= 0) { const dist = s.bounds[i] - this.m; main = `${dist < 25 ? 'Agora: ' : `Em ${this.x.fmtDist(dist)}: `}${stripTags(nxt.text)}`; ic = /direita/.test(nxt.text) ? '↱' : /esquerda/.test(nxt.text) ? '↰' : '⬆'; }
      else main = `Siga até ${alvo}`;
    }
    this.setBanner(ic, main, `${l.end ? 'Até o destino' : 'Até o ponto ' + l.to.nome} · ${this.x.fmtDist(left)} · ${Math.max(1, Math.round(walkSec(left) / 60))} min`);
  }

  updateEta(now) {
    if (!this.ui) return;
    const s = this.seg; if (!s) return;
    let eta = this.journey.arrive + Math.max(0, this.delay);
    const last = this.segs[this.segs.length - 1];
    if (s === last && s.type === 'walk') eta = now + (s.P.total - this.m) / WALK_MPS;
    this.ui.eta.innerHTML = `<b>${this.x.hhmm(eta)}</b> · ${Math.max(0, Math.round((eta - now) / 60))} min`;
  }

  // ---------------- perguntas ----------------
  askBus(l) {
    this.showCard(`<div class="g-q"><span class="badge">${this.x.esc(l.line.numero)}</span><div><b>Conseguiu pegar o ${this.x.esc(l.line.numero)}?</b>
      <small>Previsto às ${this.x.hhmm(l.depart)} no ponto ${this.x.esc(l.fromStop.nome)}, sentido ${this.x.esc(l.headsign || l.line.nome)}</small></div></div>
      <div class="g-row"><button class="btn primary" data-a="yes">Sim, embarquei 🎉</button><button class="btn soft" data-a="no">Não consegui</button></div>
      <button class="btn ghost" data-a="wait">Ainda não passou</button>`, (a) => {
      if (a === 'yes') { this.answered = true; this.next(); }
      else if (a === 'no') { this.answered = true; this.replan(l); }
      else { this.hideCard(); this.answered = false; this.snooze = this.now() + 90; this.waitLonger(l); }
    });
    this.x.vibrate([150, 80, 150]);
  }
  // "ainda não passou": volta a perguntar daqui a pouco, e oferece recalcular se atrasar demais
  waitLonger(l) {
    const s = this.seg;
    const check = () => {
      if (this.seg !== s || this.answered || !this.ui) return;
      if (this.now() < this.snooze) return setTimeout(check, 1000);
      const late = Math.round((this.now() - l.depart) / 60);
      this.showCard(`<div class="g-q"><span class="badge">${this.x.esc(l.line.numero)}</span><div><b>E agora, o ${this.x.esc(l.line.numero)} passou?</b>
        <small>${late > 0 ? `Já está ${late} min atrasado em relação à tabela.` : 'Ainda dentro do horário.'}</small></div></div>
        <div class="g-row"><button class="btn primary" data-a="yes">Embarquei 🎉</button><button class="btn soft" data-a="no">Ver outras opções</button></div>
        <button class="btn ghost" data-a="wait">Esperar mais um pouco</button>`, (a) => {
        if (a === 'yes') { this.answered = true; this.next(); }
        else if (a === 'no') { this.answered = true; this.replan(l); }
        else { this.hideCard(); this.snooze = this.now() + 120; setTimeout(check, 1000); }
      });
    };
    setTimeout(check, 1000);
  }

  // perdeu o ônibus: recalcula a partir de onde a pessoa está
  replan(missed) {
    const me = this.x.getMe(), now = this.now();
    const here = this.useGps && me ? { lat: me.lat, lng: me.lng } : { lat: missed.fromStop.lat, lng: missed.fromStop.lng };
    const opts = plan(this.x.getRede(), here, this.dest, { now: cuiabaNow(), startSec: now + 30 });
    // inclui explicitamente "esperar o próximo da mesma linha", se houver
    const sameLine = (j) => j.legs.find((x) => x.type === 'bus')?.line.numero === missed.line.numero;
    const list = [...opts].filter((j) => j.buses || j.walkTotal < 2500);
    if (!list.some(sameLine)) {
      const more = plan(this.x.getRede(), here, this.dest, { now: cuiabaNow(), startSec: missed.depart + 120 }).filter(sameLine);
      if (more[0]) list.push(more[0]);
    }
    // mais alternativas: repete a busca saindo depois do 1º ônibus de cada opção
    const sig = (j) => j.legs.filter((x) => x.type === 'bus').map((x) => x.line.numero).join('+');
    for (let n = 0; n < 3 && list.length < 4; n++) {
      const lastBus = list.map((j) => j.legs.find((x) => x.type === 'bus')?.depart).filter(Boolean).sort((a, b) => b - a)[0];
      if (!lastBus) break;
      for (const j of plan(this.x.getRede(), here, this.dest, { now: cuiabaNow(), startSec: lastBus + 60 })) if (j.buses && !list.some((x) => sig(x) === sig(j) && Math.abs(x.arrive - j.arrive) < 120)) list.push(j);
    }
    list.sort((a, b) => a.arrive - b.arrive);
    const top = list.slice(0, 4);
    if (!top.length) {
      this.showCard(`<div class="g-q"><span class="badge">!</span><div><b>Não achei outro ônibus agora</b><small>Pode ser que não haja mais viagens hoje nesse trecho.</small></div></div>
        <button class="btn soft" data-a="end">Encerrar guia</button>`, () => this.stop());
      return;
    }
    const best = top[0];
    const desc = (j) => {
      const b = j.legs.find((x) => x.type === 'bus');
      if (!b) return `Ir a pé (${Math.round(walkSec(j.walkTotal) / 60)} min)`;
      const w = j.legs[0].type === 'walk' && j.legs[0].dist > 40 ? ` · andar ${Math.max(1, Math.round(j.legs[0].sec / 60))} min até ${this.x.esc(b.fromStop.nome)}` : ' · neste ponto';
      const tag = b.line.numero === missed.line.numero ? `Esperar o próximo ${this.x.esc(b.line.numero)}` : `Pegar o ${this.x.esc(b.line.numero)}`;
      return `${tag} às ${this.x.hhmm(b.depart)}${w}${j.buses > 1 ? ` · ${j.buses} ônibus` : ''}`;
    };
    this.showCard(`<div class="g-q"><span class="badge">↻</span><div><b>Sem problemas! Recalculei daqui</b><small>Escolha como seguir — a primeira chega mais cedo.</small></div></div>
      <div class="g-opts">${top.map((j, i) => `<button class="g-opt ${j === best ? 'best' : ''}" data-a="${i}">
        <span><b>${desc(j)}</b><small>chega ${this.x.hhmm(j.arrive)} · ${Math.round((j.arrive - now) / 60)} min${j === best ? ' · recomendado' : j.arrive - best.arrive > 0 ? ` · +${Math.round((j.arrive - best.arrive) / 60)} min` : ''}</small></span><i>›</i></button>`).join('')}</div>
      <button class="btn ghost" data-a="end">Encerrar guia</button>`, async (a) => {
      if (a === 'end') return this.stop();
      const j = top[+a]; this.hideCard();
      this.setBanner('⏳', 'Atualizando o trajeto…', '');
      this.delay = 0; this.journey = j;
      await this.load(j);
    });
    this.x.vibrate(120);
  }

  alight(l) {
    this.showCard(`<div class="g-q"><span class="badge">⬇</span><div><b>Desça agora em ${this.x.esc(l.toStop.nome)}!</b><small>Fim do trecho no ${this.x.esc(l.line.numero)}.</small></div></div>
      <button class="btn primary" data-a="ok">Desci ✓</button>`, () => { this.hideCard(); this.next(); });
  }

  finish() {
    const d = this.dest;
    this.x.km.setWalker({ mode: 'wait', lng: d.lng, lat: d.lat, heading: this.lastHeading || 0 });
    this.setBanner('★', `Você chegou em ${d.nome}!`, `Chegada às ${this.x.hhmm(this.now())}`);
    this.x.vibrate([100, 60, 100, 60, 300]);
    this.showCard(`<div class="g-q"><span class="badge">🎀</span><div><b>Chegou! Boa, ${this.x.esc(this.x.charName())} te trouxe até aqui.</b><small>${this.x.esc(d.nome)}</small></div></div>
      <button class="btn primary" data-a="end">Encerrar guia</button>`, () => this.stop());
    this.segs = []; this.idx = 0;
  }

  // ---------------- interface ----------------
  buildUI() {
    const root = document.createElement('div');
    root.className = 'guide';
    root.innerHTML = `<div class="g-top glass"><span class="g-ic"></span><div class="g-txt"><b class="g-main"></b><small class="g-sub"></small></div></div>
      <div class="g-bot glass">
        <div class="g-card" hidden></div>
        <div class="g-bar"><div class="g-eta"></div>
          <button class="g-btn" data-g="center" hidden>◎ Centralizar</button>
          <button class="g-btn" data-g="mode"></button>
          <button class="g-btn end" data-g="end">Encerrar</button></div>
      </div>`;
    document.body.appendChild(root);
    const q = (s) => root.querySelector(s);
    this.ui = { root, ic: q('.g-ic'), main: q('.g-main'), sub: q('.g-sub'), card: q('.g-card'), eta: q('.g-eta'), center: q('[data-g="center"]'), mode: q('[data-g="mode"]') };
    q('[data-g="end"]').onclick = () => this.stop();
    this.ui.center.onclick = () => { this.follow = true; this.ui.center.hidden = true; };
    this.ui.mode.onclick = () => {
      if (this.useGps) { this.useGps = false; this.setSpeed(1); }
      else { const order = [1, 5, 20]; this.setSpeed(order[(order.indexOf(this.speed) + 1) % order.length]); }
      this.paintMode();
    };
    this.paintMode();
  }
  paintMode() { if (this.ui) this.ui.mode.textContent = this.useGps ? '📍 GPS · simular' : `▶ Simulação ${this.speed}×`; }
  setBanner(ic, main, sub) {
    if (!this.ui) return;
    if (this._b === ic + main + sub) return; this._b = ic + main + sub;
    this.ui.ic.textContent = ic; this.ui.main.textContent = main; this.ui.sub.textContent = sub;
  }
  showCard(html, onAnswer) {
    if (!this.ui) return;
    this.cardOpen = true;
    const c = this.ui.card; c.innerHTML = html; c.hidden = false;
    c.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => onAnswer(b.dataset.a));
  }
  hideCard() { if (!this.ui) return; this.cardOpen = false; this.ui.card.hidden = true; this.ui.card.innerHTML = ''; }
}
const stripTags = (s) => String(s).replace(/<[^>]+>/g, '');
