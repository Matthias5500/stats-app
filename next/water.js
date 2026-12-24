// The living graph (v3.3, prototype OK'd by him 24.12.2026: "suspended in water"). A skin for graph.js: it draws the same model,
// camera, search, selection and live changes, but the dots sit in a small fluid simulation.
//  · fluid: coarse velocity grid (advect, keep swirls, make divergence-free) + a steady current that bends around courses and dots
//  · flow lines: light particles with tails, they take the colour of the dots they pass
//  · algae: a second, finer grid of light that wakes up where the water moves, drifts with it and fades (bioluminescence) + plankton sparks
//  · dots ride on springs (screen offset ox/oy, never saved, the real layout stays as it is)
// Everything about how it looks is a setting (LS 'water'). Without this file graph.js draws exactly as before.
(function () {
  const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), css3 = (c) => c.map((v) => v | 0).join();
  // st = open, gap, learned, solid · ramp = free water from top to bottom · algae = glow of stirred water
  const PAL = {
    aurora: { n: 'Aurora', bg: '#07121a', st: [[74, 100, 122], [255, 92, 138], [122, 162, 255], [108, 255, 205]], ramp: [[64, 200, 190], [70, 130, 235], [130, 90, 230], [200, 80, 200]], algae: [40, 190, 255] },
    sunset: { n: 'Sunset', bg: '#120c1c', st: [[104, 92, 130], [255, 74, 104], [255, 178, 84], [255, 246, 196]], ramp: [[90, 80, 200], [160, 70, 190], [225, 80, 140], [250, 130, 90]], algae: [255, 110, 150] },
    now: { n: 'Classic', bg: '#0a161b', st: [[159, 176, 182], [255, 122, 107], [255, 201, 61], [95, 224, 176]], ramp: [[95, 224, 176], [86, 190, 240], [128, 128, 255], [190, 110, 245]], algae: [70, 220, 200] },
    ocean: { n: 'Ocean', bg: '#04141c', st: [[58, 104, 120], [255, 128, 110], [64, 196, 255], [214, 255, 250]], ramp: [[30, 150, 190], [20, 110, 200], [30, 80, 170], [20, 140, 150]], algae: [30, 230, 220] },
    sakura: { n: 'Sakura', bg: '#170f18', st: [[112, 92, 112], [255, 86, 110], [255, 168, 206], [255, 238, 214]], ramp: [[250, 150, 200], [210, 120, 220], [160, 120, 230], [255, 170, 170]], algae: [255, 130, 190] },
    forest: { n: 'Forest', bg: '#0a1510', st: [[84, 108, 92], [255, 132, 84], [150, 220, 110], [255, 240, 140]], ramp: [[60, 160, 110], [90, 180, 90], [40, 140, 130], [170, 190, 80]], algae: [90, 255, 140] },
    lava: { n: 'Lava', bg: '#150907', st: [[112, 82, 76], [150, 110, 255], [255, 120, 52], [255, 226, 120]], ramp: [[255, 90, 40], [230, 50, 50], [180, 40, 90], [255, 150, 50]], algae: [255, 90, 30] },
    ice: { n: 'Ice', bg: '#0a1220', st: [[84, 102, 132], [255, 112, 150], [170, 208, 255], [255, 255, 255]], ramp: [[190, 220, 255], [130, 170, 240], [110, 130, 210], [180, 200, 240]], algae: [150, 200, 255] },
  };
  const DEF = { on: true, names: 'arc', flow: 1, algae: 70, swirl: 55, light: 100, glow: 100, size: 100, pal: 'aurora', session: true, due: true };
  const S = { ...DEF, ...LS.get('water', {}) }, save = () => LS.set('water', S);
  const mine = LS.get('waterMine', null); if (mine) PAL.mine = mine;
  let P = PAL[S.pal] || PAL.aurora;
  const ST = { '🔴': 1, '🟡': 2, '🟢': 3 }, WORD = ['not learned yet', 'a gap', 'learned', 'solid'];
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''), rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const FONT = '"Barlow Condensed", system-ui, sans-serif', BODY = 'Barlow, system-ui, sans-serif';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // short names on the water, full ones everywhere else: "Biomedizinische Technik 2, Labor" → what stats.json calls it, else shortened
  const shortName = (c) => CFG.graphNames?.[c] || CFG.examCard?.names?.[c] || c.replace(/^Scientific Computing: /, '').replace(/^Algorithmen in der /, '').replace(/^Biomedizinische /, '').replace(/ 1$/, '');
  const sprites = new Map();
  const sprite = (c) => { const k = css3(c); let s = sprites.get(k); if (s) return s; if (sprites.size > 60) sprites.clear(); s = document.createElement('canvas'); s.width = s.height = 64; const q = s.getContext('2d'), f = q.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, `rgba(${k},.75)`); f.addColorStop(0.25, `rgba(${k},.28)`); f.addColorStop(1, `rgba(${k},0)`); q.fillStyle = f; q.fillRect(0, 0, 64, 64); sprites.set(k, s); return s; };

  let live = null; // the skin on screen; a rebuilt view (live update) takes over its water, open panel, card and time travel
  window.graphSkin = function (V, api) {
    const was = live?.leave() || null; let dead = false;
    const { root, stage, ctx: g, conceptOf } = api, G = V.g, N = G.dots, HUB = G.concepts, nC = G.courses.length, $ = (q) => root.querySelector(q);
    for (const n of N) { n.ox = n.oy = n.vx2 = n.vy2 = n.pop = 0; n.px = n.py = 0; n.hubK = n.kind === 'c'; }
    const LK = [...G.stmts.map((s) => ({ a: s.parent, b: s })), ...G.edges.map((e) => ({ a: e.a, b: e.b, big: 1 })), ...G.chains.flatMap((c) => c.from.map((f) => ({ a: f, b: c.to, big: 1 })))];
    const NAMES = G.courses.map(shortName);
    let W = 0, H = 0, T = 0, fr = 0, last = 0, raf = 0, lod = 1, ms = 16, lit = 1, busy = 0, touch = 0, active = performance.now(), dirty = 2, cam = null, fly = null, stirAt = null, dragging = null, down = false, tUp = -1e9;
    const moving = () => S.on && !calm.matches, flow = () => (moving() ? +S.flow : 0), algae = () => (moving() ? S.algae / 100 : 0);

    // ---------- grids ----------
    const Q = 9, A = 5; let nx, ny, M, U, Vv, U2, V2, pr, dv, BU, BV, DN, DR, DG, DB, ax, ay, AR, AG, AB, A2, acv, actx, aimg;
    function grids() {
      nx = Math.ceil(W / Q) + 2; ny = Math.ceil(H / Q) + 2; M = nx * ny; const F = () => new Float32Array(M);
      [U, Vv, U2, V2, pr, dv, BU, BV, DN, DR, DG, DB] = Array.from({ length: 12 }, F);
      ax = Math.ceil(W / A) + 1; ay = Math.ceil(H / A) + 1; const L3 = () => new Float32Array(ax * ay); [AR, AG, AB] = [L3(), L3(), L3()]; A2 = [L3(), L3(), L3()];
      acv = document.createElement('canvas'); acv.width = ax; acv.height = ay; actx = acv.getContext('2d'); aimg = actx.createImageData(ax, ay); for (let i = 3; i < aimg.data.length; i += 4) aimg.data[i] = 255;
      if (!L.length || Math.abs(L.length - (W * H) / 170) > 500) plant();
    }
    function take(w) { ({ nx, ny, M, U, Vv, U2, V2, pr, dv, BU, BV, DN, DR, DG, DB, ax, ay, AR, AG, AB, A2, acv, actx, aimg, L, K, T } = w.water); }
    const smp = (B, x, y) => { let a = clamp(x / Q + 0.5, 0, nx - 1.01), b = clamp(y / Q + 0.5, 0, ny - 1.01); const i = a | 0, j = b | 0, o = j * nx + i; a -= i; b -= j; return (B[o] * (1 - a) + B[o + 1] * a) * (1 - b) + (B[o + nx] * (1 - a) + B[o + nx + 1] * a) * b; };
    function push(x, y, vx, vy, r) {
      if (!M) return; const k = S.swirl / 55, R = Math.ceil(r / Q) + 1, ci = Math.round(x / Q), cj = Math.round(y / Q), mx = 90 + S.swirl * 3;
      for (let j = Math.max(1, cj - R); j <= Math.min(ny - 2, cj + R); j++) for (let i = Math.max(1, ci - R); i <= Math.min(nx - 2, ci + R); i++) {
        const f = k * Math.exp(-(((i - 0.5) * Q - x) ** 2 + ((j - 0.5) * Q - y) ** 2) / (r * r)), o = j * nx + i; U[o] += vx * f; Vv[o] += vy * f; const l = Math.hypot(U[o], Vv[o]); if (l > mx) { U[o] *= mx / l; Vv[o] *= mx / l; } }
    }
    function fluid(dt) {
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i, x = (i - 0.5) * Q - U[o] * dt, y = (j - 0.5) * Q - Vv[o] * dt; U2[o] = smp(U, x, y); V2[o] = smp(Vv, x, y); }
      const k = Math.exp(-dt * 0.75); for (let o = 0; o < M; o++) { U[o] = U2[o] * k; Vv[o] = V2[o] * k; pr[o] *= 0.8; }
      // keep small swirls alive (vorticity confinement): the coarse grid would smooth them away
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i; dv[o] = 0.5 * (Vv[o + 1] - Vv[o - 1] - U[o + nx] + U[o - nx]); }
      for (let j = 2; j < ny - 2; j++) for (let i = 2; i < nx - 2; i++) { const o = j * nx + i; if (Math.abs(dv[o]) < 1) continue; const a = Math.abs(dv[o + 1]) - Math.abs(dv[o - 1]), b = Math.abs(dv[o + nx]) - Math.abs(dv[o - nx]), l = Math.hypot(a, b) + 1e-3, f = dv[o] * dt * 3.2; U[o] += (b / l) * f; Vv[o] -= (a / l) * f; }
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i; dv[o] = 0.5 * (U[o + 1] - U[o - 1] + Vv[o + nx] - Vv[o - nx]); }
      for (let r = 0; r < 10; r++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i; pr[o] = (pr[o - 1] + pr[o + 1] + pr[o - nx] + pr[o + nx] - dv[o]) * 0.25; }
      let en = 0; for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i; U[o] -= 0.5 * (pr[o + 1] - pr[o - 1]); Vv[o] -= 0.5 * (pr[o + nx] - pr[o - nx]); en += Math.abs(U[o]) + Math.abs(Vv[o]); }
      busy += (Math.min(1, en / M / 45) - busy) * 0.15; lit = 1 / (1 + busy * 1.6); // wild water → the light steps back, the dots stay readable
    }
    // ---------- the steady current ----------
    const cen = G.courses.map((c) => ({ c, x: 0, y: 0, r: 1, hub: HUB.filter((n) => n.course === c), all: N.filter((n) => n.course === c) }));
    function centres() { for (const c of cen) { let x = 0, y = 0, m = 0, r = 0; for (const n of c.hub) { x += n.px; y += n.py; m++; } x /= m || 1; y /= m || 1; for (const n of c.hub) r += (n.px - x) ** 2 + (n.py - y) ** 2; c.x = x; c.y = y; c.r = Math.sqrt(r / (m || 1)) * 1.38 + 7; } }
    function current() {
      DN.fill(0); DR.fill(0); DG.fill(0); DB.fill(0);
      for (const n of N) { if (n.px < -9 || n.py < -9 || n.px > W + 9 || n.py > H + 9) continue; const s = stOf(n); if (s < 0) continue; const w = (n.hubK ? 1 : 0.35) * clamp(api.dotR(n) / 3, 0.8, 1.8), c = P.st[s], i = clamp(Math.round(n.px / Q + 0.5), 1, nx - 2), j = clamp(Math.round(n.py / Q + 0.5), 1, ny - 2); for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const o = (j + b) * nx + i + a, f = w * (a || b ? 0.45 : 1); DN[o] += f; DR[o] += c[0] * f; DG[o] += c[1] * f; DB[o] += c[2] * f; } }
      const cx = V.cam.x, cy = V.cam.y;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = (i - 0.5) * Q, y = (j - 0.5) * Q, X = x - cx, Y = y - cy, t = (Math.sin(X / 47 + 1.3 + T * 0.11) * Math.cos(Y / 39 - T * 0.07) + 0.6 * Math.sin((X + Y) / 31 + 0.7 + T * 0.09) + 0.45 * Math.sin((X - Y * 1.3) / 53 + 2)) * 1.7 + 0.5; let u = Math.cos(t), v = Math.sin(t), ins = 0;
        for (const c of cen) { const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy) || 1, e = d - c.r; if (e > 0) { if (e > 220) continue; const w = 1.5 * Math.exp(-e / 40); u += (dx * w - dy * w * 0.5) / d; v += (dy * w + dx * w * 0.5) / d; } else { const q = Math.min(1, -e / 18) * (c.r > W * 0.6 ? 0.28 : 0.8); ins = Math.max(ins, q); u = u * (1 - q) - (dy / d) * q * 0.9; v = v * (1 - q) + (dx / d) * q * 0.9; } }
        const l = Math.hypot(u, v) || 1, sp = 30 * (1 - 0.35 * ins), o = j * nx + i; BU[o] = (u / l) * sp; BV[o] = (v / l) * sp;
      }
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i; BU[o] -= clamp(DN[o + 1] - DN[o - 1], -3, 3) * 7; BV[o] -= clamp(DN[o + nx] - DN[o - nx], -3, 3) * 7; }
    }
    // ---------- light particles, plankton ----------
    const TL = 26; let L = [], K = [];
    const born = (p, any) => { p.x = Math.random() * W; p.y = Math.random() * H; p.a = any ? Math.random() * 4 : 0; p.e = 2.6 + Math.random() * 3; p.n = 0; p.h = 0; p.d = 0; p.s = 0; const t = clamp(((p.y / H) * 0.75 + (p.x / W) * 0.25) * 3, 0, 2.999), i = t | 0, a = P.ramp[i], b = P.ramp[i + 1], f = t - i; p.r = a[0] + (b[0] - a[0]) * f; p.g = a[1] + (b[1] - a[1]) * f; p.b = a[2] + (b[2] - a[2]) * f; };
    function plant() { L = Array.from({ length: Math.round(clamp((W * H) / 170, 200, 2200)) }, () => { const p = { tx: new Float32Array(TL), ty: new Float32Array(TL) }; born(p, 1); return p; }); K = Array.from({ length: Math.round(clamp((W * H) / 420, 120, 900)) }, () => ({ x: Math.random() * W, y: Math.random() * H, e: 0, z: 0.6 + Math.random() * 0.9 })); }
    const rings = [], ring = (x, y, c, pw) => { rings.push({ x, y, c, pw, r: 4, t: 0 }); wake(); };
    // ---------- algae: light that wakes where water moves ----------
    const lum = (x, y, c, a, r) => { const R = Math.ceil(r / A), ci = Math.round(x / A), cj = Math.round(y / A); for (let j = Math.max(0, cj - R); j <= Math.min(ay - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(ax - 1, ci + R); i++) { const f = a * Math.exp(-((i * A - x) ** 2 + (j * A - y) ** 2) / (r * r * 0.5)), o = j * ax + i; AR[o] += c[0] * f; AG[o] += c[1] * f; AB[o] += c[2] * f; } };
    function bloom(dt) {
      const k = Math.exp(-dt * 1.05), top = 190, c = P.algae, [R2, G2, B2] = A2;
      for (let j = 0; j < ay; j++) for (let i = 0; i < ax; i++) {
        const o = j * ax + i, x = i * A, y = j * A, u = smp(U, x, y), v = smp(Vv, x, y), sp = Math.hypot(u, v);
        let a = clamp((x - (u + smp(BU, x, y) * 0.4) * dt) / A, 0, ax - 1.01), b = clamp((y - (v + smp(BV, x, y) * 0.4) * dt) / A, 0, ay - 1.01); const p = a | 0, q = b | 0, z = q * ax + p; a -= p; b -= q;
        const w0 = (1 - a) * (1 - b) * k, w1 = a * (1 - b) * k, w2 = (1 - a) * b * k, w3 = a * b * k, e = sp > 12 ? Math.min(1, (sp - 12) / 105) * dt * 3 * (1 - 0.65 * Math.min(1, smp(DN, x, y))) : 0; // calmer over the dots, they have to stay readable
        R2[o] = Math.min(top, AR[z] * w0 + AR[z + 1] * w1 + AR[z + ax] * w2 + AR[z + ax + 1] * w3 + c[0] * e); G2[o] = Math.min(top, AG[z] * w0 + AG[z + 1] * w1 + AG[z + ax] * w2 + AG[z + ax + 1] * w3 + c[1] * e); B2[o] = Math.min(top, AB[z] * w0 + AB[z + 1] * w1 + AB[z + ax] * w2 + AB[z + ax + 1] * w3 + c[2] * e);
      }
      [AR, AG, AB, A2] = [R2, G2, B2, [AR, AG, AB]];
      for (const r of rings) for (let i = 0; i < 26; i++) { const t = (i / 26) * TAU; lum(r.x + Math.cos(t) * r.r, r.y + Math.sin(t) * r.r, r.c, 0.07 * r.pw * (1 - r.t), 9); }
      // glowing reef: what he knows for good gives off light all the time
      if (fr % 3 === 0) for (const n of HUB) if (stOf(n) === 3 && n.px > -9 && n.py > -9 && n.px < W + 9 && n.py < H + 9) lum(n.px, n.py, P.st[3], 0.03, 16);
      const d = aimg.data; for (let o = 0, i = 0; o < AR.length; o++, i += 4) { d[i] = AR[o]; d[i + 1] = AG[o]; d[i + 2] = AB[o]; } actx.putImageData(aimg, 0, 0);
    }

    // ---------- time travel: status of a dot on a day in the past ----------
    const TT = { on: false, days: null, i: 0, play: false, map: null, seen: new Set(), acc: 0 };
    const stOf = (d) => (TT.on ? conceptOf(d).tv : ST[d.status] || 0);
    const past = (n) => { const h = TT.map.get(n.id); if (!h) return -1; const day = TT.days[TT.i]; let s = null; for (const [k, v] of h) { if (k > day) break; s = v; } return s == null || s === 'gone' ? -1 : TT.i === TT.days.length - 1 ? ST[n.status] || 0 : ST[s] || 0; };
    const lookBack = () => { for (const n of HUB) n.tv = past(n); };
    async function loadHistory() {
      if (TT.days) return true;
      const text = await gh(CFG.files?.graphHistory || 'log/graph-history.csv').catch(() => null), rows = text ? csv(text) : []; if (!rows.length) return false;
      TT.map = new Map(); for (const r of rows) (TT.map.get(r.id) || TT.map.set(r.id, []).get(r.id)).push([r.date, r.status]);
      const today = DATA.today; for (const n of HUB) if (!TT.map.has(n.id)) TT.map.set(n.id, [[today, n.status]]); // newer than the last update
      TT.days = []; for (let k = addDays(rows[0].date, -1); k <= today; k = addDays(k, 1)) TT.days.push(k); return TT.days.length > 1;
    }
    function goDay(i) { i = clamp(Math.round(i), 0, TT.days.length - 1); const back = i < TT.i; TT.i = i; lookBack(); let born2 = 0; for (const n of HUB) { const s = stOf(n), was = n.ttS; n.ttS = s; if (!back && s >= 0 && s !== was && was !== undefined) { n.pop = 0.45; for (const q of n.stmts) q.pop = 0.3; if (s > 0 && born2++ < 4 && n.px > 0 && n.px < W && n.py > 0 && n.py < H) ring(n.px, n.py, P.st[s], 0.35); } } ttUi(); wake(); }

    // ---------- due for review (tracker.md "Next review" ≤ today; same course + same topic number or name) ----------
    let DUE = new Set();
    function calcDue() {
      DUE = new Set(); if (!S.due) return; const nrm = (s) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
      for (const r of DATA.reviews || []) {
        if (r.next > DATA.today) continue; const sec = nrm(r.sec), num = (r.topic.match(/^(\d+)\./) || [])[1], nm = nrm(r.topic.replace(/^\d+\.\s*/, ''));
        for (const n of HUB) { if (!sec.startsWith(nrm(n.course)) || !ST[n.status]) continue; const t = n.topic, tn = (t.match(/^T?(\d+)[.\s]/) || [])[1]; if ((num && tn === num) || (nm.length > 5 && nrm(t).startsWith(nm.slice(0, 24)))) DUE.add(n.id); }
      }
    }
    // ---------- today's dots, one after the other ----------
    let seq = null;
    // from the "## Verlauf" lines: with a time → its own day key (04:00), date only → that day, sorted last
    const todays = () => { const D = DATA.today, next = addDays(D, 1), out = []; for (const n of HUB) { let best = -1; for (const l of n.extra?.Verlauf || []) { const m = String(l).match(/^(\d{4}-\d\d-\d\d)(?:[ T]+(\d{1,2}):(\d\d))?/); if (!m) continue; const h = m[2] === undefined ? null : +m[2] + m[3] / 60; if (m[1] === D && h === null) best = Math.max(best, 29); else if (m[1] === D && h >= 4) best = Math.max(best, h); else if (m[1] === next && h !== null && h < 4) best = Math.max(best, h + 24); } if (best >= 0) out.push([best, n]); } return out.sort((a, b) => a[0] - b[0]).map(([, n]) => n); };
    function playToday(list) { if (list.length) { seq = { list, i: -1, t: 0 }; wake(); } }
    function stepSeq(dt) {
      if (!seq) return; seq.t += dt; const HOP = 0.75, i = Math.floor(seq.t / HOP), a = seq.list[i - 1], b = seq.list[i], f = seq.t / HOP - i;
      if (i !== seq.i) { seq.i = i; const n = a; if (n) { n.pop = 1; for (const s of n.stmts) s.pop = 0.8; ring(n.px, n.py, P.st[Math.max(1, stOf(n))], 1); } if (i > seq.list.length) { seq = null; return; } }
      if (a && b) { const x = a.px + (b.px - a.px) * f, y = a.py + (b.py - a.py) * f, l = Math.hypot(b.px - a.px, b.py - a.py) || 1; push(x, y, ((b.px - a.px) / l) * 60, ((b.py - a.py) / l) * 60, 14); if (algae()) lum(x, y, P.algae, 0.35, 11); }
    }

    // ---------- a step ----------
    const SX = (d) => d.x * V.cam.k + V.cam.x, SY = (d) => d.y * V.cam.k + V.cam.y;
    function pos() { for (const n of N) { n.px = SX(n) + n.ox; n.py = SY(n) + n.oy; } }
    function step(dt) {
      T += dt; fr++; const on = moving(), k = V.cam.k;
      if (fly) { fly.t = Math.min(1, fly.t + dt / 0.7); const e = 1 - (1 - fly.t) ** 3, k2 = fly.k0 * (fly.k / fly.k0) ** e, wx = fly.wx0 + (fly.wx - fly.wx0) * e, wy = fly.wy0 + (fly.wy - fly.wy0) * e; V.cam.k = k2; V.cam.x = W / 2 - wx * k2; V.cam.y = H * fly.mid - wy * k2; V.moved = true; if (fly.t >= 1) fly = null; }
      // the camera moved: light and plankton stay where they are on the map
      if (cam && (cam.k !== V.cam.k || cam.x !== V.cam.x || cam.y !== V.cam.y)) { const f = V.cam.k / cam.k, a = V.cam.x - cam.x * f, b = V.cam.y - cam.y * f; for (const p of L) { p.x = p.x * f + a; p.y = p.y * f + b; for (let i = 0; i < p.n; i++) { const j = (p.h - i + TL) % TL; p.tx[j] = p.tx[j] * f + a; p.ty[j] = p.ty[j] * f + b; } } for (const p of K) { p.x = p.x * f + a; p.y = p.y * f + b; } for (const r of rings) { r.x = r.x * f + a; r.y = r.y * f + b; } place.at = -99; }
      cam = { ...V.cam };
      if (V.L.sim && (dragging || V.L.sim.alpha() > V.L.sim.alphaMin())) { active = performance.now(); for (const n of N) { if (n.lx !== undefined && (n.hubK || n.i % 3 === 0)) { const vx = ((n.x - n.lx) * k) / dt, vy = ((n.y - n.ly) * k) / dt, s = Math.hypot(vx, vy); if (s > 14 && s < 4000 && n.px > 0 && n.py > 0 && n.px < W && n.py < H) push(n.px, n.py, vx * (n === dragging ? 0.55 : 0.12), vy * (n === dragging ? 0.55 : 0.12), n === dragging ? 20 : 11); } n.lx = n.x; n.ly = n.y; } } else if (N[0].lx !== undefined) for (const n of N) n.lx = undefined;
      stepSeq(dt);
      if (TT.on && TT.play) { TT.acc += dt; const each = clamp(11 / TT.days.length, 0.09, 0.4); if (TT.acc > each) { TT.acc = 0; if (TT.i >= TT.days.length - 1) { TT.play = false; ttUi(); } else goDay(TT.i + 1); } }
      const amp = clamp(Math.sqrt(k / V.cam.kFit), 1, 1.8);
      for (const n of N) {
        if (n.pop > 0) n.pop = Math.max(0, n.pop - dt * 0.8);
        if (!on || n === dragging) { n.ox *= 0.8; n.oy *= 0.8; continue; }
        if (n.px < -60 || n.py < -60 || n.px > W + 60 || n.py > H + 60) { n.ox = n.oy = n.vx2 = n.vy2 = 0; continue; }
        const a = (n.hubK ? 0.5 : 0.8) * amp, c = +S.flow ? 0.35 : 0.15, fx = (smp(BU, n.px, n.py) * c + smp(U, n.px, n.py)) * a, fy = (smp(BV, n.px, n.py) * c + smp(Vv, n.px, n.py)) * a; let sx = 0, sy = 0;
        for (const r of rings) { const dx = n.px - r.x, dy = n.py - r.y, d = Math.hypot(dx, dy) || 1, q = d < 6 ? 0 : Math.exp(-(((d - r.r) / 12) ** 2)) * r.pw * (1 - r.t); sx += (dx / d) * q * 420; sy += (dy / d) * q * 420; }
        const sp = n.hubK ? 30 : 20; n.vx2 += ((fx - n.vx2) * 2.6 - n.ox * sp + sx) * dt; n.vy2 += ((fy - n.vy2) * 2.6 - n.oy * sp + sy) * dt; n.ox += n.vx2 * dt; n.oy += n.vy2 * dt; const o = Math.hypot(n.ox, n.oy); if (o > 13) { n.ox *= 13 / o; n.oy *= 13 / o; }
      }
      pos(); touch += ((down || performance.now() - tUp < 600 ? 1 : 0) - touch) * Math.min(1, dt * 6);
      for (const r of rings) { r.t += dt / 1.1; r.r += dt * 150 * (1 - r.t * 0.55); } while (rings[0]?.t >= 1) rings.shift();
      if (!on) return;
      fluid(dt); if (fr % 4 === 1) { centres(); current(); } if (algae() && (fr & 1 || lod === 1)) bloom(lod === 1 ? dt : dt * 2);
      const f1 = flow(), live = f1 ? Math.round(L.length * (f1 === 0.6 ? 0.5 : 1) * lod) : 0;
      for (let i = 0; i < live; i++) {
        const p = L[i]; p.a += dt; if (p.a > p.e || p.x < -8 || p.y < -8 || p.x > W + 8 || p.y > H + 8) { born(p); continue; }
        let u = smp(BU, p.x, p.y) + smp(U, p.x, p.y) * 1.15, v = smp(BV, p.x, p.y) + smp(Vv, p.x, p.y) * 1.15; for (const r of rings) { const dx = p.x - r.x, dy = p.y - r.y, d = Math.hypot(dx, dy) || 1, q = Math.exp(-(((d - r.r) / 14) ** 2)) * r.pw * (1 - r.t) * 150; u += (dx / d) * q; v += (dy / d) * q; if (q > 12) { p.r += (r.c[0] - p.r) * 0.12; p.g += (r.c[1] - p.g) * 0.12; p.b += (r.c[2] - p.b) * 0.12; } }
        p.x += u * dt; p.y += v * dt; p.s = Math.hypot(u, v); const d = smp(DN, p.x, p.y); if (d > 0.05) { const m = Math.min(0.3, d * 0.09); p.r += (smp(DR, p.x, p.y) / d - p.r) * m; p.g += (smp(DG, p.x, p.y) / d - p.g) * m; p.b += (smp(DB, p.x, p.y) / d - p.b) * m; } p.d = d;
        if (fr % 3 === 0) { p.h = (p.h + 1) % TL; p.tx[p.h] = p.x; p.ty[p.h] = p.y; p.n = Math.min(TL, p.n + 1); }
      }
      if (algae()) for (const p of K) { const u = smp(U, p.x, p.y), v = smp(Vv, p.x, p.y), s = Math.hypot(u, v); p.x += (smp(BU, p.x, p.y) * 0.3 + u) * dt; p.y += (smp(BV, p.x, p.y) * 0.3 + v) * dt; p.e = Math.max(0, p.e - dt * 0.9); if (p.e < 0.35 && Math.random() < dt * (0.03 + Math.min(1, s / 70) * 7)) p.e = 0.7 + Math.random() * 0.3; if (p.x < -5 || p.y < -5 || p.x > W + 5 || p.y > H + 5) { p.x = Math.random() * W; p.y = Math.random() * H; p.e = 0; } }
    }

    // ---------- names: curved bitmaps, made once and turned/scaled while drawing ----------
    const arcs = new Map(), meas = document.createElement('canvas').getContext('2d'), widths = new Map();
    const width = (t, f) => { const k = f + t; let w = widths.get(k); if (w === undefined) { meas.font = f; w = meas.measureText(t).width; widths.set(k, w); } return w; };
    function arcText(t, z, w, R, col) {
      const key = `${t}|${z}|${w}|${col}|${P.bg}`; let e = arcs.get(key); if (e && Math.abs(R / e.R - 1) < 0.07) return e; if (arcs.size > 160) arcs.clear();
      const D = V.dpr, B = Math.ceil(R + z + 5), f = `${w} ${z}px ${FONT}`, c = e?.cv || document.createElement('canvas'); c.width = c.height = 2 * B * D; const q = c.getContext('2d'); q.scale(D, D); q.translate(B, B); q.font = f; q.textAlign = 'center'; q.lineJoin = 'round'; q.strokeStyle = P.bg; q.fillStyle = col; q.lineWidth = 4;
      const ch = [...t], ws = ch.map((x) => width(x, f) + z * 0.055), tot = ws.reduce((a, b) => a + b, 0) / R; for (const pass of [0, 1]) { let a = -Math.PI / 2 - tot / 2; ch.forEach((x, i) => { const h = ws[i] / R / 2; a += h; q.save(); q.rotate(a + Math.PI / 2); pass ? q.fillText(x, 0, -R) : q.strokeText(x, 0, -R); q.restore(); a += h; }); }
      e = { cv: c, R, B, tot }; arcs.set(key, e); return e;
    }
    const drawArc = (e, x, y, R, rot, a) => { const f = R / e.R; g.globalAlpha = a; g.save(); g.translate(x, y); g.rotate(rot); g.drawImage(e.cv, -e.B * f, -e.B * f, 2 * e.B * f, 2 * e.B * f); g.restore(); };
    const turn = (x, R, tot) => { let mid = 0; for (let k = 0; k < 16; k++) { if (x + Math.sin(mid - tot / 2) * R < 6) mid += 0.07; else if (x + Math.sin(mid + tot / 2) * R > W - 6) mid -= 0.07; else break; } return mid; };
    const lbl = new Map(); // id → { a: shown, to: wanted, kind, … }, chosen a few times a second so names don't flicker
    const place = { at: -99, level: '' };
    function choose(alphaOf) {
      place.at = fr; const ks = api.levelKs(), k = V.cam.k; let li = 0; for (let i = 1; i < ks.length; i++) if (k >= ks[i]) li = i; const level = V.L.levels[li]; place.level = level; for (const l of lbl.values()) l.to = 0;
      const box = [], free = (b) => b[0] > 2 && b[1] > 2 && b[2] < W - 2 && b[3] < H - 2 && !box.some((p) => b[0] < p[2] + 4 && b[2] + 4 > p[0] && b[1] < p[3] + 2 && b[3] + 2 > p[1]);
      const want = (id, o) => { const l = lbl.get(id); if (l) Object.assign(l, o, { to: o.to ?? 1 }); else lbl.set(id, { a: 0, to: 1, ...o }); };
      if (level === 'course') return;
      if (level === 'topic') { const z = 15 * api.gs().labelSize, f = `600 ${z}px ${FONT}`; for (const a of (V.L.anchors || []).filter((q) => q.level === 'topic').sort((p, q) => q.n - p.n)) { const n = { get px() { return a.x * V.cam.k + V.cam.x; }, get py() { return a.y * V.cam.k + V.cam.y; }, al: V.dim.has(a.key.split('|')[0]) ? 0.25 : 1, hubK: true }, t = a.text.length > 30 ? a.text.slice(0, 29).trimEnd() + '…' : a.text, ww = width(t, f), x = clamp(n.px, ww / 2 + 5, W - ww / 2 - 5), b = [x - ww / 2, n.py - z * 0.7, x + ww / 2, n.py + z * 0.5]; if (Math.abs(x - n.px) > ww / 2 || !free(b)) continue; box.push(b); want('t:' + a.key, { kind: 'line', n, t, z, oy: z * 0.3, ww }); } return; }
      const size = api.gs().labelSize, z = 14 * size, f = `600 ${z}px ${FONT}`, forced = new Set([V.sel, V.hover]); if (V.q) { const h = api.qState().hits; if (h.size <= 12) for (const id of h) forced.add(id); }
      const cx = W / 2, cy = H / 2, seen = (n) => n.px > -20 && n.py > -20 && n.px < W + 20 && n.py < H + 20 && stOf(n) >= 0, dist = (n) => Math.hypot(n.px - cx, n.py - cy);
      for (const n of HUB.filter(seen).sort((a, b) => (forced.has(b.id) - forced.has(a.id)) || alphaOf(b) - alphaOf(a) || dist(a) - dist(b)).slice(0, 60)) {
        const must = forced.has(n.id); if (!must && alphaOf(n) < 0.2) continue; let ringR = api.dotR(n) + 5; for (const s of n.stmts) { const dy = s.py - n.py, dx = s.px - n.px; if (dy < Math.abs(dx) * 0.55) ringR = Math.max(ringR, Math.hypot(dx, dy) + api.dotR(s) + 4); }
        const w = width(n.title, f) + n.title.length * z * 0.055, arc = S.names !== 'top' && w / 2.7 <= ringR + 10;
        if (arc) { const R = Math.max(ringR, w / 2.7), h = w / R / 2, e = Math.min(R, Math.sin(Math.min(h, 1.57)) * R) + z * 0.6, b = [n.px - e, n.py - R - z - 1, n.px + e, n.py - R * Math.cos(Math.min(h, 1.7)) + 2]; if (!must && !free(b)) continue; box.push(b); want(n.id, { kind: 'arc', n, R, z }); }
        else { let t = n.title, ww = w; if (ww > W * 0.62) { while (t.length > 8 && width(t + '…', f) > W * 0.6) t = t.slice(0, -1); t = t.trimEnd() + '…'; ww = width(t, f); } for (const [oy, side] of [[-ringR - z * 0.45, 0], [ringR + z * 0.9, 1]]) { const x = clamp(n.px, ww / 2 + 5, W - ww / 2 - 5), y = n.py + oy, b = [x - ww / 2, y - z * 0.8, x + ww / 2, y + z * 0.3]; if (!must && !free(b)) continue; box.push(b); want(n.id, { kind: 'line', n, t, z, oy, ww, side }); break; } }
      }
      if (level === 'stmt') { const z2 = 13 * size, f2 = `500 ${z2}px ${BODY}`, wide = clamp(W * 0.42, 120, 230), zoomIn = clamp(k / ks[ks.length - 1], 1, 3), maxL = zoomIn > 1.7 ? 5 : 3;
        for (const s of G.stmts.filter(seen).sort((a, b) => dist(a) - dist(b)).slice(0, 40)) { if (alphaOf(s) < 0.2) continue; const t = wrap(api.plain(s.text), f2, wide, maxL), w = Math.max(...t.map((q) => width(q, f2))), hh = t.length * z2 * 1.18, r = api.dotR(s) + 6, right = s.px >= s.parent.px; for (const sd of right ? [1, -1] : [-1, 1]) { const b = sd > 0 ? [s.px + r, s.py - hh / 2, s.px + r + w, s.py + hh / 2] : [s.px - r - w, s.py - hh / 2, s.px - r, s.py + hh / 2]; if (!free(b)) continue; box.push(b); want(s.id, { kind: 'stmt', n: s, t, z: z2, sd, r }); break; } } }
    }
    const wraps = new Map(); // text → lines, made once per width
    function wrap(t, f, w, max) { const key = `${f}|${w | 0}|${max}|${t}`; let L2 = wraps.get(key); if (L2) return L2; if (wraps.size > 400) wraps.clear(); L2 = ['']; for (const word of t.split(/\s+/)) { const c = L2[L2.length - 1], n = c ? c + ' ' + word : word; if (width(n, f) <= w || !c) L2[L2.length - 1] = n; else if (L2.length === max) { L2[max - 1] = c.replace(/[,;:(]$/, '') + ' …'; break; } else L2.push(word); } wraps.set(key, L2); return L2; }
    const Rc = [], lite = [];
    function courseNames(deep, la, alphaOf) {
      if (S.names === 'off' || la < 0.02) return;
      cen.forEach((c, i) => {
        const any = c.hub.some((n) => stOf(n) >= 0); if (!any) return; const t = NAMES[i], a0 = la * (V.dim.has(c.c) ? 0.25 : 1) * (V.q || V.sel ? Math.max(...c.hub.map(alphaOf)) : 1); if (a0 < 0.03) return;
        if (S.names === 'deep') { if (!deep) return; let z = Math.min(58, c.r * 1.05 + 16); const w = width(t, `700 100px ${FONT}`) * z / 100, mx = Math.min(W * 0.62, c.r * 2.5 + 30); if (w > mx) z *= mx / w; const h = (width(t, `700 100px ${FONT}`) * z) / 200 + 4, x = clamp(c.x, h, W - h); let e = 0; for (const [a, b] of [[-0.6, 0], [0, 0], [0.6, 0], [0, 0.5], [0, -0.5]]) e += Math.hypot(smp(U, x + a * h, c.y + b * z), smp(Vv, x + a * h, c.y + b * z)); const l = (lite[i] = (lite[i] || 0) + (Math.min(1, e / 160) - (lite[i] || 0)) * 0.08); g.font = `700 ${z}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = a0; g.fillStyle = `rgba(${P.ramp[1].map((v) => (v + (255 - v) * 0.5) | 0)},${0.2 + 0.45 * l})`; g.fillText(t, x, c.y); g.textBaseline = 'alphabetic'; return; }
        if (deep) return; const a = a0 * (1 - 0.9 * touch), web = V.L.look === 'web' || V.L.look === 'float', z = 15.5 * api.gs().labelSize;
        if (S.names === 'arc' && web) { let R = 24; for (const n of c.all) { const dx = n.px - c.x, dy = n.py - c.y; if (dy < -Math.abs(dx) * 0.55) R = Math.max(R, Math.hypot(dx, dy)); } R += 8; Rc[i] = Rc[i] ? Rc[i] + (R - Rc[i]) * 0.12 : R; const w = width(t, `700 ${z}px ${FONT}`) + t.length * z * 0.055, r = Math.max(Rc[i], w / 4), e = arcText(t, z, 700, r, '#eef5f8'); drawArc(e, c.x, c.y, r, turn(c.x, r, w / r), a); }
        else { const f = `700 17px ${FONT}`, w = width(t, f) / 2 + 6, x = clamp(c.x, w, W - w); let top = 1e9; for (const n of c.all) if (Math.abs(n.px - x) < w) top = Math.min(top, n.py); const y = clamp((top > H ? c.y - c.r : top) - 8, 16, H - 8); g.globalAlpha = a; g.font = f; g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = P.bg; g.lineWidth = 5; g.strokeText(t, x, y); g.fillStyle = '#f3f8fa'; g.fillText(t, x, y); }
      });
    }
    // ---------- a frame ----------
    function draw() {
      const now = performance.now(), D = V.dpr, sel = V.sel && G.cById.get(V.sel), near = new Set();
      if (sel) { near.add(sel.id); for (const e of G.edges) { if (e.a === sel) near.add(e.b.id); if (e.b === sel) near.add(e.a.id); } for (const ch of G.chains) { const ns = [...ch.from, ch.to].map(conceptOf); if (ns.includes(sel)) ns.forEach((n) => near.add(n.id)); } }
      // once per frame and dot: status, brightness, size, colour (everything below only reads them)
      const alphaOf = (d) => (d.hubK ? d : d.parent).al, rgbS = P.st.map(css3), sizeC = api.dotR(HUB[0]), sizeS = G.stmts.length ? api.dotR(G.stmts[0]) : 1;
      for (const n of HUB) { n.al = (V.dim.has(n.course) ? 0.12 : 1) * (sel && !near.has(n.id) ? 0.22 : 1) * (V.q ? api.qAlpha(n) : 1); n.sn = stOf(n); n.dr = sizeC; }
      for (const n of G.stmts) { n.sn = TT.on ? n.parent.sn : ST[n.status] || 0; n.dr = sizeS; }
      const colOf = (d) => { const s = d.sn, base = P.st[Math.max(0, s)], n = d.kind === 's' && (d.own || d._fade) ? d : conceptOf(d), f = n._fade; if (!f || TT.on) return base; const p = clamp((now - f.t0) / 2200, 0, 1); if (p >= 1) { n._fade = null; return base; } const b = P.st[ST[f.from] || 0]; return b.map((v, i) => v + (base[i] - v) * p); };
      const ks = api.levelKs(), la = clamp((ks[1] - V.cam.k) / (ks[1] - ks[1] / 1.15), 0, 1);
      g.setTransform(D, 0, 0, D, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = P.bg; g.fillRect(0, 0, W, H); courseNames(true, la, alphaOf);
      const al = algae(); g.globalAlpha = 1;
      if (al) { g.globalCompositeOperation = 'lighter'; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.globalAlpha = Math.min(1, al * 0.85); g.drawImage(acv, 0, 0, ax, ay, -A / 2, -A / 2, ax * A, ay * A); const sp = sprite(P.algae.map((v) => v + (255 - v) * 0.35)); for (const p of K) { if (p.e < 0.02) continue; const r = (1.6 + 3.2 * p.e) * p.z; g.globalAlpha = Math.min(1, p.e * al * 1.2); g.drawImage(sp, p.x - r, p.y - r, 2 * r, 2 * r); } g.globalAlpha = 1; }
      const f1 = flow();
      if (f1) {
        g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round'; const live = Math.round(L.length * (f1 === 0.6 ? 0.5 : 1) * lod);
        for (let i = 0; i < live; i++) {
          const p = L[i]; if (p.n < 3) continue; const f = Math.min(1, p.a * 1.4, (p.e - p.a) * 1.4), own = f1 === 2 ? clamp((p.s - 34) / 38, 0, 1) : 1; if (own < 0.03 || f <= 0) continue;
          const q = ((Math.min(1, f1) * own * f * lit * S.light) / 100) * Math.max(0.28 * lit, 1 - p.d * (0.3 + busy * 0.5)) * Math.min(1.7, 0.62 + p.s / 75), c = `${p.r | 0},${p.g | 0},${p.b | 0}`, half = Math.max(2, (p.n * 0.38) | 0);
          g.beginPath(); for (let k = p.n - 1; k > half - 3; k = k > half ? Math.max(half - 1, k - 2) : half - 3) { const j = (p.h - k + TL * 2) % TL; k === p.n - 1 ? g.moveTo(p.tx[j], p.ty[j]) : g.lineTo(p.tx[j], p.ty[j]); } g.strokeStyle = `rgba(${c},${Math.min(0.5, 0.26 * q).toFixed(3)})`; g.lineWidth = 1; g.stroke();
          g.beginPath(); for (let k = half - 1; k >= 0; k--) { const j = (p.h - k + TL * 2) % TL; k === half - 1 ? g.moveTo(p.tx[j], p.ty[j]) : g.lineTo(p.tx[j], p.ty[j]); } g.lineTo(p.x, p.y); g.strokeStyle = `rgba(${c},${Math.min(0.95, 0.62 * q).toFixed(3)})`; g.lineWidth = 1.25; g.stroke();
        }
      }
      for (const r of rings) { g.globalCompositeOperation = 'lighter'; g.beginPath(); g.arc(r.x, r.y, r.r, 0, TAU); g.strokeStyle = `rgba(${css3(r.c)},${(0.55 * (1 - r.t) * r.pw).toFixed(3)})`; g.lineWidth = 2.5 * (1 - r.t) + 0.5; g.stroke(); }
      // links: colour of the weaker end, so a broken chain shows. Batched by colour + brightness
      g.globalCompositeOperation = 'source-over'; const B = [], lw = api.gs().lineWidth, zf = clamp(Math.sqrt(V.cam.k / V.cam.kFit), 1, 2), AB = [0.12, 0.4, 1];
      for (const l of LK) {
        const a = l.a, b = l.b, s1 = a.sn, s2 = b.sn; if (s1 < 0 || s2 < 0) continue; const x0 = a.px, y0 = a.py, x1 = b.px, y1 = b.py; if ((x0 < -30 && x1 < -30) || (x0 > W + 30 && x1 > W + 30) || (y0 < -30 && y1 < -30) || (y0 > H + 30 && y1 > H + 30)) continue;
        const st = s1 === 1 || s2 === 1 ? 1 : Math.min(s1, s2), al2 = Math.min(alphaOf(a), alphaOf(b)), k = st * 6 + (l.big ? 3 : 0) + (al2 > 0.8 ? 2 : al2 > 0.3 ? 1 : 0), q = B[k] || (B[k] = new Path2D()); q.moveTo(x0, y0);
        if (l.big) q.quadraticCurveTo((x0 + x1) / 2 + (y1 - y0) * 0.12, (y0 + y1) / 2 - (x1 - x0) * 0.12, x1, y1); else q.lineTo(x1, y1);
      }
      for (let k = 0; k < B.length; k++) { if (!B[k]) continue; const st = (k / 6) | 0, big = k % 6 > 2; g.strokeStyle = `rgba(${rgbS[st]},${((big ? (st ? 0.42 : 0.3) : st ? 0.5 : 0.32) * AB[k % 3]).toFixed(3)})`; g.lineWidth = (big ? 0.9 : 0.7) * lw * zf; g.stroke(B[k]); }
      // things graph.js draws itself (live pulses, trail) sit on the swaying dots: lend them the shifted positions
      const k = V.cam.k, sx = (x) => x * k + V.cam.x, sy = (y) => y * k + V.cam.y, lend = (f) => { for (const n of N) { n.x += n.ox / k; n.y += n.oy / k; } try { f(); } finally { for (const n of N) { n.x -= n.ox / k; n.y -= n.oy / k; } } };
      const extra = !TT.on && (V.trail || V.oldTrail || V.fx.length || V.now.ids.length), OUT = 1600;
      if (extra) lend(() => { if (V.oldTrail) api.drawTrailLinks(V.oldTrail.tr, 1 - clamp((now - V.oldTrail.t0) / OUT, 0, 1), now, sx, sy, alphaOf); if (V.trail) api.drawTrailLinks(V.trail, 1, now, sx, sy, alphaOf); });
      const vis = N.filter((n) => n.px > -30 && n.py > -30 && n.px < W + 30 && n.py < H + 30 && n.sn >= 0), sz = S.size / 100;
      g.globalCompositeOperation = 'lighter';
      const spr = P.st.map(sprite); if (S.glow) for (const n of vis) { const s = n.sn, due = n.hubK && DUE.has(n.id) && !TT.on; if (!s && !n.pop && !due) continue; const br = due ? 1.25 + 0.6 * Math.sin(T * 2.1 + n.px * 0.02) : 1, r = n.dr * (n.hubK ? 3.9 : 3.1) * sz * (S.glow / 100) * (s === 3 ? 1.5 : 1) * (1 + n.pop * 2.2) * (n.id === V.sel ? 1.6 : 1) * br; g.globalAlpha = (s === 3 ? 0.8 : 0.5) * alphaOf(n); g.drawImage(n._fade || n.parent?._fade ? sprite(colOf(n)) : spr[s], n.px - r, n.py - r, 2 * r, 2 * r); }
      g.globalCompositeOperation = 'source-over';
      for (const n of vis) {
        const s = n.sn, c = n._fade || n.parent?._fade ? css3(colOf(n)) : rgbS[s], r = n.dr * sz * (1 + n.pop * 0.8) * (n.id === V.sel || n.id === V.hover ? 1.35 : 1); g.globalAlpha = alphaOf(n); g.beginPath(); g.arc(n.px, n.py, r, 0, TAU);
        if (n.hubK && !s) { g.fillStyle = P.bg; g.fill(); g.strokeStyle = `rgb(${c})`; g.lineWidth = 1.1 * Math.min(1.5, zf); g.stroke(); if (V.unl.has(n.id) && !TT.on) { g.beginPath(); g.arc(n.px, n.py, r * 0.42, 0, TAU); g.fillStyle = '#8fd0ff'; g.fill(); } } // unlockable = a light inside the empty dot
        else { g.fillStyle = `rgb(${c})`; g.fill(); if (n.hubK) { g.beginPath(); g.arc(n.px - r * 0.25, n.py - r * 0.28, r * 0.42, 0, TAU); g.fillStyle = 'rgba(255,255,255,.75)'; g.fill(); } }
      }
      g.globalAlpha = 1;
      if (extra) lend(() => { if (V.oldTrail) api.drawTrailRings(V.oldTrail.tr, 1 - clamp((now - V.oldTrail.t0) / OUT, 0, 1), now, sx, sy, alphaOf, api.dotR); if (V.trail) api.drawTrailRings(V.trail, 1, now, sx, sy, alphaOf, api.dotR); g.globalAlpha = 1; api.drawFx(now, sx, sy); api.placeNow(sx, sy, alphaOf, api.dotR, []); });
      // names
      courseNames(false, la, alphaOf);
      if (la < 1 || lbl.size) { if (la >= 1) for (const l of lbl.values()) l.to = 0; else if (fr - place.at > 14 || place.at < 0) choose(alphaOf);
        for (const [id, l] of lbl) { l.a += (l.to * (1 - la) - l.a) * 0.18; if (l.a < 0.02 && !l.to) { lbl.delete(id); continue; } const n = l.n, a = l.a * Math.min(1, alphaOf(n) + 0.1) * (dragging ? 0.5 : 1); if (a < 0.03) continue;
          if (l.kind === 'arc') { const e = arcText(n.title, l.z, 600, l.R, '#eef5f8'); drawArc(e, n.px, n.py, l.R, 0, a); }
          else { g.globalAlpha = a; g.lineJoin = 'round'; g.strokeStyle = P.bg; g.lineWidth = 4; g.fillStyle = l.kind === 'stmt' ? '#cddbe2' : '#eef5f8'; g.font = l.kind === 'stmt' ? `500 ${l.z}px ${BODY}` : `600 ${l.z}px ${FONT}`; let x, y; if (l.kind === 'stmt') { g.textAlign = l.sd > 0 ? 'left' : 'right'; x = n.px + l.sd * l.r; y = n.py - ((l.t.length - 1) * l.z * 1.18) / 2 + l.z * 0.33; } else { g.textAlign = 'center'; x = clamp(n.px, l.ww / 2 + 5, W - l.ww / 2 - 5); y = n.py + l.oy; } for (const [i, t] of (Array.isArray(l.t) ? l.t : [l.t]).entries()) { g.strokeText(t, x, y + i * l.z * 1.18); g.fillText(t, x, y + i * l.z * 1.18); } } } }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      const tag = $('.g-level'); if (la < 0.5) { const c = cen.reduce((b, q) => (Math.hypot(q.x - W / 2, q.y - H / 2) / q.r < Math.hypot(b.x - W / 2, b.y - H / 2) / b.r ? q : b)); const t = NAMES[cen.indexOf(c)]; if (tag.textContent !== t) tag.textContent = t; tag.hidden = false; } else tag.hidden = true;
      V.last = { labels: [], dots: vis.map((n) => [n.px, n.py, 2]), segs: [], level: place.level, levels: new Set(), ks, z: V.cam.k / V.cam.kFit };
    }
    // ---------- the loop: runs while the graph is on screen; slower after 25 s without a touch, stops after 3 min (battery) ----------
    const shown = () => !dead && document.visibilityState === 'visible' && stage.isConnected && !root.hidden && root.getClientRects().length > 0 && document.querySelector('#sheet').hidden && document.querySelector('#settings').hidden;
    let skip = 0;
    let inFrame = false; // wake() from inside a frame (a wave, a new day) must not start a second loop: 33 of them = a slideshow (24.12)
    const again = () => { if (!raf) raf = requestAnimationFrame(frame); };
    function frame(now) { raf = 0; inFrame = true; try { frame2(now); } finally { inFrame = false; } }
    function frame2(now) {
      if (!V.cam || !V.w || !V.L || !shown()) { last = 0; if (!dead && stage.isConnected) setTimeout(wake, 600); return; }
      if (V.w !== W || V.h !== H) { const first = !M; W = V.w; H = V.h; if (first && was && was.W === W && was.H === H) take(was); else grids(); pos(); centres(); current(); if (first && !was) { const f = fly, q = seq, pl = TT.play; fly = seq = null; TT.play = false; for (let i = 0; i < (moving() ? 70 : 0); i++) step(0.03); fly = f; seq = q; TT.play = pl; } }
      const idle = now - active, rest = idle > 180e3 && !TT.play && !seq; if (idle > 25e3 && !TT.play && !seq && (skip = !skip)) { again(); return; }
      const raw = last ? now - last : 16, dt = clamp(raw / 1000, 0.004, 0.033); last = now; step(dt); draw(); if (raw < 200 && idle < 25e3) ms += (raw - ms) * 0.05; if (ms > 27) lod = Math.max(0.35, lod - 0.01); else if (ms < 19) lod = Math.min(1, lod + 0.004); dirty--;
      const go = (moving() && (+S.flow || S.algae) && !rest) || dirty > 0 || fly || rings.length || V.fx.length || V.oldTrail || seq || TT.play || dragging || touch > 0.02 || now - tUp < 700 || N.some((n) => n.pop > 0) || lbl.size && [...lbl.values()].some((l) => Math.abs(l.to - l.a) > 0.03) || V.L.sim?.alpha() > V.L.sim?.alphaMin();
      if (go) again(); else last = 0;
    }
    function wake() { if (dead) return; dirty = 3; if (!inFrame) again(); }
    const poke = () => { active = performance.now(); wake(); };

    // ---------- camera flights, search list ----------
    function flyTo(wx, wy, k, mid = 0.5) { fly = { t: calm.matches ? 0.999 : 0, k0: V.cam.k, k, wx0: (W / 2 - V.cam.x) / V.cam.k, wy0: (H * mid - V.cam.y) / V.cam.k, wx, wy, mid }; poke(); }
    const flyNode = (n) => { const ks = api.levelKs(), ci = V.L.levels.indexOf('concept'); flyTo(n.x, n.y, Math.max(V.cam.k, ks[Math.max(0, ci)] * 1.35), 0.42); };
    const flyAll = () => { const b = api.bounds(false), low = tt.hidden ? 0 : 118, k = Math.min(W / (b.x1 - b.x0), (H - low) / (b.y1 - b.y0)); flyTo((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, k, (H - low) / 2 / H); };
    const flyCourse = (c) => { const xs = c.all.map((n) => n.x), ys = c.all.map((n) => n.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.min((W - 30) / (x1 - x0 + 20), (H - 60) / (y1 - y0 + 20))); };
    const inp = $('.g-search'), list = document.createElement('div'); list.className = 'w-list'; list.hidden = true; $('.g-bar').after(list); inp.placeholder = 'Search'; inp.setAttribute('aria-label', 'Search the graph');
    const nrm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    function suggest() {
      const q = nrm(inp.value.trim()); if (q.length < 2) { list.hidden = true; list.textContent = ''; return; }
      const hit = []; for (const n of HUB) { const t = nrm(n.title); let sc = t.startsWith(q) ? 0 : t.split(/[\s\-/(]+/).some((w) => w.startsWith(q)) ? 1 : t.includes(q) ? 2 : nrm(n.topic).includes(q) ? 4 : 9, st = null; if (sc > 4) { st = n.stmts.find((s) => nrm(s.text).includes(q)); if (st) sc = 5; } if (sc < 9) hit.push([sc, n, st]); }
      hit.sort((a, b) => a[0] - b[0] || a[1].title.length - b[1].title.length); list.hidden = false;
      list.innerHTML = hit.length ? hit.slice(0, 6).map(([, n, st], i) => `<button data-i="${i}"><i style="background:rgb(${css3(P.st[ST[n.status] || 0])})"></i><span><b>${esc(n.title)}</b><small>${esc(st ? api.plain(st.text).slice(0, 90) : shortName(n.course) + ' · ' + n.topic.replace(/\s*\(.*$/, ''))}</small></span></button>`).join('') + (hit.length > 6 ? `<p>${hit.length - 6} more light up in the graph</p>` : '') : '<p>Nothing found</p>';
      list.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { const n = hit[+b.dataset.i][1]; inp.value = ''; V.q = ''; suggest(); inp.blur(); V.sel = n.id; flyNode(n); card(n); setTimeout(() => ring(n.px, n.py, P.st[ST[n.status] || 0], 1), 650); }));
    }
    inp.addEventListener('input', () => { suggest(); place.at = -99; poke(); }); inp.addEventListener('focus', suggest); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') list.querySelector('button')?.click(); if (e.key === 'Escape') { inp.value = ''; V.q = ''; suggest(); inp.blur(); poke(); } });

    // ---------- the card of a tapped dot ----------
    const cd = document.createElement('div'); cd.className = 'w-card'; cd.hidden = true; stage.append(cd);
    function card(n, st) {
      if (!n) { cd.hidden = true; return; } closePanel(); const s = ST[(st || n).status] || 0, repo = LS.get('conn', {}).repo || '', ask = `drill: review "${n.title}" (${n.course})`;
      cd.innerHTML = `<button class="x" aria-label="Close">✕</button><b>${esc(n.title)}</b><p><i style="background:rgb(${css3(P.st[s])})"></i>${WORD[s]}, ${esc(shortName(n.course))}${DUE.has(n.id) ? ', due for review' : ''}</p>${st ? `<p class="w-st">${esc(api.plain(st.text))}</p>` : ''}<div><button data-c="open">Open</button><a target="_blank" rel="noopener" href="https://claude.ai/code?repositories=${encodeURIComponent(repo)}&prompt=${encodeURIComponent(ask)}">Review it</a></div>`;
      cd.hidden = false; cd.querySelector('.x').addEventListener('click', () => { V.sel = null; card(null); poke(); }); cd.querySelector('[data-c]').addEventListener('click', () => (st ? api.claimSheet(V, n, st) : api.nodeSheet(V, n)));
    }
    // ---------- chips on the water: today, due ----------
    const chips = document.createElement('div'); chips.className = 'w-chips'; stage.append(chips); let dueI = 0;
    function drawChips() { const t = todays(); chips.innerHTML = (t.length ? `<button data-w="today">Today ${t.length}</button>` : '') + (DUE.size ? `<button data-w="due">Due ${DUE.size}</button>` : ''); chips.querySelector('[data-w=today]')?.addEventListener('click', () => { flyAll(); setTimeout(() => playToday(todays()), 700); }); chips.querySelector('[data-w=due]')?.addEventListener('click', () => { const l = HUB.filter((n) => DUE.has(n.id)); if (!l.length) return; const n = l[dueI++ % l.length]; V.sel = n.id; flyNode(n); card(n); }); }
    // ---------- time travel bar ----------
    const tt = document.createElement('div'); tt.className = 'w-tt'; tt.hidden = true; tt.innerHTML = '<div><b></b><span></span><button class="x" aria-label="Back to today">✕</button></div><div><button class="w-play" aria-label="Play"></button><input type="range" min="0" step="1" aria-label="Day"></div>'; stage.append(tt);
    const ico = (n) => window.nextIco?.(n) || '';
    function ttUi() { if (!TT.days) return; tt.querySelector('b').textContent = short(TT.days[TT.i]); let n = 0, sol = 0; for (const c of HUB) { const s = stOf(c); if (s > 0) n++; if (s >= 2) sol++; } tt.querySelector('span').textContent = `${n} concepts, ${sol} learned`; const r = tt.querySelector('input'); r.max = TT.days.length - 1; r.value = TT.i; tt.querySelector('.w-play').innerHTML = TT.play ? ico('pause') : ico('play'); }
    async function travel() { card(null); closePanel(); if (TT.on) return leave(); if (!(await loadHistory())) { toast('No history yet, it comes with the next daily update'); return; } V.sel = null; for (const n of HUB) n.ttS = undefined; TT.i = 0; lookBack(); TT.on = true; for (const n of HUB) n.ttS = stOf(n); TT.play = !calm.matches; if (calm.matches) { TT.i = TT.days.length - 1; lookBack(); } tt.hidden = false; chips.hidden = true; flyAll(); ttUi(); }
    function leave() { TT.on = TT.play = false; tt.hidden = true; chips.hidden = false; flyAll(); }
    tt.querySelector('.x').addEventListener('click', leave); tt.querySelector('.w-play').addEventListener('click', () => { if (!TT.play && TT.i >= TT.days.length - 1) goDay(0); TT.play = !TT.play; ttUi(); poke(); }); tt.querySelector('input').addEventListener('input', (e) => { TT.play = false; goDay(+e.target.value); poke(); });

    // ---------- settings panel: sits on the lower half, so every change shows right away ----------
    const pn = document.createElement('div'); pn.className = 'w-panel'; pn.hidden = true; stage.append(pn); let tab = 'water', pnTop = 0;
    const closePanel = () => { pn.hidden = true; };
    const COL = [['Open', 0], ['Gap', 1], ['Learned', 2], ['Solid', 3], ['Algae', 'algae'], ['Water, top', 'r0'], ['Water, middle', 'r1'], ['Water, bottom', 'r3'], ['Background', 'bg']];
    const getC = (k) => (k === 'bg' ? P.bg : k === 'algae' ? hex(P.algae) : typeof k === 'number' ? hex(P.st[k]) : hex(P.ramp[+k[1]]));
    function paint() { const c = V.colors, r = (i) => `rgb(${css3(P.st[i])})`; Object.assign(c, { bad: r(1), warn: r(2), good: r(3), muted: r(0), bg: P.bg, fg: '#eef5f8' }); for (const [k, i] of [['--w0', 0], ['--w1', 1], ['--w2', 2], ['--w3', 3]]) root.style.setProperty(k, r(i)); stage.style.background = P.bg; }
    function use(k) { P = PAL[k]; S.pal = k; save(); arcs.clear(); for (const p of L) born(p, 1); paint(); if (!pn.hidden) panel(); poke(); }
    const hsl = (h, s, l) => [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); });
    function panel(to) {
      const gs = api.gs(), seg = (key, opts) => `<div class="w-seg" data-seg="${key}">${opts.map(([v, l]) => `<button data-v="${v}" aria-pressed="${String(key === 'look' ? gs.look : S[key]) === String(v)}">${l}</button>`).join('')}</div>`, rng = (key, l, a, b, v = S[key], st = 1) => `<label class="w-rng"><span>${l}</span><input type="range" data-r="${key}" min="${a}" max="${b}" step="${st}" value="${v}"></label>`, chk = (key, l) => `<label class="w-chk"><input type="checkbox" data-k="${key}" ${S[key] ? 'checked' : ''}><span>${l}</span></label>`;
      const top = to ?? pn.querySelector('.w-body')?.scrollTop ?? 0, body = tab === 'water' ? `<h3>Flow</h3>${seg('flow', [[0, 'Off'], [0.6, 'Calm'], [1, 'Full'], [2, 'On touch']])}${rng('algae', 'Algae glow', 0, 150)}${rng('swirl', 'Swirl', 0, 100)}${rng('light', 'Flow light', 20, 180)}`
        : tab === 'colour' ? `<div class="w-pal">${Object.entries(PAL).map(([k, p]) => `<button data-p="${k}" aria-pressed="${P === p}"><i style="background:${p.bg}">${[1, 2, 3].map((q) => `<u style="background:rgb(${css3(p.st[q])})"></u>`).join('')}</i>${p.n}</button>`).join('')}</div><button class="w-dice">Surprise me</button><div class="w-cols">${COL.map(([l, k]) => `<label><input type="color" data-c="${k}" value="${getC(k)}">${l}</label>`).join('')}</div>`
        : `<h3>Course names</h3>${seg('names', [['arc', 'Curved'], ['top', 'Above'], ['deep', 'Deep'], ['off', 'Off']])}<h3>Layout</h3>${seg('look', [['web', 'Web'], ['float', 'Float'], ['rings', 'Rings'], ['tree', 'Tree']])}${rng('size', 'Dot size', 70, 170)}${rng('glow', 'Dot glow', 0, 200)}${rng('labelSize', 'Text size', 0.9, 1.6, gs.labelSize, 0.05)}${rng('timing', 'Names appear', 0.5, 2, gs.timing, 0.05)}${chk('due', 'Due dots breathe')}${chk('session', 'Play today’s dots when I open the graph')}<h3>Courses</h3><div class="w-crs">${G.courses.map((c, i) => `<button data-crs="${i}" aria-pressed="${!V.dim.has(c)}">${esc(NAMES[i])}</button>`).join('')}</div><button class="w-reset">Everything back to normal</button>`;
      pn.innerHTML = `<div class="w-tabs">${[['water', 'Water'], ['colour', 'Colours'], ['view', 'View']].map(([k, l]) => `<button data-t="${k}" aria-pressed="${k === tab}">${l}</button>`).join('')}<button class="x" aria-label="Close settings">✕</button></div><div class="w-body">${body}</div>`; { const w = pn.querySelector('.w-body'); w.addEventListener('scroll', () => { if (w.isConnected) pnTop = w.scrollTop; }); w.scrollTop = pnTop = top; }
      const all = (q, f) => pn.querySelectorAll(q).forEach(f);
      pn.querySelector('.x').addEventListener('click', closePanel); all('[data-t]', (b) => b.addEventListener('click', () => { tab = b.dataset.t; panel(0); }));
      all('[data-seg] button', (b) => b.addEventListener('click', () => { const k = b.parentElement.dataset.seg, v = b.dataset.v; if (k === 'look') { api.setLook(v); lbl.clear(); } else { S[k] = k === 'flow' ? +v : v; save(); } panel(); poke(); }));
      all('[data-r]', (e) => e.addEventListener('input', () => { const k = e.dataset.r; if (k in DEF) { S[k] = +e.value; save(); } else api.saveGs({ [k]: +e.value }); place.at = -99; poke(); }));
      all('[data-k]', (e) => e.addEventListener('change', () => { S[e.dataset.k] = e.checked; save(); calcDue(); drawChips(); poke(); }));
      all('[data-p]', (b) => b.addEventListener('click', () => use(b.dataset.p)));
      all('[data-c]', (e) => e.addEventListener('input', () => { if (P !== PAL.mine) { PAL.mine = { ...JSON.parse(JSON.stringify(P)), n: 'Mine' }; P = PAL.mine; S.pal = 'mine'; save(); } const k = e.dataset.c, v = e.value; if (k === 'bg') P.bg = v; else if (k === 'algae') P.algae = rgb(v); else if (k[0] === 'r') { P.ramp[+k[1]] = rgb(v); P.ramp[2] = P.ramp[1].map((q, i) => (q + P.ramp[3][i]) / 2); } else P.st[+k] = rgb(v); LS.set('waterMine', P); arcs.clear(); paint(); poke(); }));
      pn.querySelector('.w-dice')?.addEventListener('click', () => { const h = Math.random() * 360, R = Math.random; PAL.mine = { n: 'Mine', bg: hex(hsl(h + R() * 60, 0.45, 0.06)), st: [hsl(h, 0.18, 0.38), hsl(h + 150 + R() * 50, 0.95, 0.66), hsl(h, 0.9, 0.7), hsl(h + 50 + R() * 40, 0.9, 0.86)], ramp: [0, 35, 70, 105].map((d) => hsl(h - 50 + d, 0.75, 0.55)), algae: hsl(h + 30 + R() * 60, 0.95, 0.6) }; LS.set('waterMine', PAL.mine); use('mine'); });
      all('[data-crs]', (b) => b.addEventListener('click', () => { const c = G.courses[+b.dataset.crs]; V.dim.has(c) ? V.dim.delete(c) : V.dim.add(c); LS.set('graphDim', [...V.dim]); panel(); poke(); }));
      pn.querySelector('.w-reset')?.addEventListener('click', () => { Object.assign(S, DEF); save(); V.dim.clear(); LS.set('graphDim', []); LS.set('graphSettings2', { look: 'web' }); api.setLook('web'); use('aurora'); calcDue(); drawChips(); });
    }
    // buttons in the bar
    const bar = $('.g-bar'), b1 = document.createElement('button'); b1.className = 'icon-btn'; b1.setAttribute('aria-label', 'Time travel'); b1.innerHTML = ico('history'); b1.addEventListener('click', travel); bar.insertBefore(b1, $('[data-g=full]'));
    for (const [k, i] of [['fit', 'locate'], ['set', 'sliders']]) { const b = $(`[data-g=${k}]`); if (ico(i)) b.innerHTML = ico(i); }
    $('.g-legend').innerHTML = ['open', 'gap', 'learned', 'solid'].map((t, i) => `<span><i style="background:var(--w${i})"></i>${t}</span>`).join('');
    root.classList.add('water');

    // ---------- hands (called by graph.js) ----------
    let lastTap = 0, later = 0;
    const api2 = {
      on: () => S.on, wake: () => wake(), paint, poke,
      fit: () => { V.sel = null; card(null); if (V.q) return false; flyAll(); return true; },
      settings: () => { card(null); if (pn.hidden) { pn.hidden = false; panel(); } else closePanel(); return true; },
      down(x, y) { clearTimeout(later); fly = null; poke(); stirAt = [x, y, performance.now()]; },
      stirs: () => moving() && V.cam.k < V.cam.kFit * 1.25, // whole graph in view: a finger on open water stirs it; zoomed in: it moves the map
      stir(x, y, soft = 1) { const t = performance.now(), dt = Math.max(8, t - stirAt[2]) / 1000, dx = x - stirAt[0], dy = y - stirAt[1], l = Math.min(1, 420 / (Math.hypot(dx, dy) / dt || 1)); down = soft === 1; push(x, y, (dx / dt) * 0.5 * l * soft, (dy / dt) * 0.5 * l * soft, 24); stirAt = [x, y, t]; poke(); },
      drag(d) { dragging = d; if (d) { down = true; card(null); } poke(); },
      up() { if (down) tUp = performance.now(); down = false; dragging = null; poke(); },
      tap(x, y, hit) {
        const t = performance.now(); if (TT.on) { V.sel = null; return true; } // in the past there is nothing to open
        if (hit) { const n = conceptOf(hit); card(n, hit.kind === 's' ? hit : null); ring(hit.px, hit.py, P.st[Math.max(0, stOf(hit))], 0.8); if (V.cam.k < api.levelKs()[1] * 0.7) flyNode(n); place.at = -99; return true; }
        card(null); if (t - lastTap < 320) { const k = V.cam.k * 2.2; flyTo((x - V.cam.x) / V.cam.k, (y - V.cam.y) / V.cam.k, k); lastTap = 0; return true; } lastTap = t;
        const c = api2.stirs() && cen.map((q) => [Math.hypot(q.x - x, q.y - y) / (q.r + 16), q]).sort((a, b) => a[0] - b[0])[0]; ring(x, y, P.algae, 0.6);
        if (c && c[0] < 1) later = setTimeout(() => flyCourse(c[1]), 330); return true;
      },
      changed(list) { for (const { n, to } of list) { n.pop = 1; if (n.stmts) for (const s of n.stmts) s.pop = 0.8; const c = P.st[ST[to] || 0]; ring(n.px, n.py, c, 1.4); setTimeout(() => ring(n.px, n.py, c, 1), 180); } calcDue(); drawChips(); poke(); },
      focus: (n) => { V.sel = n.id; flyNode(n); card(n); },
      // tests
      test: { step, draw, N, cen, TT, rings, get lod() { return lod; }, get ms() { return ms; }, get DUE() { return DUE; }, travel, goDay, playToday, lbl, get K() { return K; } },
    };
    calcDue(); drawChips(); paint();
    { const t = todays(), newest = t.length ? api.lastTouch(t[t.length - 1]) : 0; if (S.session && !was && newest > LS.get('graphSeen', 0)) { setTimeout(() => playToday(t), 1600); } if (newest) LS.set('graphSeen', newest); }
    const vis2 = () => { if (document.visibilityState === 'visible') poke(); }; document.addEventListener('visibilitychange', vis2);
    { const un = V.updateNow; V.updateNow = () => { un(); if (!TT.on) drawChips(); }; }
    api2.leave = () => { dead = true; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis2); return { W, H, card: cd.hidden ? null : V.sel, panel: pn.hidden ? null : tab, scroll: pnTop, tt: TT.on && { i: TT.i, play: TT.play, map: TT.map, days: TT.days }, water: M && { nx, ny, M, U, Vv, U2, V2, pr, dv, BU, BV, DN, DR, DG, DB, ax, ay, AR, AG, AB, A2, acv, actx, aimg, L, K, T } }; };
    if (was) { if (!was.water) was.W = -1; if (was.card && G.cById.has(was.card)) card(G.cById.get(was.card)); if (was.panel) { tab = was.panel; pn.hidden = false; panel(was.scroll); } if (was.tt) { Object.assign(TT, was.tt, { on: true }); for (const n of HUB) { if (!TT.map.has(n.id)) TT.map.set(n.id, [[DATA.today, n.status]]); n.ttS = n.tv = past(n); } tt.hidden = false; chips.hidden = true; ttUi(); } }
    live = api2; return api2;
  };
})();
