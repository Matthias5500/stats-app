// Exam card (Study tab, v2.21): do all dated exams + hand-ins still fit, what to do today, one bar per exam.
// Everything personal comes from stats.json → examCard { start, end, hoursPerDay, avgAfterDays, since, skip: [course], names: {course: short}, tags: {tag: course}, move: [{ course, next, note }] }
// and from the deadline table + topic tables of the tracker. No examCard in the config, or no exam left in the window → no card.
(() => {
  const EXAM = /\bexam\b/i, PTS = { '🟢': 1, '🟡': 0.5, '⬜': 0, '🔴': 0 };
  const sumH = (l) => l.reduce((a, b) => a + b, 0);

  // learned share of a course's topic tables in the tracker (🟢 1, 🟡 ½; weighted by "(3 h)" in the topic name). null = no topic list
  function learned(md, course) {
    let on = false, w = 0, p = 0;
    for (const l of md.split('\n')) {
      if (/^## /.test(l)) { on = l.slice(3).startsWith(course); continue; }
      if (!on || !l.startsWith('|')) continue;
      const c = l.split('|').map((s) => s.trim()), s = Object.keys(PTS).find((e) => (c[2] || '').startsWith(e));
      if (!s) continue;
      const h = Number((/\((\d+(?:\.\d+)?) h\)/.exec(c[1]) || [])[1]) || 1;
      w += h; p += h * PTS[s];
    }
    return w ? p / w : null;
  }

  // the numbers, no HTML. deadlines: [{ date, item, course, effort, done }], days: { key: { study, courses } } (minutes)
  function examPlan({ cfg, md, deadlines, days, today }) {
    const inWin = deadlines.filter((d) => d.date >= cfg.since && d.date <= cfg.end && d.course && !(cfg.skip || []).includes(d.course) && /\d/.test(d.effort || ''));
    const spent = {}; // hours per course since the card started
    for (const [k, d] of Object.entries(days)) if (k >= cfg.since) for (const [c, m] of Object.entries(d.courses || {})) { const n = (cfg.tags || {})[c] || c; spent[n] = (spent[n] || 0) + m / 60; }
    const items = inWin.map((d) => ({ ...d, need: parseFloat(d.effort.match(/\d+(\.\d+)?/)[0]), exam: EXAM.test(d.item), name: (cfg.names || {})[d.course] || d.course }))
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const i of items) {
      const f = i.exam ? learned(md, i.course) : null;
      if (f != null) { // the estimate counts from where the course stood when the card started
        const base = Math.min(0.99, (cfg.base || {})[i.course] || 0);
        i.share = Math.max(0, Math.min(1, (f - base) / (1 - base))); i.by = 'topics';
      } else { // no topic list: the course's study hours, earliest date first
        const h = Math.min(i.need, spent[i.course] || 0); spent[i.course] = (spent[i.course] || 0) - h; i.share = h / i.need; i.by = 'hours';
      }
      i.left = i.need * (1 - i.share);
    }
    const open = items.filter((i) => i.date >= today && !i.done);
    // hours a day: the plan's number, after a while his real average (full days since the start, at most the last 14)
    const past = daysBetween(cfg.start, today), real = past >= (cfg.avgAfterDays || 7);
    const from = real && past > 14 ? addDays(today, -14) : cfg.start;
    const perDay = real ? sumH(span(from, addDays(today, -1)).map((k) => (days[k]?.study || 0) / 60)) / daysBetween(from, today) : cfg.hoursPerDay;
    const doneToday = (days[today]?.study || 0) / 60, running = today >= cfg.start;
    const cap = (date) => { // hours before that day
      const first = running ? today : cfg.start; if (date <= first) return 0;
      return daysBetween(first, date) * perDay - (running ? Math.min(perDay, doneToday) : 0);
    };
    // worst point: everything due up to a date has to fit in the hours before it
    const slack = (list) => { let need = 0, min = Infinity; for (const i of [...list].sort((a, b) => a.date.localeCompare(b.date))) { need += i.left; min = Math.min(min, cap(i.date) - need); } return min; };
    const ahead = open.filter((i) => i.date > today); // on the exam day itself its hours can't be made up any more
    const free = ahead.length ? slack(ahead) : 0;
    let move = null;
    if (free < 0) for (const m of cfg.move || []) {
      const it = ahead.find((i) => i.exam && i.course === m.course); if (!it || m.next <= it.date) continue;
      const after = slack(ahead.flatMap((i) => (i !== it ? [i] : m.next <= cfg.end ? [{ ...i, date: m.next }] : [])));
      if (after > free + 1) { move = { ...m, name: it.name, after }; break; }
    }
    // today: the plan's hours, nearest date first
    const plan = []; let h = running ? Math.max(0, (real ? Math.max(perDay, 1) : perDay) - doneToday) : 0;
    for (const i of open) { if (h < 0.25) break; const t = Math.min(h, i.left); if (i.date > today && t >= 0.25) { plan.push({ ...i, h: t }); h -= t; } }
    return { today, items, open, exams: open.filter((i) => i.exam), small: open.filter((i) => !i.exam && i.left > 0.05), free, move, perDay, real, running, doneToday, plan, bonus: ahead.find((i) => i.exam && i.left > 0.05) };
  }

  const H = (h) => (h >= 10 ? String(Math.round(h)) : String(Math.round(h * 2) / 2)) + ' h';
  const D = (k) => new Date(k + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const label = (i) => (i.exam ? `${i.name} exam` : i.item);

  function card(p, cfg) {
    const over = -p.free, tone = over >= 0.5 ? 'bad' : p.free < 8 ? 'warn' : 'good';
    const verdict = over >= 0.5 ? `About ${H(over)} too much` : p.free < 8 ? 'Just fits' : 'It all fits';
    const pace = p.real ? `at your real ${H(p.perDay)} a day` : `at ${H(p.perDay)} a day${p.running ? '' : ` from ${D(cfg.start)}`}`;
    const now = p.running
      ? (p.plan.length ? p.plan.map((i) => `${H(i.h)} ${esc(label(i))} (${D(i.date)})`).join(', then ') : 'done, nothing left for today') + (p.doneToday >= 0.25 ? ` · ${H(p.doneToday)} done` : '')
      : `nothing planned, it’s the holidays.${p.bonus ? ` Bonus if you feel like it: ${esc(label(p.bonus))}` : ''}`;
    const el = document.createElement('article'); el.className = 'card'; el.id = 'exam-card';
    el.innerHTML = `<h2>${esc(cfg.title || 'Exams')}</h2>
      <p class="ex-verdict ${tone}">${verdict}</p><p class="ex-pace">${over >= 0.5 ? 'to fit everything in ' : p.free >= 0.5 ? `${H(p.free)} spare ` : ''}${pace}</p>
      <p class="ex-today"><b>Today:</b> ${now}</p>
      ${p.exams.map((i) => `<div class="conn-row"><div class="conn-top"><span>${esc(i.name)} <small>${D(i.date)}</small></span><span>${i.date === p.today ? 'today!' : i.left < 0.05 ? 'done' : `${H(i.left)} left`}</span></div>
        <div class="conn-bar"><i class="b" style="width:${Math.round(i.share * 100)}%"></i></div></div>`).join('')}
      ${p.small.length ? `<details class="ex-small"><summary>+ ${p.small.length} smaller thing${p.small.length > 1 ? 's' : ''} · ${H(sumH(p.small.map((i) => i.left)))}</summary>
        <ul class="list">${p.small.map((i) => `<li><span>${esc(i.item)} <small>${D(i.date)}</small></span><span>${H(i.left)}</span></li>`).join('')}</ul></details>` : ''}
      ${p.move ? `<p class="ex-move"><b>I’d move ${esc(p.move.name)} to ${D(p.move.next)}.</b> ${p.move.after < -0.5 ? `Still about ${H(-p.move.after)} too much after that.` : 'Then it fits.'}${p.move.note ? ' ' + esc(p.move.note) : ''} Your call.</p>` : ''}`;
    return el;
  }

  window.examPlan = examPlan;
  window.examCard = (data, cfg) => {
    if (!cfg?.start || !cfg.end || !cfg.since) return null;
    const p = examPlan({ cfg, md: data.trackerMd || '', deadlines: data.allDeadlines || [], days: data.days || {}, today: data.today });
    return p.exams.length ? card(p, cfg) : null;
  };
})();
