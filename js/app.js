// Screens and interaction. Data rules live in model.js, saving in store.js, Dropbox in sync.js.
import * as M from './model.js';
import * as store from './store.js';
import * as dbx from './sync.js';
import { THEMES, applyTheme } from './themes.js';

const $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get(k) { try { return JSON.parse(localStorage.getItem('gym.' + k)); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('gym.' + k) : localStorage.setItem('gym.' + k, JSON.stringify(v)); } catch {} } };
const ICON = { check: '<path d="M5 12.5l4.5 4.5L19 7"/>', up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', grip: '<path d="M5 8h14M5 12h14M5 16h14"/>', gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>', train: '<path d="M7 6v12M17 6v12M3.5 9v6M20.5 9v6M7 12h10"/>', history: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>', progress: '<path d="M4 19V5M4 19h16M7 15l4-5 3 3 5-7"/>' };
const ico = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;

/* ---- reading data ---- */
const workouts = () => store.all('workout').filter(w => w.status === 'done').sort((a, b) => b.start - a.start);
const active = () => store.all('workout').filter(w => w.status === 'active').sort((a, b) => b.start - a.start)[0] || null;
const plans = () => store.all('plan').sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
const exName = i => store.get(i.ex)?.name || i.name || 'תרגיל';
// Dates are always dd/mm/yy, built by hand so the phone's region setting cannot change them.
const p2 = n => String(n).padStart(2, '0');
const date = t => { const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${p2(d.getFullYear() % 100)}`; };
const day = t => `${new Date(t).toLocaleDateString('he-IL', { weekday: 'long' })}, ${date(t)}`;
const count = (n, one, many) => n === 1 ? one : `${n} ${many}`;
const mins = n => count(n, 'דקה אחת', 'דקות'), sets = n => count(n, 'סט אחד', 'סטים');

/* ---- screen state: survives the phone closing the app ---- */
const TABS = [['train', 'אימון'], ['history', 'היסטוריה'], ['progress', 'התקדמות']];
let ui = { tab: 'train', view: null, open: null, ex: '', ...ls.get('ui') }; // view: null | {k:'active'} | {k:'plan',draft} | {k:'past',draft} | {k:'detail',id} | {k:'settings'}
const keep = () => ls.set('ui', ui);
const go = (view, tab) => { ui.view = view; if (tab) ui.tab = tab; render(); scrollTo(0, 0); };
const cur = () => ui.view?.k === 'active' ? active() : ui.view?.draft; // the workout on screen
const saveCur = w => ui.view.k === 'active' ? store.save(w) : keep();

/* ---- home ---- */
function vHome() {
  const ws = workouts(), a = active(), ps = plans(), nx = M.nextPlan(ps, ws), wk = M.weekMinutes(ws), top = Math.max(30, ...wk), today = new Date().getDay();
  return `<div class="r"><h1>${a ? `באמצע ${h(a.planName)}` : nx ? `הבא בתור: ${h(nx.name)}` : 'אימונים'}</h1><button class="ic" data-a="settings" aria-label="הגדרות">${ico('gear')}</button></div>
  ${a ? `<div class="c next"><p class="b">התחיל לפני ${mins(Math.max(1, Math.round((Date.now() - a.start) / 60000)))}</p><p>${a.items.filter(M.isComplete).length} מתוך ${a.items.length} תרגילים הושלמו</p><button class="go big" data-a="resume" style="margin-top:12px">המשך אימון</button></div>` : ''}
  <div class="c"><div class="days" role="img" aria-label="דקות אימון השבוע">${wk.map((m, i) => `<div class="${m ? 'y' : ''} ${i === today ? 'now' : ''}">${m || ''}<i ${m ? `style="height:${Math.max(13, m / top * 92)}px"` : ''}></i>${'אבגדהוש'[i]}׳</div>`).join('')}</div><p class="m" style="margin-top:6px">דקות אימון השבוע</p></div>
  ${ps.map(p => { const last = ws.find(w => w.plan === p.id), up = !a && p === nx, names = p.items.map(i => store.get(i.ex)?.name).filter(Boolean); return `<div class="c ${up ? 'next' : ''}"><div class="r"><h2>${h(p.name)}</h2><button class="tx" data-a="editPlan" data-id="${p.id}">עריכת אימון</button></div><p>${h(names.join(', ')) || 'עוד אין תרגילים'}</p>${last ? `<p class="m">בפעם האחרונה: ${day(last.start)}, ${mins(M.minutes(last))}</p>` : ''}${names.length ? `<button class="big ${up ? 'go' : ''}" data-a="start" data-id="${p.id}" style="margin-top:12px" ${a ? 'disabled' : ''}>התחלת אימון</button>` : `<button class="big ${up ? 'go' : ''}" data-a="editPlan" data-id="${p.id}" style="margin-top:12px">הוספת תרגילים</button>`}</div>`; }).join('')}
  <button class="tx wide" data-a="newPlan">הוספת אימון חדש</button>`;
}

/* ---- a workout: live, or an old one being corrected ---- */
function vWorkout() {
  const w = cur(), live = ui.view.k === 'active', ws = workouts();
  return `<div class="r"><div><h1>${h(w.planName)}</h1><p class="m" id="clock">${live ? mins(Math.max(1, Math.round((Date.now() - w.start) / 60000))) : 'תיקון אימון שנשמר'}</p></div>${live ? '<button class="go" data-a="finish">סיום אימון</button>' : '<div class="r"><button data-a="cancelPast">ביטול</button><button class="go" data-a="savePast">שמירה</button></div>'}</div>
  ${live ? '' : `<div class="c g3" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr)"><label>התחלה<input type="datetime-local" id="pstart" value="${localIso(w.start)}"></label><label>דקות<input id="pmin" inputmode="numeric" value="${M.minutes(w)}"></label></div>`}
  ${w.items.map(i => card(i, w, ws, live)).join('')}`;
}
const localIso = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
function card(i, w, ws, live) {
  const open = ui.open === i.id, done = M.isComplete(i), x = store.get(i.ex), n = M.doneSets(i).length, prev = M.previous(i.ex, w, ws);
  const head = `${done ? `<span class="ok" role="img" aria-label="הושלם">${ico('check')}</span>` : ''}<h2 class="f">${h(exName(i))}</h2>`;
  if (!open) return `<section class="c ex ${done ? 'done' : ''}" data-ex="${i.id}"><button class="fold" data-a="open" data-id="${i.id}" aria-expanded="false">${head}<span class="m">${n ? `${n} מתוך ${sets(i.sets.length)}` : sets(i.sets.length)}</span>${ico('down')}</button>${x?.note ? `<p class="pre" data-a="open" data-id="${i.id}">${h(x.note)}</p>` : ''}</section>`;
  return `<section class="c ex ${done ? 'done' : ''}" data-ex="${i.id}"><div class="r">${head}<button class="shut" data-a="shut" data-id="${i.id}" aria-expanded="true">סגירה ${ico('up')}</button></div>
  ${x ? `<textarea class="note" id="note-${i.id}" data-note="${x.id}" rows="1" placeholder="הוספת הערה" aria-label="הערה לתרגיל" maxlength="2000">${h(x.note)}</textarea>` : ''}
  <div class="r" style="min-height:46px"><p class="m">${[i.rest ? `מנוחה: ${i.rest} שניות` : '', i.base ? `משקל נתון: ${M.fmt(i.base)} ק״ג` : ''].filter(Boolean).join('<br>')}</p>${x?.photos.length ? `<button data-a="pics" data-id="${x.id}">הצגת תמונות</button>` : ''}</div>
  <div class="s h" aria-hidden="true"><span>סט</span><span>פעם קודמת</span><span>משקל, ק״ג</span><span>חזרות</span><span>בוצע</span></div>
  ${i.sets.map(s => { const { exact: p, guess: g } = M.previousSet(prev, s), l = M.label(s); return `<div class="s ${s.done ? 'on' : ''}" data-set="${s.id}"><b>${l}</b><span class="prev">${p ? `${p.w == null ? '' : `${M.fmt(p.w)}${prev.perSide ? ' כל צד' : ' ק״ג'}<br>`}${count(p.r, 'חזרה אחת', 'חזרות')}` : 'אין'}</span>
    <label class="in"><span class="${i.perSide ? 'each' : ''}"><input id="w-${s.id}" data-f="w" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${M.fmt(s.w)}" placeholder="${M.fmt(g?.w)}" aria-label="משקל, סט ${l}">${i.perSide ? 'כל צד' : ''}</span>${i.perSide || i.base ? `<small>${sum(s.w ?? g?.w, i)}</small>` : ''}</label>
    <label class="in"><input id="r-${s.id}" data-f="r" inputmode="numeric" autocomplete="off" enterkeyhint="done" value="${s.r ?? ''}" placeholder="${i.reps}" aria-label="חזרות, סט ${l}"></label>
    <button class="tick" data-a="tick" data-id="${s.id}" aria-pressed="${!!s.done}" aria-label="סט ${l} בוצע">${ico('check')}</button></div>`; }).join('')}</section>`;
}
const sum = (w, i) => w == null ? '' : `סה״כ ${M.fmt(M.total(w, i))} ק״ג`;
const find = id => { const w = cur(); for (const i of w?.items || []) { const s = i.sets.find(x => x.id === id); if (s) return { w, i, s }; } return {}; };
// Closing after at least one set counts as finished. Closing without any does not, so a skipped exercise still stands out.
function shut(w) { const i = w.items.find(x => x.id === ui.open); if (i) i.closed = M.doneSets(i).length > 0; ui.open = null; }

/* ---- editing a plan: works on a draft, nothing changes until it is saved and confirmed ---- */
function vPlan() {
  const { plan: p, ex, isNew } = ui.view.draft;
  return `<div class="r"><h1 class="f">${isNew ? 'אימון חדש' : 'עריכת אימון'}</h1><button data-a="leavePlan">יציאה</button><button class="go" data-a="savePlan">שמירה</button></div>
  <label>שם האימון<input id="pname" value="${h(p.name)}" maxlength="60" placeholder="יום C"></label>
  <div id="list" class="stack">${p.items.map(i => { const x = ex[i.ex], open = ui.open === i.id; return `<section class="c stack" data-item="${i.id}"><div class="r"><button class="fold f" data-a="openItem" data-id="${i.id}" aria-expanded="${open}"><span class="f"><h2>${h(x.name) || 'תרגיל חדש'}</h2>${open ? '' : `<span class="m">${sets(i.sets.length)}, ${count(i.reps, 'חזרה אחת', 'חזרות')}, מנוחה ${i.rest}${i.sets.some(s => s.extra) ? ', סופר סט' : ''}</span>`}</span>${ico(open ? 'up' : 'down')}</button><button class="ic grip" data-grip="${i.id}" aria-label="שינוי מקום, אפשר גם בחיצים">${ico('grip')}</button></div>${open ? editItem(i, x) : ''}</section>`; }).join('')}</div>
  ${p.items.length ? '' : '<p class="empty">מוסיפים תרגיל ראשון, נותנים לו שם, ואפשר גם תמונות והערה.</p>'}
  <button class="big" data-a="addEx">הוספת תרגיל</button>${isNew ? '' : '<button class="tx wide" data-a="delPlan">מחיקת האימון</button>'}`;
}
const step = (l, f, v) => `<div class="st"><p class="m">${l}</p><div><button data-a="step" data-f="${f}" data-v="1" aria-label="${l}, להוסיף">+</button><input id="i-${f}" data-i="${f}" inputmode="numeric" value="${v}" aria-label="${l}"><button data-a="step" data-f="${f}" data-v="-1" aria-label="${l}, להפחית">−</button></div></div>`;
function editItem(i, x) {
  const extra = i.sets.some(s => s.extra), also = plans().filter(p => p.id !== ui.view.draft.plan.id && p.items.some(k => k.ex === x.id));
  return `${also.length ? `<p class="m">התרגיל נמצא גם ב${also.map(p => h(p.name)).join(', ')}. שם, תמונות, הערה וחישוב המשקל משותפים.</p>` : ''}
  <label>שם התרגיל<input id="x-name" data-x="name" value="${h(x.name)}" maxlength="80" placeholder="לחיצת חזה"></label>
  <div class="pics">${x.photos.map(id => `<div class="pic"><img data-photo="${id}" alt="תמונה של התרגיל"><button data-a="delPic" data-id="${id}" aria-label="הסרת התמונה">${ico('x')}</button></div>`).join('')}<label class="pic add">הוספת<br>תמונה<input type="file" id="x-file" accept="image/*" multiple hidden></label></div>
  <label>הערה<textarea id="x-note" data-x="note" rows="2" maxlength="2000" placeholder="גובה ספסל, אחיזה, דגשים">${h(x.note)}</textarea></label>
  <div class="g3">${step('סטים', 'sets', i.sets.length)}${step('חזרות', 'reps', i.reps)}${step('מנוחה, שניות', 'rest', i.rest)}</div>
  <div class="box"><div class="r"><div><h3>כל צד</h3><p class="m">המשקל שרושמים נספר פעמיים</p></div><button class="tg" role="switch" aria-checked="${x.perSide}" data-a="perSide" aria-label="כל צד"><i></i></button></div>
  <div class="r"><label for="x-base"><h3>משקל נתון, ק״ג</h3><p class="m">מוט או מכונה, נוסף תמיד</p></label><input id="x-base" data-x="base" inputmode="decimal" autocomplete="off" value="${x.base ? M.fmt(x.base) : ''}" placeholder="0" style="flex:none"></div><p class="b" id="calc">${calc(x)}</p></div>
  <div class="r"><div><h3>סופר סט</h3><p class="m">סט נוסף של אותו תרגיל, במשקל אחר</p></div><button class="tg" role="switch" aria-checked="${extra}" data-a="super" aria-label="סופר סט"><i></i></button></div>
  ${extra ? `<div class="chips"><span class="m">באילו סטים?</span>${i.sets.map((s, k) => `<button data-a="extra" data-id="${s.id}" aria-pressed="${s.extra}" aria-label="סופר סט בסט ${k + 1}">${k + 1}</button>`).join('')}</div><p class="m">סדר הסטים: ${i.sets.map((s, k) => `${k + 1}${s.extra ? `, ${k + 1}A` : ''}`).join(', ')}</p>` : ''}
  <button class="tx" data-a="delItem" data-id="${i.id}">הסרת התרגיל מהאימון</button>`;
}
const calc = x => `לדוגמה: 20${x.perSide ? ' כל צד' : ''} = ${M.fmt(M.total(20, x))} ק״ג`;
const curItem = () => { const d = ui.view.draft, i = d.plan.items.find(x => x.id === ui.open); return { d, i, x: i && d.ex[i.ex] }; };
const newSets = n => Array.from({ length: n }, () => ({ id: M.newId('sl'), extra: false }));
function addItem(x) { const d = ui.view.draft, i = { id: M.newId('pi'), ex: x.id, reps: 8, rest: 90, sets: newSets(3) }; d.ex[x.id] = structuredClone(x); d.plan.items.push(i); d.dirty = true; ui.open = i.id; close(); render(); document.querySelector(`[data-item="${i.id}"]`).scrollIntoView({ block: 'start' }); scrollBy(0, -70); return i; }
const touch = () => { ui.view.draft.dirty = true; keep(); };

/* ---- history ---- */
let shown = 30;
function vHistory() {
  const ws = workouts(); let mon = '';
  return `<h1>היסטוריה</h1>${ws.length ? `<p class="m">${count(ws.length, 'אימון אחד', 'אימונים')}</p>` : '<p class="empty">כל אימון שמסיימים נשמר כאן, ואפשר לתקן או למחוק אותו.</p>'}
  ${ws.slice(0, shown).map(w => { const k = new Date(w.start).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' }), t = k !== mon ? `<h2 style="margin-top:10px">${mon = k}</h2>` : ''; return `${t}<button class="item" data-a="detail" data-id="${w.id}"><span class="r"><b style="font-size:19px">${h(w.planName)}</b><span class="m">${day(w.start)}</span></span><span class="m">${mins(M.minutes(w))}, ${sets(M.setCount(w))}, ${Math.round(M.volume(w)).toLocaleString('he-IL')} ק״ג בסך הכול</span></button>`; }).join('')}${ws.length > shown ? '<button data-a="older">אימונים ישנים יותר</button>' : ''}`;
}
const setText = (s, i) => `${s.w == null ? '' : `${M.fmt(s.w)}${i.perSide ? ' כל צד' : ' ק״ג'}, `}${count(s.r, 'חזרה אחת', 'חזרות')}${s.w != null && (i.perSide || i.base) ? ` <span class="m">(סה״כ ${M.fmt(M.total(s.w, i))} ק״ג)</span>` : ''}`;
function vDetail(w) {
  const dn = w.items.filter(i => M.doneSets(i).length), no = w.items.filter(i => !M.doneSets(i).length);
  return `<div class="r"><h1>${h(w.planName)}</h1><button data-a="back">חזרה</button></div><p class="m">${day(w.start)}</p>
  <div class="g3">${[[M.minutes(w), 'דקות'], [M.setCount(w), 'סטים'], [Math.round(M.volume(w)).toLocaleString('he-IL'), 'ק״ג בסך הכול']].map(x => `<div class="c"><p class="fig">${x[0]}</p><p class="m">${x[1]}</p></div>`).join('')}</div>
  ${dn.map(i => `<section class="c"><h2>${h(exName(i))}</h2>${M.doneSets(i).map(s => `<p style="margin-top:4px"><b style="display:inline-block;min-width:34px">${M.label(s)}</b>${setText(s, i)}</p>`).join('')}</section>`).join('')}
  ${no.length ? `<p class="m">לא בוצעו: ${no.map(i => h(exName(i))).join(', ')}</p>` : ''}
  <button data-a="editPast" data-id="${w.id}">תיקון האימון</button><button class="tx" data-a="delPast" data-id="${w.id}">מחיקת האימון</button>`;
}

/* ---- progress ---- */
let pick = -1;
function vProgress() {
  const ws = workouts(), last = {}; for (const w of ws) for (const i of w.items) if (!last[i.ex] && M.doneSets(i).some(s => s.w != null)) last[i.ex] = exName(i);
  const ids = Object.keys(last); if (!ids.length) return '<h1>התקדמות</h1><p class="empty">אחרי האימון הראשון יופיעו כאן גרף לכל תרגיל והשיאים האישיים.</p>';
  if (!last[ui.ex]) ui.ex = ids[0];
  const ps = M.progress(ui.ex, ws), a = M.best(ps, 'main'), b = M.best(ps, 'extra'), fig = (x, t) => `<div class="c"><p class="fig">${x}</p><p class="m">${t}</p></div>`;
  return `<h1>התקדמות</h1><label>תרגיל<select id="pex">${ids.map(id => `<option value="${id}" ${id === ui.ex ? 'selected' : ''}>${h(last[id])}</option>`).join('')}</select></label>
  <div class="g3">${a ? fig(M.fmt(a.total), 'שיא, סט רגיל') : ''}${b ? fig(M.fmt(b.total), 'שיא, סט A') : ''}${fig(ps.length, ps.length === 1 ? 'אימון' : 'אימונים')}</div>
  <section class="c"><h3>המשקל הכבד בכל אימון, ק״ג</h3><p class="m" id="tip" aria-live="polite"></p><svg class="chart" id="chart" role="img" aria-label="המשקל הכבד בכל אימון"></svg></section>
  <h2>שיאים אישיים</h2>${ids.map(id => { const x = M.best(M.progress(id, ws), 'main') || M.best(M.progress(id, ws), 'extra'); return `<div class="c r"><div><h3>${h(last[id])}</h3><p class="m">${date(x.t)}</p></div><div style="text-align:end"><b style="font-size:19px">${M.fmt(x.total)} ק״ג</b><p class="m">${x.perSide ? `${M.fmt(x.w)} כל צד, ` : ''}${count(x.r, 'חזרה אחת', 'חזרות')}</p></div></div>`; }).join('')}`;
}
function chart() {
  const el = $('#chart'); if (!el) return;
  const ps = M.progress(ui.ex, workouts()).slice(-30), W = el.clientWidth, H = 230, v = ps.flatMap(p => [p.main?.total, p.extra?.total]).filter(x => x != null);
  let lo = Math.min(...v), hi = Math.max(...v); const pad = Math.max((hi - lo) * .22, hi * .06, 2); lo = Math.max(0, lo - pad); hi += pad;
  if (pick < 0 || pick >= ps.length) pick = ps.length - 1;
  const X = k => ps.length > 1 ? 50 + k / (ps.length - 1) * (W - 66) : W / 2, Y = n => 10 + (hi - n) / (hi - lo) * (H - 46), dt = p => date(p.t);
  const line = (k, color, name) => { const q = ps.map((p, n) => [n, p[k]?.total]).filter(x => x[1] != null); return q.length ? `<polyline points="${q.map(x => X(x[0]) + ',' + Y(x[1])).join(' ')}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>${q.map(x => `<circle cx="${X(x[0])}" cy="${Y(x[1])}" r="${x[0] === pick ? 7 : 4.5}" fill="${color}" stroke="var(--c)" stroke-width="2"/>`).join('')}${ps.some(p => p.main) && ps.some(p => p.extra) ? `<text class="n" x="${X(q[0][0]) - (ps.length > 1 ? 4 : 0)}" y="${Y(q[0][1]) - 13}" direction="rtl" text-anchor="${ps.length > 1 ? 'end' : 'middle'}">${name}</text>` : ''}` : ''; };
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  el.innerHTML = [0, 1, 2, 3].map(n => { const g = lo + (hi - lo) * (n + .3) / 3.6; return `<line x1="44" x2="${W}" y1="${Y(g)}" y2="${Y(g)}" stroke="var(--i)"/><text x="38" y="${Y(g) + 4}" text-anchor="end">${hi - lo < 8 ? M.fmt(Math.round(g * 10) / 10) : Math.round(g)}</text>`; }).join('')
    + line('extra', 'var(--t)', 'סט A') + line('main', 'var(--a)', 'סט רגיל')
    + (ps.length > 1 ? `<text x="46" y="${H - 6}" direction="rtl" text-anchor="end">${dt(ps[0])}</text><text x="${W - 4}" y="${H - 6}" direction="rtl" text-anchor="start">${dt(ps[ps.length - 1])}</text>` : `<text x="${W / 2}" y="${H - 6}" direction="rtl" text-anchor="middle">${dt(ps[0])}</text>`);
  const p = ps[pick]; $('#tip').textContent = `${day(p.t)}: ${[p.main && `${M.fmt(p.main.total)} ק״ג, ${count(p.main.r, 'חזרה אחת', 'חזרות')}`, p.extra && `סט A ${M.fmt(p.extra.total)} ק״ג`].filter(Boolean).join('. ')}`;
  el.onpointerdown = el.onpointermove = e => { const x = e.clientX - el.getBoundingClientRect().left; let n = 0; ps.forEach((_, k) => { if (Math.abs(X(k) - x) < Math.abs(X(n) - x)) n = k; }); if (n !== pick) { pick = n; chart(); } };
}

/* ---- settings ---- */
const SYNC = { off: 'לא מחובר. הכול נשמר בטלפון בלבד.', idle: 'מחובר.', busy: 'מסנכרן…', offline: 'אין חיבור כרגע. הכול שמור בטלפון, ויסתנכרן כשיחזור.', error: 'הסנכרון נכשל. הכול שמור בטלפון.', expired: 'החיבור ל-Dropbox פג. צריך לחבר מחדש.', newer: 'ב-Dropbox יש נתונים מגרסה חדשה יותר. צריך לסגור ולפתוח את האפליקציה כדי להתעדכן.', full: 'אין מקום פנוי ב-Dropbox. הכול שמור בטלפון.' };
const syncText = () => SYNC[dbx.state.status] + (dbx.state.last && dbx.state.status !== 'busy' && dbx.state.status !== 'off' ? ` סונכרן לאחרונה: ${`${date(dbx.state.last)}, ${p2(new Date(dbx.state.last).getHours())}:${p2(new Date(dbx.state.last).getMinutes())}`}` : '');
function vSettings() {
  const on = dbx.connected(), id = store.get('settings')?.theme;
  return `<div class="r"><h1>הגדרות</h1><button data-a="back">חזרה</button></div>
  <h2>צבעים</h2><div class="themes">${Object.entries(THEMES).map(([k, t]) => `<button data-a="theme" data-id="${k}" aria-pressed="${k === (THEMES[id] ? id : 'wine')}" style="${Object.entries(t.vars).map(v => v.join(':')).join(';')}">${t.name}<span><i style="background:var(--a)"></i><i style="background:var(--d)"></i><i style="background:var(--c)"></i></span></button>`).join('')}</div>
  <h2 style="margin-top:10px">Dropbox</h2><section class="c stack"><p id="sync">${syncText()}</p>${on ? `<button data-a="syncNow">סנכרון עכשיו</button><button class="tx" data-a="disconnect">ניתוק מ-Dropbox</button>` : ''}${!on || dbx.state.status === 'expired' ? '<button class="go" data-a="connect">חיבור ל-Dropbox</button>' : ''}</section>
  <h2 style="margin-top:10px">גיבוי</h2><section class="c stack"><p class="m">קובץ אחד עם כל האימונים, התרגילים והתמונות.</p><button data-a="backup">יצירת קובץ גיבוי</button><label class="b" style="text-align:center;background:var(--i);border-radius:16px;padding:12px;cursor:pointer">שחזור מקובץ גיבוי<input type="file" id="restore" accept="application/json,.json" hidden></label></section>`;
}

/* ---- drawing ---- */
const urls = new Map();
async function pictures(root) { for (const el of root.querySelectorAll('img[data-photo]')) { const id = el.dataset.photo; if (!urls.has(id)) { const p = await store.photo(id); if (!p) { el.alt = 'התמונה עוד לא ירדה מ-Dropbox'; continue; } urls.set(id, URL.createObjectURL(new Blob([p.buf], { type: 'image/jpeg' }))); } el.src = urls.get(id); } }
const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
const ro = new ResizeObserver(() => chart());
let later = false;
function render() {
  later = false; const v = ui.view;
  if ((v?.k === 'active' && !active()) || (v?.k === 'detail' && !store.get(v.id))) ui.view = null;
  const k = ui.view?.k;
  app.innerHTML = k === 'active' || k === 'past' ? vWorkout() : k === 'plan' ? vPlan() : k === 'detail' ? vDetail(store.get(ui.view.id)) : k === 'settings' ? vSettings() : ui.tab === 'history' ? vHistory() : ui.tab === 'progress' ? vProgress() : vHome();
  $('#tabs').innerHTML = `<div>${TABS.map(([t, n]) => `<button data-a="tab" data-id="${t}" ${t === ui.tab ? 'aria-current="page"' : ''}>${ico(t)}${n}</button>`).join('')}</div>`;
  app.querySelectorAll('textarea').forEach(grow); pictures(app); keep(); ro.disconnect(); if ($('#chart')) { chart(); ro.observe($('#chart')); }
}
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && document.activeElement;
const renderSoon = () => { if (typing()) later = true; else render(); };

/* ---- dialogs and messages ---- */
function sheet(html) { dlg.innerHTML = `<div class="stack">${html}</div>`; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; pictures(dlg); }
const close = () => { if (dlg.open) dlg.close(); };
dlg.addEventListener('close', () => { if (!dlg.open) dlg.innerHTML = ''; });
dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
let after = {};
const ask = (title, text, opts) => { after = {}; sheet(`<h1 style="font-size:25px">${title}</h1>${text ? `<p>${text}</p>` : ''}${opts.map(([t, f, cls], n) => { after[n] = f; return `<button class="${cls || ''}" data-a="answer" data-id="${n}">${t}</button>`; }).join('')}`); };
let toastT, undo = null;
function toast(msg, act, label = 'ביטול') { undo = act || null; const t = $('#toast'); t.innerHTML = `<span>${h(msg)}</span>${act ? `<button data-a="undo">${label}</button>` : ''}`; t.hidden = false; clearTimeout(toastT); if (label !== 'עדכון') toastT = setTimeout(() => t.hidden = true, act ? 7000 : 3200); }

/* ---- actions ---- */
const dirtyLeave = ok => ui.view?.k === 'plan' && ui.view.draft.dirty || ui.view?.k === 'past' && ui.view.draft.dirty ? ask('לצאת בלי לשמור?', 'השינויים שעשית לא יישמרו.', [['להישאר בעריכה', () => {}, 'go'], ['לצאת בלי לשמור', () => { dropDraftPics(); ok(); }]]) : (dropDraftPics(), ok());
function dropDraftPics() { for (const id of ui.view?.draft?.added || []) store.dropPhoto(id); }
const act = {
  answer(d) { const f = after[d.id]; close(); f?.(); }, close,
  undo() { const u = undo; undo = null; $('#toast').hidden = true; u?.(); },
  tab(d) { dirtyLeave(() => { pick = -1; go(null, d.id); }); },
  back() { go(null); }, settings() { go({ k: 'settings' }); }, older() { shown += 30; render(); },
  detail(d) { go({ k: 'detail', id: d.id }); },

  start(d) { if (active()) return act.resume(); const w = M.startWorkout(store.get(d.id), store.docs); if (!w.items.length) return; store.save(w); ui.open = w.items[0].id; go({ k: 'active' }); },
  resume() { const w = active(); if (!w.items.some(i => i.id === ui.open)) ui.open = null; go({ k: 'active' }); },
  open(d) { const w = cur(); shut(w); ui.open = d.id; const i = w.items.find(x => x.id === d.id); i.closed = false; saveCur(w); render(); const el = document.querySelector(`[data-ex="${d.id}"]`), top = el.getBoundingClientRect().top; if (top < 60 || top > innerHeight * .4) scrollBy(0, top - 70); },
  shut() { const w = cur(), id = ui.open; shut(w); saveCur(w); render(); const top = document.querySelector(`[data-ex="${id}"]`).getBoundingClientRect().top; if (top < 60) scrollBy(0, top - 70); },
  tick(d) {
    const { w, i, s } = find(d.id); if (!s) return;
    if (ui.view.k === 'past') ui.view.draft.dirty = true;
    if (s.done) { s.done = 0; saveCur(w); return render(); }
    const ws = workouts(), g = M.previousSet(M.previous(i.ex, w, ws), s).guess;
    s.w ??= g?.w ?? null; s.r ??= i.reps;
    if (s.w == null) { s.r = $(`#r-${s.id}`).value === '' ? null : s.r; toast('קודם רושמים משקל, ואז מסמנים.'); return $(`#w-${s.id}`).focus(); }
    const before = M.best(M.progress(i.ex, ws), s.a ? 'extra' : 'main'), now = M.total(s.w, i), mine = Math.max(0, ...M.doneSets(i).filter(x => x.a === s.a).map(x => M.total(x.w, i)));
    s.done = ui.view.k === 'past' ? w.end : Date.now(); saveCur(w); render();
    if (ui.view.k === 'active' && before && now > Math.max(before.total, mine)) toast(`שיא חדש ב${exName(i)}: ${M.fmt(now)} ק״ג`);
  },
  pics(d) { const x = store.get(d.id); sheet(`<div class="r"><h2>${h(x.name)}</h2><button data-a="close">סגירה</button></div>${x.photos.map(id => `<img data-photo="${id}" alt="תמונה של ${h(x.name)}">`).join('')}`); },
  finish() {
    const w = active(), left = w.items.filter(i => !M.isComplete(i) && !(i.id === ui.open && M.doneSets(i).length)), any = M.setCount(w);
    const drop = ['מחיקת האימון הזה', () => ask('למחוק את האימון?', 'כל מה שסימנת באימון הזה יימחק.', [['לא, לחזור לאימון', () => {}, 'go'], ['כן, למחוק', () => { const old = structuredClone(w); store.remove(w.id); go(null); toast('האימון נמחק.', () => { store.save(old); render(); }); }]]), 'tx'];
    if (!any) return ask('עוד לא סימנת אף סט', '', [['לחזור לאימון', () => {}, 'go'], drop]);
    ask('לסיים את האימון?', left.length ? `עוד לא הושלמו: <b>${left.map(i => h(exName(i))).join(', ')}</b>` : 'כל התרגילים הושלמו.', [['כן, לסיים ולשמור', () => { shut(w); const f = M.finishWorkout(w); store.save(f); go({ k: 'detail', id: f.id }, 'history'); toast('האימון נשמר.'); }, 'go'], ['לחזור לאימון', () => {}], drop]);
  },
  editPast(d) { ui.open = null; go({ k: 'past', draft: structuredClone(store.get(d.id)) }); },
  cancelPast() { const id = ui.view.draft.id; dirtyLeave(() => go({ k: 'detail', id })); },
  savePast() { const { dirty, ...w } = ui.view.draft; if (!M.setCount(w)) return toast('צריך להשאיר לפחות סט אחד מסומן.'); store.save(w); go({ k: 'detail', id: w.id }); toast('התיקון נשמר.'); },
  delPast(d) { const w = structuredClone(store.get(d.id)); ask('למחוק את האימון?', `${h(w.planName)}, ${day(w.start)}`, [['לא, להשאיר', () => {}, 'go'], ['כן, למחוק', () => { store.remove(w.id); go(null); toast('האימון נמחק.', () => { store.save(w); render(); }); }]]); },

  editPlan(d) { const p = structuredClone(store.get(d.id)); p.items = p.items.filter(i => store.get(i.ex)); ui.open = null; go({ k: 'plan', draft: { plan: p, ex: Object.fromEntries(p.items.map(i => [i.ex, structuredClone(store.get(i.ex))])), added: [] } }); if (!p.items.length) act.addEx(); },
  newPlan() { const ps = plans(); ui.open = null; go({ k: 'plan', draft: { isNew: true, added: [], ex: {}, plan: { id: M.newId('pl'), type: 'plan', name: '', order: (ps[ps.length - 1]?.order || 0) + 100, items: [] } } }); $('#pname').focus(); },
  leavePlan() { dirtyLeave(() => go(null)); },
  savePlan() {
    const { plan: p, ex, isNew } = ui.view.draft; p.name = p.name.trim();
    if (!p.name) { toast('צריך לתת שם לאימון.'); return $('#pname').focus(); }
    const bad = p.items.find(i => !ex[i.ex].name.trim()); if (bad) { ui.open = bad.id; render(); toast('צריך לתת שם לתרגיל.'); return $('#x-name').focus(); }
    ask(`לשמור את השינויים ב${h(p.name)}?`, isNew ? '' : 'השינויים יחולו מהאימון הבא. אימונים שכבר נשמרו לא ישתנו.', [['כן, לשמור', () => {
      const xs = p.items.map(i => ({ ...ex[i.ex], name: ex[i.ex].name.trim(), note: ex[i.ex].note.trim() })).filter(x => { const o = store.get(x.id); return !o || JSON.stringify(M.clean({ ...o, t: 0 })) !== JSON.stringify(M.clean({ ...x, t: 0 })); });
      const used = new Set(xs.flatMap(x => x.photos)); for (const id of ui.view.draft.added) if (!used.has(id)) store.dropPhoto(id);
      store.save(p, ...xs); go(null); toast('האימון נשמר.'); }, 'go'], ['חזרה לעריכה', () => {}], ['ביטול השינויים', () => { dropDraftPics(); go(null); }, 'tx']]);
  },
  delPlan() { const p = structuredClone(store.get(ui.view.draft.plan.id)); ask(`למחוק את ${h(p.name)}?`, 'ההיסטוריה והתרגילים נשארים. רק האימון עצמו נמחק.', [['לא, להשאיר', () => {}, 'go'], ['כן, למחוק', () => { dropDraftPics(); store.remove(p.id); go(null); toast('האימון נמחק.', () => { store.save(p); render(); }); }]]); },
  openItem(d) { ui.open = ui.open === d.id ? null : d.id; render(); },
  addEx() { const here = new Set(ui.view.draft.plan.items.map(i => i.ex)), xs = store.all('exercise').filter(x => !here.has(x.id)).sort((a, b) => a.name.localeCompare(b.name, 'he')); if (!xs.length) return act.newEx(); sheet(`<div class="r"><h2>הוספת תרגיל</h2><button data-a="close">סגירה</button></div><button class="go big" data-a="newEx">תרגיל חדש</button><p class="m">או תרגיל שכבר יצרת:</p>${xs.map(x => `<button class="item b" data-a="pickEx" data-id="${x.id}">${h(x.name)}</button>`).join('')}`); },
  newEx() { addItem({ id: M.newId('ex'), type: 'exercise', name: '', note: '', perSide: false, base: 0, photos: [] }); $('#x-name').focus({ preventScroll: true }); },
  pickEx(d) { addItem(store.get(d.id)); },
  delItem(d) { const D = ui.view.draft, at = D.plan.items.findIndex(i => i.id === d.id), [i] = D.plan.items.splice(at, 1); touch(); render(); toast('התרגיל הוסר.', () => { if (ui.view?.draft !== D) return; D.plan.items.splice(at, 0, i); render(); }); },
  step(d) { const { i } = curItem(), by = { sets: 1, reps: 1, rest: 15 }[d.f]; setNum(d.f, (d.f === 'sets' ? i.sets.length : i[d.f]) + d.v * by); render(); },
  perSide() { const { x } = curItem(); x.perSide = !x.perSide; touch(); render(); },
  super() { const { i } = curItem(), on = i.sets.some(s => s.extra); i.sets.forEach((s, k) => s.extra = !on && k === i.sets.length - 1); touch(); render(); },
  extra(d) { const s = curItem().i.sets.find(x => x.id === d.id); s.extra = !s.extra; touch(); render(); },
  delPic(d) { const { x } = curItem(), at = x.photos.indexOf(d.id); x.photos.splice(at, 1); touch(); render(); toast('התמונה הוסרה.', () => { if (ui.view?.k !== 'plan') return; x.photos.splice(at, 0, d.id); render(); }); },

  theme(d) { applyTheme(d.id); store.save({ ...store.get('settings'), theme: d.id }); render(); },
  syncNow() { dbx.sync(); },
  disconnect() { ask('לנתק את Dropbox?', 'הנתונים נשארים בטלפון וגם ב-Dropbox, אבל לא יסתנכרנו יותר.', [['לא, להשאיר מחובר', () => {}, 'go'], ['כן, לנתק', () => { dbx.disconnect(); render(); }]]); },
  async connect() {
    if (!dbx.key()) return sheet(`<h2>מפתח Dropbox</h2><p>מדביקים כאן את ה-App key מאתר המפתחים של Dropbox.</p><input id="dkey" dir="ltr" autocomplete="off" autocapitalize="off" aria-label="App key"><button class="go" data-a="saveKey">המשך</button>`);
    const url = await dbx.authUrl();
    sheet(`<h2>חיבור ל-Dropbox</h2><p>1. פותחים את Dropbox ומאשרים את הגישה.<br>2. מעתיקים את הקוד שמופיע בסוף.<br>3. חוזרים לכאן ומדביקים אותו.</p><a href="${h(url)}" target="_blank" rel="noopener" class="b" style="display:block;text-align:center;background:var(--i);color:var(--t);border-radius:16px;padding:14px;text-decoration:none">פתיחת Dropbox</a><label>הקוד מ-Dropbox<input id="dcode" dir="ltr" autocomplete="off" autocapitalize="off"></label><p id="derr" role="alert" hidden></p><button class="go" data-a="saveCode">חיבור</button>`);
  },
  saveKey() { const v = $('#dkey').value.trim(); if (!/^[a-z0-9]{8,40}$/i.test(v)) return toast('זה לא נראה כמו App key.'); dbx.setKey(v); act.connect(); },
  async saveCode() { const e = $('#derr'), c = $('#dcode').value.trim(); if (!c) return; e.hidden = false; e.textContent = 'מתחבר…'; try { await dbx.connect(c); close(); render(); toast(dbx.state.status === 'idle' ? 'Dropbox מחובר.' : syncText()); } catch (x) { e.textContent = x.auth ? 'הקוד לא התקבל. פותחים שוב את Dropbox ומעתיקים קוד חדש.' : 'אין חיבור ל-Dropbox כרגע. אפשר לנסות שוב.'; } },
  async backup() {
    const f = new File([await store.exportAll()], `gym-backup-${localIso(Date.now()).slice(0, 10)}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
};
const LIM = { sets: [1, 12], reps: [1, 100], rest: [0, 900] };
function setNum(f, v) { const { i } = curItem(), [lo, hi] = LIM[f]; v = Math.min(hi, Math.max(lo, Math.round(v) || lo)); if (f === 'sets') i.sets = [...i.sets.slice(0, v), ...newSets(Math.max(0, v - i.sets.length))]; else i[f] = v; touch(); }

document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) act[b.dataset.a]?.(b.dataset); });

/* ---- typing: every keystroke is saved, no confirm button needed ---- */
let noteT;
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.f) { const { w, i, s } = find(t.closest('[data-set]').dataset.set); if (d.f === 'w') s.w = M.parseNum(t.value); else { const n = M.parseNum(t.value); s.r = n == null ? null : Math.min(999, Math.round(n)); }
    if (s.done && (s.w == null || s.r == null)) { s.done = 0; t.closest('.s').classList.remove('on'); }
    if (d.f === 'w') { const o = t.closest('.in').querySelector('small'); if (o) o.textContent = sum(s.w ?? M.parseNum(t.placeholder), i); }
    if (ui.view.k === 'past') ui.view.draft.dirty = true; return void saveCur(w); }
  if (d.note) { grow(t); clearTimeout(noteT); const id = d.note, v = t.value; noteT = setTimeout(() => store.save({ ...store.get(id), note: v }), 250); return; }
  if (t.id === 'pname') { ui.view.draft.plan.name = t.value; return touch(); }
  if (d.x) { const { x } = curItem(); if (d.x === 'base') { x.base = M.parseNum(t.value) || 0; $('#calc').textContent = calc(x); } else { x[d.x] = t.value; if (d.x === 'note') grow(t); else t.closest('section').querySelector('h2').textContent = t.value || 'תרגיל חדש'; } return touch(); }
  if (t.id === 'pstart' || t.id === 'pmin') { const w = ui.view.draft, len = w.end - w.start; if (t.id === 'pstart') { const v = +new Date(t.value); if (v) { w.start = v; w.end = v + len; } } else w.end = w.start + Math.max(1, M.parseNum(t.value) || 1) * 60000; touch(); }
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.i) { setNum(t.dataset.i, M.parseNum(t.value) ?? 0); later = true; }
  if (t.id === 'pex') { ui.ex = t.value; pick = -1; t.blur(); render(); }
  if (t.id === 'x-file') { const { d, x } = curItem(); for (const f of t.files) { try { const id = M.newId('ph'); await store.putPhoto(id, { buf: await shrink(f), up: false }); d.added.push(id); x.photos.push(id); } catch { toast('לא הצלחתי לקרוא את התמונה.'); } } if (ui.view?.draft === d) { touch(); render(); } }
  if (t.id === 'restore' && t.files[0]) { const text = await t.files[0].text(); t.value = ''; ask('לשחזר מהגיבוי?', 'מה שנמצא בקובץ יחליף את הגרסה שבטלפון. אימונים שלא נמצאים בקובץ יישארו.', [['כן, לשחזר', async () => { try { const n = await store.importAll(text); applyTheme(store.get('settings').theme); render(); toast(`השחזור הושלם: ${count(n, 'אימון אחד', 'אימונים')}.`); } catch (x) { toast(x.message === 'newer-version' ? 'הגיבוי נוצר בגרסה חדשה יותר של האפליקציה.' : 'הקובץ הזה הוא לא גיבוי של האפליקציה.'); } }, 'go'], ['ביטול', () => {}]]); }
});
async function shrink(file) { // longest side 1400 px, JPEG
  const url = URL.createObjectURL(file); try { const im = new Image(); im.src = url; await im.decode(); const k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .82)); return await b.arrayBuffer(); } finally { URL.revokeObjectURL(url); }
}

/* ---- the keyboard closes on a tap elsewhere or on a drag ---- */
document.addEventListener('focusin', e => { if (typing() && e.target.type !== 'file') { document.body.classList.add('typing'); if (e.target.matches('.in input,.st input,[data-x=base]')) setTimeout(() => e.target.select?.(), 0); } });
// A redraw waits until the finger is up and its click has landed, otherwise the button under it would be replaced mid-tap.
let down = false;
const settle = () => setTimeout(() => { if (down || typing()) return; document.body.classList.remove('typing'); if (later) render(); }, 80);
document.addEventListener('focusout', settle);
document.addEventListener('pointerdown', () => { down = true; }, true);
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { down = false; settle(); }, true);
document.addEventListener('pointerdown', e => { const a = typing(); if (a && a.tagName !== 'SELECT' && e.target !== a && !e.target.closest('input,textarea,select,label')) a.blur(); });
let y0 = 0; document.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
document.addEventListener('touchmove', e => { const a = typing(); if (a && a.tagName !== 'SELECT' && Math.abs(e.touches[0].clientY - y0) > 12 && !(a.tagName === 'TEXTAREA' && e.target === a)) a.blur(); }, { passive: true });
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur();
  const g = e.target.dataset?.grip; if (g && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); const it = ui.view.draft.plan.items, a = it.findIndex(i => i.id === g), b = a + (e.key === 'ArrowUp' ? -1 : 1); if (it[b]) { it.splice(b, 0, it.splice(a, 1)[0]); touch(); render(); document.querySelector(`[data-grip="${g}"]`).focus(); } }
});

/* ---- dragging exercises into order ---- */
document.addEventListener('pointerdown', e => {
  const g = e.target.closest('[data-grip]'); if (!g) return; e.preventDefault();
  const el = g.closest('[data-item]'), list = $('#list'); el.classList.add('drag');
  const move = ev => { const y = ev.clientY; for (const o of list.children) { if (o === el) continue; const r = o.getBoundingClientRect(), mid = r.top + r.height / 2, before = el.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_PRECEDING; if (before && y < mid) { list.insertBefore(el, o); break; } if (!before && y > mid) { list.insertBefore(el, o.nextSibling); break; } } if (y < 90) scrollBy(0, -9); else if (y > innerHeight - 110) scrollBy(0, 9); };
  const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); const p = ui.view.draft.plan, ids = [...list.children].map(x => x.dataset.item); if (ids.join() !== p.items.map(i => i.id).join()) { p.items.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); touch(); } render(); };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
});

/* ---- start ---- */
setInterval(() => { const c = $('#clock'), w = ui.view?.k === 'active' && active(); if (c && w) c.textContent = mins(Math.max(1, Math.round((Date.now() - w.start) / 60000))); }, 15000);
store.onChange(what => { if (what === 'local') dbx.soon(); else if (what === 'error') toast('השמירה בטלפון נכשלה. כדאי ליצור קובץ גיבוי.'); else { applyTheme(store.get('settings')?.theme); renderSoon(); } });
dbx.onState(() => { const s = $('#sync'); if (s) s.textContent = syncText(); });
addEventListener('online', () => dbx.sync());
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (dbx.connected()) dbx.sync(); } else { dbx.sync(); if (!ui.view) renderSoon(); navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}); } });
try { applyTheme(localStorage.getItem('gym.theme') || 'wine'); } catch { applyTheme('wine'); }
try {
  await store.open(); applyTheme(store.get('settings')?.theme); render(); dbx.sync();
} catch (e) {
  console.error(e); app.innerHTML = `<h1>האפליקציה לא נפתחה</h1><p>${e.message === 'newer-version' ? 'הנתונים בטלפון נשמרו בגרסה חדשה יותר. צריך לסגור את האפליקציה ולפתוח שוב.' : 'הטלפון לא נתן גישה לאחסון. אם הדפדפן במצב פרטי, צריך לפתוח במצב רגיל.'}</p>`;
}
// Works offline. A new version waits until it is accepted, so nothing reloads in the middle of a set.
if ('serviceWorker' in navigator && isSecureContext) {
  const had = !!navigator.serviceWorker.controller; let asked = false;
  navigator.serviceWorker.register('sw.js').then(r => {
    const offer = w => { if (w && had) toast('יש גרסה חדשה לאפליקציה.', () => { asked = true; w.postMessage('go'); }, 'עדכון'); };
    offer(r.waiting); r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked) location.reload(); });
}
