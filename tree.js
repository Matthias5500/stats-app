// Passive tree v2 (readable): overview of a course's blocks → one block at a time as a top-down skill tree.
// Nodes are labelled pills (full names, always readable), basics on top, lines = prerequisites inside the block,
// prerequisites from other blocks as small chips on top. Pure renderer: LootTree.render(root, { nodes, boss, onOpen }).
// nodes: [{ id, title, course, topic, status, needs:[id] }] (one or more courses) · boss: loot.json boss or null.
(() => {
  const LIT = new Set(['🟡', '🟢']);
  const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const blockKey = (t) => (t.match(/^(B\d+|[A-Z]\d+)\b/) || [null, t])[1];
  const blockName = (t) => t.replace(/\s*\(.*$/, '');
  const WORD = { '🟢': 'mastered', '🟡': 'can do', '🔴': 'started', '✨': 'unlockable', '⬛': 'locked' };
  const CLS = { '🟢': 'g', '🟡': 'y', '🔴': 'r', '✨': 'u', '⬛': 'x' };

  function stateOf(n, byId) {
    if (LIT.has(n.status) || n.status === '🔴') return n.status;
    return n.needs.every((id) => !byId.has(id) || LIT.has(byId.get(id).status)) ? '✨' : '⬛';
  }
  const kindOf = (boss, n) => (boss?.keystones?.includes(n.title) ? 'keystone' : boss?.notables?.includes(n.title) ? 'notable' : '');
  const mark = (k) => (k === 'keystone' ? '◆ ' : k === 'notable' ? '★ ' : '');

  function render(root, opt) {
    const st = { course: opt.course, block: opt.block || null, sel: null };
    const all = opt.nodes || [];
    const courses = [...new Set(all.map((n) => n.course))].sort();
    if (!courses.includes(st.course)) st.course = (opt.boss && courses.includes(opt.boss.course)) ? opt.boss.course : courses[0];
    const byId = new Map(all.map((n) => [n.id, n]));

    const draw = () => {
      const ns = all.filter((n) => n.course === st.course);
      const boss = opt.bosses?.find((b) => b.course === st.course) || null;
      const S = new Map(ns.map((n) => [n.id, stateOf(n, byId)]));
      const blocks = [...new Set(ns.map((n) => n.topic))].sort((a, b) => blockKey(a).localeCompare(blockKey(b), undefined, { numeric: true }));
      const count = (list) => ({ lit: list.filter((n) => LIT.has(n.status)).length, red: list.filter((n) => n.status === '🔴').length, open: list.filter((n) => S.get(n.id) === '✨').length, n: list.length });
      const score = ns.reduce((a, n) => a + (n.status === '🟢' ? 1 : n.status === '🟡' ? 0.5 : 0), 0);
      const pct = ns.length ? Math.round((100 * score) / ns.length) : 0;
      const bar = (c) => `<div class="tv-bar"><i class="y" style="width:${(100 * c.lit) / (c.n || 1)}%"></i><i class="r" style="width:${(100 * c.red) / (c.n || 1)}%"></i><i class="u" style="width:${(100 * c.open) / (c.n || 1)}%"></i></div>`;
      let h = `<div class="tv-courses">${courses.map((c) => `<button class="tv-chip ${c === st.course ? 'on' : ''}" data-course="${E(c)}">${E(c)}</button>`).join('')}</div>`;
      if (boss) h += `<div class="tv-boss"><div class="tv-boss-t"><b>👹 ${E(boss.name)}</b><span>${pct} % ready · ${E(opt.when?.(boss) || '')}</span></div><div class="tv-bar big"><i class="y" style="width:${pct}%"></i></div></div>`;
      if (!st.block || !blocks.includes(st.block)) {
        st.block = null;
        const c = count(ns);
        h += `<p class="tv-sub">${c.lit} lit · ${c.red} started · ${c.open} ✨ ready to unlock · ${c.n - c.lit - c.red - c.open} locked. Tap a block.</p><div class="tv-grid">`;
        for (const b of blocks) {
          const list = ns.filter((n) => n.topic === b), k = count(list);
          const stars = list.filter((n) => kindOf(boss, n));
          h += `<button class="tv-block" data-block="${E(b)}"><span class="tv-bt">${E(blockName(b))}</span>${bar(k)}
            <span class="tv-bs">${k.lit}/${k.n} lit${k.red ? ` · ${k.red} 🔴` : ''}${k.open ? ` · ${k.open} ✨` : ''}</span>
            ${stars.length ? `<span class="tv-stars">${stars.map((n) => `<span class="tv-star s-${CLS[S.get(n.id)]}">${mark(kindOf(boss, n))}${E(n.title)}</span>`).join('')}</span>` : ''}</button>`;
        }
        h += '</div>';
        root.innerHTML = h;
      } else {
        const list = ns.filter((n) => n.topic === st.block), inB = new Set(list.map((n) => n.id));
        const i = blocks.indexOf(st.block);
        // depth inside the block only (outside prerequisites become chips on top)
        const depth = new Map(list.map((n) => [n.id, 0]));
        for (let r = 0; r < 10; r++) for (const n of list) for (const p of n.needs) if (inB.has(p)) depth.set(n.id, Math.max(depth.get(n.id), Math.min(depth.get(p) + 1, 9)));
        const layers = [];
        for (const n of list) (layers[depth.get(n.id)] ||= []).push(n);
        const order = new Map();
        layers.forEach((L, d) => {
          if (d) L.sort((a, b) => avg(a) - avg(b));
          L.forEach((n, j) => order.set(n.id, j / Math.max(1, L.length - 1)));
          function avg(n) { const ps = n.needs.filter((p) => order.has(p)); return ps.length ? ps.reduce((s, p) => s + order.get(p), 0) / ps.length : 0.5; }
        });
        const outside = [...new Set(list.flatMap((n) => n.needs.filter((p) => !inB.has(p) && byId.has(p))))].map((p) => byId.get(p));
        const k = count(list);
        h += `<div class="tv-nav"><button class="tv-chip" data-back>‹ All blocks</button><button class="tv-chip" data-step="-1" ${i ? '' : 'disabled'}>‹</button><b>${E(blockName(st.block))}</b><button class="tv-chip" data-step="1" ${i < blocks.length - 1 ? '' : 'disabled'}>›</button></div>
          <p class="tv-sub">${k.lit}/${k.n} lit · ${k.open} ✨ ready to unlock · top = basics, arrows go down to what builds on them.</p>
          <div class="tv-tree">`;
        if (outside.length) h += `<div class="tv-row tv-ext"><span class="tv-lab">from other blocks</span>${outside.map((n) => `<span class="tv-pill ext s-${CLS[stateOf(n, byId)]}" data-id="${E(n.id)}">${E(n.status === '⬛' ? '' : n.status)} ${E(n.title)} <small>${E(blockKey(n.topic))}</small></span>`).join('')}</div>`;
        layers.forEach((L) => {
          h += `<div class="tv-row">${L.map((n) => { const kk = kindOf(boss, n), s = S.get(n.id); return `<button class="tv-pill s-${CLS[s]} ${kk}" data-id="${E(n.id)}"><span>${mark(kk)}${E(n.title)}</span><small>${s} ${WORD[s]}</small></button>`; }).join('')}</div>`;
        });
        h += '<svg class="tv-lines" aria-hidden="true"></svg></div><div class="tv-info" hidden></div>';
        root.innerHTML = h;
        const tree = root.querySelector('.tv-tree'), svg = root.querySelector('.tv-lines');
        const lines = () => {
          const T = tree.getBoundingClientRect();
          svg.setAttribute('width', T.width); svg.setAttribute('height', tree.scrollHeight);
          const pos = new Map([...tree.querySelectorAll('[data-id]')].map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.id, { x: r.left - T.left + r.width / 2, top: r.top - T.top, bot: r.bottom - T.top }]; }));
          let p = '';
          for (const n of list) for (const q of n.needs) {
            const a = pos.get(q), b = pos.get(n.id); if (!a || !b) continue;
            const lit = LIT.has(byId.get(q)?.status), hot = st.sel && (st.sel === n.id || st.sel === q);
            const y1 = a.bot, y2 = b.top, m = (y1 + y2) / 2;
            p += `<path class="${lit ? 'lit' : ''} ${hot ? 'hot' : ''} ${inB.has(q) ? '' : 'ext'}" d="M${a.x},${y1} C${a.x},${m} ${b.x},${m} ${b.x},${y2 - 5}"/><circle class="${lit ? 'lit' : ''} ${hot ? 'hot' : ''}" cx="${b.x}" cy="${y2 - 3}" r="3"/>`;
          }
          svg.innerHTML = p;
        };
        requestAnimationFrame(lines);
        (root._ro ||= new ResizeObserver(() => root.querySelector('.tv-lines') && lines())).observe(tree);
        const info = root.querySelector('.tv-info');
        tree.querySelectorAll('[data-id]').forEach((el) => el.addEventListener('click', () => {
          const n = byId.get(el.dataset.id); st.sel = st.sel === n.id ? null : n.id;
          tree.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
          if (!st.sel) { info.hidden = true; lines(); return; }
          el.classList.add('sel');
          if (!inB.has(n.id)) { st.block = n.topic; st.sel = null; opt.onState?.(st); draw(); return; }
          const s = S.get(n.id), kk = kindOf(boss, n);
          const miss = n.needs.map((id) => byId.get(id)).filter((m) => m && !LIT.has(m.status));
          const next = ns.filter((m) => m.needs.includes(n.id));
          info.hidden = false;
          info.innerHTML = `<button class="tv-x" aria-label="close">✕</button><b>${mark(kk)}${E(n.title)}</b><p>${s} ${WORD[s]}${kk ? ` · ${kk === 'keystone' ? 'Keystone' : 'Notable'}: guaranteed Rare` : ''}</p>
            ${n.needs.length ? `<p>Needs: ${n.needs.map((id) => byId.get(id)).filter(Boolean).map((m) => `${stateOf(m, byId)} ${E(m.title)}`).join(' · ')}</p>` : '<p>No prerequisites: open from the start.</p>'}
            ${s === '⬛' && miss.length ? `<p class="tv-miss">Locked until ${miss.map((m) => E(m.title)).join(', ')} ≥ 🟡, or proof on the spot.</p>` : ''}
            ${next.length ? `<p>Unlocks: ${next.map((m) => E(m.title)).join(' · ')}</p>` : ''}`;
          info.querySelector('.tv-x').addEventListener('click', () => { st.sel = null; info.hidden = true; tree.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); lines(); });
          lines();
        }));
        root.querySelector('[data-back]').addEventListener('click', () => { st.block = null; st.sel = null; opt.onState?.(st); draw(); });
        root.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { st.block = blocks[i + Number(b.dataset.step)]; st.sel = null; opt.onState?.(st); draw(); root.scrollIntoView?.({ block: 'start' }); }));
      }
      root.querySelectorAll('[data-course]').forEach((b) => b.addEventListener('click', () => { st.course = b.dataset.course; st.block = null; opt.onState?.(st); draw(); }));
      root.querySelectorAll('[data-block]').forEach((b) => b.addEventListener('click', () => { st.block = b.dataset.block; opt.onState?.(st); draw(); }));
    };
    draw();
  }
  window.LootTree = { render, stateOf };
})();
