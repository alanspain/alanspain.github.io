// Animações (GSAP + Lenis) e sons fofos (Web Audio, sem arquivos: funciona offline).
// Liga-se ao app por eventos e observadores, sem mexer na lógica das telas.
const gsap = window.gsap;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s, r = document) => r.querySelector(s);

// ======================= sons =======================
let ctx = null, master = null, lastSound = 0;
let soundOn = (() => { try { return JSON.parse(localStorage.getItem('kb:sound')) ?? true; } catch { return true; } })();
export const isSoundOn = () => soundOn;
export function setSound(on) { soundOn = on; try { localStorage.setItem('kb:sound', JSON.stringify(on)); } catch { /* */ } if (on) play('select', true); }

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.32;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// uma nota com envelope suave; f2 = glissando até essa frequência
function tone({ f, f2 = f, dur = 0.12, type = 'sine', vol = 0.3, at = 0, attack = 0.006, harm = 0 }) {
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + at;
  const g = a.createGain(); g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  g.connect(master);
  const voices = harm ? [[1, 1], [2, harm], [3.01, harm * 0.4]] : [[1, 1]];
  for (const [mul, lv] of voices) {
    const o = a.createOscillator(), og = a.createGain(); og.gain.value = lv;
    o.type = type; o.frequency.setValueAtTime(f * mul, t0); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2 * mul, t0 + dur * 0.7);
    o.connect(og); og.connect(g); o.start(t0); o.stop(t0 + dur + 0.02);
  }
}
const C5 = 523.25, E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.5, G6 = 1568;
const SOUNDS = {
  tap: () => tone({ f: 880, f2: 660, dur: 0.06, vol: 0.12, type: 'sine' }),                                   // toque leve
  pop: () => { tone({ f: 420, f2: 900, dur: 0.1, vol: 0.28 }); tone({ f: 1400, dur: 0.05, vol: 0.08, at: 0.05 }); }, // bolhinha
  tab: () => tone({ f: 700, f2: 1050, dur: 0.09, vol: 0.18, type: 'triangle' }),
  open: () => { tone({ f: C5, dur: 0.09, vol: 0.16, type: 'triangle' }); tone({ f: G5, dur: 0.14, vol: 0.16, type: 'triangle', at: 0.06 }); },
  close: () => tone({ f: 900, f2: 420, dur: 0.12, vol: 0.12, type: 'sine' }),                               // "fiuu"
  select: () => [C6, E6, G6].forEach((f, i) => tone({ f, dur: 0.18, vol: 0.13, type: 'triangle', at: i * 0.055 })), // brilhinho
  success: () => [C5, E5, G5, C6].forEach((f, i) => tone({ f, dur: 0.35, vol: 0.16, harm: 0.25, at: i * 0.08 })),
  ding: () => { tone({ f: C6, dur: 0.6, vol: 0.2, harm: 0.3 }); tone({ f: A5, dur: 0.8, vol: 0.18, harm: 0.3, at: 0.22 }); }, // "plim-plom"
  alert: () => [0, 0.14, 0.28].forEach((at) => tone({ f: E6, dur: 0.09, vol: 0.16, type: 'square', at })),
  no: () => tone({ f: 520, f2: 330, dur: 0.18, vol: 0.14, type: 'triangle' }),
  toast: () => tone({ f: G5, f2: C6, dur: 0.1, vol: 0.09 })
};
export function play(name, force = false) {
  if ((!soundOn && !force) || !SOUNDS[name]) return;
  const now = performance.now(); if (now - lastSound < 70 && !force) return; // um som por vez
  lastSound = now;
  try { SOUNDS[name](); } catch { /* áudio indisponível */ }
}
// o iPhone só libera áudio depois de um toque
addEventListener('pointerdown', () => { if (soundOn) audio(); }, { once: true, capture: true });

// ======================= animações =======================
const EASE_SPRING = 'back.out(1.7)', EASE_SOFT = 'power3.out';
const anim = (target, vars) => { if (!gsap || REDUCE || !target) return; gsap.killTweensOf(target); return gsap.fromTo(target, vars.from, { ...vars.to, overwrite: true }); };

function bounce(el, s = 0.72) { if (!gsap || REDUCE || !el) return; gsap.fromTo(el, { scale: s }, { scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.42)', clearProps: 'transform' }); }

// painel: entra com mola; conteúdo em cascata quando muda de tela
function watchSheet() {
  const sheet = $('#sheet'), body = $('#sheetBody'); if (!sheet || !body) return;
  let wasOpen = sheet.classList.contains('open');
  new MutationObserver(() => {
    const open = sheet.classList.contains('open');
    if (open === wasOpen) return; wasOpen = open;
    if (open) { play('open'); anim(sheet, { from: { y: 60, scale: 0.94, opacity: 0.4 }, to: { y: 0, scale: 1, opacity: 1, duration: 0.55, ease: EASE_SPRING, clearProps: 'transform,opacity' } }); }
    else play('close');
  }).observe(sheet, { attributes: true, attributeFilter: ['class'] });

  let lastKey = '', lastAt = 0;
  const cascade = (root) => {
    if (!gsap || REDUCE) return;
    const els = [...root.querySelectorAll(':scope > h3, :scope > .field, :scope > .seg, :scope > .od, .list > li, .chars > .char, .trips > .trip, .steps-list > li, .trip-head, .guide-start')].slice(0, 16);
    if (els.length) gsap.fromTo(els, { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.42, stagger: 0.028, ease: EASE_SOFT, clearProps: 'transform,opacity', overwrite: true });
  };
  new MutationObserver(() => {
    const key = (body.querySelector('h3, .trip-head')?.textContent || '').replace(/[\d:→·\s]+/g, '').slice(0, 40);
    const now = performance.now();
    // mesma tela re-desenhada (ex.: horários atualizando): sem cascata, só destaca a personagem escolhida
    if (key === lastKey && now - lastAt < 4000) { bounce(body.querySelector('.char.on .face')); lastAt = now; return; }
    lastKey = key; lastAt = now; cascade(body);
  }).observe(body, { childList: true });
  // resultados do "Como chegar" entram em cascata também
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.classList?.contains('trips') || n.id === 'pRes')) cascade(n);
  }).observe(body, { childList: true, subtree: true });
}

