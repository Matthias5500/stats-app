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

  // ---------- passive tree (tree.js renders; v2 readable layout) ----------
  window.renderTree = async function (root) {
    root.innerHTML = '<p class="sub">Loading the tree…</p>';
    await tryLive();
    await loadAll();
    const when = (b) => { const ex = new Date(b.exam); return `${WD[ex.getDay()]} ${String(ex.getHours()).padStart(2, '0')}:${String(ex.getMinutes()).padStart(2, '0')}`; };
    window.LootTree.render(root, { nodes: S.nodes || [], bosses: S.cfg?.bosses || [], course: LS.get('treeCourse', null), block: LS.get('treeBlock', null), when,
      onState: (st) => { LS.set('treeCourse', st.course); LS.set('treeBlock', st.block); } });
  };

  window.lootDebug = S;
})();
