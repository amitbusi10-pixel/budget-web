// The "ready update" box on the documents screen: what the PC read, what will change, questions, checks, approval.
// Uses app.js (S, ui, ask, tell, esc, money…) at run time and auto.js for the calculations.
'use strict';
let autoData = null, autoErrMsg = '', autoOff = new Set(), autoAns = {}, autoBusy = false, autoFiles = [];
const A_ = () => window.BudgetAuto;
const autoLog = () => (autoData && autoData.reply && Array.isArray(autoData.reply.log)) ? autoData.reply.log : [];
const autoRes = () => { const r = autoData && autoData.result; return r && r.id ? r : null; };
// what is still open: not in the budget yet, not answered yet
function autoOpen() {
  const r = autoRes(); if (!r) return { ch: [], qs: [] };
  // approvals the PC has not processed yet; once processed, the PC decides what is still open (also after ↶)
  const seen = new Set(Array.isArray(r.replySeen) ? r.replySeen : []), fresh = autoLog().filter(l => !seen.has(l.at));
  const gone = new Set(fresh.flatMap(l => l.dismissed || [])), done = new Set(fresh.flatMap(l => (l.answers || []).map(a => a.id)));
  return { ch: (r.changes || []).filter(c => !A_().isDone(S, c) && !gone.has(c.id)), qs: (r.questions || []).filter(q => !done.has(q.id) && !A_().isAnswered(S, q)) };
}
function autoBanner() {
  if (ui.tab === 'docs') return '';
  const o = autoOpen(), n = o.ch.length + o.qs.filter(q => q.kind !== 'cash').length; if (!n) return '';
  return `<div class="banner info" id="autoBanner">📥 המחשב קרא את המסמכים, ויש עדכון שמחכה לאישור שלך. <button class="sm pri" data-tab="docs">לצפייה ואישור</button></div>`;
}
const aNum = (v, cur) => v == null || v === '' ? '—' : typeof v === 'number' ? v.toLocaleString('he-IL', { maximumFractionDigits: 4 }) + (cur ? ' ' + cur : '') : esc(v);
const aWhen = t => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const aMonth = c => MN[c.m - 1] + ' ' + c.y;
function autoQuestion(q) {
  const a = autoAns[q.id] || {}, f = (k, ph, w) => `<input data-aq="${esc(q.id)}" data-af="${k}" value="${esc(a[k] || '')}" placeholder="${ph}"${w ? ' inputmode="decimal"' : ''}>`;
  if (q.kind === 'cash') return `<div class="aq"><b>${esc(q.text)}</b> <span class="muted">(אם לא היו, משאירים ריק)</span>
    <div class="aqr"><span>נכנס במזומן</span>${f('in', 'סכום', 1)}${f('inName', 'ממי / על מה')}</div><div class="aqr"><span>יצא במזומן</span>${f('out', 'סכום', 1)}${f('outName', 'למי / על מה')}</div></div>`;
  const opts = q.kind === 'card' ? q.options.map(o => [o, o]) : q.kind === 'in' ? [['income', 'הכנסה'], ['internal', 'העברה ביני לבין עצמי'], ['out', 'לא להכניס לתקציב']] : [['regular', 'הוצאה'], ['deposit', 'הפקדה לאינטראקטיב'], ['out', 'לא להכניס לתקציב']];
  return `<div class="aq"><b>${q.kind === 'in' ? 'נכנסו' : q.kind === 'out' ? 'יצאו' : 'חיוב של'} ${money(q.amount)} ב-${esc(q.date)}</b><div class="muted">${esc(q.text)}</div>
    <div class="aqr"><select data-aq="${esc(q.id)}" data-af="choice"><option value="">מה זה?</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${a.choice === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${q.kind === 'card' ? '' : f('name', q.suggest ? 'שם: ' + esc(q.suggest) : 'ממי או על מה')}</div></div>`;
}
function renderAuto() {
  const r = autoRes(), H = '<section class="box set" id="auto"><h3>📥 עדכון מהמסמכים</h3>';
  if (autoErrMsg) return `${H}<p class="neg">${esc(autoErrMsg)}</p></section>`;
  if (!autoData) return `${H}<p class="muted">בודק…</p></section>`;
  if (!r) return `${H}<p class="muted">המחשב עוד לא קרא מסמכים. אחרי שמעלים קבצים (למטה), המחשב קורא אותם לבד כשהוא דולק, והעדכון יופיע כאן.</p></section>`;
  const o = autoOpen(), last = autoLog()[autoLog().length - 1], waiting = last && !(Array.isArray(r.replySeen) ? r.replySeen : []).includes(last.at);
  let h = `${H}<p class="muted">המחשב בדק לאחרונה: ${aWhen(r.at)}${r.bankEnd ? ` · תנועות הבנק עד ${esc(r.bankEnd)}` : ''} <button class="sm" id="autoRefresh">רענן</button></p>`;
  if (r.error) h += `<div class="banner bad">הייתה תקלה בקריאה במחשב: ${esc(r.error)}. שום מספר לא השתנה.</div>`;
  const pend = autoFiles.filter(f => !(r.files || []).some(x => x.ym === f.ym && x.name === f.name));
  if (pend.length) h += `<div class="banner info">⏳ מחכים שהמחשב יקרא: ${pend.map(f => esc(f.name)).join(', ')}. צריך שהמחשב יהיה דלוק ומחובר לאינטרנט.</div>`;
  const badF = (r.files || []).filter(f => !f.ok);
  if (badF.length) h += `<div class="banner warn">לא נקראו:<ul>${badF.map(f => `<li><b>${esc(f.name)}</b>: ${esc(f.label)}</li>`).join('')}</ul></div>`;
  const bad = (r.checks || []).filter(c => c.s === 'bad');
  if (bad.length) h += `<div class="banner bad">❗ לא מתאים, כדאי לבדוק לפני אישור:<ul>${bad.map(c => `<li>${c.m ? MN[c.m - 1] + ': ' : ''}${esc(c.t)}</li>`).join('')}</ul></div>`;
  if (o.ch.length) {
    h += '<h4>מה ישתנה</h4><div class="achs">'; let head = '';
    for (const c of o.ch) {
      if (aMonth(c) !== head) { head = aMonth(c); h += `<div class="achm">${esc(head)}</div>`; }
      const now = A_().current(S, c);
      h += `<label class="ach"><input type="checkbox" data-ach="${esc(c.id)}"${autoOff.has(c.id) ? '' : ' checked'}><span class="acl">${esc(c.label)}<small>${esc([c.obj && c.obj.date, c.src].filter(Boolean).join(' · '))}</small></span><span class="acv">${c.op === 'open' ? 'חודש חדש' : c.op === 'add' ? '<b>' + aNum(c.value, c.cur) + '</b>' : `${now == null || now === '' || num(now) === 0 ? '' : `<s>${aNum(now, c.cur)}</s> `}<b>${aNum(c.value, c.cur)}</b>`}</span></label>`;
    }
    h += '</div>';
  }
  if (o.qs.length) h += `<h4>שאלות אליך</h4>${o.qs.map(autoQuestion).join('')}`;
  if (o.ch.length || o.qs.length) h += `<div class="row"><button class="pri" id="autoApply"${autoBusy ? ' disabled' : ''}>✓ אישור והכנסה לתקציב</button></div><p class="muted">לפני ההכנסה נשמר גיבוי, ואפשר לבטל עם ↶. שאלה בלי תשובה תישאר כאן. שינוי שהסרת ממנו את הסימון לא יוצע שוב.</p>`;
  else if (waiting) h += '<div class="banner info">✓ העדכון נכנס לתקציב. המחשב יבדוק אותו שוב מול המסמכים בתוך כמה דקות.</div>';
  else h += '<div class="banner info">✓ התקציב תואם למסמכים. אין מה לעדכן.</div>';
  const ok = (r.checks || []).filter(c => c.s === 'ok'), warn = (r.checks || []).filter(c => c.s === 'warn');
  h += `<details${warn.length ? ' open' : ''}><summary>הבדיקות של המחשב: ${ok.length} תקינות${warn.length ? `, ${warn.length} הערות` : ''}${bad.length ? `, ${bad.length} לא מתאימות` : ''}</summary><ul class="achk">${[...bad, ...warn, ...ok].map(c => `<li>${c.s === 'ok' ? '✓' : c.s === 'warn' ? '⚠' : '✗'} ${c.m ? MN[c.m - 1] + ': ' : ''}${esc(c.t)}</li>`).join('')}</ul></details>`;
  const good = (r.files || []).filter(f => f.ok);
  if (good.length) h += `<details><summary>מסמכים שנקראו: ${good.length}</summary><ul class="achk">${good.map(f => `<li>✓ ${esc(f.name)}: ${esc(f.label)}</li>`).join('')}</ul></details>`;
  return h + '</section>';
}
function paintAuto() {
  const el = document.querySelector('#autobox'), a = document.activeElement;
  if (el && !(a && el.contains(a) && /INPUT|SELECT/.test(a.tagName) && a.type !== 'checkbox')) el.innerHTML = renderAuto();
}
async function refreshAuto() {
  if (!window.api.autoGet || !(window.__driveOnline && window.__driveOnline())) { if (!autoData) { autoErrMsg = 'צריך להתחבר ל-Google כדי לראות את העדכון.'; paintAuto(); } return; }
  const had = autoOpen().ch.length + autoOpen().qs.length;
  let p = null; try { p = JSON.parse(localStorage.getItem('auto-pending') || 'null'); } catch (_) { /* nothing pending */ }
  if (p) { const w = await window.api.autoReply(p); if (w.ok) localStorage.removeItem('auto-pending'); } // an approval whose answers did not reach Drive
  const g = await window.api.autoGet();
  if (!g.ok) { if (!autoData) autoErrMsg = g.error; paintAuto(); return; }
  if (p && localStorage.getItem('auto-pending')) g.reply = { log: ((g.reply || {}).log || []).concat([p]) };
  autoErrMsg = ''; autoData = g;
  if (ui.tab === 'docs') { const l = await window.api.docsList(docMonth); if (l.ok) autoFiles = l.files.map(f => ({ ym: docMonth, name: f.name })); paintAuto(); }
  else if (loaded && had !== autoOpen().ch.length + autoOpen().qs.length && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) render();
}
async function applyAuto() {
  const r = autoRes(), o = autoOpen(); if (!r || autoBusy) return;
  const picks = new Set(o.ch.filter(c => !autoOff.has(c.id)).map(c => c.id)), dismissed = o.ch.filter(c => autoOff.has(c.id)).map(c => c.id), answers = {}, sent = [];
  for (const q of o.qs) {
    const a = autoAns[q.id] || {};
    if (q.kind === 'cash') { if (num(a.in) > 0 && !(a.inName || '').trim() || num(a.out) > 0 && !(a.outName || '').trim()) { tell('במזומן: צריך לכתוב ממי או על מה.'); return; } answers[q.id] = a; }
    else if (a.choice) { if ((a.choice === 'income' || a.choice === 'regular') && !(a.name || '').trim() && !q.suggest) { tell(`חסר שם לתנועה של ${money(q.amount)} ב-${q.date}.`); return; } answers[q.id] = a; }
    else continue;
    sent.push({ id: q.id, kind: q.kind, y: q.y, m: q.m, amount: q.amount, date: q.bankDate, act: q.act, det: q.det, type: q.type, choice: a.choice || '', name: (a.name || '').trim() || q.suggest || '', cash: q.kind === 'cash' ? { in: num(a.in), inName: a.inName || '', out: num(a.out), outName: a.outName || '' } : undefined });
  }
  const left = o.qs.length - sent.length, bad = (r.checks || []).filter(c => c.s === 'bad').length;
  if (!(await ask(`${bad ? `❗ ${bad} בדיקות לא מתאימות. ` : ''}להכניס לתקציב ${picks.size} שינויים${sent.filter(x => x.kind !== 'cash').length ? ` ו-${sent.filter(x => x.kind !== 'cash').length} תשובות` : ''}?${left ? ` ${left} שאלות יישארו פתוחות.` : ''}`, { ok: 'הכנס' }))) return;
  if (autoBusy) return;
  autoBusy = true; paintAuto();
  try {
    await flushSave();
    // approved on another device, or the PC wrote something newer, while this screen was open: show it, change nothing
    const key = () => JSON.stringify([(autoRes() || {}).id, autoOpen().ch.map(c => c.id), autoOpen().qs.map(q => q.id)]), k0 = key(), g = await window.api.autoGet();
    if (!g.ok) throw new Error(g.error);
    autoData = g; if (key() !== k0) { autoBusy = false; render(); tell('העדכון השתנה בינתיים (מהמחשב או ממכשיר אחר). זה המצב העדכני, אפשר לעבור עליו ולאשר שוב.'); return; }
    const d = new Date(), today = [d.getDate(), d.getMonth() + 1, d.getFullYear() % 100].map(x => String(x).padStart(2, '0')).join('.');
    const out = A_().apply(S, { ...r, questions: o.qs }, picks, answers, today); // on a copy: an error leaves the data as it was
    const b = await window.api.backupNow('before-update'); if (!b || !b.name) throw new Error('הגיבוי נכשל' + (b && b.error ? ': ' + b.error : ''));
    pushUndo(true); S = out.S; recompute(); ensureUi(); backups = null;
    queueSave(true); await flushSave();
    const entry = { at: Date.now(), result: r.id, applied: [...picks], dismissed, answers: sent }, w = await window.api.autoReply(entry);
    if (w.ok) autoData.reply = w.reply; else { localStorage.setItem('auto-pending', JSON.stringify(entry)); autoData.reply = { log: autoLog().concat([entry]) }; tell('העדכון נכנס לתקציב. אין כרגע חיבור, והתשובות יישלחו למחשב לבד כשהוא יחזור.'); }
    autoOff = new Set(); autoAns = {}; setStatus(`העדכון נכנס ✓ (${out.n} שינויים)`);
  } catch (e) { tell('ההכנסה נעצרה, והתקציב לא השתנה: ' + e.message); }
  autoBusy = false; render();
}
document.addEventListener('click', e => { if (e.target.id === 'autoApply') applyAuto(); if (e.target.id === 'autoRefresh') { e.target.textContent = 'מרענן…'; refreshAuto(); } });
document.addEventListener('change', e => { const c = e.target.dataset && e.target.dataset.ach; if (c) { if (e.target.checked) autoOff.delete(c); else autoOff.add(c); } });
document.addEventListener('input', e => { const d = e.target.dataset; if (d && d.aq) (autoAns[d.aq] = autoAns[d.aq] || {})[d.af] = e.target.value; });
setInterval(() => { if (document.visibilityState === 'visible' && !autoBusy) refreshAuto().catch(() => {}); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !autoBusy && typeof loaded !== 'undefined' && loaded) refreshAuto().catch(() => {}); });
