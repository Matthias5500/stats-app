// Picture of the day (v2.24): one drawn picture + one sentence on Today, nothing to answer or tick; seen ones stay as a gallery under Study → Overview.
// stats.json → pictures: [{ title, dir, start: 'YYYY-MM-DD' }] · dir holds index.json [{ n, file, title, line }] + the SVGs. No config, or all shown → no tile.
(() => {
  const enc = (p) => p.split('/').map(encodeURIComponent).join('/'), sets = () => (CFG.pictures || []).filter((s) => s.dir && /^\d{4}-\d{2}-\d{2}$/.test(s.start || ''));
  const idx = {}, art = {};
  const list = (s) => (idx[s.dir] ||= gh(enc(s.dir + '/index.json')).then((t) => (t ? JSON.parse(t) : [])).catch((e) => { delete idx[s.dir]; throw e; }));
  // only known shapes, attributes and text are copied into a new drawing; everything else is left behind
  const OK = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'marker', 'clipPath', 'linearGradient', 'radialGradient', 'stop']);
  const ATTR = /^(id|d|points|x|y|x1|x2|y1|y2|r|rx|ry|cx|cy|dx|dy|width|height|viewBox|transform|fill|stroke|opacity|offset|orient|refX|refY|markerWidth|markerHeight|markerUnits|gradientUnits|preserveAspectRatio|(fill|stroke|clip|font|text|letter|stop|marker|dominant|baseline|paint)-[a-z-]+)$/;
  function copy(n) {
    if (n.namespaceURI !== 'http://www.w3.org/2000/svg' || !OK.has(n.nodeName)) return null;
    const out = document.createElementNS(n.namespaceURI, n.nodeName);
    for (const a of n.attributes) if (ATTR.test(a.name) && !/url\(\s*['"]?\s*[^#'"\s]|javascript:/i.test(a.value)) out.setAttribute(a.name, a.value);
    for (const c of n.childNodes) { const k = c.nodeType === 3 ? document.createTextNode(c.data) : c.nodeType === 1 ? copy(c) : null; if (k) out.appendChild(k); }
    return out;
  }
  function clean(text) {
    const r = copy(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement);
    if (!r || r.nodeName !== 'svg') return '';
    r.removeAttribute('width'); r.removeAttribute('height'); r.setAttribute('role', 'img');
    return new XMLSerializer().serializeToString(r);
  }
  const draw = (s, p) => (art[s.dir + p.file] ||= gh(enc(s.dir + '/' + p.file)).then((t) => clean(t || '')).catch((e) => { delete art[s.dir + p.file]; throw e; }));
  const fig = (p, svg, head) => `${head ? `<h2>${esc(head)}</h2>` : ''}<div class="pic-a">${svg}</div><p class="pic-l"><b>${esc(p.title)}</b> ${esc(p.line)}</p>`;
  const nth = (s, k) => daysBetween(s.start, k) + 1; // day 1 = the start day

  // Today: k = the shown day (a past day shows the picture it had)
  window.drawPicture = async (el, k) => {
    if (!el) return;
    const s = sets().filter((q) => nth(q, k) >= 1).sort((a, b) => b.start.localeCompare(a.start))[0], want = s ? s.dir + k : '';
    if (el.dataset.pic === want) return;
    el.dataset.pic = want; el.innerHTML = '';
    if (!s) return;
    try { const p = (await list(s)).find((q) => q.n === nth(s, k)); if (!p) return; const svg = await draw(s, p);
      if (el.dataset.pic === want && svg) { el.innerHTML = `<article class="card pic">${fig(p, svg, `${s.title} · ${p.n}`)}</article>`; el.querySelector('svg').setAttribute('aria-label', p.title); } } catch { delete el.dataset.pic; }
  };
  // Study: everything shown so far, newest first
  window.pictureGallery = (today) => {
    const on = sets().filter((q) => nth(q, today) >= 1).sort((a, b) => b.start.localeCompare(a.start)); if (!on.length) return null;
    const f = document.createDocumentFragment(); on.forEach((s) => f.appendChild(gallery(s, today))); return f;
  };
  function gallery(s, today) {
    const el = document.createElement('article'); el.className = 'card pics'; el.innerHTML = `<h2>${esc(s.title)}</h2><div class="pic-g"></div>`;
    list(s).then(async (all) => { const seen = all.filter((p) => p.n <= nth(s, today)).reverse(); if (!seen.length) { el.remove(); return; }
      const got = await Promise.all(seen.map((p) => draw(s, p).catch(() => '')));
      el.querySelector('.pic-g').innerHTML = seen.map((p, i) => `<button data-p="${i}" aria-label="${esc(p.title)}">${got[i]}<span>${esc(p.title)}</span></button>`).join('');
      el.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.p); openSheet(esc(s.title), `<div class="pic pic-big">${fig(seen[i], got[i], '')}</div>`); })); }).catch(() => el.remove());
    return el;
  }
})();
