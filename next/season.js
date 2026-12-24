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
    const B = [[-8, 74, 0.9, 'a1'], [-34, 88, 0.75, 'a2'], [14, 58, 0.8, 'a1']].slice(0, lvl), r = rnd(23);
    const defs = `<defs><linearGradient id="a1" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#5fe0b0" stop-opacity="0"/><stop offset=".12" stop-color="#8ff5cf"/><stop offset=".5" stop-color="#3fc99a" stop-opacity=".55"/><stop offset="1" stop-color="#8a6fe0" stop-opacity="0"/></linearGradient>
      <linearGradient id="a2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#5fe0b0" stop-opacity="0"/><stop offset=".15" stop-color="#5fe0b0"/><stop offset=".55" stop-color="#a98cf0" stop-opacity=".6"/><stop offset="1" stop-color="#ff9cc4" stop-opacity="0"/></linearGradient>
      <filter id="af" x="-10%" y="-30%" width="120%" height="160%"><feGaussianBlur stdDeviation="3.2 1.6"/></filter></defs>`, stars = `<svg viewBox="0 -70 390 220" aria-hidden="true">${Array.from({ length: 22 }, () => `<circle cx="${(r() * 390).toFixed(0)}" cy="${(-68 + r() * 90).toFixed(0)}" r="${(0.5 + r() * 0.7).toFixed(1)}" fill="#eef6f5" opacity="${(0.35 + r() * 0.5).toFixed(2)}"/>`).join('')}</svg>`;
    return `<div class="au-sky">${stars}${B.map(([y, h, o, g], n) => {
      const ph = n * 2.1 + 0.6, rays = Array.from({ length: 58 }, (_, i) => { const x = -30 + i * 7.8, b = y + 17 * Math.sin(x / 58 + ph) + 8 * Math.sin(x / 23 + ph * 2), hh = h * (0.55 + 0.45 * Math.abs(Math.sin(x / 37 + ph * 3))) * (0.82 + r() * 0.3); return `<rect x="${x.toFixed(1)}" y="${(b - hh).toFixed(1)}" width="8.6" height="${hh.toFixed(1)}" fill="url(#${g})" opacity="${(0.55 + 0.45 * Math.sin(x / 47 + ph) ** 2).toFixed(2)}"/>`; }).join('');
      return `<svg class="au au${n}" style="--o:${o}" viewBox="-30 -70 450 220" aria-hidden="true">${n ? '' : defs}<g filter="url(#af)">${rays}</g></svg>`; }).join('')}</div>`;
  }

  // ---------- the mountains (v3.3, prototype OK'd by him): fractal ridges, a sunny and a shady side, snow caps, a forest in front ----------
  const rng = rnd;
  function jag(a,b,rough,r){let p=[a,b],amp=rough;for(let k=0;k<5;k++){const q=[p[0]];for(let i=1;i<p.length;i++){const m=[(p[i-1][0]+p[i][0])/2,(p[i-1][1]+p[i][1])/2+(r()-.5)*amp];q.push(m,p[i])}p=q;amp*=.52}return p}
  const P=l=>l.map(([x,y])=>x.toFixed(1)+' '+y.toFixed(1)).join('L');
  function range(c,rough,seed){const r=rng(seed);let l=[c[0]];for(let i=1;i<c.length;i++)l=l.concat(jag(c[i-1],c[i],rough,r).slice(1));return l}
  function massif(c,seed,col,snow){ // c = valley, summit, valley, summit …
    const r=rng(seed),segs=[];for(let i=1;i<c.length;i++)segs.push(jag(c[i-1],c[i],15,r));
    const all=[c[0],...segs.flatMap(s=>s.slice(1))],B=222;let o=`<path d="M${c[0][0]} ${B}L${P(all)}V${B}Z" fill="${col[0]}"/>`;
    for(let i=1;i<c.length-1;i+=2){const S=c[i],R=segs[i],L=segs[i-1],w=c[i+1][0]-S[0];
      const spine=jag(S,[S[0]+w*.16,S[1]+(B-S[1])*.45],16,r).concat(jag([S[0]+w*.16,S[1]+(B-S[1])*.45],[S[0]-w*.1,B],22,r).slice(1));
      o+=`<path d="M${P(R)}V${B}L${P(spine.slice().reverse())}Z" fill="${col[1]}"/>`;
      // ribs: short lighter ridges on the sunny side
      for(let k=0;k<2;k++){const a=L[Math.round(L.length*(.45+.24*k))],len=34+20*k;o+=`<path d="M${P(jag(a,[a[0]+12+8*k,a[1]+len],9,r))}" fill="none" stroke="${col[2]}" stroke-width="1.6" stroke-linecap="round"/>`}
      if(snow&&S[1]<100){const d=snow*(100-S[1]+28)/60,cl=L.filter(p=>p[1]<S[1]+d),cr=R.filter(p=>p[1]<S[1]+d);if(cl.length>2&&cr.length>2){
        const a=cr[cr.length-1],b=cl[0],mid=spine.find(p=>p[1]>S[1]+d*.95)||S,low=(u,v,n)=>Array.from({length:n-1},(_,j)=>{const t=(j+1)/n;return[u[0]+(v[0]-u[0])*t,u[1]+(v[1]-u[1])*t+(j%2?-d*.2:d*(.22+r()*.22))]});
        o+=`<path d="M${P(cl)}L${P([mid])}L${P(low(mid,b,5))}Z" fill="#f3f8f7"/><path d="M${P(cr)}L${P(low(a,mid,5))}L${P([mid])}L${P(spine.filter(p=>p[1]<mid[1]).reverse())}Z" fill="#b4cbd4"/>`}}}
    return o}
  const fir=(x,y,h,f)=>{let d='';for(let i=0;i<4;i++){const t=y-h+h*.2*i,w=h*(.1+.062*i),b=t+h*.34;d+=`M${x} ${t.toFixed(1)}L${(x+w).toFixed(1)} ${b.toFixed(1)}Q${x} ${(b-h*.07).toFixed(1)} ${(x-w).toFixed(1)} ${b.toFixed(1)}Z`}return`<path d="${d}" fill="${f}"/>`};
  function forest(y0,n,h,f,seed){const r=rng(seed);return Array.from({length:n},(_,i)=>{const x=(i+.2+r()*.7)*390/n;return fir(+x.toFixed(1),y0(x)+3,h*(.65+r()*.6),f)}).join('')}
  function ridge(s, lvl = 0) {
    const r = rnd(5), hill = (x) => 192 + 7 * Math.sin(x / 52 + 1) + 3 * Math.sin(x / 19), hill2 = (x) => 206 + 5 * Math.sin(x / 70 + 3), L = (f) => Array.from({ length: 40 }, (_, i) => [i * 10, f(i * 10)]), snowy = s === 'xmas' || s === 'ny';
    const stars = lvl ? '' : Array.from({ length: 30 }, () => `<circle cx="${(r() * 390).toFixed(0)}" cy="${(30 + r() * 80).toFixed(0)}" r="${(0.5 + r() * 0.7).toFixed(1)}" fill="#eef6f5" opacity="${(0.3 + r() * 0.5).toFixed(2)}"/>`).join('');
    const moon = lvl || s === 'ny' ? '' : s === 'halloween' ? '<g fill="#ff9a3d"><ellipse cx="333" cy="52" rx="21" ry="17"/></g><path d="M323 47l5 6h-9zM343 47l4 6h-9zM320 58q13 9 26 0l-5 0-3 3-3-3h-4l-3 3-3-3z" fill="#0b1a20"/>' : '<circle cx="333" cy="52" r="12" fill="#e9f0ee"/><circle cx="329" cy="49" r="2.6" fill="#cfdcd9"/><circle cx="337" cy="56" r="1.8" fill="#cfdcd9"/>';
    const tree = s !== 'xmas' ? '' : fir(196, 212, 68, '#2f6a56') + '<path d="M196 135l2.3 5 5.4.6-4 3.7 1.1 5.3-4.8-2.7-4.8 2.7 1.1-5.3-4-3.7 5.4-.6z" fill="#ffc93d"/>' + Array.from({ length: 12 }, (_, i) => { const t = 0.22 + i * 0.063; return `<circle cx="${(196 + (r() - 0.5) * 68 * (0.1 + t * 0.42)).toFixed(1)}" cy="${(144 + 68 * t).toFixed(1)}" r="2.1" fill="${HUES[i % 5]}" class="tw" style="animation-delay:${-(i * 0.7).toFixed(1)}s"/>`; }).join('');
    const fall = s !== 'xmas' ? '' : Array.from({ length: 28 }, () => `<circle cx="${(r() * 390).toFixed(0)}" cy="${lvl ? -6 : 24}" r="${(1 + r() * 1.4).toFixed(1)}" class="sn" style="animation-duration:${(8 + r() * 7).toFixed(1)}s;animation-delay:${(-r() * 14).toFixed(1)}s"/>`).join('');
    const name = { xmas: ' with a Christmas tree in the snow', ny: ', Happy New Year', halloween: ' under a pumpkin moon' }[s] || '';
    return `<svg class="rg ${s}" viewBox="0 ${lvl || s === 'ny' ? 0 : 30} 390 ${lvl || s === 'ny' ? 222 : 192}" role="img" aria-label="${lvl ? 'Northern lights over ' : ''}Mountains${name}">${stars}${moon}
      <path d="M0 222L${P(range([[0, 128], [48, 104], [92, 124], [150, 92], [206, 122], [246, 100], [300, 126], [352, 98], [390, 118]], 13, 11))}V222Z" fill="#1a363f"/>
      ${massif([[-30, 186], [92, 78], [158, 160], [238, 56], [318, 164], [368, 104], [430, 180]], 31, ['#2b525d', '#1d3d47', '#3a6773'], snowy ? 30 : 17)}
      <path d="M0 222L${P(L(hill))}V222Z" fill="#17323a"/>${forest(hill, 34, 24, '#1d443f', 3)}<path d="M0 222L${P(L(hill2))}V222Z" fill="#102730"/>${forest(hill2, 19, 34, '#163833', 9)}${tree}${fall}</svg>`;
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
