// Today, the practical part (v2.27): one tap for the moment you're in, one text box for everything else, saves by itself.
// Built from what the app was really used for (up, teeth, mood, goodnight, answers), see README.
(function () {
  const ico = window.nextIco, $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // ---------- saves by itself, 8 s after the last change; the pill stays as "save now / see what's in it" ----------
  const WAIT = 8000; let timer = null, failed = 0;
  const typing = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.value !== '' && a.type !== 'checkbox'; };
  const later = (ms = WAIT) => { clearTimeout(timer); timer = setTimeout(auto, ms); };
  async function auto() {
    if (!unsaved().length) return;
    if (saving || !sheet().hidden || typing()) return later(3000); // a save redraws the page: never under his fingers
    const first = unsaved()[0].id; await saveAll();
    failed = unsaved().some((x) => x.id === first) ? failed + 1 : 0; // stays on the phone, tries again after 30 s, 60 s … 5 min
    window.renderSavebar();
    if (unsaved().length) later(failed ? Math.min(300e3, 15e3 * 2 ** failed) : WAIT);
  }
  const wake = () => { if (unsaved().length) later(1500); };
  const stage0 = stage;
  stage = function (item) { userAt = performance.now(); stage0(item); later(); };
  const toast0 = toast;
  toast = function (msg) { toast0(String(msg).replace(' · hit Save to keep it', '').replace(/(\(offline\).*), try Save again\.?$/, '$1, saves when you’re back online.')); };
  addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wake(); tick(); } });
  $('#save-token').addEventListener('click', wake);
  setTimeout(wake, 1500);
  window.renderSavebar = function () {
    const el = $('#savebar'), n = unsaved().length;
    el.innerHTML = n ? `<button class="save-pill" id="save-pill">${saving ? 'Saving…' : failed ? `${n} not saved yet` : `${n} new, saving soon`}</button>` : '';
    $('#save-pill')?.addEventListener('click', openUnsaved);
  };

  // ---------- a redraw from the background (save done, fresh data) waits while there's typed text on the page; his own taps always go through ----------
  let userAt = 0, waitingDraw = false;
  for (const ev of ['click', 'submit', 'popstate']) addEventListener(ev, () => { userAt = performance.now(); }, true);
  const typedText = () => $$('.page:not([hidden]) :is(input:not([type=checkbox], [type=button], [type=range], [type=color]), textarea)').some((f) => f.id !== 'any' && f.value !== f.defaultValue);
  window.holdDraw = () => { if (performance.now() - userAt < 400 || !typedText()) { waitingDraw = false; return false; } waitingDraw = true; window.renderSavebar(); return true; };
  setInterval(() => { if (waitingDraw && !typedText()) { waitingDraw = false; render(); } }, 2000);
  // the big button follows the clock: look again every minute and when the app comes back
  const tick = () => { if (DATA && !document.hidden && !$('#p-today').hidden && !window.viewDay && sheet().hidden && !typing()) { window.renderToday(); window.drawSeason?.($('#season'), DATA.today); } };
  setInterval(tick, 60e3);

  // ---------- a day with everything that's logged or about to be ----------
  const dayNow = (k) => {
    const t = JSON.parse(JSON.stringify(DATA.days[k] || {}));
    for (const it of staged()) if (it.kind === 'habits' && it.op === 'add') it.rows.forEach(([date, time, h, value]) => date === k && habitInto(t, { date, time, habit: h, value }));
    return t;
  };
  const TEETH = [['brush_am', 'brushAm', 'Morning'], ['brush_pm', 'brushPm', 'Evening'], ['floss', 'floss', 'Floss']];
  const face = (n) => `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17"/><path d="M14 16v1M26 16v1M12.5 ${28 - (n - 3) * 1.6}Q20 ${28 + (n - 3) * 3.4} 27.5 ${28 - (n - 3) * 1.6}"/></svg>`;
  const bars = (n) => `<svg viewBox="0 0 40 40" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<path class="${i <= n ? 'f' : ''}" d="M${4 + i * 5.4} ${33}V${31 - i * 4.6}"/>`).join('')}</svg>`;
  const M = ['', 'bad', 'meh', 'okay', 'good', 'great'], E = ['', 'empty', 'low', 'okay', 'high', 'full'];

  // ---------- one sheet closes a day, today or one you forgot ----------
  const hh = (v) => (v ? String(v).padStart(5, '0') : ''); // 7:14 → 07:14, what a time field gives back
  function openDay(k) {
    const t = dayNow(k), live = k === nowKey(), h = hourNow(), pick = { mood: t.mood && String(t.mood), energy: t.energy && String(t.energy) }, on = new Set(), was = { ...pick }, late = live && (h >= 20 || h < 4);
    const scale5 = (id, title, draw, names) => `<h3>${title}</h3><div class="five" data-five="${id}" role="group" aria-label="${title}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-v="${n}" aria-label="${names[n]}">${draw(n)}<small>${names[n]}</small></button>`).join('')}</div>`;
    openSheet(live ? 'Close the day' : `Fill in ${short(k)}`, `<div class="cd">
      <h3>Teeth</h3><div class="three">${TEETH.map(([id, f, l]) => `<button type="button" data-t="${id}" ${t[f] ? 'disabled class="on"' : ''} aria-pressed="${!!t[f]}">${ico('check')}<span>${l}</span></button>`).join('')}</div>
      ${scale5('mood', 'Mood', face, M)}${scale5('energy', 'Energy', bars, E)}
      <div class="bed"><label for="cd-up">Up at</label><input id="cd-up" type="time" value="${hh(t.awake)}"></div>
      <div class="bed"><label for="cd-bed">Asleep at</label>${late ? '<button type="button" id="cd-now">In 15 min</button>' : ''}<input id="cd-bed" type="time" value="${hh(t.asleep)}"></div>
      <label class="any-l" for="cd-any">Anything else?</label><textarea id="cd-any" rows="2" placeholder="Food, money, what you did"></textarea>
      <button class="primary" id="cd-ok">Done</button><button type="button" class="linkish" id="cd-undo">Undo something saved</button></div>`, (r) => {
      const paint = () => { $$('[data-five] button', r).forEach((b) => { const v = pick[b.parentElement.dataset.five] === b.dataset.v; b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); }); $$('[data-t]:not(:disabled)', r).forEach((b) => { b.classList.toggle('on', on.has(b.dataset.t)); b.setAttribute('aria-pressed', on.has(b.dataset.t)); }); };
      $$('[data-five] button', r).forEach((b) => b.addEventListener('click', () => { const f = b.parentElement.dataset.five; pick[f] = pick[f] === b.dataset.v ? undefined : b.dataset.v; navigator.vibrate?.(8); paint(); }));
      $$('[data-t]:not(:disabled)', r).forEach((b) => b.addEventListener('click', () => { on.has(b.dataset.t) ? on.delete(b.dataset.t) : on.add(b.dataset.t); navigator.vibrate?.(8); paint(); }));
      paint();
      r.querySelector('#cd-now')?.addEventListener('click', () => { r.querySelector('#cd-bed').value = clock(Date.now() + 15 * 60e3); navigator.vibrate?.(8); });
      r.querySelector('#cd-undo').addEventListener('click', openEntries);
      r.querySelector('#cd-ok').addEventListener('click', () => {
        const at = clock(Date.now()), rows = [], say = [], time = live ? at : ''; // a day filled in later has no real clock time: leave it empty
        for (const [id, , l] of TEETH) if (on.has(id)) { rows.push([k, time, id, '1']); say.push(MOUTH[id]); }
        const up = r.querySelector('#cd-up').value; if (up && up !== hh(t.awake)) { rows.push([k, time, 'awake', up]); say.push(`awake ${up}`); }
        const b = r.querySelector('#cd-bed').value; if (b && b !== hh(t.asleep)) { rows.push([k, time, 'asleep', b]); say.push(`goodnight ${b}`); }
        for (const f of ['mood', 'energy']) if (pick[f] && pick[f] !== was[f]) { rows.push([k, time, f, pick[f]]); say.push(`${f} ${pick[f]}`); }
        const txt = r.querySelector('#cd-any').value.trim();
        closeSheet();
        if (txt) note(live ? txt : `(for ${k}) ${txt}`);
        if (rows.length) stage({ kind: 'habits', op: 'add', rows, label: (live ? '' : `${short(k)}: `) + say.join(' · ') });
        LS.set('dayClosed', k);
      });
    });
  }
  window.openDay = openDay;
  BUTTONS.find((b) => b.id === 'night').act = () => openDay(hourNow() >= 4 && hourNow() < 12 ? addDays(nowKey(), -1) : nowKey());

  const note = (text) => stage({ kind: 'notes', op: 'add', rows: [[nowKey(), clock(Date.now()), 'dump', text, '']], label: `💭 ${text.slice(0, 40)}` });

  function openUp() {
    openSheet('When did you get up?', '<label for="up-t">Time</label><input id="up-t" type="time"><button class="primary" id="up-ok">Done</button>', (r) => r.querySelector('#up-ok').addEventListener('click', () => {
      const v = r.querySelector('#up-t').value; if (!v) return; closeSheet(); habit('awake', v, `awake ${v}`); }));
  }

  // ---------- the moment: at most one big button + one small "yesterday" line ----------
  function moment() {
    const h = hourNow(), k = nowKey(), t = dayNow(k), y = addDays(k, -1), yd = dayNow(y);
    const gaps = [!yd.mood && 'mood', !(yd.brushAm && yd.brushPm) && 'teeth', !yd.asleep && 'sleep'].filter(Boolean);
    let s = '';
    if (h >= 4 && h < 13 && !t.awake) s += `<div class="mo"><button class="mo-b" data-mo="up">${ico('awake')}<span>I’m up</span><b>${clock(Date.now())}</b></button><button class="mo-s" data-mo="earlier">Earlier</button></div>`;
    else if ((h >= 20 || h < 4) && !(t.mood && t.asleep)) s += `<div class="mo"><button class="mo-b night" data-mo="close">${ico('night')}<span>Close the day</span></button></div>`;
    if (gaps.length && LS.get('skipDay', '') !== y && (h >= 4 && h < 20)) s += `<div class="mo-y"><button data-mo="yest">Yesterday is missing ${gaps.join(', ')}<b>Fill in</b></button><button class="x" data-mo="skip" aria-label="Skip yesterday">✕</button></div>`;
    return s;
  }
  // ---------- nearly done: at most one line, only when a real goal is close, and it says what's left, not what's done (goal gradient, Nunes + Drèze 2006) ----------
  // no invented head start and nothing when he's far away: a line that's always there would just be nagging
  function near(D, t, today, h) {
    const wd = (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7, wk = span(addDays(today, -wd), today), g = CFG.updateGoals || {}, s = (n) => (n === 1 ? '' : 's');
    const miss = [!t.brushAm && 'am', !t.brushPm && 'pm', !t.floss && 'floss'].filter(Boolean);
    if ((h >= 20 || h < 4) && miss.length === 1 && miss[0] !== 'am') return { ic: 'mouth', a: 'habits', f: 2 / 3, text: miss[0] === 'floss' ? 'Only floss to go today' : 'Only brushing to go today', open: 'mouth' };
    const m = Math.round(D.days[today]?.study || 0), goal = [60, 120, 180].find((x) => m < x);
    if (goal && m >= goal / 2 && goal - m <= 30) return { ic: 'study', a: 'study', f: m / goal, text: `Only ${goal - m} min to ${goal / 60} h of study`, open: 'study' };
    const W = [['gym', 'gym', wk.filter((d) => D.days[d]?.gym).length, 'gym session', 'training', !!t.gym], ['run', 'run', wk.filter((d) => D.days[d]?.run).length, 'run', 'training', !!t.run], ['weight', 'weigh', new Set((D.weights || []).filter((r) => wk.includes(r.date)).map((r) => r.date)).size, 'weigh-in', 'weight', (D.weights || []).some((r) => r.date === today)]]
      .map(([ic, key, have, name, open, done]) => ({ ic, a: 'body', have, goal: g[key] || 0, name, open, days: 7 - wd - (done ? 1 : 0) })).filter((x) => x.goal > 1 && x.have >= x.goal / 2 && x.goal - x.have === 1 && x.days >= 1);
    if (W.length) { const x = W.sort((p, q) => q.have / q.goal - p.have / p.goal)[0]; return { ic: x.ic, a: x.a, f: x.have / x.goal, text: `1 ${x.name} to go this week`, open: x.open }; }
    const st = streakInfo(D.days, today), left = st.best + 1 - st.cur; if (st.cur >= 3 && left >= 1 && left <= 3) return { ic: 'flame', a: 'study', f: st.cur / (st.best + 1), text: `${left} day${s(left)} to your longest streak`, open: 'streak' };
    const n = (D.lights?.runs || []).reduce((q, r) => q + r[1], 0) / 60, next = (Math.floor(n / 100) + 1) * 100; if (n >= 50 && next - n <= 10) return { ic: 'study', a: 'study', f: n / next, text: `${Math.ceil(next - n)} h to ${next} hours of study`, open: 'study' };
    return null;
  }
  window.nearGoal = near;
  const nearHtml = () => { const k = nowKey(), x = near(DATA, { ...(DATA.days[k] || {}), ...dayNow(k) }, k, hourNow()); return x ? `<button class="near" data-near="${x.open}" style="--a:var(--c-${x.a});--f:${x.f.toFixed(2)}">${ico(x.ic)}<span>${x.text}</span></button>` : ''; };
  // the four buttons used most in the last 30 days, the rest behind ＋
  function top4() {
    const since = addDays(nowKey(), -30), n = {}, hit = (id, l) => { n[id] = (l || []).filter((r) => r.date >= since).length; };
    const H = (re) => (DATA.habits || []).filter((r) => re.test(r.habit));
    hit('mouth', H(/^(brush|floss)/)); hit('shower', H(/^shower/)); hit('caffeine', H(/^caffeine/)); hit('home', H(/^(dishes|laundry|floor|trash)/)); hit('piano', DATA.piano); hit('run', DATA.runs); hit('weight', DATA.weightRows); hit('spend', DATA.spends);
    n.gym = new Set((DATA.gym || []).filter((r) => r.date >= since).map((r) => r.date)).size; n.food = (DATA.notes || []).filter((r) => r.kind === 'food' && r.date >= since).length;
    const f = favs().filter((id) => id !== 'dump' && id !== 'night' && id !== 'awake'), t = todayView();
    const liveOnes = BUTTONS.filter((b) => b.live?.(t)).map((b) => b.id); // a running workout or piano timer always stays in reach
    return [...new Set([...liveOnes, ...f.sort((a, b) => (n[b] || 0) - (n[a] || 0))])].slice(0, 4);
  }
  let draft = sessionStorage.draft || ''; // survives a reload after an app update
  window.renderToday = function () {
    const el = $('#today'); if (!el || !DATA || !CFG.files) return;
    const t = todayView(), waiting = pendingNotes(), had = document.activeElement?.id === 'any';
    el.innerHTML = `${moment()}
      <form class="any" id="any-f"><input id="any" type="text" enterkeyhint="send" autocomplete="off" aria-label="Type anything" placeholder="Type anything: lunch, 12 € Spar, idea"><button aria-label="Send">${ico('send')}</button></form>
      <div class="quick q4">${top4().map((id) => btnHtml(BUTTONS.find((b) => b.id === id), t)).join('')}<button id="q-more" class="plus" aria-label="More">＋</button></div>${nearHtml()}
      <button class="linkish nb" id="to-notes">${waiting ? `${waiting} note${waiting === 1 ? '' : 's'} waiting for boss` : 'Notes board'}</button>`;
    wireButtons(el); $('#q-more').addEventListener('click', openMore);
    const a = $('#any'); a.value = draft; a.addEventListener('input', () => { draft = sessionStorage.draft = a.value; }); if (had) a.focus({ preventScroll: true });
    $('#any-f').addEventListener('submit', (e) => { e.preventDefault(); const v = a.value.trim(); if (!v) return; draft = sessionStorage.draft = ''; a.value = ''; note(v); });
    $('#to-notes').addEventListener('click', () => document.querySelector('.nav [data-tab=notes]').click());
    el.querySelector('[data-near]')?.addEventListener('click', (e) => window.openDetail(e.currentTarget.dataset.near));
    const DO = { up: () => habit('awake', clock(Date.now()), `awake ${clock(Date.now())}`), earlier: openUp, close: () => openDay(nowKey()), yest: () => openDay(addDays(nowKey(), -1)), skip: () => { LS.set('skipDay', addDays(nowKey(), -1)); render(); } };
    $$('[data-mo]', el).forEach((b) => b.addEventListener('click', () => DO[b.dataset.mo]()));
  };
})();
