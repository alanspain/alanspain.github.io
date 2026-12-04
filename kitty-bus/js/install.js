// Instruções de "Adicionar à tela inicial" (iPhone e Android).
let deferred = null;
const $ = (s) => document.querySelector(s);

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function showOS(os) {
  document.querySelectorAll('#install .seg button').forEach((b) => b.classList.toggle('on', b.dataset.os === os));
  document.querySelectorAll('#install .steps').forEach((o) => o.classList.toggle('on', o.dataset.os === os));
}

export function openInstall() { showOS(isIOS() ? 'ios' : 'android'); $('#install').hidden = false; }

export function setupInstall() {
  document.querySelectorAll('#install .seg button').forEach((b) => b.onclick = () => showOS(b.dataset.os));
  $('#closeInstall').onclick = () => { $('#install').hidden = true; };
  $('#install').addEventListener('click', (e) => { if (e.target.id === 'install') $('#install').hidden = true; });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#installNow').hidden = false; });
  $('#installNow').onclick = async () => {
    if (!deferred) return;
    deferred.prompt(); await deferred.userChoice.catch(() => null); deferred = null;
    $('#installNow').hidden = true; $('#install').hidden = true;
  };
  window.addEventListener('appinstalled', () => { $('#install').hidden = true; });
}
