// "Night Ridge" look (the app since v3.0; the old look is at /old/). Loaded last: keeps all data, logging and saving code of the live app (../*.js) and only
// replaces how things are drawn. Main picture = the day wheel (24 h, noon on top): sleep, study and every log at its real time.
// One colour per area: study = sun, sleep = ice, body = pink, habits = mint, money = lilac.
(() => {
  const AREA = { study: 'var(--c-study)', sleep: 'var(--c-sleep)', body: 'var(--c-body)', habits: 'var(--c-habits)', money: 'var(--c-money)' };
  const AREA_OF = (id) => AREA[id === 'sleep' ? 'sleep' : SECTION[id] || 'habits'];
  const el$ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
  const hm = (t) => { const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h + m / 60 : null; };
  const nice = (min) => (min >= 60 ? `${(min / 60).toFixed(1).replace(/\.0$/, '')} h` : `${Math.round(min)} min`);
  const wire = (root) => root.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openDetail(b.dataset.open)));

  // ---------- theme: this page is always its own look; the live app's theme setting stays untouched ----------
  const lsGet = LS.get.bind(LS);
  LS.get = (k, d) => (k === 'theme' ? 'next' : lsGet(k, d));
  applyTheme = () => { document.documentElement.dataset.theme = 'next'; };
  applyTheme();
  document.querySelectorAll('[data-ico]').forEach((i) => { i.innerHTML = ico(i.dataset.ico); });
  const B_ICO = { awake: 'awake', mouth: 'mouth', shower: 'shower', caffeine: 'caffeine', food: 'food', dump: 'dump', gym: 'gym', run: 'run', piano: 'piano', home: 'home', weight: 'weight', spend: 'spend', night: 'night' };
  for (const b of BUTTONS) if (B_ICO[b.id]) b.icon = ico(B_ICO[b.id]);

  // ---------- study blocks with their clock times (same rules as studyTime() in app.js: gaps under 20 min, no chat/update sessions) ----------
  const sc = (n) => `hsl(${Math.round((Math.min(10, Math.max(1, Number(n))) - 1) / 9 * 125)} 80% 62%)`; // day rating, bright enough for this ground
  let segFor = null, segs = {};
  function studySegs(k) {
    if (segFor !== DATA.fetched) {
      segFor = DATA.fetched; segs = {};
      const pre = LS.key('cache:' + F('logDir') + '/time-'), tagKey = LS.key('cache:' + F('timeTags')), by = {}, tags = {};
      const body = (key) => { try { return JSON.parse(localStorage.getItem(key))?.body || ''; } catch { return ''; } };
      for (const r of csv(body(tagKey))) tags[r.session] = r.tag || 'study';
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key.startsWith(pre) || key === tagKey) continue;
        for (const r of csv(body(key))) { const t = Date.parse(r.ts); if (!isNaN(t)) (by[r.session || '?'] ||= []).push([t, r.event]); }
      }
      const skip = new Set([...(CFG.skipTags || []), CFG.chatTag || 'chat', ...(CFG.chatTags || [])]);
      for (const [sid, evs] of Object.entries(by)) {
        if (skip.has(tags[sid] || 'study')) continue;
        evs.sort((a, b) => a[0] - b[0]);
        let paused = false;
        evs.forEach(([t, ev], i) => {
          if (i === 0) { paused = ev === 'brb'; return; }
          if (paused && (ev === 'prompt' || ev === 'brb')) { paused = ev === 'brb'; return; }
          paused = paused || ev === 'brb';
          const from = evs[i - 1][0]; if (t - from >= 20 * 60e3) return;
          (segs[dayKey(t)] ||= []).push([from, t]);
        });
      }
      // sessions can overlap or come in any order: sort first, then join what touches
      for (const k of Object.keys(segs)) segs[k] = segs[k].sort((a, b) => a[0] - b[0]).reduce((l, [a, b]) => { const p = l[l.length - 1]; if (p && a - p[1] < 6e4) p[1] = Math.max(p[1], b); else l.push([a, b]); return l; }, []);
    }
    return (segs[k] || []).filter(([a, b]) => b - a > 60e3).map(([a, b]) => [hm(clock(a)), hm(clock(b))]);
  }

  // ---------- the day wheel ----------
  const C = 110, ang = (h) => ((h - 12) / 24) * 2 * Math.PI, pt = (h, r) => [C + r * Math.sin(ang(h)), C - r * Math.cos(ang(h))].map((v) => Math.round(v * 10) / 10);
  function arc(a, b, r) { let d = b - a; if (d < 0) d += 24; const [x, y] = pt(a, r), [X, Y] = pt(b, r); return `M${x} ${y}A${r} ${r} 0 ${d > 12 ? 1 : 0} 1 ${X} ${Y}`; }
  function dayEvents(k) { // [hour, icon, area, label]
    const out = [], staging = staged().filter((i) => i.op === 'add');
    const rows = (kind, list, names) => [...(list || []).filter((r) => r.date === k), ...staging.filter((i) => i.kind === kind).flatMap((i) => i.rows).filter((r) => r[0] === k).map((r) => Object.fromEntries(names.map((n, j) => [n, r[j]])))];
    const HAB = { brush_am: 'mouth', brush_pm: 'mouth', floss: 'mouth', shower: 'shower', caffeine: 'caffeine', dishes: 'home', trash: 'trash', floor: 'home', laundry: 'laundry' };
    for (const r of rows('habits', DATA.habits, ['date', 'time', 'habit', 'value'])) if (HAB[r.habit]) out.push([hm(r.time), HAB[r.habit], 'habits', r.habit.replace('_', ' ')]);
    for (const r of rows('piano', DATA.piano, ['date', 'time', 'minutes', 'note'])) out.push([hm(r.time), 'piano', 'habits', 'piano']);
    for (const r of rows('runs', DATA.runs, ['date', 'time', 'km'])) out.push([hm(r.time), 'run', 'body', 'run']);
    for (const r of rows('weight', DATA.weightRows, ['date', 'time', 'kg'])) out.push([hm(r.time), 'weight', 'body', 'weigh-in']);
    const g = rows('gym', DATA.gym, ['date', 'time'])[0]; if (g) out.push([hm(g.time), 'gym', 'body', 'gym']);
    for (const r of (DATA.foodRows || []).filter((q) => q.date === k)) out.push([hm(r.time), 'food', 'body', 'food']);
    // the same thing within the same ~50 min = one dot
    return out.filter((e) => e[0] != null).sort((a, b) => ((a[0] + 20) % 24) - ((b[0] + 20) % 24)).filter((e, i, l) => !l.slice(0, i).some((q) => q[1] === e[1] && Math.abs(q[0] - e[0]) < 0.85));
  }
  function drawWheel(k, isToday) {
    const d = isToday ? { ...(DATA.days[k] || {}), ...todayView() } : DATA.days[k] || {}, prev = DATA.days[addDays(k, -1)] || {};
    const from = hm(prev.asleep), to = hm(d.awake), len = from != null && to != null ? (to - from + 24) % 24 : null, slept = len && len < 16 ? Math.round(len * 10) / 10 : null, S = studySegs(k), now = hm(hhmm());
    const sched = DATA.sched?.date === k ? (DATA.sched.items || []).filter((i) => i.start && i.end) : [];
    const ticks = Array.from({ length: 24 }, (_, h) => { const [x, y] = pt(h, 101), [X, Y] = pt(h, h % 6 ? 98.5 : 95.5); return `<path d="M${x} ${y}L${X} ${Y}" class="wt${h % 6 ? '' : ' q'}"/>`; }).join('');
    const lab = [[6, '6'], [12, '12'], [18, '18'], [0, '0']].map(([h, t]) => { const [x, y] = pt(h, 107); return `<text x="${x}" y="${y + 3.4}" class="wl">${t}</text>`; }).join('');
    // dots stay within 25 min of their real time: outer lane, then inner lane, and what still doesn't fit becomes a "+2"
    const LANE = [[62, 1.06], [44.5, 1.45]], put = [[], []], more = [];
    for (const [h, ic, area, name] of dayEvents(k)) {
      const t = (h + 20) % 24; let done = false;
      for (const [l, [, gap]] of LANE.entries()) { const last = put[l][put[l].length - 1], at = Math.max(t, last ? last.at + gap : -1); if (at - t <= 0.42) { put[l].push({ at, ic, area, name }); done = true; break; } }
      if (!done) { const near = put[1][put[1].length - 1]; near.n = (near.n || 1) + 1; near.name += ', ' + name; }
    }
    const dots = put.flatMap((l, i) => l.map((e) => ({ ...e, r: LANE[i][0] }))).map(({ at, ic, area, name, n, r }) => {
      const [x, y] = pt((at + 4) % 24, r); if (n) return `<g class="wd many" transform="translate(${x} ${y})"><title>${esc(name)}</title><circle r="7.6"/><text y="3.6">${n}</text></g>`;
      return `<g class="wd" style="--a:${AREA[area]}" transform="translate(${x} ${y})"><title>${esc(name)}</title><circle r="7.6"/><g transform="translate(-4.8 -4.8) scale(.4)">${window.ICONS[ic]}</g></g>`; }).join('');
    const [nx, ny] = pt(now, 95), [mx, my] = pt(now, 71);
    const study = isToday ? d.study || 0 : (DATA.days[k]?.study || 0);
    const mid = isToday ? `<text x="110" y="121" class="wn" id="w-now">${hhmm()}</text>${d.score != null ? `<text x="110" y="138" class="wl" style="fill:${sc(d.score)};font-size:12px">${d.score}/10</text>` : ''}` : d.score != null ? `<text x="110" y="121" class="wn" style="fill:${sc(d.score)}">${d.score}</text>` : '';
    const say = [slept != null && `slept ${slept} hours`, study >= 1 && `studied ${nice(study)}`].filter(Boolean).join(', ') || 'nothing on it yet';
    const row = (id, area, val, label, off) => `<button class="w-r${off ? ' off' : ''}" data-open="${id}" style="--a:${AREA[area]}"><b>${val}</b><span>${label}</span></button>`;
    const food = d.meals ? `${Math.round(d.protein)} g` : '–', m = mouthCount(d);
    $('#wheel').innerHTML = `<div class="wheel"><svg viewBox="0 0 220 220" role="button" tabindex="0" aria-label="Day wheel: ${say}. Open as a list">${ticks}${lab}
        <circle cx="110" cy="110" r="83" class="wtrack"/>
        ${from != null && to != null ? `<path d="${arc(from, to, 83)}" class="ws"/>` : from != null ? `<path d="${arc(from, (from + 0.35) % 24, 83)}" class="ws"/>` : ''}
        ${sched.map((i) => `<path d="${arc(hm(i.start), hm(i.end), 83)}" class="wplan k-${esc(i.kind || 'other')}"/>`).join('')}
        ${S.map(([a, b]) => { const e = Math.abs(b - a) < 0.12 ? a + 0.12 : b; return `<path d="${arc(a, e, a < 4 ? 97 : 83)}" class="wst${a < 4 ? ' late' : ''}"/>`; }).join('')}
        ${dots}${isToday ? `<path id="w-hand" d="M${nx} ${ny}L${mx} ${my}" class="wh"/>` : ''}${mid}</svg>
      <div class="w-side">${row('sleep', 'sleep', slept != null ? `${slept} h` : prev.asleep ? prev.asleep : '–', slept != null ? `${esc(prev.asleep)}–${esc(d.awake)}` : prev.asleep ? 'fell asleep' : 'sleep', slept == null && !prev.asleep)}
        ${row('study', 'study', study >= 1 ? nice(study) : '–', 'studied', study < 1)}
        ${row('protein', 'body', food, `of ${PROTEIN_GOAL()} g protein`, !d.meals)}
        ${k < MOUTH_START() ? '' : row('mouth', 'habits', `${m}/3`, 'teeth', !m)}</div></div>`;
    wire($('#wheel'));
    $('#wheel svg').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.dispatchEvent(new Event('click')); } });
    $('#wheel svg').addEventListener('click', () => { // tap the wheel = the same day as a list
      const at = (h) => fmtClock(h), L = [...(from != null ? [[from, 'night', 'sleep', to != null ? `slept until ${at(to)}` : 'fell asleep', -1]] : []), ...S.map(([a, b]) => [a, 'study', 'study', `studied until ${at(b)}`]), ...dayEvents(k).map((e) => e)]
        .sort((a, b) => (a[4] || (a[0] + 20) % 24) - (b[4] || (b[0] + 20) % 24));
      openSheet(short(k), L.length ? `<ul class="tl">${L.map(([h, ic, area, t]) => `<li style="--a:${AREA[area]}"><b>${at(h)}</b><i>${ico(ic)}</i><span>${esc(t)}</span></li>`).join('')}</ul>` : '<p class="sub">Nothing with a time on it yet.</p>');
    });
  }
  setInterval(() => { const t = $('#w-now'), h = $('#w-hand'); if (!t || document.hidden) return; const n = hhmm(); if (t.textContent === n) return; t.textContent = n; const [x, y] = pt(hm(n), 95), [X, Y] = pt(hm(n), 71); h?.setAttribute('d', `M${x} ${y}L${X} ${Y}`); }, 5000);

  // ---------- study as peaks: one mountain per day, height = minutes, snow from 3 h ----------
  function peaks(vals, labels) {
    const W = 300, Hh = 92, n = vals.length, bw = W / n, top = Math.max(120, ...vals.map((v) => v || 0)), base = Hh - 1;
    let s = `<svg class="chart peaks" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" role="img" aria-label="Study time per day">`;
    s += vals.map((v, i) => `<rect data-i="${i}" x="${i * bw}" y="0" width="${bw}" height="${Hh}" fill="transparent"/>`).join('');
    // big ones first, so a small hill in front of a mountain stays visible
    vals.map((v, i) => [v || 0, i]).sort((a, b) => b[0] - a[0]).forEach(([v, i]) => {
      if (v < 5) return;
      const x = (i + 0.5) * bw, h = Math.max(7, (v / top) * (Hh - 6)), y = base - h, w = bw * 0.6, l = x - w, r = x + w, c = 0.3;
      const L = l + (x - l) * (1 - c), R = r - (r - x) * (1 - c), cy = y + h * c;
      s += `<g data-b="${i}" class="pk" pointer-events="none"><path class="pl" d="M${l} ${base}L${x} ${y}L${x} ${base}Z"/><path class="pr2" d="M${x} ${y}L${r} ${base}L${x} ${base}Z"/>${v >= 180 ? `<path class="ps" d="M${x} ${y}L${R} ${cy}L${x + (R - x) * 0.45} ${cy - h * 0.06}L${x} ${cy + h * 0.05}L${x - (x - L) * 0.5} ${cy - h * 0.05}L${L} ${cy}Z"/>` : ''}</g>`;
    });
    s += `<path d="M0 ${base}H${W}" class="pb"/></svg>`;
    return s + (labels ? `<div class="pk-l">${labels.map((t, i) => `<span class="${(vals[i] || 0) >= 5 ? 'on' : ''}">${t}<b>${(vals[i] || 0) >= 5 ? (vals[i] / 60).toFixed(1) : ''}</b></span>`).join('')}</div>` : '');
  }
  const DOW = (k) => short(k).slice(0, 2);
  { // Study time card: peaks up to 10 days, bars for longer ranges
    const c = CARDS.find((q) => q.id === 'study'), old = c.render;
    c.render = (x) => { const r = old(x); if (x.dates.length <= 10) r.chart = peaks(x.dates.map((k) => x.days[k]?.study || 0), x.dates.map(DOW)); return r; };
  }
  { // money keeps its list, plus one line: spent (fill) against how far the month is (mark)
    const c = CARDS.find((q) => q.id === 'money'), old = c.render;
    c.render = (x) => { const r = old(x), m = x.today.slice(0, 7), dim = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate();
      const spent = sum(x.spends.filter((s) => s.date.startsWith(m) && !/^One-time/i.test(s.cat)).map((s) => s.eur));
      if (BUDGET()) r.chart = `<div class="pace" role="img" aria-label="€${Math.round(spent)} of €${BUDGET()}"><i style="width:${Math.min(100, pct(spent, BUDGET()))}%"></i><u style="left:${Math.round((Number(x.today.slice(8)) / dim) * 100)}%"></u></div>` + (r.chart || '');
      return r; };
  }

  // ---------- header + Today ----------
  drawDayHead = function (k, isToday) {
    const s = streakInfo(DATA.days, DATA.today), D = new Date(k + 'T12:00:00Z'), f = (o) => D.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
    $('#day-head').innerHTML = `<button id="pick-day" class="d-btn" aria-label="${short(k)}. Pick a day"><b>${f({ weekday: 'short' })} ${f({ day: 'numeric' })}</b><span>${f({ month: 'short' })}</span>${ico('down')}</button>
      ${isToday ? `<button class="fl${s.today ? ' lit' : ''}" data-open="streak" aria-label="Study streak ${s.cur} days${s.today ? '' : ', today still open'}">${ico('flame')}<b>${s.cur}</b></button>` : `<button id="back-today" class="fl back" aria-label="Back to today">${ico('undo')}</button>`}`;
    $('#pick-day').addEventListener('click', () => openCalendar(k.slice(0, 7)));
    $('#back-today')?.addEventListener('click', () => { window.viewDay = null; histDrop('day'); render(); });
    wire($('#day-head'));
  };
  const doneTick = (k, text) => [...(DATA.notes || []), ...staged().filter((i) => i.kind === 'notes' && i.op === 'add').map((i) => ({ date: i.rows[0][0], kind: i.rows[0][2], text: i.rows[0][3] }))].some((n) => n.kind === 'done' && n.date === k && n.text === text);
  const TONE = { good: 'good', warn: 'warn', bad: 'bad' };
  const newsHtml = (u) => (u.news?.length ? `<div class="n-news">${u.news.slice(0, 4).map((n) => `<p class="${TONE[n.tone] || ''}"><i>${esc(n.emoji || '')}</i><span>${md(n.text)}</span></p>`).join('')}</div>` : '');
  function focusHtml(u, k, live) {
    const f = (u.focus || []).slice(0, 3);
    if (!f.length) return '';
    return `<div class="focus-p">${f.map((x, i) => { const on = doneTick(k, x.text);
      return `<button class="f-do${on ? ' on' : ''}" data-tick="${i}" ${live && !on ? '' : 'disabled'} aria-label="${on ? 'Done' : 'Tick off'}: ${esc(x.text)}"><i>${on ? ico('check') : ''}</i><span>${md(x.text)}</span>${x.meta ? `<small>${md(x.meta)}</small>` : ''}</button>`; }).join('')}</div>`;
  }
  const bigHtml = (u) => (u.big?.text ? `<div class="n-big"><i>${esc(u.big.emoji || '🎉')}</i><span>${md(u.big.text)}</span></div>` : '');
  const needsHtml = (u) => (u.needs?.length ? `<section class="n-needs"><h2>Needs you</h2>${u.needs.slice(0, 4).map((n) => `<p><i>${esc(n.emoji || '•')}</i><span>${md(n.text)}</span>${n.due ? `<small class="${TONE[n.tone] || ''}">${esc(n.due)}</small>` : ''}</p>`).join('')}</section>` : '');
  function weekHtml(k) { // k = today: study peaks up to yesterday, yesterday's rating, this week's goals, teeth of the last 7 days
    const ks = span(addDays(k, -7), addDays(k, -1)), v = ks.map((d) => DATA.days[d]?.study || 0), y = DATA.days[addDays(k, -1)] || {}, g = CFG.updateGoals || {};
    const wk = span(monOf(k), k), n = (f) => wk.filter((d) => DATA.days[d]?.[f]).length, wi = new Set((DATA.weights || []).filter((r) => wk.includes(r.date)).map((r) => r.date)).size;
    const pips = (icn, have, goal, name) => (goal ? `<div class="pips" role="img" aria-label="${name} this week: ${have} of ${goal}">${ico(icn)}<span>${Array.from({ length: Math.max(goal, have) }, (_, i) => `<i class="${i < have ? 'on' : ''}"></i>`).join('')}</span></div>` : '');
    const F7 = ['', '😞', '🙁', '😐', '🙂', '😄'];
    return `<div class="t-grid">
      <button class="t w" data-open="study" style="--accent:var(--c-study)"><span class="t-h"><h2>Study, 7 days</h2><b>${Math.round(sum(v) / 60)} h</b></span>${peaks(v, ks.map(DOW))}</button>
      ${y.score != null || y.mood ? `<button class="t" data-open="score"><h2>Yesterday</h2><span class="t-n" style="color:${y.score != null ? sc(y.score) : ''}">${y.score ?? '–'}<small>/10</small></span><span class="t-m">${y.mood ? F7[y.mood] : ''}${y.energy ? `<i>${ico('bolt')}${y.energy}/5</i>` : ''}</span></button>` : ''}
      <button class="t" data-open="training" style="--accent:var(--c-body)"><h2>This week</h2>${pips('gym', n('gym'), g.gym, 'gym')}${pips('run', n('run'), g.run, 'runs')}${pips('weight', wi, g.weigh, 'weigh-ins')}</button>
      <button class="t w teeth" data-open="mouth" style="--accent:var(--c-habits)"><h2>Teeth</h2><span class="tg" role="img" aria-label="Brushing and flossing, last 7 days">${ks.map((d) => { const q = DATA.days[d] || {}; return `<span><i class="${q.brushAm ? 'on' : ''}"></i><i class="${q.brushPm ? 'on' : ''}"></i><i class="${q.floss ? 'on f' : ''}"></i><small>${DOW(d)}</small></span>`; }).join('')}</span></button></div>`;
  }
  // archive view ("Older updates") uses the same pieces
  window.updateTiles = (u, k) => `<div class="old-u">${bigHtml(u)}${focusHtml(u, k, false)}${newsHtml(u)}${weekHtml(k)}${needsHtml(u)}${u.note ? `<p class="n-note">${md(u.note)}</p>` : ''}</div>`;
  window.wireUpdateTiles = wire;

  function drawToday2(isToday, k0) {
    const top = $('#upd-card'), low = $('#tiles'), u = DATA.update, k = DATA.today;
    if (!isToday) { low.innerHTML = ''; top.innerHTML = k0 && k0 >= addDays(k, -21) ? `<button class="mo-fill">Fill in this day</button>` : ''; top.querySelector('.mo-fill')?.addEventListener('click', () => window.openDay(k0)); return; }
    const fresh = u && u.v === 2 && u.date === k;
    top.innerHTML = fresh ? bigHtml(u) + focusHtml(u, k, true) + needsHtml(u) : hourNow() >= 4 && hourNow() < 8 ? '<p class="n-wait">Fresh update comes at about 7:00</p>' : '';
    low.innerHTML = `<details class="fold" ${LS.get('foldWeek', false) ? 'open' : ''}><summary>News and last 7 days</summary>${fresh ? newsHtml(u) : ''}${weekHtml(k)}</details>` + (fresh && u.note ? `<p class="n-note">${md(u.note)}</p>` : '') + (DATA.updateDates?.length ? '<button class="linkish" id="u-old">Older updates</button>' : '');
    if (u?.generated) LS.set('seenUpdate', u.generated);
    wire(top); wire(low); low.querySelector('.fold').addEventListener('toggle', (e) => LS.set('foldWeek', e.target.open));
    top.querySelectorAll('[data-tick]').forEach((b) => b.addEventListener('click', () => { const x = u.focus[Number(b.dataset.tick)];
      navigator.vibrate?.(12);
      stage({ kind: 'notes', op: 'add', rows: [[k, clock(Date.now()), 'done', x.text, '✅ ticked in the app']], label: `✓ ${x.text.replace(/\*\*/g, '').slice(0, 40)}` }); }));
    $('#u-old')?.addEventListener('click', () => { updShown = null; openSheet('Daily update', '<section id="update" class="update"></section>', () => renderUpdate()); });
  }
  // questions: one card at a time, "all" shows the rest
  let allQ = false;
  // sleep, up, mood, energy, teeth: the button on top and the day sheet cover them ("only want real questions here")
  const qs0 = questions;
  questions = () => qs0().filter((q) => !/^(sleep|awake|mood|energy|mouth|brush|floss|teeth)/.test(q.id));
  const drawQ = drawQuestions;
  drawQuestions = function (isToday) {
    drawQ(isToday);
    const el = $('#questions'), cards = el.querySelectorAll('.q-card'), h = el.querySelector('.sec-h');
    if (!h) return;
    el.classList.toggle('one', !allQ && cards.length > 1);
    h.className = 'q-h'; h.innerHTML = `<span>${cards.length === 1 ? 'One question' : `${cards.length} questions`}</span>${cards.length > 1 ? `<button class="linkish">${allQ ? 'One at a time' : 'Show all'}</button>` : ''}`;
    h.querySelector('button')?.addEventListener('click', () => { allQ = !allQ; render(); });
  };
  const sched0 = drawSched;
  drawSched = function (k, isToday) { // no schedule and no deadline → no empty card
    sched0(k, isToday);
    const el = $('#sched'); if (isToday && !el.querySelector('.sched-list, .list')) el.innerHTML = '';
    else if (isToday && !el.querySelector('.sched-list')) el.querySelectorAll('.sub, h2, h3').forEach((x) => { if (/^(No schedule|Schedule)/.test(x.textContent.trim())) x.remove(); });
  };
  window.renderTodayPage = function () {
    if (!DATA || !CFG.files) return;
    const today = DATA.today, k = window.viewDay || today, isToday = k === today;
    drawDayHead(k, isToday); drawWheel(k, isToday); drawToday2(isToday, k); window.drawSeason?.($('#season'), today, isToday); drawQuestions(isToday); drawSched(k, isToday); window.drawPicture?.($('#pic-day'), k);
    const lt = $('#loot-today'); lt.hidden = !isToday; if (isToday) window.renderLootCard?.('#loot-today', false);
    $('#today').hidden = !isToday; if (isToday) window.renderToday();
    const body = $('#day-body'); body.innerHTML = isToday && !Object.keys(DATA.days[k] || {}).length ? '' : dayBody(k, isToday); wire(body);
    body.querySelectorAll('.day-chips .chip').forEach((c) => { if (/^(📚|🥩|🪥|😴|☀️)/u.test(c.textContent.trim())) c.remove(); }); // the wheel already says these
    const chips = body.querySelector('.day-chips'); if (chips && !chips.children.length) chips.remove();
  };

  // ---------- Stats: everything on one page, one block per area ----------
  const BLOCKS = [['study', 'Study'], ['body', 'Body'], ['habits', 'Habits'], ['money', 'Money']];
  function renderStats() {
    const ctx = ctxFor(), off = hidden(), mode = layout(), big = bigSet(), root = $('#cards'), all = order().filter((id) => !off.has(id) && STATS_IDS(id));
    root.textContent = ''; root.className = 'cards layout-' + mode;
    root.appendChild(el$(`<div class="jump">${BLOCKS.map(([k, l]) => `<button data-j="${k}" style="--a:${AREA[k]}"><i></i>${l}</button>`).join('')}</div>`));
    root.querySelectorAll('[data-j]').forEach((b) => b.addEventListener('click', () => root.querySelector(`#b-${b.dataset.j}`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })));
    for (const [k, l] of BLOCKS) {
      const ids = all.filter((id) => (SECTION[id] || 'habits') === k); if (!ids.length) continue;
      const box = el$(`<section class="blk" id="b-${k}" style="--accent:${AREA[k]}"><h2 class="blk-h">${l}</h2></section>`); root.appendChild(box);
      let grid = null;
      if (k === 'study') { const s = window.swarmTile?.(); if (s) box.appendChild(s); }
      for (const id of ids) {
        const def = CARDS.find((c) => c.id === id), r = run(def, ctx);
        if (mode === 'full' || (mode === 'tiles' && big.has(id))) { grid = null; const c = fullCard(def, r, ctx); c.style.setProperty('--accent', AREA_OF(id)); box.appendChild(c); continue; }
        const el = document.createElement('div'); el.dataset.id = id; el.style.setProperty('--accent', AREA_OF(id)); el.tabIndex = 0; el.setAttribute('role', 'button');
        if (mode === 'tiles') {
          if (!grid) { grid = document.createElement('div'); grid.className = 'tiles'; box.appendChild(grid); }
          el.className = 'tile'; el.innerHTML = `<h2>${def.title}</h2><div class="big">${r.big}<small>${r.unit || ''}</small></div>${r.chart || ''}`; grid.appendChild(el);
        } else { el.className = 'row-card'; el.innerHTML = `<span class="rc-t">${def.title}</span><span class="rc-v">${r.big}<small>${r.unit || ''}</small></span>${ico('right')}`; box.appendChild(el); }
        el.addEventListener('click', () => openDetail(id));
        el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(id); } });
      }
      dragSort(box, '[data-id]', (got) => { const vis = new Set(got); let j = 0; LS.set('order', order().map((id) => (vis.has(id) ? got[j++] : id))); render(); });
    }
  }
  const render0 = render;
  render = function () {
    document.body.dataset.page = tab || 'today'; // not data-tab: the shared code finds the nav buttons by [data-tab]
    if (!DATA) return;
    if (window.holdDraw?.()) return;
    if (tab === 'stats') { window.renderSavebar?.(); renderStats(); window.checkWins?.(); return; }
    render0(); window.checkWins?.();
  };

  // ---------- Study: the trail to the exams ----------
  const HRS = (h) => (h >= 10 ? Math.round(h) : Math.round(h * 2) / 2) + ' h';
  const DM = (k) => { const d = new Date(k + 'T12:00:00Z'), f = (o) => d.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' }); return `<b>${f({ day: 'numeric' })}</b><small>${f({ month: 'short' })}</small>`; };
  function trail() {
    const cfg = CFG.examCard, today = DATA.today;
    const p = cfg?.start && cfg.end && cfg.since ? examPlan({ cfg, md: DATA.trackerMd || '', deadlines: DATA.allDeadlines || [], days: DATA.days || {}, today }) : null;
    const planned = new Set((p?.open || []).map((i) => i.date + i.item)), names = cfg?.names || {};
    const rows = [...(p?.open || []).filter((i) => i.exam || i.left > 0.05), ...DATA.deadlines.filter((d) => !planned.has(d.date + d.item) && !(cfg?.skip || []).includes(d.course)).map((d) => ({ ...d, exam: /\bexam\b/i.test(d.item), name: names[d.course] || d.course.replace(/\s*\(.*\)/, ''), share: null }))]
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) return null;
    // hand-ins and tests further than 2 weeks away wait behind one button, exams always show
    const far = (i) => !i.exam && i.course !== '–' && daysBetween(today, i.date) > 14, nFar = rows.filter(far).length;
    const over = p ? -p.free : 0, tone = over >= 0.5 ? 'bad' : p && p.free < 8 ? 'warn' : 'good';
    const pace = p ? (p.real ? `at your real ${HRS(p.perDay)} a day` : `at ${HRS(p.perDay)} a day${p.running ? '' : ' from ' + dm(cfg.start)}`) : '';
    const lbl = (i) => (i.exam ? i.name : i.item);
    const plan = !p ? '' : p.running ? (p.plan.length ? 'Today: ' + p.plan.map((i) => `${HRS(i.h)} ${esc(lbl(i))}`).join(', then ') : 'Today: nothing left') : `Holidays, nothing planned.${p.bonus ? ` Bonus: ${esc(lbl(p.bonus))}` : ''}`;
    const out = el$(`<section class="trail">
      ${p ? `<div class="tr-top"><p class="tr-v ${tone}">${over >= 0.5 ? `${HRS(over)} too much` : p.free < 8 ? 'Just fits' : 'It all fits'}</p><p class="tr-p">${over < 0.5 && p.free >= 0.5 ? `${HRS(p.free)} spare ` : ''}${pace}</p><p class="tr-now">${plan}</p></div>` : ''}
      <ol>${rows.map((i) => { const n = daysBetween(today, i.date), nz = i.course === '–';
        return `<li class="${i.exam ? 'exam' : ''}${n <= 7 ? ' soon' : ''}${far(i) ? ' far' : ''}"><span class="tr-d">${DM(i.date)}</span><span class="tr-i">${i.exam ? ico('flag') : nz ? ico('plane') : '<i></i>'}</span>
          <span class="tr-b"><span class="tr-n">${esc(i.exam ? i.name : nz ? i.item.split(':')[0] : i.item)}</span>${!i.exam && !nz ? `<small>${esc(names[i.course] || i.course.split(' ').slice(0, 3).join(' ').replace(/[,:]$/, ''))}</small>` : ''}
          ${i.exam && i.share != null ? `<span class="tr-bar"><i style="width:${Math.round(i.share * 100)}%"></i></span>` : ''}</span>
          <span class="tr-r"><b>${n === 0 ? 'today' : n + ' d'}</b>${i.share != null ? `<small>${i.left < 0.05 ? 'done' : HRS(i.left) + ' left'}</small>` : ''}</span></li>`; }).join('')}</ol>${nFar ? `<button class="linkish" data-far>Show ${nFar} smaller thing${nFar > 1 ? 's' : ''}</button>` : ''}
      ${p?.move ? `<p class="tr-move"><b>I’d move ${esc(p.move.name)} to ${dm(p.move.next)}.</b> ${p.move.after < -0.5 ? `Still ${HRS(-p.move.after)} too much after that.` : 'Then it fits.'}${p.move.note ? ' ' + esc(p.move.note) : ''} Your call.</p>` : ''}</section>`);
    out.rows = rows; out.head = { text: p ? (over >= 0.5 ? `${HRS(over)} too much` : p.free < 8 ? 'Just fits' : 'It all fits') : 'Your exams', tone, sub: p ? (over < 0.5 && p.free >= 0.5 ? `${HRS(p.free)} spare ` : '') + pace : '' };
    return out;
  }
  // the same rows as a map (default) or as the list: he hates scrolling, the map fits one screen
  function trailMap(el) {
    const r = el.rows, short2 = (i) => CFG.graphNames?.[i.course] || CFG.graphNames?.[i.name] || i.name, ex = r.filter((i) => i.exam), trip = r.find((i) => i.course === '–' && (!ex.length || i.date > ex[ex.length - 1].date)); if (!ex.length || !window.examMap) return;
    let view = LS.get('trailView', 'map'); const sw = el$('<button class="linkish tr-sw"></button>'), show = () => { const m = view === 'map'; el.classList.toggle('map', m); sw.textContent = m ? (ex.length > 8 ? `Show as list (${ex.length - 8} more)` : 'Show as list') : 'Show as map'; el.querySelector('.xm')?.remove(); if (m) el.prepend(window.examMap({ today: DATA.today, exams: ex.slice(0, 8).map((i) => ({ name: short2(i), date: i.date, left: i.left ?? null, share: i.share || 0 })), small: r.filter((i) => !i.exam && i !== trip).map((i) => i.date), trip: trip && { name: trip.item.split(':')[0].replace(/[^\p{L}\d\s-]/gu, '').trim(), date: trip.date }, head: el.head })); };
    el.querySelector('ol').after(sw); sw.addEventListener('click', () => { view = view === 'map' ? 'list' : 'map'; LS.set('trailView', view); show(); }); show();
  }
  const study0 = window.renderStudy;
  window.renderStudy = function () {
    study0();
    const root = $('#study-over'); if (root.hidden) return;
    const t = trail(); if (t) { t.querySelector('[data-far]')?.addEventListener('click', (e) => { t.classList.add('all'); e.target.remove(); }); root.querySelector('#exam-card')?.remove(); root.querySelector('[data-id=exams]')?.remove(); root.prepend(t); trailMap(t); }
    const conn = root.querySelector('#conn-card'); conn?.addEventListener('click', () => conn.classList.toggle('more')); // numbers per course: tap
    const runs = root.querySelector('#loot-study'); if (runs) root.appendChild(runs); // the log of past sessions goes last
  };

  // ---------- Home: every chore as a tile that fills up until it's due ----------
  const home0 = window.renderHome;
  window.renderHome = function () {
    home0();
    const root = $('#p-home'), cards = root.querySelectorAll(':scope > .card'), areas = homeAreas().map((a) => ({ ...a, late: a.since == null || !a.every ? -1 : a.since / a.every })).sort((a, b) => b.late - a.late), ts = trashStats(DATA.habits, DATA.today);
    const state = (DATA.homeMd.match(/\*\*State \(([^)]*)\):\*\*\s*(.*)/) || []);
    const HEX = { gelb: '#f5d23c', papier: '#e5534b', rest: '#8a979d', bio: '#a8713f', weissglas: '#f4f7f7', buntglas: '#43b36b', pfand: '#5cc6e8' };
    const nm = (a) => a.replace(/\s*[(+/].*$/, '').trim().replace(/^[^\p{L}]+/u, '');
    const late = areas.filter((a) => a.cls === 'bad').length;
    cards[0]?.replaceWith(el$(`<section class="ho"><div class="ho-h"><h2>Apartment</h2><button class="card-btn" id="h-log2">Log a chore</button></div>
      <p class="ho-s">${late ? (late > 3 ? `Start with ${esc(nm(areas[0].area).toLowerCase())}, ${late} of ${areas.length} are overdue` : `${late} overdue`) : 'All good'}</p>
      <div class="ho-g">${areas.map((a, i) => { const f = a.since == null ? 1 : a.every ? Math.min(1, a.since / a.every) : Math.min(1, a.since / 7);
        return `<div class="ch ${a.cls}${i < 3 && a.late > 1 ? ' hot' : ''}" style="--f:${f.toFixed(2)}"><b>${a.since == null ? '?' : a.since === 0 ? 'today' : `${a.since}<small>d</small>`}</b><span>${esc(nm(a.area))}</span>${a.every ? `<small>every ${a.every} d</small>` : ''}</div>`; }).join('')}</div>
      ${state[2] ? `<details class="ho-n"><summary>Last note, ${esc(state[1].slice(0, 10))}</summary><p>${esc(strip(state[2]))}</p></details>` : ''}</section>`));
    cards[1]?.replaceWith(el$(`<section class="ho"><div class="ho-h"><h2>Trash</h2><button class="card-btn" id="h-trash2">Took some out</button></div>
      <ul class="bins">${Object.entries(TRASH).map(([k, l]) => { const t = trashLine(ts[k]), s = ts[k];
        return `<li class="${t.cls}" aria-label="${esc(l)}: ${esc(t.txt)}"><i style="background:${HEX[k] || 'var(--muted)'}"></i><span>${esc(l.replace(/^\S+\s/, '').replace(/ \(.*\)$/, ''))}</span><small>${!s ? '–' : s.left != null ? (s.left < 0 ? `${-s.left} d late` : s.left === 0 ? 'today' : `in ${s.left} d`) : agoTxt(s.ago)}</small></li>`; }).join('')}</ul></section>`));
    $('#h-log2')?.addEventListener('click', () => openHome()); $('#h-trash2')?.addEventListener('click', () => openTrash());
    root.querySelectorAll('.stock').forEach((d) => d.removeAttribute('open')); // closed: the list is long, "Use soon" shows what matters
  };

  // ---------- Notes: words instead of coloured dots + legend ----------
  const notes0 = window.renderNotes;
  window.renderNotes = function () {
    notes0();
    const root = $('#p-notes'), W = { active: 'Active', open: 'New', parked: 'Filed', done: 'Done' };
    root.querySelectorAll('.note-filter button').forEach((b) => { b.innerHTML = `${W[b.dataset.f]} <small>${(b.textContent.match(/\d+/) || [0])[0]}</small>`; });
    root.querySelector('.note-filter + .sub')?.remove();
    root.querySelectorAll('.n-where').forEach((p) => { p.textContent = p.textContent.replace(/^\s*(🔵|✅)\s*/u, '→ '); });
  };

  // ---------- sheets take the colour of their area ----------
  const open0 = openSheet;
  let opener = null; // the focus goes back to where the sheet was opened from
  const close0 = closeSheet;
  closeSheet = function () { close0(); if (opener?.isConnected) opener.focus({ preventScroll: true }); opener = null; };
  openSheet = function (title, html, w) { if (sheet().hidden) opener = document.activeElement === document.body ? null : document.activeElement; sheet().style.removeProperty('--accent'); open0(title, html, w); sheet().scrollTop = 0; if (!sheet().contains(document.activeElement)) { const c = sheet().querySelector('[data-close]'); c?.focus({ preventScroll: true, focusVisible: false }); } };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet().hidden) closeSheet(); });
  const detail0 = openDetail;
  openDetail = function (id) { detail0(id); sheet().style.setProperty('--accent', AREA_OF(id)); };
  window.openDetail = openDetail;

  $('#s-agent').addEventListener('click', () => { $('#close-settings').click(); $('#open-agent').click(); });
  document.documentElement.classList.remove('boot');
  if (tab) showTab(tab, true); else render();
})();
