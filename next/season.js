// Seasons (v2.27): a mountain ridge at the foot of Today, dressed up only while it's the season. Nothing here is permanent:
// 1 Dec – 6 Jan snow + lights, 31 Dec – 1 Jan fireworks, 25 – 31 Oct Halloween, else the plain ridge. Try one: ?season=xmas|ny|halloween|none
(function () {
  const q = new URLSearchParams(location.search).get('season');
  const season = (k) => { const md = k.slice(5); if (q) return q; if (md === '12-31' || md === '01-01') return 'ny'; if (md >= '12-01' || md <= '01-06') return 'xmas'; if (md >= '10-25' && md <= '10-31') return 'halloween'; return 'none'; };
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647); // same picture every time
  const HUES = ['#ffc93d', '#ff9cc4', '#8ecbff', '#5fe0b0', '#ff7a6b', '#cfb0ff'];

  // ---------- northern lights: earned by studying, only in the evening (from 17:00 until the day ends at 04:00) ----------
  // 1 h = a faint band, 2 h = two, 3 h = the full show (the same 3 h that put snow on a study peak). Try one: ?aurora=1|2|3
  const NEED = [60, 120, 180], qa = Number(new URLSearchParams(location.search).get('aurora')) || 0;
  function auroraLevel(isToday) {
    if (!isToday) return 0; if (qa) return Math.min(3, qa);
    const h = hourNow(), m = DATA?.days?.[DATA.today]?.study || 0;
    return h >= 17 || h < 4 ? NEED.filter((n) => m >= n).length : 0;
  }
  function aurora(lvl) { // each curtain = thin rays standing on a wavy line, its own layer, only moved and faded; it stops after ~30 s (next.css), so an open page costs nothing
    const B = [[14, 74, 0.9, 'a1'], [-12, 88, 0.75, 'a2'], [36, 58, 0.8, 'a1']].slice(0, lvl), r = rnd(23);
    const defs = `<defs><linearGradient id="a1" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#5fe0b0" stop-opacity="0"/><stop offset=".12" stop-color="#8ff5cf"/><stop offset=".5" stop-color="#3fc99a" stop-opacity=".55"/><stop offset="1" stop-color="#8a6fe0" stop-opacity="0"/></linearGradient>
      <linearGradient id="a2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#5fe0b0" stop-opacity="0"/><stop offset=".15" stop-color="#5fe0b0"/><stop offset=".55" stop-color="#a98cf0" stop-opacity=".6"/><stop offset="1" stop-color="#ff9cc4" stop-opacity="0"/></linearGradient>
      <filter id="af" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="3.2 1.6"/></filter></defs>`, stars = `<svg viewBox="0 -70 390 220" aria-hidden="true">${Array.from({ length: 22 }, () => `<circle cx="${(r() * 390).toFixed(0)}" cy="${(-68 + r() * 90).toFixed(0)}" r="${(0.5 + r() * 0.7).toFixed(1)}" fill="#eef6f5" opacity="${(0.35 + r() * 0.5).toFixed(2)}"/>`).join('')}</svg>`;
    return `<div class="au-sky">${stars}${B.map(([y, h, o, g], n) => {
      const ph = n * 2.1 + 0.6, rays = Array.from({ length: 58 }, (_, i) => { const x = -30 + i * 7.8, b = y + 17 * Math.sin(x / 58 + ph) + 8 * Math.sin(x / 23 + ph * 2), hh = h * (0.55 + 0.45 * Math.abs(Math.sin(x / 37 + ph * 3))) * (0.82 + r() * 0.3); return `<rect x="${x.toFixed(1)}" y="${(b - hh).toFixed(1)}" width="8.6" height="${hh.toFixed(1)}" fill="url(#${g})" opacity="${(0.55 + 0.45 * Math.sin(x / 47 + ph) ** 2).toFixed(2)}"/>`; }).join('');
      return `<svg class="au au${n}" style="--o:${o}" viewBox="-30 -70 450 220" aria-hidden="true">${n ? '' : defs}<g filter="url(#af)">${rays}</g></svg>`; }).join('')}</div>`;
  }

  function ridge(s, lvl = 0) {
    const r = rnd(7), W = 390, H = 150, tree = (x, y, h, lit) => {
      const l = Array.from({ length: 3 }, (_, i) => `M${x} ${y - h + i * h * 0.24}L${x + h * (0.17 + i * 0.07)} ${y - h * 0.62 + i * h * 0.27}H${x - h * (0.17 + i * 0.07)}Z`).join('');
      return `<path d="${l}" class="tr"/>${lit ? `<path d="M${x} ${y - h - 6}l1.8 4 4.2.4-3.2 2.8 1 4.2-3.8-2.3-3.8 2.3 1-4.2-3.2-2.8 4.2-.4z" fill="#ffc93d"/>${Array.from({ length: 7 }, (_, i) => `<circle cx="${(x + (r() - 0.5) * h * (0.14 + i * 0.045)).toFixed(1)}" cy="${(y - h * (0.8 - i * 0.105)).toFixed(1)}" r="1.9" fill="${HUES[i % 5]}" class="tw" style="animation-delay:${-(i * 0.7).toFixed(1)}s"/>`).join('')}` : ''}`; };
    const snow = s === 'xmas' ? Array.from({ length: 26 }, () => `<circle cx="${(r() * W).toFixed(0)}" cy="-6" r="${(1 + r() * 1.5).toFixed(1)}" class="sn" style="animation-duration:${(7 + r() * 7).toFixed(1)}s;animation-delay:${(-r() * 14).toFixed(1)}s"/>`).join('') : '';
    const cap = s === 'xmas' || s === 'ny' ? '<path d="M96 34L82 53l8-3 6 6 7-5 9 5z M262 20l-17 22 9-3 8 7 8-6 11 6z M349 52l-11 13 7-2 5 4 6-4 7 3z" class="cap"/>' : '';
    return `<svg class="rg ${s}" viewBox="0 ${lvl ? -70 : 0} ${W} ${lvl ? H + 70 : H}" role="img" aria-label="${lvl ? 'Northern lights over ' : ''}Mountains${{ xmas: ' with a Christmas tree in the snow', ny: ', Happy New Year', halloween: ' under a pumpkin moon' }[s] || ''}">
      ${s === 'halloween' ? '<g fill="#ff9a3d"><ellipse cx="318" cy="32" rx="22" ry="18"/></g><path d="M308 27l5 6h-9zM328 27l4 6h-9zM305 38q13 9 26 0l-5 0-3 3-3-3h-4l-3 3-3-3z" fill="#0b1a20"/>' : s === 'none' ? '<circle cx="318" cy="30" r="11" class="moon"/>' : ''}
      <path d="M0 112L40 78 96 34 150 96 190 66 262 20 316 86 349 52 390 90V150H0Z" class="r1"/>${cap}
      <path d="M0 128Q60 104 130 122T270 118T390 124V150H0Z" class="r2"/>
      ${tree(34, 133, 30)}${tree(58, 138, 38)}${s === 'xmas' ? tree(196, 143, 66, true) : ''}${tree(322, 134, 34)}${tree(348, 139, 42)}${tree(302, 139, 24)}${snow}</svg>`;
  }

  // ---------- fireworks on a canvas over the page: they never catch a tap ----------
  let fx = null;
  function fireworks(ms) {
    if (calm() || fx) return;
    const c = document.createElement('canvas'), g = c.getContext('2d'), d = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight, end = performance.now() + ms;
    c.className = 'fx'; c.width = W * d; c.height = H * d; g.scale(d, d); document.body.appendChild(c); fx = c;
    let P = [], next = 0, last = performance.now();
    const boom = (x, y) => { const col = HUES[Math.floor(Math.random() * HUES.length)], n = 64, v = 110 + Math.random() * 90; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, s = v * (0.55 + Math.random() * 0.45); P.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, l: 1.1 + Math.random() * 0.6, col }); } };
    (function frame(now) {
      const dt = Math.min(0.04, (now - last) / 1000); last = now; g.clearRect(0, 0, W, H);
      if (now < end && now > next) { boom(W * (0.15 + Math.random() * 0.7), H * (0.12 + Math.random() * 0.4)); next = now + 280 + Math.random() * 420; }
      P = P.filter((p) => (p.t += dt) < p.l);
      for (const p of P) { p.vx *= 1 - 1.4 * dt; p.vy = p.vy * (1 - 1.4 * dt) + 60 * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.globalAlpha = Math.max(0, 1 - p.t / p.l); g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, 3, 0, 7); g.fill(); }
      if ((now < end || P.length) && !document.hidden) requestAnimationFrame(frame); else { c.remove(); fx = null; }
    })(last);
  }
  window.drawSeason = function (el, k, isToday = true) {
    const s = season(k), lvl = s === 'ny' ? 0 : auroraLevel(isToday), key = s + lvl, was = el.dataset.s;
    // an earned sky goes to the top of Today, where he sees it; otherwise the ridge is the foot of the page
    const box = el.parentElement; if (lvl && box.firstElementChild !== el) box.prepend(el); else if (!lvl && box.lastElementChild !== el) box.append(el);
    el.classList.toggle('sky', lvl > 0);
    document.body.dataset.season = s;
    if (was !== key) { el.dataset.s = key; el.innerHTML = `${s === 'ny' ? `<button class="rg-b" aria-label="More fireworks">${ridge(s)}<b>${k.slice(5) === '01-01' ? k.slice(0, 4) : Number(k.slice(0, 4)) + 1}</b><small>Tap for fireworks</small></button>` : (lvl ? aurora(lvl) : '') + ridge(s, lvl) + (lvl ? `<p class="au-t">${lvl === 3 ? 'You earned the full sky' : 'You earned this one'}</p>` : '')}`; el.querySelector('.rg-b')?.addEventListener('click', () => { navigator.vibrate?.([10, 40, 20]); fireworks(5000); }); }
    if (s === 'ny' && !sessionStorage.fx) { sessionStorage.fx = 1; fireworks(4500); } // once per visit, by itself
  };

  // ---------- drawn icons instead of emojis (not in his own notes, not the status colours) ----------
  const MAP = { '📘': 'study', '📚': 'study', '📖': 'study', '🎬': 'film', '🎂': 'gift', '🎁': 'gift', '🎉': 'sparkle', '⛷': 'run', '🏃': 'run', '🏋': 'gym', '💪': 'gym', '🪥': 'mouth', '🧵': 'mouth', '🎹': 'piano', '💸': 'spend', '💶': 'spend', '💰': 'spend', '🍽': 'food', '🥩': 'food', '😴': 'night', '🌙': 'night', '☀': 'awake', '⏰': 'awake', '☕': 'caffeine', '🚿': 'shower', '🏠': 'home', '🧹': 'home', '🗑': 'trash', '⚖': 'weight', '🔥': 'flame', '📅': 'cal', '🗓': 'cal', '✈': 'plane', '🚩': 'flag', '🏁': 'flag', '🧺': 'laundry', '💭': 'dump', '✏': 'notes', '📝': 'notes', '🩺': 'plus', '🩸': 'drop', '✅': 'check' };
  const RE = /(?![\u00A9\u00AE\u2122\u2194-\u21AA\u2934\u2935\u2B05-\u2B07\u25B6\u23F8\u2B1B\u2B1C\u{1F534}\u{1F535}\u{1F7E0}-\u{1F7EB}\u{1F384}])\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*(\u200D\p{Extended_Pictographic}\uFE0F?)*\s?/gu;
  const HAS = new RegExp(RE.source, 'u');
  function clean(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest('.note, textarea, svg, #graph, #ptree') ? NodeFilter.FILTER_REJECT : HAS.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
    const L = []; while (w.nextNode()) L.push(w.currentNode);
    for (const n of L) {
      const p = n.parentElement, all = n.data.trim(), bare = all.replace(RE, '').trim() === '';
      if (bare && p.childNodes.length === 1) { const id = MAP[[...all][0]]; if (!id && !/^(I|SPAN|B)$/.test(p.tagName)) continue; p.innerHTML = window.ICONS[id] ? window.nextIco(id) : p.closest('.n-needs, .n-news, .n-big') ? '<span class="dot"></span>' : ''; } else n.data = n.data.replace(RE, '');
    }
  }
  const areas = ['#p-today', '#p-stats', '#p-home', '#sheet', '#toast', '#settings'].map((s) => document.querySelector(s));
  const mo = new MutationObserver((ms) => { const S = new Set(ms.map((m) => m.target.nodeType === 1 ? m.target : m.target.parentElement).filter(Boolean)); mo.disconnect(); for (const e of S) if (e.isConnected) clean(e); watch(); });
  const watch = () => areas.forEach((a) => mo.observe(a, { childList: true, subtree: true, characterData: true }));
  areas.forEach(clean); watch();
})();
