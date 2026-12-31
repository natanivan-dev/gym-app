// Pure data logic: ids, schema, migrations, weight maths, merging. No DOM, no storage. Tested by tests/model.test.mjs.

export const SCHEMA = 1;

// Ids are random and never carry order or meaning, so inserting, renaming or reordering never touches another record.
export const newId = prefix => prefix + '-' + (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

/* ---- migrations ----
   MIGRATIONS[n] turns a version n snapshot into version n+1. Never edit an old step: add a new one and raise SCHEMA. */
export const MIGRATIONS = {};
export function migrate(snap, steps = MIGRATIONS, target = SCHEMA) {
  if (!snap || typeof snap !== 'object' || !snap.docs || typeof snap.docs !== 'object') throw new Error('bad-data');
  let s = { v: Number(snap.v) || 1, docs: snap.docs };
  if (s.v > target) throw new Error('newer-version');
  while (s.v < target) {
    if (!steps[s.v]) throw new Error('missing-migration-' + s.v);
    s = { v: s.v + 1, docs: steps[s.v](structuredClone(s.docs)) };
  }
  return s;
}

/* ---- cleaning: anything read from a file or from Dropbox passes through here ---- */
const str = (v, max = 200) => String(v ?? '').slice(0, max);
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const kg = v => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 5000 ? Math.round(n * 100) / 100 : null; };
const list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
const okId = v => typeof v === 'string' && /^[\w-]{1,80}$/.test(v);
const TYPES = {
  exercise: d => ({ name: str(d.name, 80), note: str(d.note, 2000), perSide: !!d.perSide, base: kg(d.base) ?? 0, photos: (Array.isArray(d.photos) ? d.photos : []).filter(okId) }),
  plan: d => ({ name: str(d.name, 60), order: Number(d.order) || 0, items: list(d.items).filter(i => okId(i.id) && okId(i.ex)).map(i => ({ id: i.id, ex: i.ex, reps: int(i.reps, 1, 999, 8), rest: int(i.rest, 0, 3600, 90), perSide: i.perSide == null ? null : !!i.perSide, base: kg(i.base), sets: list(i.sets).filter(s => okId(s.id)).map(s => ({ id: s.id, extra: !!s.extra })) })) }),
  workout: d => ({ status: d.status === 'active' ? 'active' : 'done', plan: okId(d.plan) ? d.plan : '', planName: str(d.planName, 60), start: Number(d.start) || 0, end: Number(d.end) || 0,
    items: list(d.items).filter(i => okId(i.id) && okId(i.ex)).map(i => ({ id: i.id, ex: i.ex, name: str(i.name, 80), perSide: !!i.perSide, base: kg(i.base) ?? 0, reps: int(i.reps, 1, 999, 8), rest: int(i.rest, 0, 3600, 0), closed: !!i.closed,
      sets: list(i.sets).filter(s => okId(s.id)).map(s => ({ id: s.id, n: int(s.n, 1, 99, 1), a: !!s.a, w: kg(s.w), r: s.r == null ? null : int(s.r, 0, 999, null), done: Number(s.done) || 0 })) })) }),
  settings: d => ({ theme: str(d.theme, 30) }),
};
export function clean(d) {
  if (!d || !okId(d.id) || !TYPES[d.type]) return null;
  const head = { id: d.id, type: d.type, t: Number(d.t) || 0 };
  return d.del ? { ...head, del: true } : { ...head, ...TYPES[d.type](d) };
}
export function cleanAll(docs) {
  const out = {};
  for (const d of Object.values(docs || {})) { const c = clean(d); if (c) out[c.id] = c; }
  return out;
}

/* ---- merging two copies: for every record the later edit wins; deletions are records too, so nothing deleted comes back ---- */
export function merge(mine, theirs) {
  const docs = { ...mine }, changed = [];
  for (const [id, d] of Object.entries(theirs)) if (!docs[id] || d.t > docs[id].t) { docs[id] = d; changed.push(id); }
  const push = Object.values(docs).some(d => !theirs[d.id] || d.t > theirs[d.id].t);
  return { docs, changed, push };
}

/* ---- weights ---- */
export const parseNum = s => { const m = String(s ?? '').replace(',', '.').match(/\d*\.?\d+|\d+/); return m ? kg(m[0]) : null; };
export const total = (w, x) => w == null ? null : Math.round(((x.base || 0) + w * (x.perSide ? 2 : 1)) * 100) / 100;
export const fmt = n => n == null ? '' : String(Math.round(n * 100) / 100);
export const label = s => s.n + (s.a ? 'A' : '');

// How the weight is counted in one plan: the plan's own setting if it has one (not null), otherwise the exercise's.
export const variant = (i, x) => ({ perSide: i.perSide ?? x.perSide, base: i.base ?? x.base });

