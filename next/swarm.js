// Study time as lights (v3.4, prototype he loved 24.12.2026: "I love that clock"): one light = one tracked study minute (DATA.lights, app.js).
// Stats → Study has a tile with the clock, tap = full screen. The same lights play the big moment: new ECTS, new streak record, every 100 hours. Rare on purpose.
// The flight runs on the graphics chip; pos() is the same path in JS, for interrupting a flight and for browsers without WebGL. Try a moment: ?win=ects|streak|hours
(function () {
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const PHI = .6180339887, HUES = ['#8ecbff', '#5fe0b0', '#ffc93d', '#ff8a5c', '#ff9cc4', '#cfb0ff', '#f2f0a0', '#7ad3e0', '#d9a37a', '#b5e36b'], GREY = '#a3bac0';
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

const hrs = (n) => n >= 600 ? `${Math.round(n / 60)} h` : n >= 60 ? `${Math.floor(n / 60)} h ${n % 60 ? n % 60 + ' min' : ''}`.trim() : `${n} min`;
const dateOf = (d) => new Date(d * 864e5), fmt = (d, o = { day: 'numeric', month: 'long' }) => dateOf(d).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const h2 = (h) => String(h % 24).padStart(2, '0') + ':00', most = (g) => [...g].reduce((a, b) => b[1].length > a[1].length ? b : a);

// ---- data: DATA.lights = { courses: [name], runs: [[first minute, how many in a row, course]] }, minutes in wall-clock time since 1970 ----
let model = null, modelFor = null;
function lights() {
  const src = DATA?.lights; if (!src?.runs?.length) return null; if (modelFor === src) return model;
  const T = [], C = []; for (const [m, n, c] of src.runs) for (let i = 0; i < n; i++) { T.push(m + i); C.push(c); }
  const order = T.map((_, i) => i).sort((a, b) => T[a] - T[b]), mins = order.map((i) => T[i]), course = order.map((i) => C[i]), N = mins.length, start = (CFG.dayStartHour ?? 4) * 60;
  const dayOf = mins.map((m) => Math.floor((m - start) / 1440)), pick = (key) => { const g = new Map(); for (let i = 0; i < N; i++) { const k = key(i); g.has(k) ? g.get(k).push(i) : g.set(k, [i]); } return g; };
  modelFor = src; return model = { N, mins, course, dayOf, pick, names: src.courses.map((c) => CFG.graphNames?.[c] || c.replace(/\s*\(.*\)$/, '')),
    monthKey: (i) => { const d = dateOf(dayOf[i]); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }, weekKey: (i) => Math.floor((dayOf[i] + 3) / 7), hourKey: (i) => Math.floor(mins[i] / 60) % 24 };
}

// ---- shapes ----
const rand = (s) => { let x = Math.sin(s * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
function peak(seed) { // outline seen from the middle of the foot, so a small mountain sits inside a bigger one
  const ax = (rand(seed) - .5) * .3, w = .6, P = [], K = 240;
  const ridge = (x) => { let y = 0, a = 1, f = 5; for (let o = 0; o < 4; o++) { const q = x * f + seed * 7.3 + o * 3.1, i = Math.floor(q), t = q - i; y += a * ((rand(i + seed * 31 + o * 57) * (1 - t) + rand(i + 1 + seed * 31 + o * 57) * t) - .5); a *= .5; f *= 2.1; } return y; };
  let area = 0; const cum = [0];
  for (let i = 0; i <= K; i++) {
    const th = Math.PI * i / K, c = Math.cos(th), s = Math.sin(th), side = c * 1 - s * ax > 0 ? w : -w;
    const r = side / (c + s * (side - ax)); // ray meets the straight slope from (side,0) to (ax,1)
    P.push(r * (1 + .3 * ridge(i / K) * Math.min(1, s * 3)));
    if (i) { area += .5 * P[i] * P[i - 1] * Math.sin(Math.PI / K); cum.push(area); }
  }
  let l = 0, rr = 0, h = 0; P.forEach((r, i) => { const th = Math.PI * i / K, x = r * Math.cos(th); l = Math.max(l, -x); rr = Math.max(rr, x); h = Math.max(h, r * Math.sin(th)); });
  const at = (u) => { const want = u * area; let a = 0, b = K; while (b - a > 1) { const m = (a + b) >> 1; cum[m] <= want ? a = m : b = m; } const t = (want - cum[a]) / (cum[b] - cum[a] || 1), th = Math.PI * (a + t) / K, r = P[a] + (P[b] - P[a]) * t; return [r * Math.cos(th), r * Math.sin(th)]; };
  return { at, area, l, r: rr, h };
}
function shapes(M) {
const { N, mins, course, dayOf, pick, names, monthKey, weekKey } = M;
const pour = (L, ids, pk, k, x0, y0, g) => ids.forEach((id, j) => { const [x, y] = pk.at((j * PHI) % 1), s = k * Math.sqrt((j + .5) / ids.length); L.x[id] = x0 + x * s; L.y[id] = y0 - y * s; L.g[id] = g; });
const blank = () => ({ x: new Float32Array(N), y: new Float32Array(N), g: new Float32Array(N), labels: [], size: 2 });

function peaks(groups, W, H) { // mountains in rows, area = minutes
  const L = blank(), foot = 48, gap = 12; let best = null;
  for (const g of groups) g.pk = peak(g.seed);
  for (let rows = 1; rows <= Math.min(4, groups.length); rows++) {
    const per = Math.ceil(groups.length / rows), R = []; for (let i = 0; i < groups.length; i += per) R.push(groups.slice(i, i + per));
    const unit = (g) => Math.sqrt(g.ids.length / g.pk.area), wide = Math.max(...R.map((r) => r.reduce((s, g) => s + unit(g) * (g.pk.l + g.pk.r), 0) / Math.max(40, W - gap * (r.length - 1))));
    const tall = R.reduce((s, r) => s + Math.max(...r.map((g) => unit(g) * g.pk.h)), 0) / Math.max(40, H - foot * R.length - 6);
    const k = Math.min(1 / wide, 1 / tall); if (!best || k > best.k) best = { k, R, unit };
  }
  const { k, R, unit } = best, used = R.reduce((s, r) => s + Math.max(...r.map((g) => k * unit(g) * g.pk.h)) + foot, 0); let y = Math.max(0, (H - used) / 2);
  for (const r of R) {
    y += Math.max(...r.map((g) => k * unit(g) * g.pk.h));
    const w = r.map((g) => k * unit(g) * (g.pk.l + g.pk.r)), space = (W - w.reduce((a, b) => a + b, 0)) / r.length; let x = space / 2;
    r.forEach((g, i) => { const s = k * unit(g); pour(L, g.ids, g.pk, s, x + s * g.pk.l, y, g.key); L.labels.push({ x: x + w[i] / 2, y: y + 2, big: hrs(g.ids.length), text: g.name, g: g.key, w: Math.max(70, W / r.length - 4) }); x += w[i] + space; });
    y += foot;
  }
  L.size = k * .95; return L;
}
const VIEWS = {
  all(W, H) {
    const L = blank(), pk = peak(3), k = Math.min(W / (pk.l + pk.r), (H - 8) / pk.h); // course bands stay in time order: middle = first minutes
    pour(L, mins.map((_, i) => i), pk, k, W / 2 + k * (pk.l - pk.r) / 2, H - Math.max(4, (H - k * pk.h) / 2), 0);
    course.forEach((c, i) => L.g[i] = c); L.size = k * Math.sqrt(pk.area / N) * .95; return L;
  },
  course: (W, H) => peaks([...pick((i) => course[i])].sort((a, b) => a[0] - b[0]).map(([key, ids]) => ({ key, ids, name: names[key] || 'Not tagged', seed: key + 1 })), W, H),
  month: (W, H) => peaks([...pick(monthKey)].map(([key, ids]) => ({ key, ids, name: fmt(dayOf[ids[0]], { month: 'long' }), seed: key % 12 + 9 })), W, H),
  week(W, H) {
    const L = blank(), G = pick(weekKey), keys = [...G.keys()], a = Math.min(...keys), n = Math.max(...keys) - a + 1, cw = W / n, inn = cw * .8, most = Math.max(...[...G.values()].map((v) => v.length)), room = H - 48;
    let d = Math.sqrt(inn * room / most); while (Math.ceil(most / Math.floor(inn / d)) * d > room) d *= .99;
    const per = Math.floor(inn / d), step = inn / per;
    for (const [k, ids] of G) { const x = (k - a) * cw + (cw - inn) / 2; ids.forEach((id, j) => { L.x[id] = x + (j % per + .5) * step; L.y[id] = H - 24 - (Math.floor(j / per) + .5) * d; L.g[id] = k; }); }
    let prev = ''; for (let i = 0; i < n; i++) { const c = (i + .5) * cw, v = G.get(a + i), mo = fmt((a + i) * 7, { month: 'short' }); if (cw >= 22) L.labels.push({ x: c, y: H - 24 - (v ? Math.ceil(v.length / per) * d : 0) - 20, note: v ? (v.length / 60).toFixed(v.length < 570 ? 1 : 0) : '0' }); if (mo !== prev) L.labels.push({ x: c, y: H - 20, text: prev = mo, note: '' }); }
    L.size = d * .9; return L;
  },
  clock(W, H) {
    const L = blank(), R = Math.min(W, H) / 2 - 6, r0 = R * .42, G = pick((i) => Math.floor(mins[i] / 15) % 96), most = Math.max(...[...G.values()].map((v) => v.length)), c = (R * R - r0 * r0) / most;
    for (const [b, ids] of G) ids.forEach((id, j) => { const r = Math.sqrt(r0 * r0 + (j + .5) * c), t = (b + .06 + .88 * ((j * PHI) % 1)) / 96 * 2 * Math.PI; L.x[id] = W / 2 + r * Math.sin(t); L.y[id] = H / 2 - r * Math.cos(t); L.g[id] = Math.floor(b / 4); });
    [0, 6, 12, 18].forEach((h) => { const t = h / 24 * 2 * Math.PI, r = r0 - 20; L.labels.push({ x: W / 2 + r * Math.sin(t), y: H / 2 - r * Math.cos(t) - 9, text: String(h).padStart(2, '0') + ':00', note: '' }); });
    L.size = Math.sqrt(c * Math.PI / 96) * .9; return L;
  },
};
function word(text, W, H) { // lights spell the number of the big moment
  const c = document.createElement('canvas'), w = c.width = Math.max(60, Math.round(W)), h = c.height = Math.max(60, Math.round(H)), g = c.getContext('2d', { willReadFrequently: true }), f = (s) => g.font = `700 ${s}px "Barlow Condensed","Arial Narrow",sans-serif`;
  f(100); const s = Math.min(100 * w * .86 / g.measureText(text).width, h * .62); f(s); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h * .42);
  const p = g.getImageData(0, 0, w, h).data, on = []; for (let i = 0; i < w * h; i++) if (p[i * 4 + 3] > 128) on.push(i);
  const x = new Float32Array(N), y = new Float32Array(N); for (let i = 0; i < N; i++) { const q = on[Math.floor((i * PHI) % 1 * on.length)]; x[i] = q % w + rand(i); y[i] = Math.floor(q / w) + rand(i + .5); }
  return { x, y, size: Math.max(1.8, Math.sqrt(on.length / N) * 1.25) };
}

return { VIEWS, word };
}

// ---- the flight: one start, one target, one clock ----
let live1 = null; // the one that is open
function engine(root, M, opts) {
const { N, mins, course, dayOf, pick, names, monthKey, weekKey, hourKey } = M, { VIEWS, word } = shapes(M), $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)], stage = $('.sw-stage'), cv = $('canvas'), hue = (c) => names[c] ? HUES[c % HUES.length] : GREY;
const ends = new AbortController(), on = (t, k, f) => t.addEventListener(k, f, { signal: ends.signal });
const seed = Float32Array.from({ length: N }, (_, i) => rand(i + 3.3)), ang = Float32Array.from({ length: N }, (_, i) => rand(i + 9.1) * 6.2832);
let from = { x: new Float32Array(N), y: new Float32Array(N) }, to = null, fly = { t0: 0, dur: 1, span: 0, seq: 0, burst: 0, s0: 2, s1: 2 };
const ease = (t) => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, clamp = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
const prog = (i, now) => clamp((now - fly.t0 - (fly.seq ? i / N : seed[i]) * fly.span) / fly.dur);
function pos(i, now, out) {
  const e = ease(prog(i, now)), fx = from.x[i], fy = from.y[i], dx = to.x[i] - fx, dy = to.y[i] - fy, b = Math.sin(Math.PI * e), k = b * (.35 * Math.sin(fx * .012 + fy * .017) + .2 * (seed[i] - .5)), r = b * fly.burst * (.3 + seed[i]);
  out[0] = fx + dx * e - dy * k + Math.cos(ang[i]) * r; out[1] = fy + dy * e + dx * k + Math.sin(ang[i]) * r; return out;
}
const VS = `attribute vec2 a,b;attribute vec4 c;attribute vec3 col;uniform vec2 res,off;uniform float now,dur,span,seq,burst,s0,s1,dpr,live,sel,flood;uniform vec4 P[6];varying vec4 v;
float ez(float t){return t<.5?4.*t*t*t:1.-pow(-2.*t+2.,3.)/2.;}
void main(){float t=clamp((now-mix(c.x,c.z,seq)*span)/dur,0.,1.),e=ez(t),w=sin(3.14159265*e);vec2 d=b-a;
float k=w*(.35*sin(a.x*.012+a.y*.017)+.2*(c.x-.5));vec2 p=a+d*e+vec2(-d.y,d.x)*k+vec2(cos(c.y),sin(c.y))*w*burst*(.3+c.x);
p+=live*1.1*vec2(sin(now*.9+p.y*.03+c.y),cos(now*.8+p.x*.03+c.y));
for(int i=0;i<6;i++){vec2 q=p-P[i].xy;float m=max(length(q),1.);float f=P[i].z*exp(-m*m/1800.);p+=q/m*f*26.+vec2(-q.y,q.x)/m*f*P[i].w;}
vec2 s=(p+off)/res*2.-1.;gl_Position=vec4(s.x,-s.y,0.,1.);
gl_PointSize=max(1.,mix(s0,s1,e)*(.8+.4*c.x)*dpr);
float al=mix(.8,1.,.5+.5*sin(now*1.7*live+c.y))*(seq>.5?mix(.16,1.,e):1.);if(sel>=0.&&abs(c.w-sel)>.5)al*=.16;
vec3 h=mix(col*(.78+.3*c.x),vec3(.043,.102,.125),flood);v=vec4(min(h,1.),mix(al,1.,flood));}`;
const FS = `precision mediump float;varying vec4 v;void main(){float r=length(gl_PointCoord-.5);float a=v.a*(1.-smoothstep(.36,.5,r));gl_FragColor=vec4(v.rgb*a,a);}`;
let gl = null, U = {}, B = {}, g2 = null; const PAINT = new Float32Array(N * 3); course.forEach((c, i) => PAINT.set(rgb(hue(c)), i * 3));
let view = opts.view || 'clock', L = null, sel = -1, flood = 0, floodTo = 0, dpr = 1, off = [0, 0], W = 0, H = 0; const trail = Array.from({ length: 6 }, () => [0, 0, 0, 0]);
function initGL() {
  gl = /[?&]flat/.test(location.search) ? null : cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) { g2 = cv.getContext('2d'); return; }
  const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const o = gl.createShader(k); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
  gl.linkProgram(p); gl.useProgram(p); U = {}; for (const u of ['res', 'off', 'now', 'dur', 'span', 'seq', 'burst', 's0', 's1', 'dpr', 'live', 'sel', 'flood', 'P']) U[u] = gl.getUniformLocation(p, u);
  B = {}; for (const [n, k] of [['a', 2], ['b', 2], ['c', 4], ['col', 3]]) { const l = gl.getAttribLocation(p, n), b = B[n] = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 0, 0); }
  put('col', PAINT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}
const put = (n, d) => { gl.bindBuffer(gl.ARRAY_BUFFER, B[n]); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); };
const pair = (o) => { const f = new Float32Array(N * 2); for (let i = 0; i < N; i++) { f[i * 2] = o.x[i]; f[i * 2 + 1] = o.y[i]; } return f; };
function send() { if (!gl) return; const c = new Float32Array(N * 4); for (let i = 0; i < N; i++) c.set([seed[i], ang[i], i / N, L.g[i]], i * 4); put('a', pair(from)); put('b', pair(to)); put('c', c); }
const clock = () => performance.now() / 1000;
function go(target, o = {}) {
  const now = clock(), q = [0, 0];
  if (to && !o.from) { const x = new Float32Array(N), y = new Float32Array(N); for (let i = 0; i < N; i++) { pos(i, now, q); x[i] = q[0]; y[i] = q[1]; } from = { x, y }; } else from = o.from || target;
  const s0 = to ? fly.s1 : target.size; to = target; const still = calm.matches || o.now;
  fly = { t0: now, dur: still ? .001 : o.dur || .95, span: still ? 0 : o.span ?? .45, seq: o.seq && !still ? 1 : 0, burst: still ? 0 : o.burst || 0, s0, s1: target.size };
  send(); wake();
}

