import test from 'node:test'; import assert from 'node:assert/strict';
import * as m from '../js/model.js';
const X = (id, o) => ({ id, type: 'exercise', t: 1, name: id, note: '', perSide: false, base: 0, photos: [], ...o });
const plan = { id: 'plan-a', type: 'plan', t: 1, name: 'יום A', order: 100, items: [{ id: 'i1', ex: 'bench', reps: 8, rest: 90, sets: [{ id: 's1' }, { id: 's2' }, { id: 's3', extra: true }] }] };
const ex = { bench: X('bench', { perSide: true, base: 20 }) };
const wo = (start, ws, o = {}) => { const w = m.startWorkout(plan, ex, start); w.items[0].sets.forEach((s, i) => { if (ws[i] != null) Object.assign(s, { w: ws[i], r: 8, done: start + i * 60000 }); }); return { ...m.finishWorkout(w, start + 3e6), end: start + 3e6, t: 1, ...o }; };

test('20 each side on a 20 kg bar is 60', () => { assert.equal(m.total(20, { perSide: true, base: 20 }), 60); assert.equal(m.total(22.5, { perSide: true, base: 20 }), 65); assert.equal(m.total(140, { base: 0 }), 140); assert.equal(m.total(null, { base: 20 }), null); });
test('weights typed with a dot or a comma', () => { for (const s of ['22.5', '22,5']) assert.equal(m.parseNum(s), 22.5); assert.equal(m.parseNum('22.'), 22); assert.equal(m.parseNum(''), null); assert.equal(m.parseNum('abc'), null); assert.equal(m.parseNum('0'), 0); });
test('superset only on the chosen set', () => assert.deepEqual(m.startWorkout(plan, ex).items[0].sets.map(m.label), ['1', '2', '3', '3A']));
test('changing the exercise later leaves history alone', () => { const w = wo(1e12, [20, 20, 20, 10]); ex.bench.base = 10; ex.bench.perSide = false; assert.equal(m.progress('bench', [w])[0].main.total, 60); ex.bench.base = 20; ex.bench.perSide = true; });
test('A sets are tracked apart', () => { const p = m.progress('bench', [wo(1e12, [20, 22.5, 20, 12.5])])[0]; assert.equal(p.main.total, 65); assert.equal(p.extra.total, 45); });
test('previous weights: last time done, any plan, matched set by set', () => {
  const old = wo(1e12, [15, 15, 15, 8]), last = wo(2e12 / 1.5, [20, 21, null, 12.5], { plan: 'plan-b' }), empty = wo(1.4e12, [null, null, null, null]), now = m.startWorkout(plan, ex, 1.5e12);
  const p = m.previous(now.items[0], now, [old, empty, last]), s = now.items[0].sets;
  assert.equal(m.previousSet(p, s[0]).exact.w, 20); assert.equal(m.previousSet(p, s[2]).exact, null); assert.equal(m.previousSet(p, s[2]).guess.w, 21); assert.equal(m.previousSet(p, s[3]).exact.w, 12.5);
});
test('completed: all sets ticked, or closed after at least one', () => { const i = m.startWorkout(plan, ex).items[0]; assert.equal(m.isComplete(i), false); i.closed = true; assert.equal(m.isComplete(i), false); i.sets[0].done = 1; assert.equal(m.isComplete(i), true); i.closed = false; assert.equal(m.isComplete(i), false); i.sets.forEach(s => s.done = 1); assert.equal(m.isComplete(i), true); });
test('suggests the plan after the last one done', () => { const ps = [plan, { ...plan, id: 'plan-b' }]; assert.equal(m.nextPlan(ps, []).id, 'plan-a'); assert.equal(m.nextPlan(ps, [wo(1e12, [1])]).id, 'plan-b'); assert.equal(m.nextPlan(ps, [wo(1e12, [1]), wo(1.1e12, [1], { plan: 'plan-b' })]).id, 'plan-a'); });
test('a workout left open ends at its last tick', () => { const w = m.startWorkout(plan, ex, 1e12); w.items[0].sets[0].done = 1e12 + 6e5; assert.equal(m.finishWorkout(w, 1e12 + 9e7).end, 1e12 + 6e5); });
test('week starts on Sunday', () => { assert.equal(new Date(m.weekStart(new Date(2026, 11, 31, 10))).getDate(), 27); const a = m.weekMinutes([wo(+new Date(2026, 11, 27, 10), [1]), wo(+new Date(2026, 11, 26, 10), [1])], +new Date(2026, 11, 31)); assert.equal(a[0], 50); assert.equal(a[6], 0); });
test('merge: later edit wins, deletions stay deleted, new items on both sides survive', () => {
  const a = { x: { id: 'x', t: 5, v: 'mine' }, y: { id: 'y', t: 1 }, z: { id: 'z', t: 1 } }, b = { x: { id: 'x', t: 3, v: 'theirs' }, y: { id: 'y', t: 2, del: true }, q: { id: 'q', t: 1 } }, r = m.merge(a, b);
  assert.equal(r.docs.x.v, 'mine'); assert.ok(r.docs.y.del); assert.ok(r.docs.z && r.docs.q); assert.deepEqual(r.changed.sort(), ['q', 'y']); assert.equal(r.push, true); assert.equal(m.merge(r.docs, r.docs).push, false);
});
test('starter plans never overwrite what is in Dropbox', () => assert.equal(m.merge(m.seed(), { 'plan-a': { id: 'plan-a', t: 1, name: 'mine' } }).docs['plan-a'].name, 'mine'));
test('migrations run in order, newer data is refused', () => {
  const steps = { 1: d => { d.x.a = 1; return d; }, 2: d => { d.x.b = d.x.a + 1; return d; } }, src = { v: 1, docs: { x: {} } };
  assert.deepEqual(m.migrate(src, steps, 3), { v: 3, docs: { x: { a: 1, b: 2 } } }); assert.deepEqual(src.docs.x, {});
  assert.throws(() => m.migrate({ v: 9, docs: {} }), /newer-version/); assert.throws(() => m.migrate(null), /bad-data/); assert.throws(() => m.migrate({ v: 1, docs: {} }, {}, 2), /missing-migration/);
});
test('cleaning keeps good records whole and drops junk', () => {
  const w = wo(1e12, [20, 22.5, 20, 12.5]); assert.deepEqual(m.clean(w), w); assert.deepEqual(m.clean({ ...plan, items: [{ ...plan.items[0], sets: [{ id: 's1', extra: true }] }] }).items[0].sets, [{ id: 's1', extra: true }]);
  assert.equal(m.clean({ id: '<b>', type: 'plan' }), null); assert.equal(m.clean({ id: 'a', type: 'nope' }), null); assert.equal(m.clean({ id: 'a', type: 'exercise', base: 'x', photos: ['ok', '../no'] }).photos.length, 1);
  for (const d of Object.values(m.seed())) assert.deepEqual(m.clean(d), d);
});
test('a plan can weigh an exercise its own way, and follows the exercise otherwise', () => {
  const own = { ...plan, items: [{ ...plan.items[0], perSide: false, base: 0 }] }, i = m.startWorkout(own, ex).items[0], j = m.startWorkout(plan, ex).items[0];
  assert.equal(i.perSide, false); assert.equal(i.base, 0); assert.equal(j.perSide, true); assert.equal(j.base, 20);
  const c = m.clean(own).items[0]; assert.equal(c.perSide, false); assert.equal(c.base, 0); assert.equal(m.clean(plan).items[0].perSide, null);
});
test('a weight counted differently is shown but never filled in', () => {
  const both = wo(1e12, [20, 20, 20, 10]), one = wo(1.1e12, [60, 60, 60, 30]); Object.assign(one.items[0], { perSide: false, base: 0 }); const now = m.startWorkout(plan, ex, 1.5e12), i = now.items[0];
  assert.equal(m.previousSet(m.previous(i, now, [one, both]), i.sets[0], i).guess.w, 20);
  const r = m.previousSet(m.previous(i, now, [one]), i.sets[0], i); assert.equal(r.exact.w, 60); assert.equal(r.guess, null);
});
