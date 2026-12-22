// Daily update as tiles (v2.22): on top of Today, nothing to open. The numbers (yesterday, sleep, study bars, week) are worked out here from the data;
// update.json (written every morning) only brings what the app can't know:
// { v: 2, date, generated, headline, big: { emoji, text }, focus: [{ text, meta }], news: [{ emoji, text, tone }], needs: [{ emoji, text, due, tone }], note }
// Every field is optional; an empty one draws no tile. Files without v: 2 (before 23.12.2026) keep the old text view (renderUpdate in app.js).
(() => {
  const FACE = ['', '😞', '🙁', '😐', '🙂', '😄'], TONE = { good: 'good', warn: 'warn', bad: 'bad' };
  const box = (cls, open, html) => open ? `<button class="u-t ${cls}" data-open="${open}">${html}</button>` : `<div class="u-t ${cls}">${html}</div>`;
  const lab = (t) => `<span class="u-l">${t}</span>`;
  const doneNote = (k, text) => [...(DATA.notes || []), ...staged().filter((i) => i.kind === 'notes' && i.op === 'add').map((i) => ({ date: i.rows[0][0], kind: i.rows[0][2], text: i.rows[0][3] }))]
    .some((n) => n.kind === 'done' && n.date === k && n.text === text);

  function yesterdayTile(k) {
    const d = DATA.days[k] || {};
    if (d.score == null && !d.mood && !d.energy) return '';
    return box('', 'score', `${lab('Yesterday')}${d.score != null ? `<span class="u-n" style="color:${scoreColor(d.score)}">${d.score}<small>/10</small></span>` : ''}
      ${d.mood || d.energy ? `<span class="u-e">${d.mood ? FACE[d.mood] : ''}${d.energy ? `<i>⚡${d.energy}</i>` : ''}</span>` : ''}`);
  }
  function sleepTile(k) { // the night that ended on day k
    const from = DATA.days[addDays(k, -1)]?.asleep, to = DATA.days[k]?.awake, h = nightOf(k);
    if (!from) return '';
    const c = h == null ? 'var(--accent)' : h >= 7 ? 'var(--good)' : h >= 6 ? 'var(--warn)' : 'var(--bad)', L = 173; // arc length
    return box('', 'sleep', `${lab('Sleep')}<svg class="u-arc" viewBox="0 0 120 84" aria-hidden="true"><g fill="none" stroke-width="11" stroke-linecap="round"><path d="M20 74A46 46 0 1 1 100 74" stroke="var(--line)"/>
      ${h == null ? '' : `<path d="M20 74A46 46 0 1 1 100 74" stroke="${c}" stroke-dasharray="${Math.round(L * Math.min(1, h / 8))} 400"/>`}</g>
      <text x="60" y="56" text-anchor="middle" class="u-at">${h == null ? '🌙' : `${Math.round(h * 2) / 2} h`}</text></svg><span class="u-s">${esc(from)} → ${esc(to || '…')}</span>`);
  }
  function studyTile(k) { // 7 days up to yesterday
    const ks = span(addDays(k, -7), addDays(k, -1)), v = ks.map((d) => DATA.days[d]?.study || 0), top = Math.max(...v, 60);
    return box('w', 'study', `<span class="u-row">${lab('Study, last 7 days')}<b>${Math.round(v.reduce((a, b) => a + b, 0) / 60)} h</b></span>
      <span class="u-bars">${v.map((m) => `<i class="${m < 5 ? 'z' : ''}" style="height:${m < 5 ? 5 : Math.max(8, Math.round((m / top) * 100))}%"></i>`).join('')}</span>
      <span class="u-days">${ks.map((d) => `<i>${short(d).slice(0, 2)}</i>`).join('')}</span>`);
  }
  function weekTile(k) { // mouth = yesterday, the rest = this week so far (Mon →)
    const y = DATA.days[addDays(k, -1)] || {}, wd = (new Date(k + 'T12:00:00Z').getUTCDay() + 6) % 7, wk = span(addDays(k, -wd), k), g = CFG.updateGoals || {};
    const n = (f) => wk.filter((d) => DATA.days[d]?.[f]).length, w = new Set((DATA.weights || []).filter((r) => wk.includes(r.date)).map((r) => r.date)).size;
    const cell = (ic, on, txt, cls, name) => `<span class="${on ? 'on' : ''}" role="img" aria-label="${name}"><b>${ic}</b><i class="${cls}">${txt}</i></span>`;
    const yes = (ic, v, name) => cell(ic, v, v ? '✓' : '✗', v ? 'good' : 'bad', `${name} yesterday: ${v ? 'yes' : 'not logged'}`);
    const of = (ic, v, goal, name) => (goal ? cell(ic, v > 0, `${v}/${goal}`, v >= goal ? 'good' : '', `${name} this week: ${v} of ${goal}`) : '');
    return box('w u-week', null, yes('🪥', y.brushAm || y.brushPm, 'brushed') + yes('🧵', y.floss, 'flossed') + of('🏋️', n('gym'), g.gym, 'gym') + of('🏃', n('run'), g.run, 'runs') + of('⚖️', w, g.weigh, 'weigh-ins'));
  }

  // all tiles of one update; k = its day
  function tiles(u, k, live) {
    const fresh = u && u.v === 2 && u.date === k, f = fresh ? (u.focus || []).slice(0, 3) : [];
    return `<div class="u-grid">
      ${fresh && u.big?.text ? `<div class="u-t w u-big"><b>${esc(u.big.emoji || '🎉')}</b><span>${md(u.big.text)}</span></div>` : ''}
      ${f.length ? `<div class="u-t w u-hero">${lab('Today')}${f.map((x, i) => { const on = doneNote(k, x.text); return `<button class="u-do${on ? ' on' : ''}" data-tick="${i}" ${live && !on ? '' : 'disabled'} aria-label="${on ? 'Done' : 'Tick off'}: ${esc(x.text)}"><i>${on ? '✓' : ''}</i><span>${md(x.text)}</span>${x.meta ? `<small>${md(x.meta)}</small>` : ''}</button>`; }).join('')}</div>`
        : live && !fresh ? `<div class="u-t w u-wait">${lab('Today')}<span>☕ Fresh update comes at about 7:00</span></div>` : ''}
      ${fresh && u.news?.length ? `<div class="w u-news">${u.news.slice(0, 4).map((n) => `<span class="${TONE[n.tone] || ''}">${esc(n.emoji || '')} ${md(n.text)}</span>`).join('')}</div>` : ''}
      ${yesterdayTile(addDays(k, -1))}${sleepTile(k)}${studyTile(k)}${weekTile(k)}
      ${fresh && u.needs?.length ? `<div class="u-t w">${lab('Needs you')}${u.needs.slice(0, 4).map((n) => `<span class="u-need"><b>${esc(n.emoji || '•')}</b><span>${md(n.text)}</span>${n.due ? `<small class="${TONE[n.tone] || ''}">${esc(n.due)}</small>` : ''}</span>`).join('')}</div>` : ''}
      ${fresh && u.note ? `<p class="w u-note">${md(u.note)}</p>` : ''}</div>`;
  }
  const wire = (el) => el.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => openDetail(b.dataset.open)));

  window.updateTiles = tiles; window.wireUpdateTiles = wire;
  window.drawUpdateTiles = (el) => {
    const u = DATA.update, k = DATA.today;
    el.innerHTML = tiles(u, k, true) + (DATA.updateDates?.length ? '<button class="u-old" id="u-old">Older updates</button>' : '');
    if (u?.generated) LS.set('seenUpdate', u.generated);
    wire(el);
    // a tick = a note of kind "done" (already resolved), so boss sees it at the next check-in; undo via ＋ → Undo
    el.querySelectorAll('[data-tick]').forEach((b) => b.addEventListener('click', () => {
      const x = u.focus[Number(b.dataset.tick)];
      stage({ kind: 'notes', op: 'add', rows: [[k, clock(Date.now()), 'done', x.text, '✅ ticked in the app']], label: `✓ ${x.text.replace(/\*\*/g, '').slice(0, 40)}` });
      render();
    }));
    $('#u-old')?.addEventListener('click', () => { updShown = null; openSheet('Daily update', '<section id="update" class="update"></section>', () => renderUpdate()); });
  };
})();