/* ---- workouts ---- */
export const doneSets = i => i.sets.filter(s => s.done);
export const isComplete = i => i.sets.length > 0 && (doneSets(i).length === i.sets.length || (i.closed && doneSets(i).length > 0));
export const volume = w => w.items.reduce((v, i) => v + doneSets(i).reduce((a, s) => a + (total(s.w, i) || 0) * (s.r || 0), 0), 0);
export const setCount = w => w.items.reduce((n, i) => n + doneSets(i).length, 0);
export const minutes = w => Math.max(1, Math.round((w.end - w.start) / 60000));

export function startWorkout(plan, exercises, now = Date.now()) {
  return { id: newId('wo'), type: 'workout', status: 'active', plan: plan.id, planName: plan.name, start: now, end: 0,
    // perSide and base are copied in, so changing the exercise later never rewrites history
    items: plan.items.filter(i => exercises[i.ex]).map(i => { const x = exercises[i.ex]; return { id: newId('it'), ex: x.id, name: x.name, ...variant(i, x), reps: i.reps, rest: i.rest, closed: false,
      sets: i.sets.flatMap((s, k) => [false, ...(s.extra ? [true] : [])].map(a => ({ id: newId('st'), n: k + 1, a, w: null, r: null, done: 0 }))) }; }) };
}
// Ends now, unless the last tick was long ago (phone left in a pocket): then at that tick.
export function finishWorkout(w, now = Date.now()) {
  const last = Math.max(0, ...w.items.flatMap(i => i.sets.map(s => s.done)));
  return { ...w, status: 'done', end: last && now - last > 30 * 60000 ? last : now };
}
// The latest earlier time this exercise was actually done, in any plan. One weighed the same way (each side, base weight) is preferred.
const alike = (a, b) => a.perSide === b.perSide && a.base === b.base;
export function previous(item, w, workouts) {
  const old = workouts.filter(o => o.id !== w.id && o.status === 'done' && o.start < w.start).sort((a, b) => b.start - a.start).flatMap(o => o.items.filter(x => x.ex === item.ex && doneSets(x).length));
  return old.find(x => alike(x, item)) || old[0] || null;
}
// exact: the same set last time. guess: what to fill in. Never filled in from a time the weight was counted differently.
export function previousSet(prev, s, item = prev) {
  if (!prev) return { exact: null, guess: null };
  const d = doneSets(prev), same = d.filter(x => x.a === s.a), exact = same.find(x => x.n === s.n) || null;
  return { exact, guess: alike(prev, item) ? exact || same[same.length - 1] || null : null };
}
export function nextPlan(plans, workouts) {
  if (!plans.length) return null;
  const last = workouts.filter(w => w.status === 'done' && plans.some(p => p.id === w.plan)).sort((a, b) => b.start - a.start)[0];
  return plans[last ? (plans.findIndex(p => p.id === last.plan) + 1) % plans.length : 0];
}
export const weekStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return +d; }; // Sunday
export function weekMinutes(workouts, now = Date.now()) {
  const a = Array(7).fill(0), from = weekStart(now), end = new Date(from); end.setDate(end.getDate() + 7);
  for (const w of workouts) if (w.status === 'done' && w.start >= from && w.start < +end) a[new Date(w.start).getDay()] += minutes(w);
  return a;
}
// One point per workout: heaviest regular set and heaviest A set, as totals.
export function progress(exId, workouts) {
  return workouts.filter(w => w.status === 'done').sort((a, b) => a.start - b.start).flatMap(w => {
    const top = a => w.items.filter(i => i.ex === exId).flatMap(i => doneSets(i).filter(s => s.a === a && s.w != null).map(s => ({ total: total(s.w, i), w: s.w, r: s.r, perSide: i.perSide }))).reduce((b, s) => !b || s.total > b.total || (s.total === b.total && s.r > b.r) ? s : b, null);
    const main = top(false), extra = top(true);
    return main || extra ? [{ t: w.start, id: w.id, main, extra }] : [];
  });
}
export const best = (points, k) => points.reduce((b, p) => p[k] && (!b || p[k].total > b.total || (p[k].total === b.total && p[k].r > b.r)) ? { ...p[k], t: p.t } : b, null);

// Fixed ids and t:0, so on a new phone the copy in Dropbox always wins over these.
export const seed = () => ({
  'plan-a': { id: 'plan-a', type: 'plan', t: 0, name: 'יום A', order: 100, items: [] },
  'plan-b': { id: 'plan-b', type: 'plan', t: 0, name: 'יום B', order: 200, items: [] },
  settings: { id: 'settings', type: 'settings', t: 0, theme: 'wine' },
});
