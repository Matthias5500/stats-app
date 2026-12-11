// Loot system (study gamification, PoE flavour): Freizeit balance, drops, runs, boss readiness, passive tree.
// Data in the private repo (paths from stats.json → files): freizeit (ledger), lootRuns, lootCfg (.brief/loot.json),
// concept nodes (graph.js model). Sounds: sounds/loot/*.mp3 in the PRIVATE repo only (fetched with the token, cached
// on the device); missing → a synthesized "ting". Desktop live mode: a local daemon (127.0.0.1:8792) pushes new
// ledger rows + node changes (Server-Sent Events) → instant drop label + sound + tree update.
(() => {
  const LIVE_URL = 'http://127.0.0.1:8792';
  const ORDER = ['normal', 'magic', 'rare', 'exalted', 'unique'];
  const DEF_RAR = {
    normal: { min: 2, label: 'Normal', color: '#c8c8c8', sound: 'normal' }, magic: { min: 5, label: 'Magic', color: '#8888ff', sound: 'magic' },
    rare: { min: 10, label: 'Rare', color: '#ffff77', sound: 'rare' }, exalted: { min: 30, label: 'Exalted', color: '#f0a040', sound: 'exalted' },
    unique: { min: 0, label: 'Unique', color: '#af6025', sound: 'unique' },
  };
  const S = { cfg: null, rows: [], runs: [], nodes: null, live: false, loadedFor: null, loading: null, sel: null, cam: null };
  const LIT = new Set(['🟡', '🟢']);
  const fileOf = (k, d) => (CFG.files && CFG.files[k]) || d;
  const rar = (k) => ({ ...DEF_RAR, ...(S.cfg?.rarities || {}) })[k] || DEF_RAR.normal;
  const fmtMin = (m) => { const s = m < 0 ? '−' : ''; m = Math.abs(m); return m >= 60 ? `${s}${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${s}${m} min`; };
  const WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  if (typeof HEADERS === 'object') HEADERS.freizeit = 'date,time,kind,minutes,rarity,item,source,run,note';

  // ---------- data ----------
  async function liveText(path) { const r = await fetch(`${LIVE_URL}/file?path=${encodeURIComponent(path)}`, { cache: 'no-store' }); return r.ok ? r.text() : null; }
  const read = (path) => (S.live ? liveText(path) : gh(path.split('/').map(encodeURIComponent).join('/')));
  async function loadAll(force) {
    if (S.loading) { await S.loading.catch(() => {}); if (!force) return; }
    if (!force && S.loadedFor === DATA?.fetched && S.cfg) return;
    S.loading = (async () => {
      const [cfgT, ledT, runT] = await Promise.all([read(fileOf('lootCfg', '.brief/loot.json')), read(fileOf('freizeit', 'log/freizeit.csv')), read(fileOf('lootRuns', 'log/runs.csv'))].map((p) => p.catch(() => null)));
      try { S.cfg = cfgT ? JSON.parse(cfgT) : { bosses: [] }; } catch { S.cfg = { bosses: [] }; }
      S.rows = csv(ledT || '').filter((r) => r.date);
      S.runs = csv(runT || '').filter((r) => r.run);
      S.nodes = await loadNodes().catch(() => S.nodes || []);
      S.loadedFor = DATA?.fetched;
      checkNewDrops();
    })().finally(() => { S.loading = null; });
    return S.loading;
  }
  async function loadNodes() {
    if (S.live) { const r = await fetch(`${LIVE_URL}/nodes`, { cache: 'no-store' }); if (r.ok) return r.json(); }
    const g = await window.getGraphModel?.();
    return g ? g.concepts.map((n) => ({ id: n.id, title: n.title, course: n.course, topic: n.topic, status: n.status, needs: n.needs })) : [];
  }

  const balance = () => S.rows.reduce((a, r) => a + (Number(r.minutes) || 0), 0);
  const stamp = (r) => new Date(`${r.date}T${r.time || '00:00'}:00`).getTime();
  const rowDay = (r) => dayKey(stamp(r));
  function inventory() {
    const out = [];
    const U = S.cfg?.uniques || {};
    const kaom = U.kaom?.name || "Kaom's Heart";
    const k = S.rows.filter((r) => r.kind === 'unique' && r.item === kaom).length - S.rows.filter((r) => r.kind === 'use' && r.item === kaom).length;
    if (k > 0) out.push(`${kaom} ×${k}`);
    const hi = S.rows.map((r) => r.kind === 'unique' && r.item === 'Headhunter').lastIndexOf(true);
    if (hi >= 0) { const used = S.rows.slice(hi + 1).filter((r) => r.source === 'unlock' && /Headhunter/.test(r.note)).length; const left = (U.headhunter?.count || 3) - used; if (left > 0) out.push(`Headhunter: ${left} unlocks ×2`); }
    if (S.rows.some((r) => r.kind === 'unique' && r.item === 'Mageblood' && rowDay(r) === DATA.today)) out.push('Mageblood: free evening');
    return out;
  }

  // ---------- nodes: lit / unlockable / locked ----------
  function nodeState(n, byId) {
    if (LIT.has(n.status) || n.status === '🔴') return n.status;
    const ok = n.needs.every((id) => !byId.has(id) || LIT.has(byId.get(id).status));
    return ok ? '✨' : '⬛';
  }
  function bossInfo(b) {
    const ns = (S.nodes || []).filter((n) => n.course === b.course);
    const score = ns.reduce((a, n) => a + (n.status === '🟢' ? 1 : n.status === '🟡' ? 0.5 : 0), 0);
    const ex = new Date(b.exam);
    const when = `${WD[ex.getDay()]} ${String(ex.getHours()).padStart(2, '0')}:${String(ex.getMinutes()).padStart(2, '0')}`;
    return { pct: ns.length ? Math.round((100 * score) / ns.length) : 0, n: ns.length, when, past: ex.getTime() < Date.now() - 3 * 36e5 };
  }
  const kindOf = (b, title) => (b?.keystones?.includes(title) ? 'keystone' : b?.notables?.includes(title) ? 'notable' : '');

  // ---------- drops: labels + sounds ----------
  let pop = null;
  function popLabel(r) {
    if (!pop) { pop = document.createElement('div'); pop.id = 'loot-pop'; document.body.appendChild(pop); }
    const R = rar(r.rarity || 'normal');
    const el = document.createElement('div');
    el.className = 'lp lp-' + (r.rarity || 'normal');
    el.style.setProperty('--rc', R.color);
    const m = Number(r.minutes) || 0;
    el.innerHTML = r.kind === 'unique' ? `<b>${esc(r.item)}</b><small>${esc(r.note || '')}</small>` : `<b>${esc(R.label)}${r.kind === 'chest' ? ' chest' : ''} · +${m} min</b><small>${esc(r.item)}</small>`;
    pop.appendChild(el);
    while (pop.children.length > 6) pop.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 7000);
    setTimeout(() => el.remove(), 7800);
  }
  const ctxA = () => (S.ac ||= new (window.AudioContext || window.webkitAudioContext)());
  document.addEventListener('pointerdown', () => { try { ctxA().resume(); } catch {} }, { once: true });
  async function soundBuf(name) {
    S.snd ||= {};
    if (name in S.snd) return S.snd[name];
    let ab = null;
    try {
      const cache = await caches.open('loot-sounds');
      const key = `/loot-sound/${name}.mp3`;
      let res = await cache.match(key);
      if (!res && S.live) { const r = await fetch(`${LIVE_URL}/sound/${name}.mp3`); if (r.ok) { await cache.put(key, r.clone()); res = r; } }
      if (!res) {
        const { token, repo } = LS.get('conn', {});
        const r = await fetch(`${API}/repos/${repo}/contents/sounds/loot/${name}.mp3?ref=main`, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' });
        if (r.ok) { await cache.put(key, r.clone()); res = r; }
      }
      if (res) ab = await ctxA().decodeAudioData(await res.arrayBuffer());
    } catch { ab = null; }
    return (S.snd[name] = ab);
  }
  function synth(rarity) { // fallback "ting": brighter + longer for rarer drops
    const ac = ctxA(), t = ac.currentTime, i = Math.max(0, ORDER.indexOf(rarity));
    [880, 1320, 1760, 2349, 660].slice(0, i + 1).forEach((f, k) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f * (rarity === 'unique' ? 0.75 : 1);
      g.gain.setValueAtTime(0.0001, t + k * 0.07); g.gain.exponentialRampToValueAtTime(0.25, t + k * 0.07 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + k * 0.07 + 0.6 + i * 0.15);
      o.connect(g).connect(ac.destination); o.start(t + k * 0.07); o.stop(t + k * 0.07 + 1.2);
    });
  }
  async function play(rarity) {
    if (LS.get('lootMute', false)) return;
    try {
      const buf = await soundBuf(rar(rarity).sound || rarity);
      if (!buf) return synth(rarity);
      const ac = ctxA(), s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = 0.8;
      s.buffer = buf; s.connect(g).connect(ac.destination); s.start();
    } catch {}
  }
  function announce(rows) {
    const drops = rows.filter((r) => ['drop', 'chest', 'unique'].includes(r.kind));
    if (!drops.length) return;
    drops.slice(-6).forEach((r, i) => setTimeout(() => popLabel(r), i * 350));
    const best = drops.map((r) => r.rarity || 'normal').sort((a, b) => ORDER.indexOf(b) - ORDER.indexOf(a))[0];
    play(best);
  }
  function checkNewDrops() {
    const seen = LS.get('lootSeen', null);
    if (seen == null || seen > S.rows.length) { LS.set('lootSeen', S.rows.length); return; }
    if (S.rows.length > seen) { announce(S.rows.slice(seen)); LS.set('lootSeen', S.rows.length); }
  }

  // ---------- live (desktop) ----------
  function tryLive() { return (S.livePromise ||= goLive()); }
  async function goLive() {
    try {
      const ctl = new AbortController(); setTimeout(() => ctl.abort(), 900);
      const r = await fetch(`${LIVE_URL}/ping`, { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) return;
    } catch { return; }
    S.live = true;
    const es = new EventSource(`${LIVE_URL}/events`);
    es.addEventListener('change', async () => { await loadAll(true); render(); });
    es.onerror = () => {};
  }

  // ---------- cards ----------
  function freizeitCard(withRuns) {
    const b = balance(), today = S.rows.filter((r) => rowDay(r) === DATA.today);
    const plus = today.reduce((a, r) => a + Math.max(0, Number(r.minutes) || 0), 0), minus = -today.reduce((a, r) => a + Math.min(0, Number(r.minutes) || 0), 0);
    const inv = inventory();
    const bosses = (S.cfg?.bosses || []).map((x) => [x, bossInfo(x)]).filter(([, i]) => !i.past);
    const recent = S.rows.filter((r) => ['drop', 'chest', 'unique'].includes(r.kind)).slice(-5).reverse();
    let h = `<h2>⏳ Freizeit${S.live ? ' <span class="live-dot" title="live from this computer">● live</span>' : ''}</h2>
      <div class="big loot-bal ${b < 0 ? 'neg' : ''}">${fmtMin(b)}</div>
      <p class="sub">today +${plus} / −${minus}${inv.length ? ' · ' + inv.map(esc).join(' · ') : ''}</p>`;
    for (const [x, i] of bosses) h += `<div class="boss"><div class="boss-top"><span>👹 ${esc(x.name)}</span><span>${i.pct} % · ${i.when}</span></div><div class="boss-bar"><i style="width:${i.pct}%"></i></div></div>`;
    if (recent.length) h += `<ul class="loot-list">${recent.map((r) => `<li style="--rc:${rar(r.rarity || 'normal').color}"><span>${esc(r.kind === 'unique' ? r.item : r.item)}</span><span>${r.kind === 'unique' ? 'Unique' : '+' + r.minutes}</span></li>`).join('')}</ul>`;
    if (withRuns) {
      const runs = S.runs.filter((r) => r.end).slice(-8).reverse();
      h += `<h2 style="margin-top:10px">Runs</h2>` + (runs.length ? `<ul class="list dl">${runs.map((r) => `<li><span>${esc(r.date.slice(8, 10) + '.' + r.date.slice(5, 7) + '.')} ${esc(r.start)}–${esc(r.end)} · ${esc(r.unlocks || 0)} concepts${r.record ? ' 🏆' : ''}</span><span>+${esc(r.loot_min || 0)}</span></li>`).join('')}</ul>` : '<p class="sub">No finished run yet. A run = one study session.</p>');
    }
    h += `<div class="loot-btns"><button data-loot="spend">＋ Nachtragen</button><button data-loot="tree">🌳 Tree</button><button data-loot="mute" title="drop sounds">${LS.get('lootMute', false) ? '🔇' : '🔊'}</button></div>`;
    return h;
  }
  function mountCard(sel, withRuns) {
    const host = document.querySelector(sel);
    if (!host) return;
    const draw = () => {
      host.className = 'card loot-card'; host.innerHTML = freizeitCard(withRuns);
      host.querySelector('[data-loot=spend]').addEventListener('click', openSpend);
      host.querySelector('[data-loot=tree]').addEventListener('click', () => { LS.set('studySub', 'tree'); window.goTab ? window.goTab('study') : document.querySelector('[data-tab=study]')?.click(); render(); });
      host.querySelector('[data-loot=mute]').addEventListener('click', () => { LS.set('lootMute', !LS.get('lootMute', false)); if (!LS.get('lootMute')) play('rare'); draw(); });
    };
    if (S.cfg) draw(); else { host.className = 'card loot-card'; host.innerHTML = '<h2>⏳ Freizeit</h2><p class="sub">Loading…</p>'; }
    loadAll().then(draw).catch(() => {});
  }
  window.renderLootCard = (sel, withRuns) => { tryLive().then(() => mountCard(sel, withRuns)); };

  // ---------- nachtragen ----------
  function openSpend() {
    const whats = ['YouTube', 'TikTok', 'Instagram', 'Gaming', 'Serie', 'Tinkern', 'Scrollen'];
    let mins = 15, what = 'YouTube', day = 'today';
    openSheet('Freizeit nachtragen', `
      <p class="sub">Freizeit you used that the computer didn't catch (phone, other devices). Comes off the balance.</p>
      <label>Minutes</label><div class="chips" id="ls-m">${[5, 10, 15, 30, 45, 60, 90].map((m) => `<button class="chip ${m === mins ? 'on' : ''}" data-m="${m}">${m}</button>`).join('')}</div>
      <input id="ls-mi" type="number" inputmode="numeric" min="1" value="${mins}">
      <label>What</label><div class="chips" id="ls-w">${whats.map((w) => `<button class="chip ${w === what ? 'on' : ''}" data-w="${w}">${w}</button>`).join('')}</div>
      <input id="ls-wi" type="text" placeholder="something else…">
      <label>Day</label><div class="chips" id="ls-d"><button class="chip on" data-d="today">Today</button><button class="chip" data-d="yesterday">Yesterday</button></div>
      <button id="ls-ok" class="primary">Add</button>`, (r) => {
      const pick = (sel, attr, set) => r.querySelectorAll(sel + ' [data-' + attr + ']').forEach((b) => b.addEventListener('click', () => { r.querySelectorAll(sel + ' .chip').forEach((x) => x.classList.toggle('on', x === b)); set(b.dataset[attr]); }));
      pick('#ls-m', 'm', (v) => { mins = Number(v); r.querySelector('#ls-mi').value = v; });
      pick('#ls-w', 'w', (v) => { what = v; r.querySelector('#ls-wi').value = ''; });
      pick('#ls-d', 'd', (v) => { day = v; });
      r.querySelector('#ls-ok').addEventListener('click', () => {
        const m = Math.round(Number(r.querySelector('#ls-mi').value) || mins), w = r.querySelector('#ls-wi').value.trim() || what;
        if (!(m > 0)) return;
        const d = day === 'today' ? fmtKey.format(new Date()) : addDays(DATA.today, -1); // calendar date (loot.py derives the 04:00 day key)
        const t = day === 'today' ? clock(Date.now()) : '20:00';
        stage({ kind: 'freizeit', op: 'add', rows: [[d, t, 'spend', -m, '', w, 'app', '', '']], label: `⏳ −${m} min ${w}` });
        closeSheet();
      });
    });
  }

  // ---------- passive tree ----------
  function layout(course) {
    const all = S.nodes || [];
    const ns = all.filter((n) => n.course === course);
    const byId = new Map(all.map((n) => [n.id, n]));
    const inC = new Map(ns.map((n) => [n.id, n]));
    const depth = new Map(ns.map((n) => [n.id, 0]));
    for (let i = 0; i < 12; i++) for (const n of ns) for (const p of n.needs) if (inC.has(p)) depth.set(n.id, Math.max(depth.get(n.id), Math.min(depth.get(p) + 1, 8)));
    const topics = [...new Set(ns.map((n) => n.topic))].sort();
    const total = ns.length || 1;
    const pos = new Map();
    let a0 = -Math.PI / 2;
    const R0 = 120, STEP = 78;
    for (const t of topics) {
      const tn = ns.filter((n) => n.topic === t);
      const span = (2 * Math.PI * tn.length) / total, pad = Math.min(0.12, span * 0.12);
      const maxD = Math.max(...tn.map((n) => depth.get(n.id)));
      for (let d = 0; d <= maxD; d++) {
        let ring = tn.filter((n) => depth.get(n.id) === d);
        // barycentre: sit near the parents already placed
        ring = ring.map((n) => { const ps = n.needs.map((p) => pos.get(p)).filter(Boolean); return [n, ps.length ? ps.reduce((a, p) => a + p.a, 0) / ps.length : a0 + span / 2]; }).sort((x, y) => x[1] - y[1]).map((x) => x[0]);
        const r = R0 + d * STEP;
        ring.forEach((n, i) => { const a = a0 + pad + ((span - 2 * pad) * (i + 0.5)) / ring.length; pos.set(n.id, { a, r, x: Math.cos(a) * r, y: Math.sin(a) * r }); });
      }
      pos.set('topic:' + t, { a: a0 + span / 2, label: t.replace(/\s*\(.*$/, '') });
      a0 += span;
    }
    return { ns, byId, pos, topics };
  }

  window.renderTree = async function (root) {
    root.innerHTML = '<p class="sub">Loading the tree…</p>';
    await tryLive();
    await loadAll();
    const courses = [...new Set((S.nodes || []).map((n) => n.course))].sort();
    const bossCourses = (S.cfg?.bosses || []).map((b) => b.course);
    let course = LS.get('treeCourse', null);
    if (!courses.includes(course)) course = bossCourses.find((c) => courses.includes(c)) || courses[0];
    if (!course) { root.innerHTML = '<p class="sub">No graph notes found.</p>'; return; }
    const boss = (S.cfg?.bosses || []).find((b) => b.course === course);
    const { ns, byId, pos, topics } = layout(course);
    const bi = boss ? bossInfo(boss) : null;
    const st = new Map(ns.map((n) => [n.id, nodeState(n, byId)]));
    const counts = { lit: ns.filter((n) => LIT.has(n.status)).length, open: [...st.values()].filter((s) => s === '✨').length };
    const ext = Math.max(...[...pos.values()].filter((p) => p.r).map((p) => p.r), 200) + 90;
    let svg = `<svg class="ptree" viewBox="${-ext} ${-ext} ${2 * ext} ${2 * ext}" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="pt-bg"><stop offset="0" stop-color="#1a1610"/><stop offset="1" stop-color="#07070a"/></radialGradient>
      <filter id="pt-glow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
      <rect x="${-ext}" y="${-ext}" width="${2 * ext}" height="${2 * ext}" fill="url(#pt-bg)"/>`;
    for (const t of topics) { const p = pos.get('topic:' + t); svg += `<text class="pt-topic" x="${Math.cos(p.a) * (ext - 40)}" y="${Math.sin(p.a) * (ext - 40)}" text-anchor="middle">${esc(p.label)}</text>`; }
    for (const n of ns) for (const p of n.needs) {
      const A = pos.get(p), B = pos.get(n.id); if (!A || !B) continue;
      const lit = LIT.has(byId.get(p)?.status) && LIT.has(n.status), half = LIT.has(byId.get(p)?.status);
      svg += `<line class="pt-e ${lit ? 'lit' : half ? 'half' : ''}" x1="${A.x.toFixed(1)}" y1="${A.y.toFixed(1)}" x2="${B.x.toFixed(1)}" y2="${B.y.toFixed(1)}"/>`;
    }
    for (const n of ns) { const B = pos.get(n.id); if (n.needs.every((p) => !pos.get(p))) svg += `<line class="pt-e root ${LIT.has(n.status) ? 'lit' : ''}" x1="${(Math.cos(B.a) * 70).toFixed(1)}" y1="${(Math.sin(B.a) * 70).toFixed(1)}" x2="${B.x.toFixed(1)}" y2="${B.y.toFixed(1)}"/>`; }
    svg += `<circle r="70" class="pt-core"/><text class="pt-core-t" y="-4" text-anchor="middle">${bi ? bi.pct + ' %' : counts.lit}</text><text class="pt-core-s" y="16" text-anchor="middle">${bi ? '👹 ' + esc(boss.name) : 'lit'}</text>`;
    for (const n of ns) {
      const p = pos.get(n.id), s = st.get(n.id), k = kindOf(boss, n.title);
      const r = k === 'keystone' ? 26 : k === 'notable' ? 19 : 12;
      const cls = { '🟢': 'g', '🟡': 'y', '🔴': 'r', '✨': 'u', '⬛': 'x' }[s] || 'x';
      svg += `<g class="pt-n pt-${cls} ${k}" data-id="${esc(n.id)}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">
        ${k === 'keystone' ? `<circle r="${r + 6}" class="pt-ring"/>` : ''}<circle r="${r}" ${cls === 'g' || cls === 'y' ? 'filter="url(#pt-glow)"' : ''}/>
        <text y="${r + 17}" text-anchor="middle" class="pt-l">${esc(n.title.length > 26 ? n.title.slice(0, 25) + '…' : n.title)}</text></g>`;
    }
    svg += '</svg>';
    root.innerHTML = `<div class="pt-head">
        <div class="chips">${courses.map((c) => `<button class="chip ${c === course ? 'on' : ''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
        <p class="sub">${counts.lit} lit · ${counts.open} ✨ unlockable · ${ns.length - counts.lit - counts.open} locked${bi ? ` · 👹 ${bi.pct} % · ${bi.when}` : ''} · balance ${fmtMin(balance())}${S.live ? ' · ● live' : ''}</p></div>
      <div class="pt-wrap">${svg}<div class="pt-info" hidden></div></div>`;
    root.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { LS.set('treeCourse', b.dataset.c); S.cam = null; window.renderTree(root); }));
    const wrap = root.querySelector('.pt-wrap'), sv = root.querySelector('svg'), info = root.querySelector('.pt-info');
    // camera: pan (drag), zoom (wheel / pinch); labels show from zoom ≥ 1.6 (notables always)
    let cam = S.cam && S.cam.course === course ? S.cam : { course, x: -0.72 * ext, y: -0.72 * ext, w: 1.44 * ext };
    const apply = () => { sv.setAttribute('viewBox', `${cam.x} ${cam.y} ${cam.w} ${cam.w}`); sv.classList.toggle('zoomed', 2 * ext / cam.w >= 1.6); S.cam = cam; };
    apply();
    const pts = new Map(); let moved = 0;
    const toW = (cx, cy) => { const b = sv.getBoundingClientRect(), s = Math.max(b.width, b.height); const side = Math.min(b.width, b.height); return { x: cam.x + ((cx - b.left - (b.width - side) / 2) / side) * cam.w, y: cam.y + ((cy - b.top - (b.height - side) / 2) / side) * cam.w, s: cam.w / side }; };
    const zoom = (f, cx, cy) => { const p = toW(cx, cy); const w = Math.min(4 * ext, Math.max(ext / 4, cam.w * f)); cam.x = p.x - ((p.x - cam.x) * w) / cam.w; cam.y = p.y - ((p.y - cam.y) * w) / cam.w; cam.w = w; apply(); };
    sv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    sv.addEventListener('pointerdown', (e) => { sv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; });
    sv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId), cur = { x: e.clientX, y: e.clientY };
      if (pts.size === 1) { const s = toW(0, 0).s; cam.x -= (cur.x - prev.x) * s; cam.y -= (cur.y - prev.y) * s; moved += Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y); apply(); }
      else if (pts.size === 2) { const o = [...pts.entries()].find(([id]) => id !== e.pointerId)[1]; const d0 = Math.hypot(prev.x - o.x, prev.y - o.y), d1 = Math.hypot(cur.x - o.x, cur.y - o.y); if (d0 > 0 && d1 > 0) zoom(d0 / d1, (cur.x + o.x) / 2, (cur.y + o.y) / 2); moved = 99; }
      pts.set(e.pointerId, cur);
    });
    const up = (e) => { pts.delete(e.pointerId); };
    sv.addEventListener('pointerup', (e) => {
      up(e);
      if (moved > 6) return;
      const g = document.elementFromPoint(e.clientX, e.clientY)?.closest('.pt-n');
      sv.querySelectorAll('.pt-n.sel').forEach((x) => x.classList.remove('sel'));
      if (!g) { info.hidden = true; return; }
      g.classList.add('sel');
      const n = byId.get(g.dataset.id), s = st.get(n.id), k = kindOf(boss, n.title);
      const word = { '🟢': 'mastered', '🟡': 'can do', '🔴': 'started', '✨': 'unlockable', '⬛': 'locked' }[s];
      const miss = n.needs.map((id) => byId.get(id)).filter((m) => m && !LIT.has(m.status));
      info.hidden = false;
      info.innerHTML = `<b>${esc(n.title)}</b> ${k ? `<span class="chip">${k === 'keystone' ? '◆ Keystone' : '★ Notable'}</span>` : ''}<p class="sub">${s} ${word} · ${esc(n.topic.replace(/\s*\(.*$/, ''))}</p>
        ${n.needs.length ? `<p class="sub">Needs: ${n.needs.map((id) => byId.get(id)).filter(Boolean).map((m) => `${m.status} ${esc(m.title)}`).join(' · ')}</p>` : '<p class="sub">No prerequisites: open from the start.</p>'}
        ${s === '⬛' && miss.length ? `<p class="sub">Locked until ${miss.map((m) => esc(m.title)).join(', ')} ≥ 🟡 (or proof on the spot)</p>` : ''}`;
    });
    sv.addEventListener('pointercancel', up);
  };

  window.lootDebug = S;
})();
