// Baixa o mapa de Cuiabá e Várzea Grande (zoom 10 a 14; acima disso o mapa amplia os mesmos dados)
// mais fontes, ícones, linhas e lugares, para usar o app sem internet.
const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const BBOX = { w: -56.25, e: -55.93, s: -15.73, n: -15.48 };
const FONTS = ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic'];
const lon2x = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const lat2y = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };

export async function downloadCity(onProgress) {
  if (!('caches' in window)) throw new Error('Este navegador não permite guardar o mapa.');
  const cache = await caches.open('kb-offline');
  const style = await (await fetch(STYLE)).json();
  const urls = new Set([STYLE, new URL('../data/rede.json', import.meta.url).href, 'https://pontoos.com.br/data/lugares.json']);
  for (const src of Object.values(style.sources)) {
    if (!src.url) continue;
    urls.add(src.url);
    const tj = await (await fetch(src.url)).json();
    const tpl = tj.tiles?.[0]; if (!tpl) continue;
    for (let z = Math.max(tj.minzoom ?? 0, 10); z <= Math.min(tj.maxzoom ?? 14, 14); z++) {
      for (let x = lon2x(BBOX.w, z); x <= lon2x(BBOX.e, z); x++) for (let y = lat2y(BBOX.n, z); y <= lat2y(BBOX.s, z); y++) urls.add(tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y));
    }
  }
  if (style.sprite) for (const suf of ['.json', '.png', '@2x.json', '@2x.png']) urls.add(style.sprite + suf);
  if (style.glyphs) for (const f of FONTS) for (const r of ['0-255', '256-511', '8192-8447']) urls.add(style.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', r));

  const list = [...urls]; let done = 0, fail = 0, i = 0;
  const worker = async () => {
    while (i < list.length) {
      const u = list[i++];
      try { if (!(await cache.match(u))) { const res = await fetch(u); if (res.ok) await cache.put(u, res); else fail++; } } catch { fail++; }
      done++; onProgress?.(done, list.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  try { await navigator.storage?.persist?.(); } catch { /* */ }
  return { total: list.length, fail };
}

export async function offlineInfo() {
  try { const c = await caches.open('kb-offline'); return (await c.keys()).length; } catch { return 0; }
}
