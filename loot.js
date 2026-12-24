// Runs (study sessions), boss (exam) readiness, passive tree. The Freizeit currency (minutes, drops, sounds) was removed in v2.20.
// Data in the private repo (paths from stats.json → files): lootRuns, lootCfg (.brief/loot.json), concept nodes (graph.js model).
// Desktop live mode: a local daemon (127.0.0.1:8792) pushes node changes (Server-Sent Events) → instant tree update.
(() => {
  const LIVE_URL = window.LOOTD_URL;
  const S = { cfg: null, runs: [], nodes: null, live: false, loadedFor: null, loading: null, sel: null, cam: null };
  const LIT = new Set(['🟡', '🟢']);
  const fileOf = (k, d) => (CFG.files && CFG.files[k]) || d;
  const WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  if (typeof HEADERS === 'object') HEADERS.freizeit = 'date,time,kind,minutes,rarity,item,source,run,note';

  // ---------- data ----------
  async function liveText(path) { const r = await fetch(`${LIVE_URL}/file?path=${encodeURIComponent(path)}`, { cache: 'no-store' }); return r.ok ? r.text() : null; }
  const read = (path) => (S.live ? liveText(path) : gh(path.split('/').map(encodeURIComponent).join('/')));
  async function loadAll(force) {
    if (S.loading) { await S.loading.catch(() => {}); if (!force) return; }
    if (!force && S.loadedFor === DATA?.fetched && S.cfg) return;
    S.loading = (async () => {
      const [cfgT, runT] = await Promise.all([read(fileOf('lootCfg', '.brief/loot.json')), read(fileOf('lootRuns', 'log/runs.csv'))].map((p) => p.catch(() => null)));
      try { S.cfg = cfgT ? JSON.parse(cfgT) : { bosses: [] }; } catch { S.cfg = { bosses: [] }; }
      S.runs = csv(runT || '').filter((r) => r.run);
      S.nodes = await loadNodes().catch(() => S.nodes || []);
      S.loadedFor = DATA?.fetched;
    })().finally(() => { S.loading = null; });
    return S.loading;
  }
  async function loadNodes() {
    if (S.live) { const r = await fetch(`${LIVE_URL}/nodes`, { cache: 'no-store' }); if (r.ok) return r.json(); }
    const g = await window.getGraphModel?.();
    return g ? g.concepts.map((n) => ({ id: n.id, title: n.title, course: n.course, topic: n.topic, status: n.status, needs: n.needs })) : [];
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
  function cardHtml(withRuns) {
    let h = '';
    for (const [x, i] of (S.cfg?.bosses || []).map((x) => [x, bossInfo(x)]).filter(([, i]) => !i.past)) h += `<div class="boss"><div class="boss-top"><span>👹 ${esc(x.name)}</span><span>${i.pct} % · ${i.when}</span></div><div class="boss-bar"><i style="width:${i.pct}%"></i></div></div>`;
    if (withRuns) {
      const runs = S.runs.filter((r) => r.end).slice(-8).reverse();
      h += '<h2>Runs</h2>' + (runs.length ? `<ul class="list dl">${runs.map((r) => `<li><span>${esc(r.date.slice(8, 10) + '.' + r.date.slice(5, 7) + '.')} ${esc(r.start)}–${esc(r.end)}</span><span>${esc(r.unlocks || 0)} concept${Number(r.unlocks) === 1 ? '' : 's'}${r.record ? ' 🏆' : ''}</span></li>`).join('')}</ul>` : '<p class="sub">No finished run yet. A run = one study session.</p>');
    }
    return h && h + '<div class="loot-btns"><button data-loot="tree">🌳 Tree</button></div>';
  }
  function mountCard(sel, withRuns) {
    const host = document.querySelector(sel);
    if (!host) return;
    const draw = () => {
      const h = cardHtml(withRuns);
      host.className = h ? 'card loot-card' : ''; host.innerHTML = h; // Today: no upcoming boss → no card
      host.querySelector('[data-loot=tree]')?.addEventListener('click', () => { LS.set('studySub', 'tree'); window.goTab ? window.goTab('study') : document.querySelector('[data-tab=study]')?.click(); render(); });
    };
    if (S.cfg) draw();
    loadAll().then(draw).catch(() => {});
  }
  window.renderLootCard = (sel, withRuns) => { tryLive().then(() => mountCard(sel, withRuns)); };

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