// ---- drawing: runs while something moves, then 20 s of shimmer, then sleeps ----
let raf = 0, last = 0, awake = 0;
const flying = (now) => now < fly.t0 + fly.dur + fly.span + .05;
function wake() { if (dead) return; awake = clock() + (calm.matches ? 0 : 20); if (!raf) { last = clock(); raf = requestAnimationFrame(frame); } }
let dead = false;
function frame() {
  raf = 0; if (dead) return; const now = clock(), dt = Math.min(.05, now - last); last = now;
  flood += (floodTo - flood) * (calm.matches ? 1 : Math.min(1, dt * 9)); if (Math.abs(floodTo - flood) < .004) flood = floodTo;
  let push = 0; for (const p of trail) { p[2] *= Math.exp(-dt * 2.6); if (p[2] < .01) p[2] = 0; push += p[2]; }
  const live = calm.matches ? 0 : clamp((awake - now) / 3); // the shimmer fades out, no hard stop
  draw(now, live); if (growing) count(now);
  if (!document.hidden && (flying(now) || push || flood !== floodTo || live > 0 || growing)) raf = requestAnimationFrame(frame);
}
function draw(now, live) {
  if (gl) {
    if (gl.isContextLost()) return; gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.res, innerWidth, innerHeight); gl.uniform2f(U.off, off[0], off[1]);
    for (const [k, v] of [['now', now - fly.t0], ['dur', fly.dur], ['span', fly.span], ['seq', fly.seq], ['burst', fly.burst], ['s0', fly.s0], ['s1', fly.s1], ['dpr', dpr], ['live', live], ['sel', floodTo ? -1 : sel], ['flood', flood]]) gl.uniform1f(U[k], v);
    gl.uniform4fv(U.P, trail.flat()); gl.drawArrays(gl.POINTS, 0, N); return;
  }
  g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, innerWidth, innerHeight); g2.translate(off[0], off[1]); const q = [0, 0], s = fly.s1;
  for (let c = 0; c < names.length; c++) { g2.fillStyle = flood > .5 ? '#0b1a20' : hue(c); for (let i = 0; i < N; i++) if (course[i] === c) { pos(i, now, q); g2.globalAlpha = sel >= 0 && !floodTo && L.g[i] !== sel ? .16 : fly.seq ? .16 + .84 * prog(i, now) : 1; g2.fillRect(q[0] - s / 2, q[1] - s / 2, s, s); } }
}
function measure() {
  const r = stage.getBoundingClientRect(); W = r.width; H = r.height; off = [r.left, r.top]; dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
  const f = $('.sw-flood'); f.style.left = innerWidth / 2 - 10 + 'px'; f.style.top = innerHeight * .45 - 10 + 'px'; f.style.setProperty('--k', Math.ceil(Math.hypot(innerWidth, innerHeight) / 14));
}

