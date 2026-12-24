// Study → Graph: the concept graph (courses/*/graph/**/*.md in the data repo), read-only.
// Dots = concepts + their statements ("Aussagen", tiny dots from the start). Lines = prerequisites ("Braucht"),
// statement twigs (statement → its concept) and chains ("Ketten": premises → junction → result).
// Four looks (v2 slice 8): web (LearnHarness-like spider web, opens first) · float · rings (tidy tree per course) · tree (bottom-up).
// Live (v2.16): status changes from the local daemon (desktop) or a 30 s GitHub head poll (phone) animate in place:
// colour fade, pulses along the links, ✨ unlockable ring. Search dims instead of hiding.
// v2.17: ▶ jetzt marker on the concept with the newest Verlauf line (+ header chip to jump there); slower pulses whose
// trail stays softly lit until the next change.
// v2.18: per-claim status `- text {🟡} ^k3` (no marker = inherits the concept); claim dots + sheet lists use it, a claim
// change fades its dot + a small ring pulse (no line pulses) and counts as the last change for the trail.
// Labels: exactly ONE level at any zoom (course → topic → concept → statement), placed greedily so they never overlap
// or leave the screen. Glow colour = status. Layout = d3-force (vendor/d3-force.min.js, ISC) or fixed geometry; canvas renderer.
// Ideas from LearnHarness (github.com/amosblomqvist/learnharness), no code from it.
(() => {
  const GV = 3; // parsed-node cache version: bump when parseNode() changes (2 = Basisfakten, 3 = claim markers v2.18.1: without it
  // records parsed by v2.17 after the data push stayed cached under the new blob sha → every claim inherited the node colour)
  const LOOKS = [
    ['web', 'Web', 'Obsidian-style bubbles: each course has its own gravity, courses only touch where a link connects them. Drag a dot and the rest follows.'],
    ['float', 'Float', 'Floating clusters: concepts drift together by topic, faint boxes show the topics. Drag a dot and the rest follows.'],
    ['rings', 'Rings', 'Tidy rings per course: course in the middle, then topics, concepts, statements on the outside.'],
    ['tree', 'Tree', 'Bottom-up tree: basics at the bottom, what builds on them above; loose concepts in the bottom row.'],
  ];
  const DEF = { look: 'web', dotSize: 1, lineWidth: 1, labelSize: 1, timing: 1, glow: true, glowStr: 2 };
  const gs = () => ({ ...DEF, ...LS.get('graphSettings2', {}) });
  const saveGs = (p) => LS.set('graphSettings2', { ...LS.get('graphSettings2', {}), ...p });

  let G = null, loadedFor = null, loading = null, view = null;

  // ---------- load + parse ----------
  const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
  async function listFiles() {
    const root = CFG.files?.graphRoot || 'courses';
    const courses = JSON.parse(await gh(encPath(root), true) || '[]').filter((f) => f.type === 'dir');
    const out = [];
    const walk = async (path, depth) => {
      const list = JSON.parse(await gh(encPath(path), true) || '[]');
      await Promise.all(list.map((f) => (f.type === 'dir' && depth < 2 ? walk(f.path, depth + 1) : (f.type === 'file' && f.name.endsWith('.md') ? out.push(f) : null))));
    };
    await Promise.all(courses.map((c) => walk(c.path + '/graph', 0).catch(() => null)));
    return out;
  }

  const LINK = /\[\[([^\]|#]+)(?:#\^?([^\]|]+))?(?:\|([^\]]+))?\]\]/g;
  const links = (s) => [...s.matchAll(LINK)].map((x) => ({ path: x[1].trim(), claim: x[2] ? x[2].replace(/^\^/, '').trim() : null, label: x[3] || null }));
  const plain = (s) => String(s || '').replace(LINK, (_, p, c, l) => l || p.split('/').pop()).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\s*\^k\d+\s*$/, '').trim();

  function parseNode(text, path) {
    const fm = {};
    let body = text;
    const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
    if (m) {
      for (const line of m[1].split('\n')) { const k = line.match(/^(\w+):\s*(.*)$/); if (k) fm[k[1]] = k[2].replace(/^"(.*)"$/, '$1').trim(); }
      body = text.slice(m[0].length);
    }
    if (fm.type !== 'concept') return null;
    const id = path.replace(/\.md$/, '');
    const parts = path.split('/'); const gi = parts.indexOf('graph');
    const station = parts.length - gi > 2 ? parts[gi + 1] : null;
    const sec = {}; let cur = null;
    for (const line of body.split('\n')) {
      const h = line.match(/^## (.+)$/);
      if (h) { cur = h[1].trim(); sec[cur] = []; continue; }
      if (!cur) continue;
      if (/^\s*- /.test(line)) sec[cur].push(line.replace(/^\s*- /, '').trim());
      else if (line.trim() && sec[cur].length && /^\s{2,}/.test(line)) sec[cur][sec[cur].length - 1] += ' ' + line.trim();
    }
    // claim status (v2.18, docs/graph.md "Claim status"): `- text {🟡} ^k3`; no marker → st null = inherits the node status
    const claims = (sec['Aussagen'] || []).map((t, i) => { const id = (t.match(/\^(k\d+)\s*$/) || [])[1] || 'k' + (i + 1), r = t.replace(/\s*\^k\d+\s*$/, ''), mk = r.match(/\s*\{(🔴|🟡|🟢)\}\s*$/);
      return { id, text: mk ? r.slice(0, mk.index) : r, st: mk ? mk[1] : null }; });
    const needs = [...new Set((sec['Braucht'] || []).flatMap((l) => links(l).map((x) => x.path)))];
    const chains = (sec['Ketten'] || []).map((l) => {
      const [lhs, rhs] = l.replace(/\s*\(auto [^)]*\)\s*$/, '').split(/\s*→\s*/);
      if (rhs == null) return null;
      const premises = lhs.split(/\s+\+\s+/).map((p) => { const L = links(p)[0]; return L ? { path: L.path, claim: L.claim, label: L.label || plain(p) } : { text: plain(p) }; });
      const L = links(rhs)[0], own = rhs.match(/\^(k\d+)/);
      const conclusion = L ? { path: L.path, claim: L.claim, label: L.label || plain(rhs) } : { path: id, claim: own ? own[1] : null, label: plain(rhs) };
      return { premises, conclusion, raw: l };
    }).filter(Boolean);
    // ## Basisfakten: "- ^k1, ^k4" (statements with no "why": definitions, units) → count as handled
    const base = [...new Set((sec['Basisfakten'] || []).flatMap((l) => [...l.matchAll(/\^?(k\d+)/g)].map((x) => x[1])))];
    const dir = parts[gi - 1];
    let topic = fm.topic || '—';
    if (station && topic.startsWith(station + ' ')) topic = topic.slice(station.length + 1);
    return {
      id, title: (body.match(/^# (.+)$/m) || [])[1]?.trim() || parts[parts.length - 1].replace(/\.md$/, ''),
      course: fm.course || dir, station, topic, status: (fm.status || '⬜').trim(), last_reviewed: fm.last_reviewed || '', last_score: fm.last_score || '',
      claims, needs, chains, base,
      extra: { 'Verwechslungsgefahr': sec['Verwechslungsgefahr'] || [], 'Seine Fehler': sec['Seine Fehler'] || [], 'Verlauf': sec['Verlauf'] || [] },
    };
  }

  async function loadGraph() {
    const files = await listFiles();
    const parsed = await Promise.all(files.map(async (f) => {
      const c = LS.get('gnode2:' + f.path, null);
      if (c && c.sha === f.sha && c.v === GV) return c.r;
      const r = parseNode(await ghRaw(encPath(f.path)), f.path);
      LS.set('gnode2:' + f.path, { sha: f.sha, v: GV, r });
      return r;
    }));
    return build(parsed.filter(Boolean));
  }
  async function getGraph() {
    if (G && loadedFor === DATA?.fetched) return G;
    if (!loading) loading = loadGraph().then((g) => { G = g; loadedFor = DATA?.fetched; return g; }).finally(() => { loading = null; });
    return loading;
  }

  // ---------- graph model ----------
  // dots: concepts (kind 'c') + statements (kind 's', id "<concept>#k3", parent concept)
  function build(list) {
    const byId = new Map(list.map((n) => [n.id, n]));
    const courses = [...new Set(list.map((n) => n.course))].sort();
    const concepts = list.map((n) => ({ ...n, kind: 'c', ci: courses.indexOf(n.course), gk: n.course + '|' + (n.station || '') + '|' + n.topic, stmts: [] }));
    const cById = new Map(concepts.map((n) => [n.id, n]));
    const stmts = [];
    for (const n of concepts) n.claims.forEach((c, i) => { const s = { kind: 's', id: n.id + '#' + c.id, cid: c.id, i, text: c.text, parent: n, course: n.course, ci: n.ci, own: c.st, status: c.st || n.status, gk: n.gk }; n.stmts.push(s); stmts.push(s); });
    const sById = new Map(stmts.map((s) => [s.id, s]));
    const edges = [];
    for (const n of concepts) for (const p of n.needs) if (cById.has(p) && p !== n.id) edges.push({ a: cById.get(p), b: n });
    // a chain end = the statement if the link names one that exists, else the concept itself
    const endOf = (p) => (p.path && cById.has(p.path) ? (p.claim && sById.get(p.path + '#' + p.claim)) || cById.get(p.path) : null);
    const chains = [];
    for (const n of concepts) for (const c of n.chains) {
      const from = c.premises.map(endOf).filter(Boolean), to = endOf(c.conclusion);
      if (!from.length || !to) continue;
      chains.push({ ...c, owner: n.id, from, to });
    }
    const linked = new Set();
    for (const ch of chains) for (const d of [...ch.from, ch.to]) if (d.kind === 's') linked.add(d.id);
    // inference depth: longest prerequisite chain below a concept (capped, so cycles can't loop forever)
    const depth = new Map(concepts.map((n) => [n.id, 0]));
    for (let i = 0; i < Math.min(concepts.length, 12); i++) for (const e of edges) depth.set(e.b.id, Math.max(depth.get(e.b.id), Math.min(depth.get(e.a.id) + 1, 8)));
    const deg = new Map(concepts.map((n) => [n.id, 0]));
    for (const e of edges) { deg.set(e.a.id, deg.get(e.a.id) + 1); deg.set(e.b.id, deg.get(e.b.id) + 1); }
    for (const n of concepts) { n.depth = depth.get(n.id); n.deg = deg.get(n.id); n.orphan = !n.deg; }
    for (const s of stmts) { s.linked = linked.has(s.id); s.base = !s.linked && s.parent.base.includes(s.cid); }
    const leadsTo = new Map(concepts.map((n) => [n.id, []]));
    for (const e of edges) leadsTo.get(e.a.id).push(e.b.id);
    return { concepts, stmts, dots: [...concepts, ...stmts], cById, sById, nById: cById, edges, chains, courses, leadsTo };
  }

  // per course: statements in total, linked by a chain, marked as base facts (Study → "Connected statements")
  window.getGraphModel = () => getGraph(); // loot.js (passive tree) reads the same parsed nodes
  window.graphStats = async function () {
    const g = await getGraph();
    if (!g.stmts.length) return null;
    return g.courses.map((course) => {
      const ss = g.stmts.filter((s) => s.course === course);
      return { course, total: ss.length, linked: ss.filter((s) => s.linked).length, base: ss.filter((s) => s.base).length };
    }).filter((c) => c.total);
  };

  // ---------- layouts: each sets x/y on every dot and returns label anchors ----------
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  const byTitle = (a, b) => a.title.localeCompare(b.title);
  const topicsOf = (g, course) => {
    const m = new Map();
    for (const n of g.concepts) if (n.course === course) (m.get(n.gk) || m.set(n.gk, { key: n.gk, name: n.topic, station: n.station, nodes: [] }).get(n.gk)).nodes.push(n);
    return [...m.values()].sort((a, b) => (a.station || '').localeCompare(b.station || '') || a.name.localeCompare(b.name, undefined, { numeric: true }));
  };
  const centroid = (ds) => ({ x: ds.reduce((a, d) => a + d.x, 0) / ds.length, y: ds.reduce((a, d) => a + d.y, 0) / ds.length });
  const bbox = (ds) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const d of ds) { x0 = Math.min(x0, d.x); y0 = Math.min(y0, d.y); x1 = Math.max(x1, d.x); y1 = Math.max(y1, d.y); } return { x0, y0, x1, y1 }; };
  // place per-course blocks in a grid whose shape best matches the screen
  function pack(blocks, aspect, gap) {
    let best = null;
    for (let cols = 1; cols <= blocks.length; cols++) {
      const rows = Math.ceil(blocks.length / cols), cw = Array(cols).fill(0), rh = Array(rows).fill(0);
      blocks.forEach((b, i) => { cw[i % cols] = Math.max(cw[i % cols], b.w); rh[Math.floor(i / cols)] = Math.max(rh[Math.floor(i / cols)], b.h); });
      const W = cw.reduce((a, b) => a + b, 0) + gap * (cols - 1), H = rh.reduce((a, b) => a + b, 0) + gap * (rows - 1);
      const score = Math.abs(Math.log((W / H) / aspect)) + 0.02 * Math.log(W * H);
      if (!best || score < best.score) best = { score, cols, cw, rh };
    }
    blocks.forEach((b, i) => {
      const c = i % best.cols, r = Math.floor(i / best.cols);
      const ox = best.cw.slice(0, c).reduce((a, v) => a + v + gap, 0) + (best.cw[c] - b.w) / 2, oy = best.rh.slice(0, r).reduce((a, v) => a + v + gap, 0) + (best.rh[r] - b.h) / 2;
      const dx = ox - b.box.x0, dy = oy - b.box.y0;
      for (const d of b.dots) { d.x += dx; d.y += dy; }
      for (const a of b.anchors) { a.x += dx; a.y += dy; }
    });
  }
  // live = keep the simulation (stopped) so the view can tick it on drag; else drop the velocities
  const sim = (dots, links, forces, ticks, live) => {
    for (const d of dots) { d.vx = d.vy = 0; d.fx = d.fy = null; }
    const s = d3.forceSimulation(dots).force('link', d3.forceLink(links).distance((l) => l.d).strength((l) => l.s)).stop();
    for (const [k, f] of Object.entries(forces)) s.force(k, f);
    for (let i = 0; i < ticks; i++) s.tick();
    if (live) return s;
    for (const d of dots) { delete d.vx; delete d.vy; delete d.index; }
    return null;
  };
  const twigLinks = (g, d, s) => g.stmts.map((x) => ({ source: x, target: x.parent, d, s }));
  const chainLinks = (g, d, s) => g.chains.flatMap((ch) => ch.from.filter((f) => f !== ch.to).map((f) => ({ source: f, target: ch.to, d, s })));
  const ringStmts = (n, r, a0 = 0, spread = 2 * Math.PI) => n.stmts.forEach((s, i) => { const a = a0 + (spread === 2 * Math.PI ? (spread * i) / n.stmts.length : n.stmts.length === 1 ? spread / 2 : (spread * i) / (n.stmts.length - 1)); s.x = n.x + Math.cos(a) * r; s.y = n.y + Math.sin(a) * r; });

  // web (2026-12-08, his asks: "gravity back like Obsidian" + "distinct bubbles of courses"): live physics, one bubble per course.
  // Step 1: one invisible dot per course (size ~ its dots) finds its spot: courses repel, cross-course links (Braucht/Ketten
  //         between two courses) are springs, a weak pull to the middle keeps the bubbles together on screen.
  // Step 2: every dot falls toward its own course's spot (its gravity well); dots repel; lines are springs; a weak topic pull
  //         keeps a topic's concepts neighbours; dots of other courses get pushed out of a bubble they wander into.
  //         Courses only sit close or overlap when a real link pulls them (no guessing "similar" from words, his call 8.12).
  const courseAnchors = (g) => g.courses.map((c) => { const ns = g.concepts.filter((n) => n.course === c); return { level: 'course', key: c, text: c, ...centroid(ns), n: ns.length }; });
  function layWeb(g, aspect) {
    const st = Math.sqrt(clamp(aspect, 0.55, 2.4));
    const size = new Map(g.courses.map((c) => [c, g.dots.filter((d) => d.course === c).length]));
    const R = (c) => 13 * Math.sqrt(size.get(c)) + 20; // bubble radius estimate (world units)
    const wells = g.courses.map((c, i) => { const a = (2 * Math.PI * i) / g.courses.length; return { key: c, r: R(c), x: Math.cos(a) * 200, y: Math.sin(a) * 200 }; });
    const wById = new Map(wells.map((w) => [w.key, w]));
    const cross = new Map();
    for (const e of g.edges) if (e.a.course !== e.b.course) { const k = [e.a.course, e.b.course].sort().join('\u0000'); cross.set(k, (cross.get(k) || 0) + 1); }
    for (const ch of g.chains) for (const f of ch.from) if (f.course !== ch.to.course) { const k = [f.course, ch.to.course].sort().join('\u0000'); cross.set(k, (cross.get(k) || 0) + 1); }
    const wLinks = [...cross].map(([k, n]) => { const [a, b] = k.split('\u0000'); const A = wById.get(a), B = wById.get(b); return { source: A, target: B, d: (A.r + B.r) * clamp(1 - 0.12 * n, 0.45, 0.95), s: 0.3 }; });
    const ws = d3.forceSimulation(wells).stop()
      .force('link', d3.forceLink(wLinks).distance((l) => l.d).strength((l) => l.s))
      .force('charge', d3.forceManyBody().strength((w) => -w.r * 8))
      .force('collide', d3.forceCollide((w) => w.r + 24).strength(0.9))
      .force('gx', d3.forceX(0).strength(0.05 / st ** 2)).force('gy', d3.forceY(0).strength(0.05 * st ** 2)); // wide screen → bubbles spread sideways
    for (let i = 0; i < 400; i++) ws.tick();
    // seed: each course's topics fanned around its well
    for (const c of g.courses) {
      const w = wById.get(c), ts = topicsOf(g, c);
      ts.forEach((t, i) => {
        const a = (2 * Math.PI * i) / Math.max(1, ts.length);
        t.nodes.sort((x, y) => x.depth - y.depth || byTitle(x, y)).forEach((n, j) => {
          const r = 10 + j * 9 + hash(n.id) * 12, b = a + (hash(n.id + '#') - 0.5) * 0.6;
          n.x = w.x + Math.cos(b) * r; n.y = w.y + Math.sin(b) * r; ringStmts(n, 12, b - Math.PI / 2, Math.PI);
        });
      });
    }
    const topicPull = (alpha) => {
      const m = new Map(); for (const n of g.concepts) { const q = m.get(n.gk) || { x: 0, y: 0, k: 0 }; q.x += n.x; q.y += n.y; q.k++; m.set(n.gk, q); }
      for (const n of g.concepts) { if (n.fx != null) continue; const q = m.get(n.gk); n.vx += (q.x / q.k - n.x) * 0.06 * alpha; n.vy += (q.y / q.k - n.y) * 0.06 * alpha; }
    };
    // gravity well per course: concepts pulled to their course's spot (statements follow their concept by spring, plus a little pull)
    const well = (alpha) => { for (const d of g.dots) { if (d.fx != null) continue; const w = wById.get(d.course), k = (d.kind === 'c' ? 0.07 : 0.025) * alpha; d.vx += (w.x - d.x) * k; d.vy += (w.y - d.y) * k; } };
    // keep bubbles apart: a dot inside another course's bubble (live centre + radius) is pushed out of it
    const apart = (alpha) => {
      const bub = g.courses.map((c) => { const ds = g.dots.filter((d) => d.course === c), p = centroid(ds); let r2 = 0; for (const d of ds) r2 += (d.x - p.x) ** 2 + (d.y - p.y) ** 2; return { c, ...p, r: Math.sqrt(r2 / ds.length) * 1.35 + 14 }; });
      for (const d of g.dots) for (const b of bub) {
        if (b.c === d.course || d.fx != null) continue;
        const dx = d.x - b.x, dy = d.y - b.y, r = Math.hypot(dx, dy) || 1;
        if (r < b.r) { const f = (b.r - r) * 0.5 * alpha; d.vx += (dx / r) * f; d.vy += (dy / r) * f; }
      }
    };
    const s = sim(g.dots, [...twigLinks(g, 16, 0.7), ...g.edges.map((e) => ({ source: e.a, target: e.b, d: e.a.course === e.b.course ? 40 : 90, s: e.a.course === e.b.course ? 0.25 : 0.08 })), ...chainLinks(g, 28, 0.15)], {
      charge: d3.forceManyBody().strength((d) => (d.kind === 'c' ? -45 : -8)).distanceMax(160),
      collide: d3.forceCollide((d) => (d.kind === 'c' ? 7 : 4)),
      well, apart, topicPull,
    }, 320, true);
    return { anchors: courseAnchors(g), reanchor: () => courseAnchors(g), topics: false, sim: s };
  }

  // float: today's floating layout, tuned (courses closer, topic pull stronger, statements as twigs)
  function layFloat(g, aspect) {
    const R = g.courses.length > 1 ? 34 * Math.sqrt(g.concepts.length) : 0;
    const cc = g.courses.map((_, i) => { const a = (2 * Math.PI * i) / g.courses.length + (aspect < 1 ? -Math.PI / 2 : Math.PI); return { x: Math.cos(a) * R * Math.max(1, aspect) ** 0.5, y: Math.sin(a) * R / Math.max(1, aspect) ** 0.5 }; });
    for (const n of g.concepts) { const c = cc[n.ci], a = hash(n.id) * 2 * Math.PI, r = 20 + hash(n.id + '#') * 70; n.x = c.x + Math.cos(a) * r; n.y = c.y + Math.sin(a) * r; ringStmts(n, 16); }
    const cluster = (alpha) => {
      const m = new Map(); for (const n of g.concepts) { const q = m.get(n.gk) || { x: 0, y: 0, k: 0 }; q.x += n.x; q.y += n.y; q.k++; m.set(n.gk, q); }
      for (const n of g.concepts) { if (n.fx != null) continue; const q = m.get(n.gk), c = cc[n.ci]; n.vx += (q.x / q.k - n.x) * 0.2 * alpha + (c.x - n.x) * 0.04 * alpha; n.vy += (q.y / q.k - n.y) * 0.2 * alpha + (c.y - n.y) * 0.04 * alpha; }
    };
    const s = sim(g.dots, [...twigLinks(g, 16, 0.8), ...g.edges.map((e) => ({ source: e.a, target: e.b, d: 56, s: 0.3 })), ...chainLinks(g, 24, 0.2)], {
      charge: d3.forceManyBody().strength((d) => (d.kind === 'c' ? -60 : -9)).distanceMax(200),
      collide: d3.forceCollide((d) => (d.kind === 'c' ? 10 : 4.6)), cluster,
    }, 320, true);
    const anch = () => {
      const anchors = [];
      for (const c of g.courses) { const ns = g.dots.filter((d) => d.course === c); const p = centroid(ns); anchors.push({ level: 'course', key: c, text: c, ...p, n: ns.length }); }
      for (const c of g.courses) for (const t of topicsOf(g, c)) { const p = centroid(t.nodes); anchors.push({ level: 'topic', key: t.key, text: t.name, x: p.x, y: Math.min(...t.nodes.map((n) => n.y)) - 18, n: t.nodes.length }); }
      return anchors;
    };
    return { anchors: anch(), reanchor: anch, topics: true, hulls: true, sim: s };
  }

  // rings: per course a tidy radial tree: course (middle) → topics (ring 1) → concepts (ring 2) → statements (ring 3)
  function layRings(g, aspect) {
    const blocks = g.courses.map((c) => {
      const ts = topicsOf(g, c), S = (n) => Math.max(1, n.stmts.length), tot = ts.reduce((a, t) => a + t.nodes.reduce((b, n) => b + S(n), 0), 0) + ts.length * 0.6;
      const r3 = Math.max(70, (tot * 11) / (2 * Math.PI)), r2 = r3 - 28, r1 = Math.max(26, r2 * 0.42);
      const anchors = [{ level: 'course', key: c, text: c, x: 0, y: 0, n: ts.reduce((a, t) => a + t.nodes.length, 0) }], hubs = [];
      let cur = -Math.PI / 2;
      for (const t of ts) {
        const tw = t.nodes.reduce((b, n) => b + S(n), 0), a0 = cur + (0.3 / tot) * 2 * Math.PI, share = (tw / tot) * 2 * Math.PI; cur += share + (0.6 / tot) * 2 * Math.PI;
        const hub = { kind: 'hub', x: Math.cos(a0 + share / 2) * r1, y: Math.sin(a0 + share / 2) * r1, course: c, gk: t.key }; hubs.push(hub);
        const tm = a0 + share / 2; // topic name between its hub and its concepts
        anchors.push({ level: 'topic', key: t.key, text: t.name, x: Math.cos(tm) * (r1 + r2) / 2, y: Math.sin(tm) * (r1 + r2) / 2, n: t.nodes.length });
        let ca = a0;
        for (const n of t.nodes.sort((a, b) => a.depth - b.depth || byTitle(a, b))) {
          const cs = (S(n) / tot) * 2 * Math.PI, mid = ca + cs / 2; ca += cs;
          n.x = Math.cos(mid) * r2; n.y = Math.sin(mid) * r2; n.hub = hub;
          n.stmts.forEach((s, i) => { const a = n.stmts.length === 1 ? mid : ca - cs + (cs * (i + 0.5)) / n.stmts.length; s.x = Math.cos(a) * r3; s.y = Math.sin(a) * r3; });
        }
      }
      const dots = [...g.dots.filter((d) => d.course === c), ...hubs], box = bbox(dots); box.x0 -= 20; box.y0 -= 20; box.x1 += 20; box.y1 += 20;
      return { dots, anchors, hubs, box, w: box.x1 - box.x0, h: box.y1 - box.y0 };
    });
    pack(blocks, aspect, 40);
    return { anchors: blocks.flatMap((b) => b.anchors), hubs: blocks.flatMap((b) => b.hubs), centres: blocks.map((b) => b.anchors[0]), topics: true, levelPx: { topic: 60 } }; // topic names sit close together inside the ring
  }

  // tree: per course, rows by depth (basics at the bottom), barycentre sweeps against crossings; isolated concepts wrap in a bottom row
  function layTree(g, aspect) {
    const blocks = g.courses.map((c) => {
      const ns = g.concepts.filter((n) => n.course === c), loose = ns.filter((n) => n.orphan), tied = ns.filter((n) => !n.orphan);
      const ti = new Map(topicsOf(g, c).map((t, i) => [t.key, i]));
      const rows = []; for (const n of tied) (rows[n.depth] ||= []).push(n);
      for (let i = 0; i < rows.length; i++) rows[i] = (rows[i] || []).sort((a, b) => ti.get(a.gk) - ti.get(b.gk) || byTitle(a, b));
      const fanR = (n) => 14 + 1.6 * n.stmts.length, slot = (n) => Math.max(34, 2 * fanR(n) * Math.sin(0.275 * Math.PI) + 16); // statements fan out above their concept
      const place = (row, y) => { const W = row.reduce((a, n) => a + slot(n), 0); let x = -W / 2; for (const n of row) { n.x = x + slot(n) / 2; n.y = y; x += slot(n); } };
      rows.forEach((r, i) => place(r, -i * 78));
      const nb = (n, up) => g.edges.filter((e) => (up ? e.b === n : e.a === n)).map((e) => (up ? e.a : e.b)).filter((m) => m.course === c);
      for (let sweep = 0; sweep < 6; sweep++) {
        const up = sweep % 2 === 0, order = up ? rows.map((_, i) => i) : rows.map((_, i) => rows.length - 1 - i);
        for (const i of order) {
          const r = rows[i]; if (!r.length) continue;
          const bc = new Map(r.map((n) => { const m = nb(n, up); return [n, m.length ? m.reduce((a, q) => a + q.x, 0) / m.length : n.x]; }));
          r.sort((a, b) => bc.get(a) - bc.get(b)); place(r, -i * 78);
        }
      }
      const width = Math.max(260, ...rows.map((r) => r.reduce((a, n) => a + slot(n), 0)));
      let x = -width / 2, y = 78;
      for (const n of loose.sort((a, b) => ti.get(a.gk) - ti.get(b.gk) || byTitle(a, b))) { if (x + slot(n) > width / 2) { x = -width / 2; y += 52; } n.x = x + slot(n) / 2; n.y = y; x += slot(n); }
      for (const n of ns) ringStmts(n, fanR(n), -Math.PI * 0.775, Math.PI * 0.55);
      const dots = g.dots.filter((d) => d.course === c), box = bbox(dots); box.x0 -= 20; box.x1 += 20; box.y0 -= 20; box.y1 += 46;
      const anchors = [{ level: 'course', key: c, text: c, x: (box.x0 + box.x1) / 2, y: box.y1 - 14, n: ns.length }];
      for (const t of topicsOf(g, c)) { const p = centroid(t.nodes); anchors.push({ level: 'topic', key: t.key, text: t.name, x: p.x, y: p.y - 26, n: t.nodes.length }); }
      return { dots, anchors, box, w: box.x1 - box.x0, h: box.y1 - box.y0 };
    });
    pack(blocks, aspect, 50);
    return { anchors: blocks.flatMap((b) => b.anchors), topics: true, arrows: true };
  }

  // median nearest-neighbour distance (world units): tells at which zoom a label level gets room
  function spacing(pts) {
    if (pts.length < 2) return 200;
    const d = pts.map((p) => Math.min(...pts.filter((q) => q !== p).map((q) => Math.hypot(q.x - p.x, q.y - p.y))));
    d.sort((a, b) => a - b); return Math.max(1, d[Math.floor(d.length / 2)]);
  }
  function layout(g, look, aspect) {
    const L = { web: layWeb, float: layFloat, rings: layRings, tree: layTree }[look] || layWeb;
    for (const d of g.dots) d.fx = d.fy = null;
    const res = L(g, aspect);
    // float + tree: widen (or heighten) a picture that is much narrower than the screen, up to 1.6× (rings stay round)
    if (look === 'float' || look === 'tree') {
      const b = bbox(g.dots), ba = (b.x1 - b.x0) / Math.max(1, b.y1 - b.y0), f = clamp(Math.sqrt(aspect / ba), 1 / 1.6, 1.6);
      if (Math.abs(Math.log(f)) > 0.1) for (const d of [...g.dots, ...res.anchors]) { d.x *= f; d.y /= f; }
    }
    const levels = res.topics ? ['course', 'topic', 'concept', 'stmt'] : ['course', 'concept', 'stmt'];
    const sp = { topic: spacing(res.anchors.filter((a) => a.level === 'topic')), concept: spacing(g.concepts), stmt: spacing(g.stmts) };
    return { ...res, look, levels, sp };
  }

  // ---------- geometry ----------
  function hull(pts) {
    if (pts.length < 3) return pts.slice();
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const STATUS = { '🔴': 'bad', '🟡': 'warn', '🟢': 'good', '⬜': 'muted', '⬛': 'muted' };
  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const LEVEL_PX = { topic: 120, concept: 70, stmt: 40 }; // on-screen gap a level needs before its labels show (× zoom timing)
  const FONT = { course: 16, topic: 13, concept: 12, stmt: 11 };
  // "currently working on" (v2.17, his ask 12.12): the concept with the newest "## Verlauf" line (drill writes
  // "- YYYY-MM-DD HH:MM · …"; date-only lines count as 00:00). Older than 6 h → no session running → no marker.
  const NOW_MAX_AGE = 6 * 3600e3, VTS = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]+(\d{1,2}):(\d{2})(?!\d))?/;
  // v2.19 (14.12, his ask "one marker"): several nodes with a Verlauf line in the same minute → the file written last wins:
  // MT = file mtime (ms) from the desktop daemon, TOUCH = when this app saw the node's newest Verlauf line change live
  // (phone/GitHub mode); neither → alphabetical. Exactly one marker, no "+N".
  const MT = new Map(), TOUCH = new Map();
  const lastTouch = (n) => { let best = 0; for (const l of n.extra?.Verlauf || []) { const m = String(l).match(VTS); if (!m) continue; const t = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime(); if (t > best) best = t; } return best; };

  // ---------- view ----------
  // prev = the old view's snap() when the graph model was rebuilt (live update): camera, search, selection, positions stay
  function makeView(root, g, prev) {
    const s0 = gs();
    root.innerHTML = `
      <div class="seg seg-4 g-looks">${LOOKS.map(([k, l]) => `<button data-look="${k}" class="${k === s0.look ? 'on' : ''}">${l}</button>`).join('')}</div>
      <p class="sub g-look-txt"></p>
      <div class="g-bar">
        <input class="g-search" type="search" placeholder="Search concepts + statements" autocomplete="off" spellcheck="false">
        <button class="icon-btn" data-g="fit" aria-label="Fit graph">⌖</button>
        <button class="icon-btn" data-g="full" aria-label="Fullscreen">⛶</button>
        <button class="icon-btn" data-g="set" aria-label="Graph settings">⚙</button>
      </div>
      <div class="g-chips"></div>
      <div class="g-stage"><canvas></canvas><div class="g-legend"><span class="bad">●</span> gap <span class="warn">●</span> learned <span class="good">●</span> solid <span class="muted">●</span> open <span style="color:#8fd0ff">◯</span> unlockable</div><div class="g-level"></div><div class="g-nows"></div><button class="g-now-chip" hidden></button></div>`;
    const canvas = root.querySelector('canvas'), stage = root.querySelector('.g-stage'), ctx = canvas.getContext('2d');
    const V = { g, L: null, cam: null, w: 0, h: 0, dpr: 1, dirty: false, hover: null, sel: prev?.sel && g.cById.has(prev.sel) ? prev.sel : null, q: norm((prev?.q || '').trim()), dim: new Set(LS.get('graphDim', [])), colors: {}, last: null };
    const css = () => { const st = getComputedStyle(document.documentElement); for (const k of ['bg', 'fg', 'muted', 'line', 'accent', 'good', 'warn', 'bad']) V.colors[k] = st.getPropertyValue('--' + k).trim(); V.glass = document.documentElement.dataset.theme === 'glass'; V.light = (() => { const [r, g2, b] = (V.colors.bg.match(/[0-9a-f]{2}/gi) || ['0', '0', '0']).map((h) => parseInt(h, 16)); return r + g2 + b > 380; })(); };
    css();
    // colour helpers for the glow: parse any CSS colour once, weight = how much to dim it so all colours glow equally bright
    const rgbCache = new Map();
    const rgbOf = (col) => { if (!rgbCache.has(col)) { const c2 = document.createElement('canvas').getContext('2d'); c2.fillStyle = col; const v = c2.fillStyle, m = v.match(/^#(..)(..)(..)$/), r = m ? m.slice(1).map((h) => parseInt(h, 16)) : (v.match(/[\d.]+/g) || [128, 128, 128]).slice(0, 3).map(Number); rgbCache.set(col, r); } return rgbCache.get(col); };
    const withA = (col, a) => { const [r, g2, b] = rgbOf(col); return `rgba(${r},${g2},${b},${a})`; };
    const glowW = (col) => { const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, [r, g2, b] = rgbOf(col).map(lin), Y = 0.2126 * r + 0.7152 * g2 + 0.0722 * b, Ls = Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; return clamp((60 / Math.max(Ls, 20)) ** 2.2, 0.3, 2); };
    const mark = () => { if (V.skin?.on()) { V.skin.wake(); return; } if (!V.dirty) { V.dirty = true; requestAnimationFrame(draw); } };
    V.mark = mark;
    const lookTxt = () => { root.querySelector('.g-look-txt').textContent = LOOKS.find(([k]) => k === gs().look)[2]; };
    lookTxt();

    const chips = root.querySelector('.g-chips');
    const drawChips = () => { chips.innerHTML = g.courses.map((c) => `<button class="chip ${V.dim.has(c) ? 'off' : ''}" data-c="${esc(c)}">${esc(c)} <small>${g.concepts.filter((n) => n.course === c).length}</small></button>`).join(''); };
    drawChips();
    chips.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (!b) return; const c = b.dataset.c; V.dim.has(c) ? V.dim.delete(c) : V.dim.add(c); LS.set('graphDim', [...V.dim]); drawChips(); mark(); });
    root.querySelector('.g-search').value = prev?.q || '';
    root.querySelector('.g-search').addEventListener('input', (e) => { V.q = norm(e.target.value.trim()); mark(); });
    // Enter = zoom to the matches (12.12); ⌖ fits the matches too while a search is typed
    root.querySelector('.g-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fit(); mark(); e.target.blur(); } });
    root.querySelector('[data-g=fit]').addEventListener('click', () => { if (V.skin?.fit()) return; fit(); mark(); });
    root.querySelector('[data-g=set]').addEventListener('click', () => { if (!V.skin?.settings()) settingsSheet(V); });
    // fullscreen (8.12, his ask): the graph covers the whole screen (CSS overlay, works on every phone) and, where the
    // browser allows it (desktop, Android), also real fullscreen without browser bars. ⛶ / ✕ / Esc / back gesture exits.
    const fullBtn = root.querySelector('[data-g=full]');
    const setFull = (on) => {
      root.classList.toggle('g-full', on); document.body.classList.toggle('g-full-on', on);
      fullBtn.textContent = on ? '✕' : '⛶'; fullBtn.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (on && !fsEl) { const de = document.documentElement, rq = de.requestFullscreen || de.webkitRequestFullscreen; if (rq) Promise.resolve(rq.call(de)).catch(() => null); }
      if (!on && fsEl) { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) Promise.resolve(ex.call(document)).catch(() => null); }
      requestAnimationFrame(() => { resize(); fit(); mark(); });
    };
    fullBtn.addEventListener('click', () => setFull(!root.classList.contains('g-full')));
    if (root.classList.contains('g-full')) { fullBtn.textContent = '✕'; fullBtn.setAttribute('aria-label', 'Exit fullscreen'); } // rebuilt while fullscreen
    const fsChange = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && root.classList.contains('g-full')) setFull(false); };
    document.addEventListener('fullscreenchange', fsChange); document.addEventListener('webkitfullscreenchange', fsChange);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('g-full')) setFull(false); });
    V.setFull = setFull;
    root.querySelector('.g-looks').addEventListener('click', (e) => {
      const b = e.target.closest('[data-look]'); if (!b) return;
      saveGs({ look: b.dataset.look }); root.querySelectorAll('[data-look]').forEach((x) => x.classList.toggle('on', x === b)); lookTxt(); relayout(); fit(); mark();
    });

    const conceptOf = (d) => (d.kind === 's' ? d.parent : d);
    // search = focus, not filter (12.12, his ask): matches stay bright, their direct neighbours ~40 %, the rest ~8 % (glow
    // and names too). Nothing is hidden, so dragging/tapping still works on everything. ≤ 10 matches → their names show.
    const qHit = (d) => { if (!V.q) return true; const n = conceptOf(d); return norm(n.title).includes(V.q) || norm(n.topic).includes(V.q) || n.claims.some((c) => norm(c.text).includes(V.q)); };
    const visible = () => true;
    V.qm = { q: null, hits: new Set(), near: new Set() };
    const qState = () => { if (V.qm.q === V.q) return V.qm; const hits = new Set(V.q ? g.concepts.filter(qHit).map((n) => n.id) : []), near = new Set();
      for (const e of g.edges) { if (hits.has(e.a.id)) near.add(e.b.id); if (hits.has(e.b.id)) near.add(e.a.id); }
      return (V.qm = { q: V.q, hits, near }); };
    const qAlpha = (d) => { if (!V.q) return 1; const { hits, near } = qState(), id = conceptOf(d).id; return hits.has(id) ? 1 : near.has(id) ? 0.38 : 0.08; };
    const faded = (d) => V.dim.has(d.course);

    function relayout() { V.L = layout(g, gs().look, V.w && V.h ? V.w / V.h : innerWidth / Math.max(1, innerHeight - 260)); }
    // hits = only the search matches (fit while searching); kFit (zoom stages, zoom limits) always = the whole graph
    const bounds = (hits) => {
      const hs = hits && V.q ? g.dots.filter(qHit) : [], b = bbox(hs.length ? hs : [...g.dots, ...(V.L.anchors || []).filter((a) => a.level === 'course')]);
      const pad = 26, x0 = b.x0 - pad, x1 = b.x1 + pad, y0 = b.y0 - pad, y1 = b.y1 + pad;
      return { x0, x1, y0, y1, k: Math.min(V.w / (x1 - x0), V.h / (y1 - y0), 6) };
    };
    function fit() {
      if (!V.w) return;
      const b = bounds(true), kFit = V.q ? bounds().k : b.k;
      V.cam = { k: b.k, x: V.w / 2 - b.k * (b.x0 + b.x1) / 2, y: V.h / 2 - b.k * (b.y0 + b.y1) / 2, kFit };
      V.moved = false; // untouched fit view → a stage resize simply fits again
    }
    V.fit = fit;
    // zoom where each label level starts (index = level); ≥ 1.3× apart so every level gets its own band
    const levelKs = () => {
      const s = gs(), L = V.L, ks = [0];
      L.levels.slice(1).forEach((lv, i) => { const want = ((L.levelPx?.[lv] || LEVEL_PX[lv]) * s.timing) / L.sp[lv]; ks.push(Math.max(want, i ? ks[i] * 1.5 : V.cam.kFit * 1.3)); });
      return ks;
    };
    V.levelKs = levelKs;
    const resize = () => {
      const r = stage.getBoundingClientRect(), ow = V.w || prev?.w, oh = V.h || prev?.h; V.dpr = V.skin ? Math.min(2, window.devicePixelRatio || 1) : window.devicePixelRatio || 1; V.w = r.width; V.h = r.height;
      canvas.width = Math.round(r.width * V.dpr); canvas.height = Math.round(r.height * V.dpr); canvas.style.width = r.width + 'px'; canvas.style.height = r.height + 'px';
      if (!V.w || !V.h) return;
      if (!V.L) { relayout(); if (prev?.look === V.L.look && V.L.sim) adopt(prev.pos); }
      if (prev) { if (prev.moved && prev.cam) { V.cam = { ...prev.cam }; V.moved = true; } prev = null; }
      // camera on resize (12.12 fix: phone rotation / layout settling kept a stale camera and only updated kFit):
      // untouched view → fit again; moved by hand → same world point stays in the middle, same zoom relative to "fit"
      const kFit = bounds().k;
      if (!V.cam || !V.moved || !ow || !oh) fit();
      else if (ow !== V.w || oh !== V.h) { const c = V.cam, wx = (ow / 2 - c.x) / c.k, wy = (oh / 2 - c.y) / c.k, k = c.k * (kFit / c.kFit); V.cam = { k, x: V.w / 2 - wx * k, y: V.h / 2 - wy * k, kFit }; }
      else V.cam.kFit = kFit;
      mark();
    };
    // rebuilt model (live): old dots keep their spot; new ones start next to a linked/same-course dot and settle around
    // the pinned old ones, so nothing jumps (web + float only; rings + tree are fixed geometry and just redraw)
    function adopt(pos) {
      const at = (d) => pos.get(d.id), placed = g.concepts.filter(at);
      if (!placed.length) return;
      for (const d of g.dots) { const p = at(d); if (p) { d.x = p[0]; d.y = p[1]; } }
      for (const n of g.concepts) {
        if (at(n)) continue;
        const nb = [...n.needs, ...(g.leadsTo.get(n.id) || [])].map((id) => g.cById.get(id)).find((m) => m && at(m));
        const same = placed.filter((m) => m.course === n.course), c = nb || centroid(same.length ? same : placed);
        n.x = c.x + (hash(n.id) - 0.5) * 40; n.y = c.y + (hash(n.id + '#') - 0.5) * 40;
      }
      for (const n of g.concepts) n.stmts.forEach((st, i) => { if (!at(st)) { const a = (2 * Math.PI * i) / n.stmts.length; st.x = n.x + Math.cos(a) * 14; st.y = n.y + Math.sin(a) * 14; } });
      const s = V.L.sim, old = g.dots.filter(at);
      for (const d of old) { d.fx = d.x; d.fy = d.y; }
      s.alpha(0.5); for (let i = 0; i < 120; i++) s.tick();
      for (const d of g.dots) { d.fx = d.fy = null; d.vx = d.vy = 0; }
      s.alpha(0);
      if (V.L.reanchor) V.L.anchors = V.L.reanchor();
      V.L.sp = { ...V.L.sp, concept: spacing(g.concepts), stmt: spacing(g.stmts) };
    }
    V.snap = () => ({ trail: V.trail, cam: V.cam && { ...V.cam }, moved: !!V.moved, w: V.w, h: V.h, look: V.L?.look, sel: V.sel, q: root.querySelector('.g-search').value, pos: new Map(g.dots.map((d) => [d.id, [d.x, d.y]])) });
    new ResizeObserver(resize).observe(stage);
    requestAnimationFrame(resize); V.resize = resize;

    // live physics (web + float): drag a dot → it follows the finger, the rest springs after it (Obsidian feel)
    let running = false, dragging = null;
    const step = () => {
      const s = V.L?.sim;
      if (!s || (!dragging && s.alpha() < s.alphaMin())) { running = false; return; }
      s.tick(); if (V.L.reanchor) V.L.anchors = V.L.reanchor();
      V.dirty = false; draw(); requestAnimationFrame(step);
    };
    const kick = () => { if (!running) { running = true; requestAnimationFrame(step); } };
    const release = () => { if (!dragging) return; dragging.fx = dragging.fy = null; V.L.sim?.alphaTarget(0); dragging = null; kick(); };

    const toWorld = (sx, sy) => [(sx - V.cam.x) / V.cam.k, (sy - V.cam.y) / V.cam.k];
    const kMax = () => Math.max(V.cam.kFit * 12, levelKs().slice(-1)[0] * 5);
    const zoomAt = (sx, sy, f) => {
      const k = clamp(V.cam.k * f, V.cam.kFit * 0.5, kMax()), [wx, wy] = toWorld(sx, sy);
      V.cam.k = k; V.cam.x = sx - wx * k; V.cam.y = sy - wy * k; V.moved = true; mark();
    };
    // dot radius on screen (px): grows a little with zoom, stays tiny far out (LearnHarness look)
    const dotR = (d) => { const s = gs(), k = V.cam.k, web = V.L.look === 'web';
      return (d.kind === 's' ? clamp(2.2 * k, 1.6, 5) : clamp((web ? 3.4 : 5) * k, web ? 2.4 : 3, web ? 7 : 9)) * s.dotSize; };

    function pick(sx, sy) {
      let best = null, bd = Infinity;
      for (const d of g.dots) {
        if (!visible(d) || faded(d)) continue;
        const dx = d.x * V.cam.k + V.cam.x + (d.ox || 0) - sx, dy = d.y * V.cam.k + V.cam.y + (d.oy || 0) - sy, dist = Math.hypot(dx, dy);
        if (dist < dotR(d) + 10 && dist < bd) { bd = dist; best = d; }
      }
      return best;
    }

    // pointers: 1 = pan, 2 = pinch; a short press without movement = tap
    const ptr = new Map(); let gesture = null;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.offsetX, e.offsetY]); V.skin?.down(e.offsetX, e.offsetY);
      if (ptr.size === 1) gesture = { kind: 'press', x: e.offsetX, y: e.offsetY, hit: pick(e.offsetX, e.offsetY), cam: { ...V.cam } };
      else if (ptr.size === 2) { release(); const [a, b] = [...ptr.values()]; gesture = { kind: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2 }; }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!ptr.has(e.pointerId)) { const hit = pick(e.offsetX, e.offsetY), h = hit ? hit.id : null; canvas.style.cursor = hit ? 'pointer' : 'grab'; if (h !== V.hover) { V.hover = h; mark(); } return; }
      ptr.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (!gesture) return;
      if (gesture.kind === 'pinch' && ptr.size === 2) {
        const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        V.cam.x += mx - gesture.mx; V.cam.y += my - gesture.my; zoomAt(mx, my, d / gesture.d);
        Object.assign(gesture, { d, mx, my }); return;
      }
      const dx = e.offsetX - gesture.x, dy = e.offsetY - gesture.y;
      if (gesture.kind === 'press' && Math.hypot(dx, dy) > 5) {
        if (gesture.hit && V.L.sim) { gesture.kind = 'drag'; dragging = gesture.hit; V.skin?.drag(dragging); V.L.sim.alphaTarget(0.25).alpha(Math.max(V.L.sim.alpha(), 0.25)); kick(); }
        else gesture.kind = V.skin?.stirs() ? 'stir' : 'pan';
      }
      if (gesture.kind === 'drag') { if (dragging) { const [wx, wy] = toWorld(e.offsetX, e.offsetY); dragging.fx = wx; dragging.fy = wy; } return; }
      if (gesture.kind === 'stir') { V.skin.stir(e.offsetX, e.offsetY); return; }
      if (gesture.kind === 'pan') { V.skin?.stir(e.offsetX, e.offsetY, 0.3); V.cam.x = gesture.cam.x + dx; V.cam.y = gesture.cam.y + dy; V.moved = true; mark(); }
    });
    const up = (e) => {
      ptr.delete(e.pointerId);
      if (gesture?.kind === 'drag') release();
      if (ptr.size === 0) V.skin?.up();
      if (gesture?.kind === 'press' && ptr.size === 0) {
        const hit = gesture.hit;
        V.sel = hit ? conceptOf(hit).id : null; mark();
        if (V.skin?.tap(gesture.x, gesture.y, hit)) { /* card on the water instead of a full sheet */ } else if (hit) hit.kind === 's' ? claimSheet(V, hit.parent, hit) : nodeSheet(V, hit);
      }
      if (ptr.size === 0) gesture = null;
      else if (ptr.size === 1 && gesture?.kind !== 'drag') { const [p] = [...ptr.values()]; gesture = { kind: 'pan', x: p[0], y: p[1], cam: { ...V.cam } }; }
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { if (V.hover) { V.hover = null; mark(); } });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

    // ---------- live: status change → colour fade + pulses along the lines (12.12, prototype OK'd by him) ----------
    // Rules:
    //  · up (⬛/⬜ → 🔴 → 🟡 → 🟢): bright pulse in the new colour runs FORWARD along "Führt zu" (what builds on it),
    //    a faint one BACKWARD along "Braucht" (its prerequisites get "reinforced"), chain partners get a faint one too.
    //    Forward pulses keep going one more hop, weaker. A locked node whose "Braucht" are now all ≥ 🟡 bursts ✨ unlockable.
    //  · down (→ 🔴): a red pulse runs forward only; dependents flash a red rim ("built on a gap").
    const UNL = '#8fd0ff', LIT = new Set(['🟡', '🟢']), RANK = { '⬛': 0, '⬜': 0, '🔴': 1, '🟡': 2, '🟢': 3 };
    const easeIO = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2), easeOut = (p) => 1 - (1 - p) ** 3;
    const mixC = (a, b, p) => { const A = rgbOf(a), B = rgbOf(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * p)).join(',')})`; };
    const unlockable = (n) => n.status === '⬛' && n.needs.filter((id) => g.cById.has(id)).every((id) => LIT.has(g.cById.get(id).status));
    const calcUnl = () => new Set(g.concepts.filter(unlockable).map((n) => n.id));
    V.unl = calcUnl();
    V.fx = [];
    // trail (v2.17, his ask "keep it there until the next one happens"): what the last change pulsed to stays softly lit
    // (changed node = ring in its new colour, lines + neighbours it reached = faint highlight) until the next change,
    // then the old trail fades out while the new one plays. Ids, not objects, so it survives a rebuilt view.
    // { src: [[id, col]], links: [[aId, bId, col, strength, tOn, dur]], nodes: [[id, col, strength, tOn]] }
    V.trail = prev?.trail || null; V.oldTrail = null;
    const TRAIL_OUT = 1600;
    let fxOn = false;
    const fxLoop = () => { const t = performance.now(); for (const d of g.dots) if (d._fade && t > d._fade.t0 + 2300) d._fade = null; /* off screen nobody else clears it */ V.fx = V.fx.filter((f) => t < f.t0 + f.dur); if (V.oldTrail && t > V.oldTrail.t0 + TRAIL_OUT) V.oldTrail = null; draw(); if (V.fx.length || V.oldTrail || g.dots.some((d) => d._fade)) requestAnimationFrame(fxLoop); else { fxOn = false; draw(); } };
    const fxKick = () => { if (!fxOn) { fxOn = true; requestAnimationFrame(fxLoop); } };
    const statusCol = (st) => V.colors[STATUS[st] || 'muted'];

    // one status change. t = start time (several changes in one poll are staggered by the caller)
    function pulseFrom(n, from, to, t) {
      const up = (RANK[to] ?? 0) > (RANK[from] ?? 0), col = up ? statusCol(to) : V.colors.bad;
      const before = V.unl, tr = V.trail;
      n._fade = { from, t0: t };
      // durations ×2.3 (v2.17, his ask "a little longer so i can see it better")
      V.fx.push({ kind: 'shock', n, col, t0: t, dur: 2600 });
      if (tr) tr.src.push([n.id, col]);
      const HOP = 1500, seen = new Set([n.id]), fwd = [];
      const travel = (a, b, delay, strength, kind) => {
        V.fx.push({ kind: 'travel', a, b, col, t0: t + delay, dur: HOP, strength });
        V.fx.push({ kind: kind || 'arrive', n: b, col, t0: t + delay + HOP, dur: 3000, strength });
        if (tr) { tr.links.push([a.id, b.id, col, strength, t + delay, HOP]); tr.nodes.push([b.id, kind === 'risk' ? V.colors.bad : col, strength, t + delay + HOP]); }
      };
      for (const id of g.leadsTo.get(n.id) || []) { const b = g.cById.get(id); if (!b || seen.has(id)) continue; seen.add(id); travel(n, b, 0, 1, up ? 'arrive' : 'risk'); fwd.push(b); }
      if (up) {
        for (const id of n.needs) { const b = g.cById.get(id); if (!b || seen.has(id)) continue; seen.add(id); travel(n, b, 0, 0.45); }
        for (const ch of g.chains) { const ns = [...new Set([...ch.from, ch.to].map(conceptOf))]; if (!ns.includes(n)) continue; for (const b of ns) if (!seen.has(b.id)) { seen.add(b.id); travel(n, b, 0, 0.35); } }
      }
      // second hop forward, weaker (cap so a hub doesn't light the whole map)
      let cap = 24;
      for (const a of fwd) for (const id of g.leadsTo.get(a.id) || []) { const b = g.cById.get(id); if (!b || seen.has(id) || cap-- <= 0) continue; seen.add(id); travel(a, b, HOP, 0.4, up ? 'arrive' : 'risk'); }
      // ✨ newly unlockable (computed, never stored, docs/loot.md) → burst when the pulse reaches them
      V.unl = calcUnl();
      let slot = 0;
      for (const id of V.unl) if (!before.has(id)) { const b = g.cById.get(id); V.fx.push({ kind: 'unlock', n: b, t0: t + HOP + slot * 400, dur: 5200, slot: slot++ }); }
      for (const id of before) if (!V.unl.has(id)) { const b = g.cById.get(id); if (b.status === '⬛') V.fx.push({ kind: 'relock', n: b, t0: t + HOP, dur: 3000 }); }
      fxKick();
    }
    // called by the live feed: [{ id, from, to }]
    V.applyChanges = (changes) => { // [{ id, from, to }] node changes, [{ id, cid, from, to, own }] claim changes
      const t0 = performance.now(), out = [];
      const dot = (ch) => (ch.cid ? g.sById.get(ch.id + '#' + ch.cid) : g.cById.get(ch.id));
      if (changes.some(dot)) { if (V.trail) V.oldTrail = { tr: V.trail, t0 }; V.trail = { src: [], links: [], nodes: [] }; }
      const cl = changes.filter((ch) => ch.cid); changes = changes.filter((ch) => !ch.cid);
      changes.forEach((ch, i) => {
        const n = g.cById.get(ch.id); if (!n) return;
        n.status = ch.to; for (const st of n.stmts) if (!st.own) st.status = ch.to;
        // cap: the first 12 changes get pulses (staggered), the rest only fade their colour (a big pull can't flood the screen)
        if (i < 12) pulseFrom(n, ch.from, ch.to, t0 + i * 1000); else { n._fade = { from: ch.from, t0: t0 + 12 * 1000 }; V.trail.src.push([n.id, statusCol(ch.to)]); }
        out.push({ n, ...ch });
      });
      // claim changes (v2.18): own colour fade + a small ring pulse, no pulses along the lines; counts as "the last change"
      const t1 = t0 + Math.min(changes.length, 12) * 1000;
      cl.forEach((ch, i) => {
        const s = dot(ch); if (!s) return;
        const t = t1 + Math.min(i, 12) * 500, col = (RANK[ch.to] ?? 0) > (RANK[ch.from] ?? 0) ? statusCol(ch.to) : V.colors.bad;
        s.own = ch.own; s.status = ch.to; s._fade = { from: ch.from, t0: t };
        V.fx.push({ kind: 'cshock', n: s, col, t0: t, dur: 2000 });
        V.trail.src.push([s.id, statusCol(ch.to)]);
        out.push({ n: s, ...ch });
      });
      V.unl = calcUnl(); fxKick(); V.skin?.changed(out);
      return out;
    };

    function drawFx(now, sx, sy) {
      if (!V.fx.length) return;
      const onScr = (x, y, m) => x > -m && y > -m && x < V.w + m && y < V.h + m;
      ctx.save();
      for (const f of V.fx) {
        const p = (now - f.t0) / f.dur; if (p < 0 || p > 1) continue;
        if (!visible(f.n || f.b) || faded(f.n || f.b)) continue;
        if (f.kind === 'travel') {
          const ax = sx(f.a.x), ay = sy(f.a.y), bx = sx(f.b.x), by = sy(f.b.y), q = easeIO(p);
          const hx = ax + (bx - ax) * q, hy = ay + (by - ay) * q, tq = Math.max(0, q - 0.35), tx = ax + (bx - ax) * tq, ty = ay + (by - ay) * tq;
          if (!onScr(hx, hy, 60) && !onScr(tx, ty, 60)) continue;
          // lit line behind the comet + the comet
          ctx.globalCompositeOperation = V.light ? 'source-over' : 'lighter';
          const gr = ctx.createLinearGradient(tx, ty, hx, hy); gr.addColorStop(0, withA(f.col, 0)); gr.addColorStop(1, withA(f.col, 0.9 * f.strength));
          ctx.strokeStyle = gr; ctx.lineWidth = 2.6 * Math.max(0.7, f.strength); ctx.lineCap = 'round'; ctx.globalAlpha = 1;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
          const R = 9 * Math.max(0.6, f.strength), rg = ctx.createRadialGradient(hx, hy, 0, hx, hy, R);
          rg.addColorStop(0, withA('#ffffff', 0.95 * f.strength)); rg.addColorStop(0.3, withA(f.col, 0.8 * f.strength)); rg.addColorStop(1, withA(f.col, 0));
          ctx.fillStyle = rg; ctx.fillRect(hx - R, hy - R, 2 * R, 2 * R);
          ctx.globalCompositeOperation = 'source-over';
          continue;
        }
        const n = f.n, x = sx(n.x), y = sy(n.y), r = dotR(n);
        if (!onScr(x, y, 120)) continue;
        if (f.kind === 'cshock') {
          // claim: one small ring + soft flash (a node's shock is 2 rings up to 10× r)
          const q = easeOut(p); ctx.globalAlpha = (1 - p) * 0.9; ctx.strokeStyle = f.col; ctx.lineWidth = 1.8 * (1 - p) + 0.4;
          ctx.beginPath(); ctx.arc(x, y, r + 2 + q * Math.max(8, r * 4), 0, 2 * Math.PI); ctx.stroke();
          const R = Math.max(10, r * 4) * (0.6 + 0.6 * q), rg = ctx.createRadialGradient(x, y, 0, x, y, R);
          rg.addColorStop(0, withA(f.col, 0.6 * (1 - p))); rg.addColorStop(1, withA(f.col, 0));
          ctx.globalCompositeOperation = V.light ? 'multiply' : 'screen'; ctx.globalAlpha = 1; ctx.fillStyle = rg; ctx.fillRect(x - R, y - R, 2 * R, 2 * R); ctx.globalCompositeOperation = 'source-over';
        } else if (f.kind === 'shock') {
          // two expanding rings + a big soft flash in the new colour
          for (const off of [0, 0.22]) { const q = clamp((p - off) / (1 - off), 0, 1); if (!q) continue;
            ctx.globalAlpha = (1 - q) * 0.9; ctx.strokeStyle = f.col; ctx.lineWidth = 2.5 * (1 - q) + 0.5; ctx.beginPath(); ctx.arc(x, y, r + easeOut(q) * r * 9, 0, 2 * Math.PI); ctx.stroke(); }
          const R = r * (4 + 6 * easeOut(p)), rg = ctx.createRadialGradient(x, y, 0, x, y, R);
          rg.addColorStop(0, withA(f.col, 0.75 * (1 - p))); rg.addColorStop(1, withA(f.col, 0));
          ctx.globalCompositeOperation = V.light ? 'multiply' : 'screen'; ctx.globalAlpha = 1; ctx.fillStyle = rg; ctx.fillRect(x - R, y - R, 2 * R, 2 * R); ctx.globalCompositeOperation = 'source-over';
        } else if (f.kind === 'arrive' || f.kind === 'risk') {
          // neighbour lights up briefly (its own colour stays: only the glow and a ring flash)
          const a = (1 - easeOut(p)) * f.strength, col = f.kind === 'risk' ? V.colors.bad : f.col;
          const R = r * (3 + 3 * easeOut(p)), rg = ctx.createRadialGradient(x, y, 0, x, y, R);
          rg.addColorStop(0, withA(col, 0.7 * a)); rg.addColorStop(1, withA(col, 0));
          ctx.globalCompositeOperation = V.light ? 'multiply' : 'screen'; ctx.globalAlpha = 1; ctx.fillStyle = rg; ctx.fillRect(x - R, y - R, 2 * R, 2 * R); ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = a; ctx.strokeStyle = col; ctx.lineWidth = f.kind === 'risk' ? 2 : 1.4; ctx.beginPath(); ctx.arc(x, y, r + 2 + 5 * easeOut(p), 0, 2 * Math.PI); ctx.stroke();
        } else if (f.kind === 'unlock' || f.kind === 'relock') {
          const col = f.kind === 'unlock' ? UNL : V.colors.muted;
          // sparkle rays + rising label
          const q = easeOut(Math.min(1, p * 1.6)), a = p < 0.7 ? 1 : (1 - p) / 0.3;
          if (f.kind === 'unlock') { ctx.globalAlpha = a * 0.9; ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
            for (let i = 0; i < 8; i++) { const ang = (i / 8) * 2 * Math.PI + 0.3, r0 = r + 4 + q * 6, r1 = r + 6 + q * 16; ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * r0, y + Math.sin(ang) * r0); ctx.lineTo(x + Math.cos(ang) * r1, y + Math.sin(ang) * r1); ctx.stroke(); }
            const R = r * 6, rg = ctx.createRadialGradient(x, y, 0, x, y, R); rg.addColorStop(0, withA(col, 0.55 * a)); rg.addColorStop(1, withA(col, 0));
            ctx.globalCompositeOperation = V.light ? 'multiply' : 'screen'; ctx.fillStyle = rg; ctx.fillRect(x - R, y - R, 2 * R, 2 * R); ctx.globalCompositeOperation = 'source-over'; }
          ctx.globalAlpha = a; ctx.font = '650 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.shadowColor = V.colors.bg; ctx.shadowBlur = 6; ctx.fillStyle = col;
          const txt = f.kind === 'unlock' ? `✨ ${n.title} unlockable` : `${n.title} locked again`, tw = ctx.measureText(txt).width;
          ctx.fillText(txt, clamp(x, tw / 2 + 6, V.w - tw / 2 - 6), clamp(y - r - 14 - q * 14 - (f.slot || 0) * 16, 12, V.h - 12)); ctx.shadowBlur = 0;
        }
      }
      ctx.restore();
    }

    // trail: k = 1 normally, fading 1 → 0 for the old one; a = the dimming (search/selection/course chips) multiplies in
    function drawTrailLinks(tr, k, now, sx, sy, alphaOf) {
      ctx.lineCap = 'round';
      for (const [aId, bId, col, st, tOn, dur] of tr.links) {
        const a = g.cById.get(aId), b = g.cById.get(bId); if (!a || !b) continue;
        const on = clamp((now - tOn) / dur, 0, 1); if (!on) continue;
        const ax = sx(a.x), ay = sy(a.y), bx = sx(b.x), by = sy(b.y), q = easeIO(on);
        ctx.globalAlpha = 0.5 * Math.max(0.55, st) * k * Math.min(alphaOf(a), alphaOf(b)); ctx.strokeStyle = col; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * q, ay + (by - ay) * q); ctx.stroke();
      }
    }
    function drawTrailRings(tr, k, now, sx, sy, alphaOf, dotR) {
      for (const [id, col, st, tOn] of tr.nodes) {
        const n = g.cById.get(id); if (!n) continue; const on = clamp((now - tOn) / 600, 0, 1); if (!on) continue;
        ctx.globalAlpha = 0.6 * Math.max(0.5, st) * on * k * alphaOf(n); ctx.strokeStyle = col; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(sx(n.x), sy(n.y), dotR(n) + 3, 0, 2 * Math.PI); ctx.stroke();
      }
      for (const [id, col] of tr.src) {
        const n = g.cById.get(id) || g.sById.get(id); if (!n) continue; const x = sx(n.x), y = sy(n.y), r = dotR(n);
        ctx.globalAlpha = 0.95 * k * alphaOf(n); ctx.strokeStyle = col; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(x, y, r + 4.5, 0, 2 * Math.PI); ctx.stroke();
        ctx.globalAlpha = 0.4 * k * alphaOf(n); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r + 8, 0, 2 * Math.PI); ctx.stroke();
      }
    }

    // ▶ jetzt: DOM markers over the canvas (the pulse is a CSS animation → no canvas redraw per frame); chip = jump there
    const nowBox = root.querySelector('.g-nows'), nowChip = root.querySelector('.g-now-chip');
    V.now = { ids: [], t: 0 }; let chipW = 0;
    V.updateNow = () => {
      let best = 0, tied = [];
      for (const n of g.concepts) { const t = lastTouch(n); if (!t) continue; if (t > best) { best = t; tied = [n.id]; } else if (t === best) tied.push(n.id); }
      const w = (id) => MT.get(id) ?? TOUCH.get(id) ?? 0;
      const top = tied.reduce((a, b) => (a == null || w(b) > w(a) || (w(b) === w(a) && b < a) ? b : a), null);
      const ids = !top || Date.now() - best > NOW_MAX_AGE ? [] : [top];
      const same = ids.join('|') === V.now.ids.join('|'); V.now = { ids, t: best };
      if (same) return;
      nowBox.innerHTML = ids.map(() => '<div class="g-now"><i></i><span>▶ jetzt</span></div>').join('');
      nowChip.hidden = !ids.length;
      if (ids.length) { const n = g.cById.get(ids[0]); nowChip.textContent = `▶ ${n.title}`;
        nowChip.title = `Currently working on (last Verlauf ${new Date(best).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}) · tap = jump there`; }
      chipW = ids.length ? nowChip.offsetWidth : 0;
      mark();
    };
    // tap: centre + zoom to concept level (no selection, so nothing dims)
    nowChip.addEventListener('click', () => {
      const ids = V.now.ids; if (!ids.length || !V.cam) return; const n = g.cById.get(ids[0]);
      const ks = levelKs(), ci = V.L.levels.indexOf('concept'), k = Math.max(V.cam.k, ks[Math.max(0, ci)] * 1.2);
      V.cam.k = k; V.cam.x = V.w / 2 - n.x * k; V.cam.y = V.h / 2 - n.y * k; V.moved = true; mark();
    });
    function placeNow(sx, sy, alphaOf, dotR, placed) {
      const els = nowBox.children;
      V.now.ids.forEach((id, i) => {
        const n = g.cById.get(id), el = els[i]; if (!n || !el) return;
        const x = sx(n.x), y = sy(n.y), r = dotR(n), on = x > -20 && y > -20 && x < V.w + 20 && y < V.h + 20;
        el.style.display = on ? '' : 'none'; if (!on) return;
        el.style.transform = `translate(${x}px, ${y}px)`; el.style.setProperty('--r', r + 'px');
        el.style.opacity = Math.max(0.3, alphaOf(n)); // dimming wins, but stays findable
        placed.push([x - 26, y - r - 26, x + 26, y - r - 6], [x - r - 7, y - r - 7, x + r + 7, y + r + 2]); // canvas labels keep clear of "▶ jetzt" + the ring (its own name still fits below)
      });
    }

    // ---------- draw ----------
    function draw() {
      V.dirty = false; if (V.skin?.on()) { V.skin.wake(); return; }
      if (!V.cam || !V.w || !V.L) return;
      const s = gs(), c = V.colors, L = V.L, k = V.cam.k, dpr = V.dpr;
      const sx = (x) => x * k + V.cam.x, sy = (y) => y * k + V.cam.y;
      const probe = { labels: [], dots: [], segs: [], level: null, levels: new Set() };
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, V.w, V.h);
      const vis = g.dots.filter(visible), visSet = new Set(vis.map((d) => d.id));
      const sel = V.sel && g.cById.get(V.sel), near = new Set();
      if (sel) { near.add(sel.id); for (const e of g.edges) { if (e.a === sel) near.add(e.b.id); if (e.b === sel) near.add(e.a.id); } for (const ch of g.chains) { const ns = [...ch.from, ch.to].map(conceptOf); if (ns.includes(sel)) ns.forEach((n) => near.add(n.id)); } }
      // focus = tap-to-select × search dimming; applies to dots, lines, glow and names alike (course/topic names take
      // their brightest concept), so a dimmed area really steps back
      const focusA = (d) => (sel && !near.has(conceptOf(d).id) ? 0.25 : 1) * qAlpha(d);
      const alphaOf = (d) => (faded(d) ? 0.12 : 1) * focusA(d);
      const grpA = new Map();
      if (sel || V.q) for (const n of g.concepts) for (const key of [n.course, n.gk]) grpA.set(key, Math.max(grpA.get(key) || 0, focusA(n)));
      const now = performance.now();
      // live: a concept that just changed fades from its old to its new colour (statements follow their concept)
      // statements: own status (v2.18 claim markers, else = concept); own fade, else the concept's while they inherit
      const colOf = (d) => { const n = d.kind === 's' && (d.own || d._fade) ? d : conceptOf(d), base = c[STATUS[d.status] || 'muted'], f = n._fade; if (!f) return base;
        const p = clamp((now - f.t0) / 2200, 0, 1); if (p >= 1) { n._fade = null; return base; } return mixC(c[STATUS[f.from] || 'muted'], base, easeIO(p)); };
      const onScreen = (x, y, m = 40) => x > -m && y > -m && x < V.w + m && y < V.h + m;

      // glow (8.12 fix, his feedback): soft light behind every concept in its status colour.
      // · zoom: radius = a multiple of the dot's own size, so the glow reads as part of the dot at every zoom
      //   (before: switched between fixed pixels and map units → looked different per zoom).
      // · colour: equal perceived brightness per colour (yellow looks much brighter than red/green at the same
      //   opacity) → opacity scaled by lightness (CIE L*), see glowW. 'screen' blending so piles of glows don't blow out.
      if (s.glow) {
        ctx.globalCompositeOperation = V.light ? 'multiply' : 'screen';
        const wide = 7 * (0.8 + 0.2 * Math.sqrt(s.glowStr)), fade = 1;
        // v2.18.2 (12.12, his ask): claims with their own marker {🔴}/{🟡}/{🟢} glow too, in their own colour, but
        // smaller (radius factor ×0.75 on top of the smaller claim dot) and weaker (×0.55 opacity) so nodes still stand out; same dimming.
        // Unmarked claims inherit the node colour and sit inside the node's glow anyway → no glow of their own.
        for (const n of vis) {
          const cl = n.kind === 's'; if (cl && !(n.own || n._fade)) continue;
          const R = dotR(n) * wide * (cl ? 0.75 : 1), x = sx(n.x), y = sy(n.y); if (!onScreen(x, y, R)) continue;
          const gr = ctx.createRadialGradient(x, y, 0, x, y, R), col = colOf(n);
          gr.addColorStop(0, col); gr.addColorStop(0.45, withA(col, 0.35)); gr.addColorStop(1, withA(col, 0));
          ctx.globalAlpha = Math.min(0.85, (n.status === '⬜' || n.status === '⬛' ? 0.09 : 0.2) * (cl ? 0.55 : 1) * s.glowStr * glowW(col)) * fade * (faded(n) ? 0.2 : 1) * focusA(n); ctx.fillStyle = gr; ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
        }
        ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      }
      // topic hulls (float look only)
      if (L.hulls) {
        const m = new Map(); for (const n of vis) if (n.kind === 'c') (m.get(n.gk) || m.set(n.gk, []).get(n.gk)).push(n);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        for (const ns of m.values()) {
          const pts = hull(ns.flatMap((n) => [n, ...n.stmts]).map((d) => [sx(d.x), sy(d.y)]));
          ctx.globalAlpha = 0.05 * Math.min(...ns.map(alphaOf)); ctx.fillStyle = c.fg; ctx.strokeStyle = c.fg; ctx.lineWidth = 14 * Math.min(1.6, Math.max(0.6, k));
          ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); if (pts.length > 2) ctx.closePath(); else if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
          ctx.stroke(); if (pts.length > 2) ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      const lw = 0.8 * s.lineWidth;
      const seg = (a, b, x0, y0, x1, y1) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); if (onScreen(x0, y0, 0) || onScreen(x1, y1, 0)) probe.segs.push([x0, y0, x1, y1, a, b]); };
      const trim = (x0, y0, x1, y1, r0, r1) => { const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1; return [x0 + (dx / d) * r0, y0 + (dy / d) * r0, x1 - (dx / d) * r1, y1 - (dy / d) * r1, dx / d, dy / d]; };
      // rings: tree lines course → topic → concept
      if (L.hubs) {
        ctx.strokeStyle = c.muted; ctx.lineWidth = lw;
        for (const n of vis) {
          if (n.kind !== 'c' || !n.hub) continue;
          const ctr = L.centres.find((q) => q.key === n.course);
          ctx.globalAlpha = 0.35 * alphaOf(n);
          seg('h:' + n.gk, n.id, ...trim(sx(n.hub.x), sy(n.hub.y), sx(n.x), sy(n.y), 0, dotR(n)).slice(0, 4));
          if (!n.hub.drawn) { n.hub.drawn = true; seg('c:' + n.course, 'h:' + n.gk, sx(ctr.x), sy(ctr.y), sx(n.hub.x), sy(n.hub.y)); }
        }
        for (const h of L.hubs) h.drawn = false;
        ctx.globalAlpha = 0.6; ctx.fillStyle = c.muted;
        for (const h of L.hubs) { ctx.beginPath(); ctx.arc(sx(h.x), sy(h.y), 2, 0, 2 * Math.PI); ctx.fill(); }
      }
      // prerequisites (Braucht). Rings: only for the tapped concept (would cut across the rings otherwise)
      const arrows = L.arrows && k * L.sp.concept > 40;
      ctx.strokeStyle = c.muted; ctx.fillStyle = c.muted; ctx.lineWidth = lw;
      for (const e of g.edges) {
        if (!visSet.has(e.a.id) || !visSet.has(e.b.id)) continue;
        if (L.hubs && !(sel && (e.a === sel || e.b === sel))) continue;
        const len = Math.hypot(e.a.x - e.b.x, e.a.y - e.b.y) / L.sp.concept; // long cross-branch lines stay faint
        ctx.globalAlpha = (L.look === 'web' ? 0.34 : 0.45) * (len > 4 ? 0.45 : 1) * Math.min(alphaOf(e.a), alphaOf(e.b));
        const [x0, y0, x1, y1, ux, uy] = trim(sx(e.a.x), sy(e.a.y), sx(e.b.x), sy(e.b.y), dotR(e.a), dotR(e.b) + 1.5);
        seg(e.a.id, e.b.id, x0, y0, x1, y1);
        if (arrows) { const ah = 6; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - ux * ah - uy * ah * 0.45, y1 - uy * ah + ux * ah * 0.45); ctx.lineTo(x1 - ux * ah + uy * ah * 0.45, y1 - uy * ah - ux * ah * 0.45); ctx.closePath(); ctx.fill(); }
      }
      // statement twigs (statement → its concept)
      ctx.lineWidth = lw * 0.7;
      for (const st of vis) {
        if (st.kind !== 's') continue;
        ctx.globalAlpha = 0.3 * alphaOf(st); ctx.strokeStyle = colOf(st);
        seg(st.id, st.parent.id, ...trim(sx(st.parent.x), sy(st.parent.y), sx(st.x), sy(st.y), dotR(st.parent), dotR(st)).slice(0, 4));
      }
      // chains: premises meet in a junction dot, one line to the result
      ctx.strokeStyle = c.fg; ctx.fillStyle = c.fg; ctx.lineWidth = lw * 1.1; // light, not accent: teal already means "solid"
      for (const ch of g.chains) {
        const all = [...ch.from, ch.to]; if (all.some((d) => !visSet.has(d.id))) continue;
        ctx.globalAlpha = 0.55 * Math.min(...all.map(alphaOf));
        const P = ch.from.map((d) => [sx(d.x), sy(d.y), dotR(d), d.id]), C = [sx(ch.to.x), sy(ch.to.y), dotR(ch.to), ch.to.id];
        if (P.length === 1) { seg(P[0][3], C[3], ...trim(P[0][0], P[0][1], C[0], C[1], P[0][2], C[2] + 1).slice(0, 4)); continue; }
        const mx = P.reduce((a, p) => a + p[0], 0) / P.length, my = P.reduce((a, p) => a + p[1], 0) / P.length, jx = (mx + C[0]) / 2, jy = (my + C[1]) / 2;
        for (const p of P) seg(p[3], 'j:' + ch.raw, ...trim(p[0], p[1], jx, jy, p[2], 0).slice(0, 4));
        seg('j:' + ch.raw, C[3], ...trim(jx, jy, C[0], C[1], 0, C[2] + 1).slice(0, 4));
        ctx.beginPath(); ctx.arc(jx, jy, 1.5, 0, 2 * Math.PI); ctx.fill();
      }
      // live trail lines (last change + the fading previous one), above the plain lines, under the dots
      if (V.oldTrail) drawTrailLinks(V.oldTrail.tr, 1 - clamp((now - V.oldTrail.t0) / TRAIL_OUT, 0, 1), now, sx, sy, alphaOf);
      if (V.trail) drawTrailLinks(V.trail, 1, now, sx, sy, alphaOf);
      // dots
      for (const d of vis) {
        const x = sx(d.x), y = sy(d.y), r = dotR(d) * (V.hover === d.id || V.sel === d.id ? 1.25 : 1);
        if (!onScreen(x, y, 10)) continue;
        ctx.globalAlpha = alphaOf(d) * (d.kind === 's' ? 0.9 : 1); ctx.fillStyle = colOf(d);
        ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill();
        if (d.kind === 'c' && (d.status === '⬜' || d.status === '⬛')) { ctx.lineWidth = 1; ctx.strokeStyle = c.fg; ctx.globalAlpha *= 0.45; ctx.stroke(); }
        if (d.kind === 'c' && V.unl.has(d.id)) { ctx.globalAlpha = alphaOf(d) * 0.9; ctx.lineWidth = 1.6; ctx.strokeStyle = UNL; ctx.beginPath(); ctx.arc(x, y, r + 2.5, 0, 2 * Math.PI); ctx.stroke(); } // ✨ unlockable = locked, every Braucht ≥ 🟡 (computed, never stored)
        if (V.sel === d.id) { ctx.globalAlpha = 1; ctx.lineWidth = 1.5; ctx.strokeStyle = c.fg; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, 2 * Math.PI); ctx.stroke(); }
        if (onScreen(x, y, 0)) probe.dots.push([x, y, dotR(d)]);
      }
      if (V.oldTrail) drawTrailRings(V.oldTrail.tr, 1 - clamp((now - V.oldTrail.t0) / TRAIL_OUT, 0, 1), now, sx, sy, alphaOf, dotR);
      if (V.trail) drawTrailRings(V.trail, 1, now, sx, sy, alphaOf, dotR);
      ctx.globalAlpha = 1;
      drawFx(now, sx, sy); // live: pulses travelling along the lines

      // labels: exactly one level; fade out fully before the next level fades in
      const ks = levelKs(); let li = 0; for (let i = 1; i < ks.length; i++) if (k >= ks[i]) li = i;
      const f = 1.12, fadeIn = li ? clamp((k / ks[li] - 1) / (f - 1), 0, 1) : 1, fadeOut = li + 1 < ks.length ? clamp((ks[li + 1] - k) / (ks[li + 1] - ks[li + 1] / f), 0, 1) : 1;
      const level = L.levels[li], la = Math.min(fadeIn, fadeOut);
      probe.level = level; probe.ks = ks; probe.z = k / V.cam.kFit;
      root.querySelector('.g-level').textContent = { course: 'Courses', topic: 'Topics', concept: 'Concepts', stmt: 'Statements' }[level];
      const placed = [[0, V.h - 24, 230, V.h], [V.w - 90, 0, V.w, 26]]; // legend (bottom left) + level tag (top right)
      if (!nowChip.hidden && !chipW) chipW = nowChip.offsetWidth; // first layout may have been off screen
      if (chipW) placed.push([0, 0, chipW + 14, 32]); // ▶ chip (top left)
      placeNow(sx, sy, alphaOf, dotR, placed);
      const dotsXY = probe.dots;
      const fs = Math.max(10, FONT[level] * s.labelSize);
      ctx.textBaseline = 'middle';
      const tryPlace = (text, x, y, opts, a) => {
        ctx.font = `${opts.weight || 500} ${opts.fs}px system-ui, sans-serif`;
        const w = ctx.measureText(text).width, h = opts.fs * 1.25;
        // pass 1: a spot that covers no other dot; pass 2: any free spot
        for (const strict of [true, false]) for (const [ox, oy, al] of opts.spots) {
          let bx = al === 'left' ? x + ox : al === 'right' ? x + ox - w : x + ox - w / 2; const by = y + oy - h / 2;
          if (opts.slide) bx = clamp(bx, Math.max(3, x - w + 8), Math.min(V.w - 3 - w, x - 8)); // course/topic names may slide sideways (but stay over their spot) to stay on screen
          if (bx < 3 || by < 3 || bx + w > V.w - 3 || by + h > V.h - 3) continue;
          if (placed.some((p) => bx < p[2] + 3 && bx + w + 3 > p[0] && by < p[3] + 1 && by + h + 1 > p[1])) continue;
          if (strict && dotsXY.some((d) => Math.hypot(d[0] - x, d[1] - y) > 1 && d[0] + d[2] > bx && d[0] - d[2] < bx + w && d[1] + d[2] > by && d[1] - d[2] < by + h)) continue;
          placed.push([bx, by, bx + w, by + h]);
          ctx.globalAlpha = a; ctx.fillStyle = opts.color; ctx.textAlign = 'left';
          ctx.shadowColor = c.bg; ctx.shadowBlur = 4 * dpr; ctx.fillText(text, bx, by + h / 2); ctx.shadowBlur = 0;
          if (a > 0.02) { probe.labels.push({ box: [bx, by, bx + w, by + h], fs: opts.fs, level: opts.level }); probe.levels.add(opts.level); }
          return true;
        }
        return false;
      };
      const forcedIds = new Set([V.hover, V.sel].filter(Boolean));
      if (V.q && qState().hits.size <= 10) for (const id of qState().hits) forcedIds.add(id); // few matches → their names always show
      // tapped / hovered dot: its own name always shows (a user action, not part of the zoom stages)
      for (const id of forcedIds) {
        const d = g.cById.get(id) || g.sById.get(id); if (!d || !visible(d)) continue;
        const txt = d.kind === 's' ? plain(d.text).slice(0, 70) : d.title, r = dotR(d) + 4;
        tryPlace(txt, sx(d.x), sy(d.y), { fs: 12.5, weight: 650, color: c.fg, level: 'forced', spots: [[0, r + 7], [0, -r - 7], [r, 0, 'left'], [-r, 0, 'right']] }, 1);
      }
      if (la > 0.02) {
        const ctrX = V.w / 2, ctrY = V.h / 2, dist = (x, y) => Math.hypot(x - ctrX, y - ctrY);
        if (level === 'course' || level === 'topic') {
          const items = L.anchors.filter((a) => a.level === level && onScreen(sx(a.x), sy(a.y), 0) && (level === 'course' || g.concepts.some((n) => n.gk === a.key && visible(n))));
          const aA = (a) => (V.dim.has(a.key.split('|')[0]) ? 0.25 : 1) * (grpA.get(a.key) ?? 1);
          items.sort((a, b) => aA(b) - aA(a) || b.n - a.n);
          for (const a of items) for (const f2 of [fs, fs * 0.85, Math.max(10, fs * 0.72)]) if (tryPlace(a.text, sx(a.x), sy(a.y), { fs: f2, weight: level === 'course' ? 700 : 600, color: level === 'course' ? c.fg : c.muted, level, slide: true, spots: [[0, 0], [0, -f2 * 1.4], [0, f2 * 1.4], [0, -f2 * 2.8], [0, f2 * 2.8]] }, la * aA(a))) break;
        } else if (level === 'concept') {
          const items = vis.filter((d) => d.kind === 'c' && onScreen(sx(d.x), sy(d.y), 0)).sort((a, b) => focusA(b) - focusA(a) || dist(sx(a.x), sy(a.y)) - dist(sx(b.x), sy(b.y)));
          for (const n of items) { const r = dotR(n) + 2, x = sx(n.x), y = sy(n.y); tryPlace(n.title, x, y, { fs, color: c.fg, level, spots: [[0, r + fs * 0.75], [0, -r - fs * 0.75], [r + 2, 0, 'left'], [-r - 2, 0, 'right']] }, la * alphaOf(n)); }
        } else {
          const items = vis.filter((d) => d.kind === 's' && onScreen(sx(d.x), sy(d.y), 0)).sort((a, b) => dist(sx(a.x), sy(a.y)) - dist(sx(b.x), sy(b.y)));
          const max = clamp(Math.round((k * L.sp.stmt) / 4.5), 22, 64);
          for (const st of items) { const t = plain(st.text), txt = t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t, r = dotR(st) + 3, x = sx(st.x), y = sy(st.y);
            tryPlace(txt, x, y, { fs, color: c.fg, level, spots: [[r, 0, 'left'], [-r, 0, 'right'], [0, r + fs * 0.7], [0, -r - fs * 0.7]] }, la * alphaOf(st)); }
        }
      }
      ctx.globalAlpha = 1;
      V.last = probe;
    }
    V.draw = draw;
    V.focus = (id) => { const n = g.cById.get(id); if (!n || !V.cam) return; if (V.skin) { V.skin.focus(n); return; } V.sel = id; const ks = levelKs(), ci = V.L.levels.indexOf('concept'), k = Math.max(V.cam.k, ks[ci] * 1.2); V.cam.k = k; V.cam.x = V.w / 2 - n.x * k; V.cam.y = V.h / 2 - n.y * k; V.moved = true; mark(); };
    V.restyle = () => { css(); V.skin?.paint(); if (!V.L || !V.w) resize(); mark(); };
    // skin (v3.3, next/water.js, only in the new look): takes over drawing + feel, everything else in here stays in charge
    const setLook = (lk) => { saveGs({ look: lk }); root.querySelectorAll('[data-look]').forEach((x) => x.classList.toggle('on', x.dataset.look === lk)); lookTxt(); relayout(); fit(); mark(); };
    if (window.graphSkin) V.skin = window.graphSkin(V, { root, stage, canvas, ctx, conceptOf, qState, qAlpha, levelKs, dotR, bounds, setLook, drawFx, drawTrailLinks, drawTrailRings, placeNow, nodeSheet, claimSheet, plain, lastTouch, gs, saveGs });
    V.updateNow();
    V.relayout = relayout;
    // test hooks (tools/graph-check.mjs): show one look at one label level, centred on a busy spot
    V.test = {
      look(lk) { saveGs({ look: lk }); root.querySelectorAll('[data-look]').forEach((x) => x.classList.toggle('on', x.dataset.look === lk)); lookTxt(); relayout(); V.sel = V.hover = null; fit(); draw(); return V.L.levels; },
      stage(i) {
        fit(); const ks = levelKs(), lv = V.L.levels[i];
        if (i > 0) {
          const k = i + 1 < ks.length ? Math.sqrt(ks[i] * 1.15 * ks[i + 1] / 1.15) : ks[i] * 1.3;
          const big = [...g.concepts].sort((a, b) => b.stmts.length - a.stmts.length || b.deg - a.deg)[0];
          const course = g.courses.map((c) => g.concepts.filter((n) => n.course === c)).sort((a, b) => b.length - a.length)[0];
          const busiest = lv === 'topic' ? centroid(course) : lv === 'concept' ? centroid(g.concepts.filter((n) => n.gk === big.gk)) : centroid([big, ...big.stmts]);
          V.cam.k = k; V.cam.x = V.w / 2 - busiest.x * k; V.cam.y = V.h / 2 - busiest.y * k;
        }
        draw(); return lv;
      },
      probe: () => V.last,
    };
    return V;
  }

  // ---------- sheets ----------
  const pill = (n) => `<span class="chip ${STATUS[n.status] || ''}">${esc(n.status)} ${esc({ '🔴': 'gap', '🟡': 'learned', '🟢': 'solid', '⬜': 'open', '⬛': 'locked' }[n.status] || '')}</span>`;
  const mdx = (s) => esc(String(s)).replace(/\[\[([^\]|#]+)(?:#\^?([^\]|]+))?(?:\|([^\]]+))?\]\]/g, (_, p, c, l) => `<b>${l || p.split('/').pop()}</b>`).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\s*\^k\d+\s*$/, '');
  const goChips = (V, ids) => ids.map((id) => V.g.cById.get(id)).filter(Boolean).map((m) => `<button class="chip ${STATUS[m.status] || ''}" data-go="${esc(m.id)}">${esc(m.status)} ${esc(m.title)}</button>`).join('').replace(/^(.+)$/, '<div class="chips">$1</div>');
  const wireGo = (V) => (root) => root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.go; V.focus(id); nodeSheet(V, V.g.cById.get(id)); }));
  const chainText = (ch) => `${ch.premises.map((p) => esc(p.label || p.text || '')).join(' <span class="muted">+</span> ')} <span class="muted">→</span> <b>${esc(ch.conclusion.label || '')}</b>${/\(auto [^)]*\)\s*$/.test(ch.raw) ? ' <small class="muted">(auto)</small>' : ''}`;
  const chainsOf = (V, n, st) => V.g.chains.filter((ch) => [...ch.from, ch.to].some((d) => (st ? d === st : d === n || d.parent === n)));
  const stDot = (st) => `<span class="g-st ${STATUS[st.status] || 'muted'}" title="${st.own ? 'own status' : 'inherits the concept'}">${esc(st.status)}</span>`;
  const stCount = (n) => { const m = {}; for (const st of n.stmts) m[st.status] = (m[st.status] || 0) + 1; const t = ['🔴', '🟡', '🟢', '⬜', '⬛'].filter((k) => m[k]).map((k) => `${k} ${m[k]}`).join(' · ');
    return n.stmts.some((st) => st.own) && t ? ` <small class="muted">${t}</small>` : ''; };
  const stmtTag = (st) => (st.linked ? '<small class="good">linked</small>' : st.base ? '<small class="muted">plain fact</small>' : '<small class="warn">loose</small>');

  function nodeSheet(V, n) {
    const leads = V.g.leadsTo.get(n.id) || [], chs = chainsOf(V, n);
    const sec = (title, inner) => (inner ? `<h3>${title}</h3>${inner}` : '');
    const ul = (arr) => (arr.length ? `<ul class="g-list">${arr.map((t) => `<li>${mdx(t)}</li>`).join('')}</ul>` : '');
    openSheet(esc(n.title), `
      <div class="chips">${pill(n)}<span class="chip">${esc(n.course)}${n.station ? ' · ' + esc(n.station) : ''}</span><span class="chip">${esc(n.topic)}</span></div>
      ${n.last_reviewed ? `<p class="sub">Last reviewed ${esc(short(n.last_reviewed))}${n.last_score ? ' · ' + esc(n.last_score) : ''}</p>` : ''}
      ${sec('Aussagen' + stCount(n), n.stmts.length ? `<ol class="g-list">${n.stmts.map((st) => `<li class="st-${STATUS[st.status] || 'muted'}">${stDot(st)} ${mdx(st.text)} ${stmtTag(st)}</li>`).join('')}</ol>` : '')}
      ${sec('Braucht', goChips(V, n.needs))}
      ${sec('Führt zu', goChips(V, leads))}
      ${sec('Ketten', chs.length ? `<ul class="g-list">${chs.map((ch) => `<li>${chainText(ch)}</li>`).join('')}</ul>` : '')}
      ${Object.entries(n.extra).map(([t, arr]) => sec(t, ul(arr))).join('')}
      <button class="primary" data-close-show>Show in graph</button>`, (root) => {
      wireGo(V)(root);
      root.querySelector('[data-close-show]').addEventListener('click', () => { closeSheet(); V.focus(n.id); });
    });
  }
  function claimSheet(V, n, st) {
    const chs = chainsOf(V, n, st);
    openSheet(esc(n.title) + ' · Aussage', `
      <div class="chips">${pill(n)}<span class="chip">${esc(n.topic)}</span></div>
      <p class="g-claim">${stDot(st)} ${mdx(st.text)}</p>
      <p class="sub">${stmtTag(st)} <small class="muted">${st.own ? 'own status' : 'inherits the concept status'}</small></p>
      ${chs.length ? `<h3>Ketten</h3><ul class="g-list">${chs.map((ch) => `<li>${chainText(ch)}</li>`).join('')}</ul>` : `<p class="sub">${st.base ? 'Marked as a plain fact (no “why” needed).' : 'No chain uses this statement yet.'}</p>`}
      ${goChips(V, [n.id])}`, wireGo(V));
  }
  function settingsSheet(V) {
    const s = gs();
    const slider = (key, label, min, max, step, help) => `<label class="g-slider">${label} <output>${s[key]}</output><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}"></label><p class="sub g-help">${help}</p>`;
    openSheet('Graph settings', `
      ${slider('timing', 'Zoom timing', 0.5, 2, 0.05, 'When names switch to the next level while you zoom in. Lower = sooner, higher = you zoom in further first.')}
      ${slider('dotSize', 'Dot size', 0.6, 2, 0.1, 'Size of every dot (concepts and statements).')}
      ${slider('lineWidth', 'Line width', 0.5, 2.5, 0.1, 'Thickness of all lines.')}
      ${slider('labelSize', 'Text size', 0.9, 1.6, 0.05, 'Size of the names. Bigger text = fewer names fit at once.')}
      <label class="g-check"><input type="checkbox" data-k="glow" ${s.glow ? 'checked' : ''}> Glow</label>
      <p class="sub g-help">Soft light behind each concept in its status colour: grey = open, yellow = learned, green = solid, red = gap.</p>
      ${slider('glowStr', 'Glow strength', 0.5, 4, 0.1, 'How bright the glow is (and a little wider). Every colour is evened out so yellow, green, red and grey look equally strong.')}
      <button data-reset>Back to defaults</button>
      <button class="primary" data-close>Done</button>`, (root) => {
      root.querySelectorAll('input[type=range]').forEach((i) => i.addEventListener('input', () => { saveGs({ [i.dataset.k]: Number(i.value) }); i.previousElementSibling.textContent = i.value; V.mark(); }));
      root.querySelector('[data-k=glow]').addEventListener('change', (e) => { saveGs({ glow: e.target.checked }); V.mark(); });
      root.querySelector('[data-reset]').addEventListener('click', () => { LS.set('graphSettings2', { look: gs().look }); settingsSheet(V); V.mark(); });
      root.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheet));
    });
  }

  // ---------- live updates while the Graph is on screen (12.12, his ask: no reload, changes ripple through the graph) ----------
  // Two sources, same diff:
  //  1. Desktop with the optional local daemon (127.0.0.1:8792): its SSE "change" events name the changed node files
  //     (≈ 1 s after drill writes a note) → read them via /file, parse, diff. Every 10 s /nodes (content hash per file)
  //     catches new/deleted nodes and anything an event missed; the first local sync reads every file whose hash it
  //     hasn't applied yet (= all after a reload), so local files win over an older GitHub head.
  //     v2.19 (14.12): a failed local sync no longer drops the app into GitHub mode for good (that froze the graph until a
  //     reload): local mode = the event stream is open; errors retry, the files stay dirty; fetches time out.
  //  2. Everywhere else (phone): every 30 s, ask GitHub for main's head sha with If-None-Match (304 = no rate-limit cost).
  //     New head → loadGraph() (dir listings via ETag, only changed blobs download, the rest comes from the gnode2 cache).
  // Diff: same nodes + same links → status changes animate in place (no relayout, camera stays).
  //       Nodes/links/texts added or removed → new view; camera, search, selection and the dots' positions are kept.
  // Hidden (other tab, app in background) → no work; events only mark files dirty, the catch-up runs when it shows again.
  const LIVE_URL = window.LOOTD_URL, POLL_MS = 30000, POLL_LOCAL_MS = 10000;
  const LIVE = { started: false, local: false, es: null, timer: null, retry: null, head: null, busy: false, again: false, dirty: new Set(), hash: new Map() };
  const shown = () => document.visibilityState === 'visible' && !!view && (document.getElementById('graph')?.getClientRects().length || 0) > 0;
  const lfetch = (path) => fetch(LIVE_URL + path, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); // a hung request can't block sync forever
  const localText = async (path) => { const r = await lfetch(`/file?path=${encodeURIComponent(path)}`); if (r.status === 404) return null; if (!r.ok) throw new Error('lootd ' + r.status); return r.text(); };
  async function headSha() {
    const { token, repo } = LS.get('conn', {}), c = LS.get('graphHead', null), h = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.sha' };
    if (c?.repo === repo && c.etag) h['If-None-Match'] = c.etag;
    const r = await fetch(`${API}/repos/${repo}/commits/main`, { headers: h, cache: 'no-store' });
    if (r.status === 304 && c) return c.sha;
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const sha = (await r.text()).trim(); LS.set('graphHead', { repo, etag: r.headers.get('ETag'), sha }); return sha;
  }
  // everything except status / review info: a difference here needs a new view
  const shape = (n) => JSON.stringify([n.title, n.course, n.station, n.topic, n.needs, n.claims.map((c) => [c.id, c.text]), n.chains.map((c) => c.raw), n.base]);

  // new graph model → new view that keeps the old one's camera + positions; status changes still animate
  function rebuild(gNew) {
    const old = view, diffs = [];
    for (const n of gNew.concepts) {
      const o = old.g.cById.get(n.id);
      if (o && o.status !== n.status) { diffs.push({ id: n.id, from: o.status, to: n.status }); n.status = o.status; for (const st of n.stmts) if (!st.own) st.status = o.status; }
      if (o) for (const st of n.stmts) { const os = old.g.sById.get(st.id); if (os && os.own !== st.own && os.status !== st.status) { diffs.push({ id: n.id, cid: st.cid, from: os.status, to: st.status, own: st.own }); st.status = os.status; st.own = os.own; } }
    }
    G = gNew; loadedFor = DATA?.fetched;
    view = makeView(document.getElementById('graph'), gNew, old.snap()); window.graphView = view;
    if (diffs.length) view.applyChanges(diffs);
  }
  // fresh = parsed node records (parseNode output) for some nodes; changes → animate, anything structural → rebuild
  function applyRecords(fresh) {
    const g = view.g, changes = [];
    for (const r of fresh) {
      const n = g.cById.get(r.id);
      if (!n || shape(n) !== shape(r)) return false;
      if (lastTouch(r) > lastTouch(n)) TOUCH.set(r.id, Date.now()); // newest Verlauf line changed live (▶ tie-break without mtimes)
      if (r.status !== n.status) changes.push({ id: r.id, from: n.status, to: r.status });
      // claim: effective status after the node change (an unmarked claim follows its node; that's no claim change)
      for (const c of r.claims) { const st = n.stmts.find((x) => x.cid === c.id), to = c.st || r.status; if (!st) continue;
        if (c.st !== st.own) { if (to !== st.status) changes.push({ id: r.id, cid: c.id, from: st.status, to, own: c.st }); else st.own = c.st; } }
      n.claims = r.claims;
      Object.assign(n, { last_reviewed: r.last_reviewed, last_score: r.last_score, extra: r.extra });
    }
    if (changes.length) view.applyChanges(changes);
    view.updateNow();
    return true;
  }
  async function syncLocal() {
    const files = [...LIVE.dirty]; LIVE.dirty.clear();
    try {
      const r = await lfetch('/nodes');
      if (!r.ok) throw new Error('lootd ' + r.status);
      const nodes = await r.json(), g = view.g, ids = new Set(nodes.map((n) => n.id));
      for (const n of nodes) if (n.mt) MT.set(n.id, n.mt);
      // files the events named + every file whose content hash differs from the last one applied (= a missed event)
      const todo = new Set(files.map((f) => f.replace(/\.md$/, '')).filter((id) => ids.has(id)));
      for (const n of nodes) if (!n.h || LIVE.hash.get(n.id) !== n.h) todo.add(n.id);
      const structural = ids.size !== g.concepts.length || g.concepts.some((n) => !ids.has(n.id));
      if (!todo.size && !structural) return;
      // many files (first sync after a reload, a git pull): one request with all texts instead of one per file
      let text;
      if (structural || todo.size > 8) { const rt = await lfetch('/nodes?text=1'); if (!rt.ok) throw new Error('lootd ' + rt.status); text = new Map((await rt.json()).map((n) => [n.id, n])); }
      const read = async (id) => (text ? text.get(id)?.text ?? null : localText(id + '.md'));
      const hashOf = (id) => (text ? text.get(id)?.h : nodes.find((n) => n.id === id)?.h);
      if (structural) {
        const recs = [...ids].map((id) => { const t = text.get(id)?.text; return t ? parseNode(t, id + '.md') : null; }).filter(Boolean);
        rebuild(build(recs));
      } else {
        const recs = (await Promise.all([...todo].map(async (id) => { const t = await read(id); return t && parseNode(t, id + '.md'); }))).filter(Boolean);
        if (!applyRecords(recs)) { const all = await Promise.all([...ids].map(async (id) => { const t = await read(id); return t && parseNode(t, id + '.md'); })); rebuild(build(all.filter(Boolean))); }
      }
      for (const id of (structural ? ids : todo)) { const h = hashOf(id); if (h) LIVE.hash.set(id, h); }
      for (const id of [...LIVE.hash.keys()]) if (!ids.has(id)) LIVE.hash.delete(id);
    } catch (e) { files.forEach((f) => LIVE.dirty.add(f)); throw e; } // keep them for the retry
  }
  async function syncGitHub() {
    const sha = await headSha();
    if (LIVE.head && sha !== LIVE.head) {
      const fresh = await loadGraph(), g = view.g;
      if (fresh.concepts.length !== g.concepts.length || !applyRecords(fresh.concepts)) rebuild(fresh);
    }
    LIVE.head = sha;
  }
  async function sync() {
    if (!shown()) return;
    if (LIVE.busy) { LIVE.again = true; return; }
    LIVE.busy = true;
    try {
      if (LIVE.local) {
        // transient error (file mid-write, daemon busy): stay local, retry in 3 s; a closed stream flips to GitHub via onerror
        await syncLocal().catch(() => { clearTimeout(LIVE.retry); LIVE.retry = setTimeout(sync, 3000); });
      } else await syncGitHub();
    } catch { /* offline / rate limit: next round */ } finally { LIVE.busy = false; view?.updateNow?.(); }
    if (LIVE.again) { LIVE.again = false; sync(); }
  }
  function openStream() {
    LIVE.es?.close();
    const es = LIVE.es = new EventSource(`${LIVE_URL}/events`);
    // (re)connected: re-check every file once (events may have been missed while it was down)
    es.onopen = () => { LIVE.local = true; LIVE.hash.clear(); sync(); };
    es.onerror = () => { LIVE.local = false; }; // daemon gone → GitHub until the stream reopens (the browser retries; closed → the poll reopens it)
    es.addEventListener('change', (e) => {
      let d = {}; try { d = JSON.parse(e.data); } catch { /* keep-alive */ }
      for (const [id, mt] of Object.entries(d.mt || {})) MT.set(id, mt);
      (d.files || []).filter((f) => /\/graph\/.*\.md$/.test(f)).forEach((f) => LIVE.dirty.add(f));
      if (LIVE.dirty.size) sync();
    });
  }
  function startLive() {
    if (LIVE.started) return; LIVE.started = true;
    fetch(`${LIVE_URL}/ping`, { cache: 'no-store', signal: AbortSignal.timeout(900) }).then((r) => { if (r.ok) openStream(); }).catch(() => null);
    const loop = () => {
      clearTimeout(LIVE.timer);
      LIVE.timer = setTimeout(() => { if (LIVE.es?.readyState === EventSource.CLOSED) openStream(); sync(); loop(); }, LIVE.local ? POLL_LOCAL_MS : POLL_MS);
    };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); });
    loop();
  }
  window.graphLive = { sync, state: LIVE }; // test hook

  // ---------- entry (called from renderStudy() in v2.js) ----------
  window.renderGraph = async function () {
    const root = document.getElementById('graph');
    if (typeof d3 === 'undefined') { root.innerHTML = '<p class="status">Graph library missing (vendor/d3-force.min.js).</p>'; return; }
    if (view && view.g === G && loadedFor === DATA?.fetched) { view.restyle(); setTimeout(sync, 0); return; } // back on screen → catch up
    if (!view) root.innerHTML = '<p class="status">Loading graph…</p>';
    try {
      const g = await getGraph();
      if (!g.concepts.length) { root.innerHTML = '<article class="card"><h2>Graph</h2><p class="sub">No concept nodes yet. They appear once drill writes <code>courses/&lt;Course&gt;/graph/</code> notes.</p></article>'; view = null; return; }
      if (view && view.g === g) { view.restyle(); return; }
      view = makeView(root, g, view && view.g !== g ? view.snap() : null); window.graphView = view; startLive();
      LIVE.head = null; setTimeout(sync, 0);
    } catch (e) { root.innerHTML = `<p class="status">Couldn’t load the graph: ${esc(e.message)}</p>`; }
  };
  window.graphThemeChanged = () => view?.restyle();
})();