// guia: cartões de pergunta surgem com mola e som próprio; instruções deslizam
function watchGuide() {
  new MutationObserver((ms) => {
    for (const m of ms) {
      const t = m.target;
      if (t.classList?.contains('g-card') && m.attributeName === 'hidden' && !t.hidden) {
        anim(t, { from: { y: 26, opacity: 0, scale: 0.94 }, to: { y: 0, opacity: 1, scale: 1, duration: 0.5, ease: EASE_SPRING, clearProps: 'transform,opacity' } });
        const txt = t.textContent || '';
        if (/Desça agora/.test(txt)) play('alert', true);
        else if (/Chegou/.test(txt)) play('success', true);
        else if (t.querySelector('[data-a="yes"]')) play('ding', true);
        else play('pop');
      }
      if (t.classList?.contains('g-main') || t.parentElement?.classList?.contains('g-main')) {
        const main = t.classList?.contains('g-main') ? t : t.parentElement;
        const sig = main.textContent.replace(/\d+[\d,.]*\s*(m|km|min|s)\b/g, '').replace(/^Em\s*:?|^Agora:\s*/, '');
        if (sig !== main.dataset.sig) { main.dataset.sig = sig; anim(main.closest('.g-top'), { from: { y: -10, opacity: 0.5 }, to: { y: 0, opacity: 1, duration: 0.35, ease: EASE_SOFT, clearProps: 'transform,opacity' } }); }
      }
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true });
}

// toques: som + micro-animação conforme o tipo de botão
function wireTaps() {
  document.addEventListener('click', (e) => {
    const el = e.target.closest('button, .item, label.btn'); if (!el) return;
    if (el.closest('.tabbar')) { play(el.classList.contains('fab') ? 'pop' : 'tab'); bounce(el.querySelector('svg'), 0.6); return; }
    if (el.classList.contains('char')) { play('select'); return; }
    if (el.dataset.a === 'yes') { play('success', true); return; }
    if (el.dataset.a === 'no') { play('no'); return; }
    if (el.id === 'routeBtn' || el.id === 'tGuide' || el.classList.contains('primary')) { play('pop'); bounce(el, 0.9); return; }
    play('tap');
  }, true);
  // avatar do topo gira ao trocar de personagem
  const av = $('#avatarBtn');
  if (av) new MutationObserver(() => { if (gsap && !REDUCE) gsap.fromTo(av, { rotate: -25, scale: 0.6 }, { rotate: 0, scale: 1, duration: 0.8, ease: 'elastic.out(1, 0.45)', clearProps: 'transform' }); }).observe(av, { childList: true });
  // avisos (toast) com um "plim" baixinho
  const toast = $('#toast');
  if (toast) new MutationObserver(() => { if (toast.classList.contains('show')) play('toast'); }).observe(toast, { attributes: true, attributeFilter: ['class'] });
  // janelas (boas-vindas, instalar) surgem com mola
  for (const m of document.querySelectorAll('.modal')) new MutationObserver(() => { if (!m.hidden) { play('pop'); anim(m.querySelector('.card'), { from: { y: 40, scale: 0.9, opacity: 0 }, to: { y: 0, scale: 1, opacity: 1, duration: 0.6, ease: EASE_SPRING, clearProps: 'transform,opacity' } }); } }).observe(m, { attributes: true, attributeFilter: ['hidden'] });
}

// rolagem suave (Lenis) no painel quando há mouse/trackpad; no toque, a rolagem nativa do celular é melhor
function smoothScroll() {
  if (REDUCE || !window.Lenis || !matchMedia('(pointer: fine)').matches) return;
  const wrapper = $('#sheetBody'); if (!wrapper) return;
  const lenis = new window.Lenis({ wrapper, content: wrapper, smoothWheel: true, lerp: 0.12 });
  const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); }; requestAnimationFrame(raf);
}

export function initFx() {
  try { watchSheet(); watchGuide(); wireTaps(); smoothScroll(); } catch (e) { console.warn('fx', e); }
  // entrada do app: barra e topo deslizam
  if (gsap && !REDUCE) {
    gsap.from('.topbar', { y: -40, opacity: 0, duration: 0.7, ease: EASE_SPRING, delay: 0.15, clearProps: 'transform,opacity' });
    gsap.from('.tabbar', { y: 60, opacity: 0, duration: 0.7, ease: EASE_SPRING, delay: 0.25, clearProps: 'transform,opacity' });
    gsap.from('.tabbar .fab', { scale: 0.3, duration: 0.9, ease: 'elastic.out(1, 0.45)', delay: 0.45, clearProps: 'transform' });
  }
}
