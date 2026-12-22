// Exam card maths (plan.js) without a browser: made-up tracker + config. Run: node tools/plan-check.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const addDays = (k, n) => { const d = new Date(k + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const span = (a, b) => { const o = []; for (let k = a; k <= b; k = addDays(k, 1)) o.push(k); return o; };
const window = {}; new Function('window', 'addDays', 'daysBetween', 'span', readFileSync(new URL('../plan.js', import.meta.url), 'utf8'))(window, addDays, daysBetween, span);
const cfg = { since: '2030-01-01', start: '2030-01-08', end: '2030-02-10', hoursPerDay: 4, avgAfterDays: 7, skip: ['Skip'], tags: { a: 'Alpha' }, move: [{ course: 'Beta', next: '2030-03-01' }] };
const ex = (date, course, effort, item = 'Exam', done = false) => ({ date, course, effort, item, done });
const run = (o) => window.examPlan({ cfg, md: '', days: {}, today: '2030-01-01', deadlines: [], ...o });
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} ≠ ${b}`);

let p = run({ deadlines: [ex('2030-01-13', 'Alpha', '20 h'), ex('2030-01-18', 'Beta', '30 h'), ex('2030-01-12', 'Skip', '99 h'), ex('2030-03-05', 'Late', '99 h'), ex('2030-01-15', 'Alpha', '–', 'Talk')] });
assert.equal(p.open.length, 2, 'skipped, late and effort-less rows stay out');
near(p.free, 40 - 50, 'before the start: 10 days × 4 h − 50 h'); assert.equal(p.move.name, 'Beta'); near(p.move.after, 0, 'after the move'); assert.equal(p.plan.length, 0, 'no plan in the holidays');
// an early crunch counts although the total fits
p = run({ deadlines: [ex('2030-01-10', 'Alpha', '20 h'), ex('2030-02-08', 'Beta', '10 h')] }); near(p.free, 8 - 20, 'worst date wins'); assert.equal(p.move, null, 'moving Beta does not help');
// hours: course alias, holiday bonus, one course shared by two rows (earliest first)
p = run({ deadlines: [ex('2030-01-13', 'Alpha', '4 h'), ex('2030-01-20', 'Alpha', '10 h')], days: { '2030-01-03': { study: 360, courses: { a: 360 } }, '2029-12-20': { study: 600, courses: { a: 600 } } } });
near(p.items[0].left, 0, 'first row filled'); near(p.items[1].left, 8, 'rest goes to the next');
// topics: 🟢 1, 🟡 ½, weights "(3 h)", base = where it stood at the start
const md = '## Beta (VO)\n| Topic | Status |\n| x (3 h) | 🟢 |\n| y | 🟡 |\n## Other\n| z | ⬜ |';
p = run({ md, deadlines: [ex('2030-01-18', 'Beta', '40 h')] }); near(p.items[0].share, 3.5 / 4, 'weighted share');
p = run({ md, cfg: { ...cfg, base: { Beta: 0.5 } }, deadlines: [ex('2030-01-18', 'Beta', '40 h')] }); near(p.items[0].share, 0.75, 'share above the base');
// running: today's hours count once, plan = nearest first
p = run({ today: '2030-01-08', deadlines: [ex('2030-01-10', 'Alpha', '3 h'), ex('2030-01-18', 'Beta', '30 h')], days: { '2030-01-08': { study: 60, courses: { x: 60 } } } });
assert.deepEqual(p.plan.map((i) => [i.course, i.h]), [['Alpha', 3]]); near(p.free, Math.min(8 - 1 - 3, 40 - 1 - 33), 'today’s hour is used up');
// real average after a week
const days = Object.fromEntries(span('2030-01-08', '2030-01-14').map((k) => [k, { study: 120, courses: { x: 120 } }]));
p = run({ today: '2030-01-15', days, deadlines: [ex('2030-01-20', 'Alpha', '5 h')] }); assert.ok(p.real); near(p.perDay, 2, 'real average'); near(p.free, 5, '5 days × 2 h − 5 h');
// past + done rows drop out
p = run({ today: '2030-01-19', deadlines: [ex('2030-01-18', 'Beta', '30 h'), ex('2030-01-25', 'Alpha', '5 h', 'Exam', true)] }); assert.equal(p.exams.length, 0);
// the exam of today no longer counts as missing hours
p = run({ today: '2030-01-10', deadlines: [ex('2030-01-10', 'Alpha', '50 h'), ex('2030-01-13', 'Beta', '5 h')] }); near(p.free, 12 - 5, 'exam day'); assert.equal(p.exams.length, 2);
console.log('✅ plan-check passed');