// ---- words ----
const first = dayOf[0];
const TELL = {
  all: () => `One light for every minute you studied since ${fmt(first)}. The middle is ${fmt(first, { month: 'long' })}, the edge is now.`,
  course: () => `Bigger mountain, more minutes. Tap one.`,
  month: () => `${fmt(dayOf[most(pick(monthKey))[1][0]], { month: 'long' })} was your biggest month. Tracking began on ${fmt(first)}.`,
  week: () => { const [k, v] = most(pick(weekKey)); return `Hours per week. Your best one started on ${fmt(k * 7 - 3)}: ${hrs(v.length)}.`; },
  clock: () => { const [h] = most(pick(hourKey)); return `You study most between ${h2(h)} and ${h2(h + 1)}. Midnight is at the top.`; },
};
const NAME = { all: (g) => `${names[g] || 'Not tagged'}, out of ${hrs(N)}`, course: (g) => `${names[g] || 'Not tagged'}, ${dates(g)}`, month: (g, i) => fmt(dayOf[i], { month: 'long' }), week: (g) => `${fmt(g * 7 - 3)} to ${fmt(g * 7 + 3)}`, clock: (g) => `Between ${h2(g)} and ${h2(g + 1)}` };
const dates = (g) => { let a = -1, b = 0; course.forEach((c, i) => { if (c === g) { if (a < 0) a = i; b = i; } }); return `${fmt(dayOf[a])} to ${fmt(dayOf[b])}`; };
function say() {
  if (growing) return; let n = N, text = TELL[view]();
  if (sel >= 0) { let i = -1; n = 0; L.g.forEach((g, j) => { if (g === sel) { n++; i = j; } }); text = NAME[view](sel, i); }
  $('.sw-n').textContent = hrs(n); $('.sw-sub').textContent = text;
  $$('.sw-labels button').forEach((b) => { const on = +b.dataset.g === sel; b.setAttribute('aria-pressed', on); b.style.opacity = sel < 0 || on ? 1 : .7; });
}
function label() {
  const box = $('.sw-labels'); box.getAnimations().forEach((a) => a.cancel()); if (!calm.matches) box.animate([{ opacity: 0 }, { opacity: 0, offset: .7 }, { opacity: 1 }], 1100);
  box.replaceChildren(...L.labels.map((l) => {
    const e = document.createElement(l.g != null ? 'button' : 'span'); if (l.g != null) { e.dataset.g = l.g; const b = document.createElement('b'); b.textContent = l.big; e.append(b, l.text); if (view === 'course') e.style.color = hue(l.g); else e.style.color = 'var(--fg)'; } else { e.textContent = l.text || l.note; e.className = l.text ? '' : 'sw-note'; }
    e.style.left = l.x + 'px'; e.style.top = l.y + 'px'; if (l.w) { e.style.maxWidth = l.w + 'px'; e.style.whiteSpace = 'normal'; e.style.width = 'max-content'; } return e; }));
  for (const e of box.children) { const w = e.offsetWidth / 2, x = parseFloat(e.style.left); e.style.left = Math.max(w - 8, Math.min(W - w + 8, x)) + 'px'; }
}
function show(v, o) { growing = 0; stopMoment(); view = v; sel = -1; LS.set('swarmView', v); L = VIEWS[v](W, H); $$('nav button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v)); label(); say(); go(L, o); }
on($('.sw-labels'), 'click', (e) => { const b = e.target.closest('button'); if (b) choose(+b.dataset.g); });
const choose = (g) => { if (growing) growing = 0; sel = sel === g ? -1 : g; say(); wake(); };

// ---- grow ----
let growing = 0;
function grow(span = 5.5, v = 'all') {
  show(v, { now: true }); if (calm.matches) return;
  const x = new Float32Array(N), y = new Float32Array(N); for (let i = 0; i < N; i++) { x[i] = rand(i + .2) * innerWidth - off[0]; y[i] = rand(i + .7) * innerHeight - off[1]; }
  go(L, { from: { x, y }, dur: .9, span, seq: 1 }); growing = 1;
}
function count(now) { const n = Math.round(clamp((now - fly.t0 - fly.dur * .7) / fly.span) * N); if (!flying(now)) { growing = 0; say(); return; } $('.sw-n').textContent = hrs(n); $('.sw-sub').textContent = fmt(dayOf[Math.min(N - 1, n)], { weekday: 'long', day: 'numeric', month: 'long' }); }

// ---- the big moment ----
let timers = [], leave = null; const later = (f, ms) => timers.push(setTimeout(f, ms));
function stopMoment() { timers.forEach(clearTimeout); timers = []; if (!floodTo && !root.classList.contains('moment')) return; floodTo = 0; root.classList.remove('moment'); }
function moment({ big: num, title, note }) {
  const top = innerHeight * .45 - off[1], mid = innerWidth / 2 - off[0], ball = { x: new Float32Array(N), y: new Float32Array(N), size: 2 };
  for (let i = 0; i < N; i++) { const r = 26 * Math.sqrt(seed[i]); ball.x[i] = mid + Math.cos(ang[i]) * r; ball.y[i] = top + Math.sin(ang[i]) * r; }
  const x = new Float32Array(N), y = new Float32Array(N), far = Math.hypot(innerWidth, innerHeight) * .6; for (let i = 0; i < N; i++) { x[i] = mid + Math.cos(ang[i]) * far * (1 + seed[i]); y[i] = top + Math.sin(ang[i]) * far * (1 + seed[i]); }
  const out = { x, y, size: 2 }; go(ball, { from: out, dur: .7, span: .35 }); leave = () => { leave = null; stopMoment(); go(out, { dur: .8, span: .25 }); setTimeout(opts.close, calm.matches ? 0 : 1050); };
  later(() => {
    const w = word(num, innerWidth, innerHeight); for (let i = 0; i < N; i++) { w.x[i] -= off[0]; w.y[i] -= off[1]; }
    const s = document.createElement('small'); s.textContent = note; $('.sw-won').replaceChildren(document.createTextNode(title), s); $('.sw-won').focus({ preventScroll: true });
    floodTo = 1; root.classList.add('moment'); navigator.vibrate?.(30); go(w, { dur: .9, span: .15, burst: Math.min(innerWidth, 900) * .55 });
  }, calm.matches ? 0 : 1020);
  later(() => leave?.(), 5400);
}
$('.sw-won').onclick = () => leave?.();

// ---- finger ----
let down = null, pi = 0, lp = null;
const at = (e) => [e.clientX - off[0], e.clientY - off[1]];
on(stage, 'pointerdown', (e) => { down = at(e); lp = down; });
on(window, 'pointermove', (e) => {
  if (calm.matches || floodTo || !stage || opts.win || (e.pointerType !== 'mouse' && !down)) return; const p = at(e); if (p[0] < -20 || p[1] < -20 || p[0] > W + 20 || p[1] > H + 20) return;
  if (lp && Math.hypot(p[0] - lp[0], p[1] - lp[1]) < 14) return; const dx = lp ? p[0] - lp[0] : 0; trail[pi = (pi + 1) % 6] = [p[0], p[1], 1, dx > 0 ? 14 : -14]; lp = p; wake();
});
on(window, 'pointerup', (e) => {
  if (!down) return; const p = at(e), d = down; down = null; if (e.target.closest('button') || Math.hypot(p[0] - d[0], p[1] - d[1]) > 10) return;
  let b = -1, m = 24 * 24; for (let i = 0; i < N; i++) { const q = (L.x[i] - p[0]) ** 2 + (L.y[i] - p[1]) ** 2; if (q < m) { m = q; b = i; } }
  if (b >= 0) { trail[pi = (pi + 1) % 6] = [p[0], p[1], calm.matches ? 0 : .8, 14]; choose(L.g[b]); } else if (sel >= 0) choose(sel);
});
on(window, 'pointercancel', () => down = null);

// ---- start ----
$$('nav button').forEach((b) => b.onclick = () => show(b.dataset.v)); $('.sw-grow').onclick = () => grow();
on(cv, 'webglcontextlost', (e) => e.preventDefault()); on(cv, 'webglcontextrestored', () => { if (dead) return; initGL(); send(); wake(); });
on(document, 'visibilitychange', () => { if (!document.hidden) wake(); });
let size = ''; const key = () => [innerWidth, innerHeight, stage.clientWidth, stage.clientHeight].join(), fit = () => { const k = key(); if (dead || k === size || opts.win) return; size = k; measure(); show(view, { now: true }); };
initGL(); measure(); size = key(); L = VIEWS[view](W, H);
if (opts.win) moment(opts.win); else { grow(1.6, view); const ro = new ResizeObserver(fit); ro.observe(stage); ends.signal.addEventListener('abort', () => ro.disconnect()); on(window, 'resize', fit); }
return { leave: () => leave?.(), destroy() { dead = true; ends.abort(); timers.forEach(clearTimeout); cancelAnimationFrame(raf); gl?.getExtension('WEBGL_lose_context')?.loseContext(); }, test: { N, state: () => ({ view, sel, growing, floodTo, raf, flying: flying(clock()) }), L: () => L, box: () => [W, H] } };
}

// ---- the full-screen layer ----
const TABS = [['clock', 'Clock'], ['all', 'All'], ['course', 'Course'], ['month', 'Month'], ['week', 'Week']];
function open(opts = {}) {
  const M = lights(); if (!M || live1) return false; const was = document.activeElement, el = document.createElement('div');
  el.id = 'swarm'; el.className = opts.win ? 'only' : ''; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', opts.win ? opts.win.title : 'Study time as lights');
  el.innerHTML = `<div class="sw-flood"></div><canvas aria-hidden="true"></canvas><div class="sw-in"><header><div><h2 class="sw-n">0 h</h2><p class="sw-sub"></p></div><button class="icon-btn sw-grow" aria-label="Watch it grow">${window.nextIco('play')}</button><button class="icon-btn sw-x" aria-label="Close"><svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
    <div class="sw-stage"><div class="sw-labels"></div></div><nav aria-label="Sort the lights by">${TABS.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</nav></div><button class="sw-won"></button>`;
  const others = [...document.body.children].filter((c) => !c.inert && c.tagName !== 'SCRIPT'); document.body.append(el); others.forEach((c) => c.inert = true); document.documentElement.classList.add('sw-open');
  const shut = (fromBack) => { if (!live1) return; live1.destroy(); live1 = null; el.remove(); others.forEach((c) => c.inert = false); document.documentElement.classList.remove('sw-open'); if (fromBack !== true) window.histDrop('swarm'); if (was?.isConnected) was.focus({ preventScroll: true }); else document.querySelector('[data-swarm]')?.focus({ preventScroll: true }); };
  window.histPush('swarm'); window.closeSwarm = shut; el.querySelector('.sw-x').onclick = shut;
  try { live1 = engine(el, M, { ...opts, close: shut }); } catch (e) { console.warn('swarm', e); live1 = { destroy() {} }; shut(); return false; }
  window.swarmTest = live1.test; if (!opts.win) el.querySelector('.sw-x').focus({ preventScroll: true, focusVisible: false }); return true;
}
addEventListener('keydown', (e) => { if (e.key === 'Escape' && live1) { e.stopImmediatePropagation(); if (document.querySelector('#swarm.only')) live1.leave(); else window.closeSwarm(); } }, true);
window.openSwarm = open;

// ---- the tile on Stats: the clock, drawn once ----
window.swarmTile = function () {
  const M = lights(); if (!M) return null; const [h] = most(M.pick(M.hourKey)), b = document.createElement('button'); b.className = 'tile sw-tile'; b.dataset.swarm = '';
  b.innerHTML = `<canvas width="300" height="300" aria-hidden="true"></canvas><span><h2>When you study</h2><b>${h2(h)} to ${h2(h + 1)}</b><small>is your busiest hour. One light for each of your ${hrs(M.N)}, minute by minute.</small></span>`;
  const g = b.firstChild.getContext('2d'), L = shapes(M).VIEWS.clock(300, 300); g.globalAlpha = .9; for (let i = 0; i < M.N; i++) { const c = M.course[i]; g.fillStyle = M.names[c] ? HUES[c % HUES.length] : GREY; g.fillRect(L.x[i] - .9, L.y[i] - .9, 1.8, 1.8); }
  b.onclick = () => open({ view: LS.get('swarmView', 'clock') }); return b;
};

// ---- what counts as big: new credits (shows the ECTS total), longer streak than ever, every 100 hours (exit checks don't, his call 24.12.2026) ----
const num = (x) => String(Math.round(x * 10) / 10);
function wins(D, had) { // had = the credits seen last time { total, rows: [name] }
  const out = [], e = D.ects;
  if (e && had && e.total > had.total) { const fresh = e.rows.filter((r) => !had.rows.includes(r[0])).map((r) => r[0].replace(/ [A-Z/+ ]+$/, '')).map((c) => CFG.graphNames?.[c] || c.replace(/\s*\(.*\)$/, ''));
    out.push({ id: `ects:${num(e.total)}`, big: num(e.total), title: e.goal ? `of ${e.goal} ECTS` : 'ECTS', note: `+${num(e.total - had.total)}${fresh.length ? ' for ' + fresh.slice(0, 2).join(' + ') : ''}${e.goal > e.total ? `, ${num(e.goal - e.total)} to go` : ''}` }); }
  const st = (k) => D.days[k]?.streak || 'no'; let from = st(D.today) === 'earned' ? D.today : addDays(D.today, -1), k = from; if (st(from) !== 'no') {
    while (st(addDays(k, -1)) !== 'no') k = addDays(k, -1); const { cur } = streakInfo(D.days, D.today), before = streakInfo(D.days, addDays(k, -1)).best;
    if (before >= 3 && cur > before) out.push({ id: `streak:${k}`, big: String(cur), title: 'Longest streak ever', note: `${cur} days in a row, the old record was ${before}` }); }
  const n = (D.lights?.runs || []).reduce((s, q) => s + q[1], 0), h = Math.floor(n / 6000) * 100; if (h) out.push({ id: `hours:${h}`, big: `${h}h`, title: `${h} hours of study`, note: 'One light for every minute of it' });
  return out;
}
const loaded = Date.now(); let tried = false;
window.checkWins = function () {
  if (!DATA?.fetched || DATA.fetched < loaded || live1) return; // only fresh data
  const now = DATA.ects && { total: DATA.ects.total, rows: DATA.ects.rows.map((r) => r[0]) }, had = LS.get('winEcts', null);
  if (now && (!had || now.total <= had.total) && JSON.stringify(now) !== JSON.stringify(had)) LS.set('winEcts', now); // first time, a correction or a renamed row: no party
  const all = wins(DATA, had), seen = LS.get('wins', null); if (!seen) LS.set('wins', all.map((w) => w.id)); // first time: everything so far is old news
  const q = new URLSearchParams(location.search).get('win'), demo = q && !tried && { ects: DATA.ects && { big: num(DATA.ects.total), title: DATA.ects.goal ? `of ${DATA.ects.goal} ECTS` : 'ECTS', note: 'Just a preview' }, streak: { big: '14', title: 'Longest streak ever', note: 'Just a preview' }, hours: { big: '300h', title: '300 hours of study', note: 'Just a preview' } }[q];
  const w = demo || (seen && all.find((x) => /^ects:/.test(x.id) || !seen.includes(x.id))); if (!w || document.hidden || !document.querySelector('#sheet').hidden || !document.querySelector('#settings').hidden) return;
  if (open({ win: w })) { if (demo) tried = true; else { LS.set('wins', [...seen, w.id]); if (/^ects:/.test(w.id)) LS.set('winEcts', now); } }
};
window.swarmWins = wins;
})();
