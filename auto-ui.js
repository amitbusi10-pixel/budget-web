// The "ready update" box on the documents screen: what the PC read, what will change, questions, checks, approval.
// Uses app.js (S, ui, ask, tell, esc, money…) at run time and auto.js for the calculations.
'use strict';
let autoData = null, autoErrMsg = '', autoBusy = false, autoFiles = [], autoView = '', autoMark = null;
// what the user marked so far; kept in this window, also when Google asks to sign in again in the middle
let autoAns = {}, autoOff = new Set(), autoSkip = new Set(), autoAsk = new Set(), autoSplit = new Set(), autoHist = [];
const autoKeep = () => { try { sessionStorage.setItem('auto-draft', JSON.stringify([autoAns, [...autoOff], [...autoSkip], [...autoAsk], [...autoSplit], autoHist])); } catch (_) { /* memory only */ } };
const autoClear = () => { autoAns = {}; autoOff = new Set(); autoSkip = new Set(); autoAsk = new Set(); autoSplit = new Set(); autoHist = []; try { sessionStorage.removeItem('auto-draft'); } catch (_) { /* nothing kept */ } };
try { const d = JSON.parse(sessionStorage.getItem('auto-draft') || 'null'); if (d) { autoAns = d[0]; autoOff = new Set(d[1]); autoSkip = new Set(d[2]); autoAsk = new Set(d[3]); autoSplit = new Set(d[4]); autoHist = d[5]; if (autoHist.length) autoView = 'now'; } } catch (_) { /* start clean */ }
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
  if (autoMark && (((S.updates || []).slice(-1)[0] || {}).n !== autoMark.n)) autoMark = null; // undone (↶) or replaced
  if (autoMark && autoMark.list.some(x => x.m === ui.tab && x.y === ui.year)) { const others = autoMark.list.filter(x => x.m !== ui.tab || x.y !== ui.year);
    return `<div class="banner good" id="autoDone"><b>✓ העדכון נכנס ל${MN[ui.tab - 1]} ${ui.year}</b><br>מה שהשתנה מסומן בירוק. אפשר לבטל עם ↶.${others.map(x => ` <button class="sm" data-ago="${x.y}|${x.m}">גם ${MN[x.m - 1]} ${x.y}</button>`).join('')} <button class="sm" data-ag="seen">הבנתי</button></div>`; }
  const o = autoOpen(), n = o.ch.length + o.qs.filter(q => q.kind !== 'cash').length; if (!n) return '';
  return `<div class="banner info" id="autoBanner">📥 המחשב קרא את המסמכים, ויש עדכון שמחכה לאישור שלך. <button class="sm pri" data-tab="docs">לצפייה ואישור</button></div>`;
}
const aNum = (v, cur) => v == null || v === '' ? '—' : typeof v === 'number' ? v.toLocaleString('he-IL', { maximumFractionDigits: 4 }) + (cur ? ' ' + cur : '') : esc(v);
const aWhen = t => new Date(t).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const aMonth = c => MN[c.m - 1] + ' ' + c.y;
const autoGeneric = q => !q.det && /^(bit|העב' לאחר|העברה|משיכה|הפקדה)/.test(q.act || ''); // no name in the bank row: nothing to remember it by
const autoOut = 'מתקזז, לא להכניס';
// the possible answers: [value, title, explanation]
function autoOpts(q) {
  if (q.kind === 'card') return q.options.map(o => [o, o, '']);
  if (q.cat === 'atm') return [['regular', 'הוצאה', 'הכסף הוצא. לא רושמים שוב את מה שקנית איתו'], ['out', 'הכסף עדיין אצלי', 'או שיופקד חזרה. לא נכנס לתקציב']];
  if (q.cat === 'cashin') return [['out', 'כסף שמשכתי קודם וחזר לבנק', 'לא נכנס לתקציב'], ['income', 'הכנסה במזומן שהפקדתי', 'מתנה או מכירה']];
  if (q.cat === 'bit') return [['out', 'מתקזז', 'נתתי או החזרתי אותו סכום, למשל במזומן. לא נכנס לתקציב'], ['income', 'הכנסה', 'מתנה, מכירה או החזר'], ['internal', 'העברה ביני לבין עצמי', '']];
  if (q.kind === 'in') return [['income', 'הכנסה', 'מתנה, מכירה או החזר'], ['out', 'מתקזז', 'יצא אותו סכום. לא נכנס לתקציב'], ['internal', 'העברה ביני לבין עצמי', '']];
  return [['regular', 'הוצאה או העברה', ''], ['deposit', 'הפקדה לאינטראקטיב', ''], ['out', 'מתקזז', 'חזר אותו סכום. לא נכנס לתקציב']];
}
const autoChoice = { income: 'הכנסה', regular: 'הוצאה', internal: 'העברה ביני לבין עצמי', deposit: 'הפקדה לאינטראקטיב', out: autoOut };
const autoNeedsName = (q, a) => (a.choice === 'income' || a.choice === 'regular') && q.kind !== 'card';
// Questions → screens: a pair that cancels out is one screen, an answer known from a rule is no screen at all.
function autoFlow(o) {
  const ruled = [], steps = [], byId = Object.fromEntries(o.qs.map(q => [q.id, q]));
  for (const q of o.qs) {
    if (q.ruled && !autoAsk.has(q.id)) { ruled.push(q); continue; }
    if (q.pair && byId[q.mate] && !autoSplit.has(q.pair)) { if (q.kind === 'in') steps.push({ id: q.pair, pair: [q, byId[q.mate]] }); continue; }
    steps.push({ id: q.id, q });
  }
  steps.sort((a, b) => ((a.q || {}).kind === 'cash') - ((b.q || {}).kind === 'cash')); // cash comes last
  const ans = s => autoAns[s.id] || {};
  return { ruled, steps, cur: steps.find(s => !ans(s).done && !autoSkip.has(s.id)) || null, done: steps.filter(s => ans(s).done), skipped: steps.filter(s => autoSkip.has(s.id) && !ans(s).done) };
}
const autoIn = (id, k, lab, dec) => `<label>${lab}<input data-aq="${esc(id)}" data-af="${k}" value="${esc((autoAns[id] || {})[k] || '')}"${dec ? ' inputmode="decimal"' : ''}></label>`;
const autoBtn = (id, v, title, sub, on) => `<button class="aop${on ? ' on' : ''}" data-aid="${esc(id)}" data-av="${esc(v)}">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
function autoScreen(s, F, o) {
  const a = autoAns[s.id] = autoAns[s.id] || {}, i = F.steps.indexOf(s) + 1; let h = `<p class="muted">שאלה ${i} מתוך ${F.steps.length}</p>`, ready = !!a.choice;
  if (s.pair) {
    const [x, y] = s.pair; a.choice = a.choice || 'out';
    h += `<p class="qbig">נכנסו ויצאו ${money(x.amount)}. מתקזז?</p><div class="aln"><span>נכנס ב-${esc(x.date)}<small>${esc(x.text)}</small></span></div><div class="aln"><span>יצא ב-${esc(y.date)}<small>${esc(y.text)}</small></span></div>`
      + autoBtn(s.id, 'out', 'כן, מתקזז', 'שניהם לא נכנסים לתקציב', a.choice === 'out') + autoBtn(s.id, 'split', 'לא, אלה שני דברים שונים', 'אשאל על כל אחד לחוד', false); ready = true;
  } else if (s.q.kind === 'cash') {
    const q = s.q, atm = o.qs.filter(x => x.cat === 'atm' && (autoAns[x.id] || {}).choice === 'regular').reduce((n, x) => n + x.amount, 0);
    h += `<p class="qbig">${esc(q.text)}</p>${atm ? `<p class="muted">כבר סימנת משיכה של ${money(atm)} כהוצאה. לא לרשום כאן את מה שקנית איתה.</p>` : '<p class="muted">משיכה מכספומט לא רושמים כאן. היא מופיעה בבנק, ונשאל עליה לבד.</p>'}`
      + autoBtn(s.id, 'none', 'לא היה', '', a.none) + autoBtn(s.id, 'cin', 'נכנס לי מזומן', 'מתנה או מכירה', a.cin) + (a.cin ? `<div class="ain">${autoIn(s.id, 'in', 'כמה', 1)}${autoIn(s.id, 'inName', 'ממי או על מה')}</div>` : '')
      + autoBtn(s.id, 'cout', 'שילמתי במזומן', '', a.cout) + (a.cout ? `<div class="ain">${autoIn(s.id, 'out', 'כמה', 1)}${autoIn(s.id, 'outName', 'למי או על מה')}</div>` : ''); ready = !!(a.none || a.cin || a.cout);
  } else {
    const q = s.q; h += `<p class="qbig">${q.kind === 'in' ? 'נכנסו' : q.kind === 'out' ? 'יצאו' : 'חיוב של'} ${money(q.amount)}${q.cat === 'bit' ? ' בביט' : q.cat === 'atm' ? ' מכספומט' : ''}</p><p class="muted">${esc(q.date)} · ${esc(q.text)}</p>${q.hint ? `<div class="banner warn">${esc(q.hint)}</div>` : ''}`
      + autoOpts(q).map(([v, t, sub]) => autoBtn(s.id, v, t, sub, a.choice === v)).join('');
    if (autoNeedsName(q, a)) h += `<div class="ain">${autoIn(s.id, 'name', q.kind === 'in' ? 'ממי או על מה' : 'למי או על מה')}</div>`;
    if (a.choice && q.kind !== 'card') h += autoGeneric(q) ? '<p class="muted">הבנק לא כותב כאן שם, לכן אשאל גם בפעם הבאה.</p>' : `<label class="arem"><input type="checkbox" data-arem="${esc(s.id)}"${a.remember ? ' checked' : ''}><span>לזכור: "${esc(q.det || q.act)}" זה תמיד ${esc(autoChoice[a.choice])}</span></label>`;
  }
  return h + `<button class="bigb" data-ag="next"${ready ? '' : ' disabled'}>${F.steps.filter(x => !(autoAns[x.id] || {}).done && !autoSkip.has(x.id)).length > 1 ? 'הבא' : 'לסיכום'}</button><div class="alk">${autoHist.length ? '<button data-ag="back">חזרה</button>' : '<span></span>'}<button data-ag="skip">לא יודע, לשאול אחר כך</button></div>`;
}
// one line for every answer, on the summary
function autoSaid(s) {
  const a = autoAns[s.id] || {};
  if (s.pair) return [[`${s.pair[0].text}: נכנס ויצא`, 'מתקזז', 'לא נכנס']];
  if (s.q.kind === 'cash') return a.none ? [['מזומן', '', 'לא היה']] : [a.cin && [`${a.inName} (מזומן)`, 'הכנסה', money(num(a.in))], a.cout && [`${a.outName} (מזומן)`, 'הוצאה', money(num(a.out))]].filter(Boolean);
  if (s.q.kind === 'card') return [[a.choice, 'חיוב כרטיס', money(s.q.amount)]];
  return [[(a.name || '').trim() || s.q.suggest || s.q.text, `${autoChoice[a.choice]} · ${s.q.date}`, a.choice === 'out' ? 'לא נכנס' : money(s.q.amount)]];
}
const autoSteps = k => `<ol class="stp">${['העלאה', 'קריאה', 'שאלות', 'סיכום'].map((t, i) => `<li class="${i < k ? 'on' : ''}${i === k - 1 ? ' now' : ''}">${t}</li>`).join('')}</ol>`;
const autoUp = (t, cls) => `<label class="bigb ${cls || ''}">${t}<input type="file" id="docFiles" multiple accept=".pdf,.xlsx,.xls,.csv,.txt,image/*" hidden></label><p class="muted" id="docMsg">${esc(docNote)}</p>`;
const autoNorm = n => String(n).replace(/[\\/:*?"<>|]/g, '_').replace(/ \(\d+\)(?=\.[^.]*$|$)/, ''); // Drive on the PC may rename a file a little
const autoReadOf = f => ((autoRes() || {}).files || []).find(x => x.ym === f.ym && autoNorm(x.name) === autoNorm(f.name));
const autoPending = () => autoFiles.filter(f => !autoReadOf(f) || (f.time && f.time > autoRes().at));
const autoTo = f => f.to ? `נכנס ל${MN[f.to.m - 1]} ${f.to.y}` : '';
// the documents of the running month: from the 8th this month, before it the previous one
function autoNeed(now = new Date()) { const d = new Date(now.getFullYear(), now.getMonth() - (now.getDate() < 8 ? 1 : 0), 1), r = autoRes(); return ((r && r.need) || []).find(x => x.y === d.getFullYear() && x.m === d.getMonth() + 1) || null; }
// Did the PC already read the documents of this reminder? ("docs" of November belong to the budget month of December)
function autoHave(rem) {
  const [y, m] = rem.ym.split('-').map(Number), d = new Date(y, m - 1 + (rem.kind === 'docs' ? 1 : 0), 1), n = (((autoRes() || {}).need) || []).find(x => x.y === d.getFullYear() && x.m === d.getMonth() + 1);
  return !!n && n.items.filter(i => rem.kind === 'docs' ? i.k === 'bank' || i.k === 'payslip' : i.k === rem.kind).every(i => i.s === 'ok') && n.items.some(i => i.k === (rem.kind === 'docs' ? 'bank' : rem.kind));
}
function autoBadFiles() {
  let seen = []; try { seen = JSON.parse(localStorage.getItem('auto-badok') || '[]'); } catch (_) { /* none */ }
  const l = ((autoRes() || {}).files || []).filter(f => !f.ok && !seen.includes(f.ym + '/' + f.name));
  return l.length ? `<div class="banner warn" id="autoBad">לא נקראו:<ul>${l.map(f => `<li><b><bdi dir="ltr">${esc(f.name)}</bdi></b>: ${esc(f.label)}</li>`).join('')}</ul><button class="sm" data-ag="badok">הבנתי</button></div>` : '';
}
function autoUploadStep(r, o) {
  const n = autoNeed(), today = new Date().toISOString().slice(0, 10); let h = autoSteps(1);
  if (o.ch.length || o.qs.length) h += '<button class="bigb go" data-ag="cont">יש עדכון שמחכה לך. להמשך</button>';
  if (n) h += `<h4>מה צריך ל${MN[n.m - 1]} ${n.y}</h4><p class="muted">לא בוחרים חודש. המחשב מזהה לבד מה כל קובץ ולאן הוא שייך.</p>` + n.items.map(i => { const later = i.s === 'miss' && i.due && today < i.due;
    return `<div class="aln"><span>${esc(i.t)}${i.n ? `<small>${esc(i.n)}</small>` : ''}</span>${i.s === 'ok' ? '<span class="st ok">✓ הועלה</span>' : i.s === 'none' ? '<span class="st mu">לא צריך</span>' : later ? `<span class="st mu">ב-${+i.due.slice(8)}.${+i.due.slice(5, 7)}</span>` : i.s === 'part' ? '<span class="st w">חלקי</span>' : '<span class="st w">חסר</span>'}</div>`; }).join('');
  else h += '<p class="muted">מעלים יחד את כל המסמכים: עו"ש, תלוש, פירוטי כרטיסים ודוח אינטראקטיב של החודש שעבר. המחשב מזהה לבד לאיזה חודש כל אחד שייך.</p>';
  return h + autoUp('⬆ בחירת קבצים');
}
function autoReadStep(p) {
  const old = p.some(f => f.time && Date.now() - f.time > 15 * 6e4);
  return autoSteps(2) + `<h4>המחשב קורא…</h4><p class="muted">⏳ מחכים שהמחשב יקרא. בדרך כלל עד 5 דקות. אפשר לסגור ולחזור אחר כך.</p>${old ? '<div class="banner warn">עברו יותר מ-15 דקות. צריך לבדוק שהמחשב דלוק ומחובר לאינטרנט.</div>' : ''}`
    + autoFiles.map(f => { const x = p.includes(f) ? null : autoReadOf(f); return `<div class="aln"><span><b><bdi dir="ltr">${esc(f.name)}</bdi></b><small>${x ? esc(x.label) + (autoTo(x) ? ' · ' + autoTo(x) : '') : 'עוד לא נקרא'}</small></span><span class="st ${x ? x.ok ? 'ok' : 'w' : 'mu'}">${x ? x.ok ? '✓' : '⚠ לא נקרא' : '⏳'}</span></div>`; }).join('') + autoUp('+ עוד קבצים', 'sec');
}
function autoSumStep(r, o, F) {
  let h = autoSteps(4), head = ''; const bad = (r.checks || []).filter(c => c.s === 'bad');
  if (bad.length) h += `<div class="banner bad">❗ לא מתאים, כדאי לבדוק לפני אישור:<ul>${bad.map(c => `<li>${c.m ? MN[c.m - 1] + ': ' : ''}${esc(c.t)}</li>`).join('')}</ul></div>`;
  if (o.ch.length) {
    h += '<h4>מה ישתנה</h4><p class="muted">להוריד סימון ממה שלא נכון.</p><div class="achs">';
    for (const c of o.ch) {
      if (aMonth(c) !== head) { head = aMonth(c); h += `<div class="achm">${esc(head)}</div>`; }
      const now = A_().current(S, c);
      h += `<label class="ach"><input type="checkbox" data-ach="${esc(c.id)}"${autoOff.has(c.id) ? '' : ' checked'}><span class="acl">${c.rule ? '🧠 ' : ''}${esc(c.label)}<small>${esc([c.obj && c.obj.date, c.src].filter(Boolean).join(' · '))}</small></span><span class="acv">${c.op === 'open' ? 'חודש חדש' : c.op === 'add' ? '<b>' + aNum(c.value, c.cur) + '</b>' : `${now == null || now === '' || num(now) === 0 ? '' : `<s>${aNum(now, c.cur)}</s> `}<b>${aNum(c.value, c.cur)}</b>`}</span></label>`;
    }
    h += '</div>';
  }
  if (F.done.length) h += '<h4>מה שענית</h4>' + F.done.flatMap(s => autoSaid(s).map(([t, sub, v]) => `<div class="aln"><span>${esc(t)}<small>${esc(sub)}</small></span><span class="st">${esc(v)} <button class="sm" data-aedit="${esc(s.id)}">שינוי</button></span></div>`)).join('');
  if (F.ruled.length) h += '<h4>🧠 לפי חוק שלמדתי</h4>' + F.ruled.map(q => `<div class="aln"><span>${esc(q.preset.name || q.suggest || q.text)}<small>${esc(autoChoice[q.preset.choice])} · ${esc(q.date)}</small></span><span class="st">${q.preset.choice === 'out' ? 'לא נכנס' : money(q.amount)} <button class="sm" data-aask="${esc(q.id)}">הפעם אחרת</button></span></div>`).join('');
  if (F.skipped.length) h += `<div class="banner warn">${F.skipped.length === 1 ? 'שאלה אחת נשארה פתוחה' : F.skipped.length + ' שאלות נשארו פתוחות'}. <button class="sm" data-ag="unskip">לענות עכשיו</button></div>`;
  return h + `<button class="bigb go" id="autoApply"${autoBusy ? ' disabled' : ''}>✓ אישור והכנסה לתקציב</button><p class="muted">לפני ההכנסה נשמר גיבוי, ואפשר לבטל עם ↶. שינוי שהסרת ממנו את הסימון לא יוצע שוב.</p>`;
}
const autoRulesNow = r => { // with what was changed here and the PC has not read yet
  const seen = new Set(r.replySeen || []), fr = autoLog().filter(l => l.rules && !seen.has(l.at)).map(l => l.rules); let list = [...(r.rules || [])], off = new Set(r.off || []);
  for (const x of fr) { list = list.filter(q => !(x.del || []).includes(q.key)); for (const n of x.add || []) list.push({ key: '', what: `כשכתוב "${n.has}"`, choice: n.choice, name: n.name, dir: n.dir }); for (const k of x.off || []) off.add(k); for (const k of x.on || []) off.delete(k); }
  return { list, off };
};
function autoRulesStep(r) {
  const { list, off } = autoRulesNow(r), a = autoAns['+rule'] = autoAns['+rule'] || { dir: 'in' };
  let h = '<h4>🧠 מה המחשב למד</h4><p class="muted">חוק ממלא לבד, ורואים אותו בסיכום לפני האישור.</p>';
  h += `<div class="aln"><span>נכנס ויצא אותו סכום, אותו אדם<small>${off.has('pair') ? 'כבוי: נשאל על כל אחד לחוד' : 'תוך שבועיים: מסומן מראש כמתקזז'}</small></span><button class="sm" data-apair="${off.has('pair') ? 'on' : 'off'}">${off.has('pair') ? 'להדליק' : 'לכבות'}</button></div>
    <div class="aln"><span>ביט שהגיע לבנק<small>תמיד שואל: מתקזז, הכנסה או העברה לעצמי</small></span></div><div class="aln"><span>משיכה מכספומט<small>תמיד שואל: הוצאה, או שהכסף עדיין אצלך</small></span></div>`;
  h += list.map(x => `<div class="aln"><span>${esc(x.what)}<small>${x.dir === 'in' ? 'נכנס' : x.dir === 'out' ? 'יוצא' : ''} · תמיד: ${esc(autoChoice[x.choice] || '')}${x.name && x.choice !== 'out' ? `, "${esc(x.name)}"` : ''}</small></span>${x.key ? `<button class="sm" data-adel="${esc(x.key)}">מחק</button>` : '<span class="st mu">נשמר</span>'}</div>`).join('') || '<p class="muted">עוד אין חוקים שלמדתי ממך. כשתענה על שאלה ותסמן "לזכור", היא תופיע כאן.</p>';
  const ch = a.dir === 'out' ? ['regular', 'deposit', 'out'] : ['income', 'internal', 'out'];
  if (a.open) h += `<h4>חוק חדש</h4><div class="ain"><label>כסף ש…<select data-aq="+rule" data-af="dir" data-re="1"><option value="in"${a.dir === 'in' ? ' selected' : ''}>נכנס</option><option value="out"${a.dir === 'out' ? ' selected' : ''}>יוצא</option></select></label>${autoIn('+rule', 'has', 'כשכתוב בתנועה (למשל שם)')}<label>זה תמיד<select data-aq="+rule" data-af="choice"><option value="">לבחור</option>${ch.map(c => `<option value="${c}"${a.choice === c ? ' selected' : ''}>${autoChoice[c]}</option>`).join('')}</select></label>${autoIn('+rule', 'name', 'השם שיירשם')}</div><button class="bigb" data-ag="saverule">שמירת החוק</button>`;
  else h += '<button class="bigb sec" data-ag="newrule">+ חוק חדש</button>';
  return h + '<button class="bigb sec" data-ag="close">חזרה למסמכים</button>';
}
function renderAuto() {
  const r = autoRes(), o = autoOpen(), F = autoFlow(o), H = '<section class="box set" id="auto"><h3>📥 עדכון מהמסמכים</h3>';
  if (autoErrMsg) return `${H}<p class="neg">${esc(autoErrMsg)}</p></section>`;
  if (!autoData) return `${H}<p class="muted">בודק…</p></section>`;
  const p = r ? autoPending() : autoFiles;
  if (!r) return `${H}${p.length ? autoReadStep(p) : autoUploadStep(null, o)}<p class="muted">המחשב עוד לא קרא מסמכים. אחרי שמעלים קבצים, הוא קורא אותם לבד כשהוא דולק.</p></section>`;
  if (autoView === 'rules') return H + autoRulesStep(r) + '</section>';
  const last = autoLog()[autoLog().length - 1], waiting = last && !(Array.isArray(r.replySeen) ? r.replySeen : []).includes(last.at);
  let h = H; if (r.error) h += `<div class="banner bad">הייתה תקלה בקריאה במחשב: ${esc(r.error)}. שום מספר לא השתנה.</div>`;
  h += autoBadFiles(); const bad0 = (r.checks || []).filter(c => c.s === 'bad');
  const work = o.ch.length || o.qs.length, step = autoView === 'upload' ? 1 : p.length && autoView !== 'now' ? 2 : F.cur ? 3 : work ? 4 : 1;
  if (step === 2) h += autoReadStep(p) + (work ? '<button class="bigb sec" data-ag="now">בינתיים, לעדכון שכבר מוכן</button>' : '');
  else if (step === 3) h += autoSteps(3) + autoScreen(F.cur, F, o);
  else if (step === 4) h += autoSumStep(r, o, F);
  else {
    if (bad0.length) h += `<div class="banner bad">❗ לא מתאים:<ul>${bad0.map(c => `<li>${c.m ? MN[c.m - 1] + ': ' : ''}${esc(c.t)}</li>`).join('')}</ul></div>`;
    if (!work) h += waiting ? `<div class="banner info">${(last.applied || []).length || (last.answers || []).length ? '✓ העדכון נכנס לתקציב. המחשב יבדוק אותו שוב מול המסמכים בתוך כמה דקות.' : '✓ נשמר. המחשב יתחיל להשתמש בזה בתוך כמה דקות.'}</div>` : '<div class="banner good">✓ התקציב תואם למסמכים. אין מה לעדכן.</div>';
    h += autoUploadStep(r, o);
  }
  if (step > 2) h += '<div class="alk"><button data-ag="more">+ להעלות עוד קבצים</button></div>';
  const ok = (r.checks || []).filter(c => c.s === 'ok'), warn = (r.checks || []).filter(c => c.s === 'warn'), bad = (r.checks || []).filter(c => c.s === 'bad');
  if (step !== 3) {
    h += `<details><summary>הבדיקות של המחשב: ${ok.length} תקינות${warn.length ? `, ${warn.length} הערות` : ''}${bad.length ? `, ${bad.length} לא מתאימות` : ''}</summary><ul class="achk">${[...bad, ...warn, ...ok].map(c => `<li>${c.s === 'ok' ? '✓' : c.s === 'warn' ? '⚠' : '✗'} ${c.m ? MN[c.m - 1] + ': ' : ''}${esc(c.t)}</li>`).join('')}</ul></details>`;
    const good = (r.files || []).filter(f => f.ok);
    if (good.length) h += `<details><summary>מסמכים שנקראו: ${good.length}</summary><ul class="achk">${good.map(f => `<li>✓ <bdi dir="ltr">${esc(f.name)}</bdi>: ${esc(f.label)}${autoTo(f) ? ' · ' + autoTo(f) : ''}</li>`).join('')}</ul></details>`;
    h += `<div class="alk"><button data-ag="rules">🧠 מה המחשב למד</button><button id="autoRefresh">רענן</button></div><p class="muted">המחשב בדק לאחרונה: ${aWhen(r.at)}${r.bankEnd ? ` · תנועות הבנק עד ${esc(r.bankEnd)}` : ''}</p>`;
  }
  return h + '</section>';
}
function paintAuto(force) {
  const el = document.querySelector('#autobox'), a = document.activeElement;
  if (!el || (!force && a && el.contains(a) && /INPUT|SELECT/.test(a.tagName) && !/checkbox|file/.test(a.type))) return;
  const open = [...el.querySelectorAll('details')].map(d => d.open); el.innerHTML = renderAuto();
  if (!force) [...el.querySelectorAll('details')].forEach((d, i) => { d.open = !!open[i]; });
}
// the rows that the last approval changed, on the month screen
function autoMarkRows() {
  const x = autoMark && autoMark.list.find(x => x.m === ui.tab && x.y === ui.year); if (!x) return;
  for (const k of x.rows) { const e = document.querySelector(`[data-k^="${k}|"]`); if (e && e.closest('.r')) e.closest('.r').classList.add('anew'); }
}
function autoDiff(S0, S1) { // which months and rows are different after the update
  const list = [];
  for (const y of Object.keys(S1.years)) for (const m of Object.keys(S1.years[y].months)) {
    const a = ((S0.years[y] || { months: {} }).months || {})[m] || {}, b = S1.years[y].months[m], rows = [];
    for (const sec of ['fixed', 'cards', 'transfers', 'income', 'savings', 'investments']) if (sec !== 'fixed' || (a.fixed || []).length) (b[sec] || []).forEach((r, i) => { if (JSON.stringify(r) !== JSON.stringify((a[sec] || [])[i])) rows.push(`${sec}|${i}`); });
    if (rows.length || a.rate !== b.rate) list.push({ y: +y, m: +m, rows });
  }
  return list;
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
  if (ui.tab === 'docs') { const l = await window.api.docsList(docMonth); if (l.ok) autoFiles = l.files.map(f => ({ ym: docMonth, name: f.name, time: f.time })); paintAuto(); }
  else if (loaded && had !== autoOpen().ch.length + autoOpen().qs.length && !/INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) render();
}
// The answers as they are sent to the PC and put into the budget.
function autoCollect(o, F) {
  const answers = {}, sent = [];
  const add = (q, a) => { answers[q.id] = a; sent.push({ id: q.id, kind: q.kind, y: q.y, m: q.m, amount: q.amount, date: q.bankDate, act: q.act, det: q.det, type: q.type, choice: a.choice || '', name: (a.name || '').trim() || q.suggest || '', ruled: a.ruled, remember: q.kind === 'in' || q.kind === 'out' ? !!a.remember : undefined, cash: q.kind === 'cash' ? { in: num(a.in), inName: a.inName || '', out: num(a.out), outName: a.outName || '' } : undefined }); };
  for (const q of F.ruled) add(q, { ...q.preset, ruled: true });
  for (const s of F.done) {
    const a = autoAns[s.id];
    if (s.pair) for (const q of s.pair) add(q, { choice: 'out' });
    else if (s.q.kind === 'cash') add(s.q, { in: a.cin ? a.in : 0, inName: a.cin ? a.inName : '', out: a.cout ? a.out : 0, outName: a.cout ? a.outName : '' });
    else add(s.q, a);
  }
  return { answers, sent };
}
async function applyAuto() {
  const r = autoRes(), o = autoOpen(); if (!r || autoBusy) return;
  const F = autoFlow(o), picks = new Set(o.ch.filter(c => !autoOff.has(c.id)).map(c => c.id)), dismissed = o.ch.filter(c => autoOff.has(c.id)).map(c => c.id), { answers, sent } = autoCollect(o, F);
  const left = F.skipped.length + (F.cur ? 1 : 0), bad = (r.checks || []).filter(c => c.s === 'bad').length;
  if ((bad || left) && !(await ask(`${bad ? `❗ ${bad === 1 ? 'בדיקה אחת לא מתאימה' : bad + ' בדיקות לא מתאימות'}. ` : ''}${left ? `${left === 1 ? 'שאלה אחת תישאר פתוחה' : left + ' שאלות יישארו פתוחות'}. ` : ''}להכניס לתקציב בכל זאת?`, { ok: 'הכנס' }))) return;
  if (autoBusy) return;
  autoBusy = true; paintAuto(true); let go = false;
  try {
    await flushSave();
    // approved on another device, or the PC wrote something newer, while this screen was open: show it, change nothing
    const key = () => JSON.stringify([(autoRes() || {}).id, autoOpen().ch.map(c => c.id), autoOpen().qs.map(q => q.id)]), k0 = key(), g = await window.api.autoGet();
    if (!g.ok) throw new Error(g.error);
    autoData = g; if (key() !== k0) { autoBusy = false; render(); tell('העדכון השתנה בינתיים (מהמחשב או ממכשיר אחר). זה המצב העדכני, אפשר לעבור עליו ולאשר שוב.'); return; }
    const d = new Date(), today = [d.getDate(), d.getMonth() + 1, d.getFullYear() % 100].map(x => String(x).padStart(2, '0')).join('.');
    const out = A_().apply(S, { ...r, questions: o.qs }, picks, answers, today); // on a copy: an error leaves the data as it was
    const b = await window.api.backupNow('before-update'); if (!b || !b.name) throw new Error('הגיבוי נכשל' + (b && b.error ? ': ' + b.error : ''));
    const old = S; pushUndo(true); S = out.S; recompute(); ensureUi(); backups = null;
    queueSave(true); await flushSave();
    const entry = { at: Date.now(), result: r.id, applied: [...picks], dismissed, answers: sent }, w = await window.api.autoReply(entry);
    if (w.ok) autoData.reply = w.reply; else { localStorage.setItem('auto-pending', JSON.stringify(entry)); autoData.reply = { log: autoLog().concat([entry]) }; tell('העדכון נכנס לתקציב. אין כרגע חיבור, והתשובות יישלחו למחשב לבד כשהוא יחזור.'); }
    autoClear(); autoView = ''; docNote = ''; setStatus(`העדכון נכנס ✓ (${out.n} שינויים)`);
    const list = autoDiff(old, S), t = list[list.length - 1]; // straight to the month that was updated (the latest one)
    if (out.n && t) { autoMark = { n: ((S.updates || []).slice(-1)[0] || {}).n, list }; ui.year = t.y; ui.tab = t.m; go = true; }
  } catch (e) { tell('ההכנסה נעצרה, והתקציב לא השתנה: ' + e.message); }
  autoBusy = false; render(); if (go) scrollTo(0, 0);
}
async function autoSendRules(rules) {
  if (autoBusy) return; autoBusy = true;
  const w = await window.api.autoReply({ at: Date.now(), result: (autoRes() || {}).id, applied: [], dismissed: [], answers: [], rules }); autoBusy = false;
  if (w.ok) { autoData.reply = w.reply; if (rules.add) delete autoAns['+rule']; } else tell('החוק לא נשמר: ' + w.error);
  autoKeep(); paintAuto(true);
}
function autoNext() {
  const F = autoFlow(autoOpen()), s = F.cur; if (!s) return; const a = autoAns[s.id];
  if (s.q && s.q.kind === 'cash') { if (a.cin && !(num(a.in) > 0 && (a.inName || '').trim()) || a.cout && !(num(a.out) > 0 && (a.outName || '').trim())) { tell('במזומן: צריך לכתוב סכום, וגם ממי או על מה.'); return; } }
  else if (s.q && autoNeedsName(s.q, a) && !(a.name || '').trim()) { tell('צריך לכתוב ממי או על מה.'); return; }
  a.done = true; autoHist.push(s.id); autoKeep(); paintAuto(true); scrollTo(0, 0);
}
function autoPick(id, v) {
  const s = autoFlow(autoOpen()).steps.find(x => x.id === id), a = autoAns[id] = autoAns[id] || {}; if (!s) return;
  if (s.pair) { if (v === 'split') { autoSplit.add(id); delete autoAns[id]; } else a.choice = 'out'; }
  else if (s.q.kind === 'cash') { if (v === 'none') { a.none = !a.none; a.cin = a.cout = false; } else { a[v] = !a[v]; a.none = false; } }
  else { a.choice = v; if (a.name == null) a.name = s.q.suggest || ''; a.remember = v !== 'out' && s.q.kind !== 'card' && !autoGeneric(s.q); }
  autoKeep(); paintAuto(true);
}
const autoReopen = id => { if (autoAns[id]) autoAns[id].done = false; autoSkip.delete(id); autoHist = autoHist.filter(x => x !== id); };
const autoGo = {
  next: autoNext,
  back() { const id = autoHist.pop(); if (id) autoReopen(id); },
  skip() { const s = autoFlow(autoOpen()).cur; if (s) { autoSkip.add(s.id); autoHist.push(s.id); } },
  unskip() { autoSkip = new Set(); },
  more() { autoView = 'upload'; }, cont() { autoView = 'now'; }, now() { autoView = 'now'; }, rules() { autoView = 'rules'; }, close() { autoView = ''; },
  newrule() { (autoAns['+rule'] = autoAns['+rule'] || { dir: 'in' }).open = true; },
  saverule() {
    const a = autoAns['+rule'] || {}; if ((a.has || '').trim().length < 2 || !a.choice) { tell('צריך לכתוב לפחות שתי אותיות שמופיעות בתנועה, ולבחור מה זה.'); return; }
    if ((a.choice === 'income' || a.choice === 'regular') && !(a.name || '').trim()) { tell('צריך לכתוב את השם שיירשם בתקציב.'); return; }
    autoSendRules({ add: [{ has: a.has.trim(), dir: a.dir, choice: a.choice, name: (a.name || '').trim() }] });
  },
  badok() { try { localStorage.setItem('auto-badok', JSON.stringify(((autoRes() || {}).files || []).filter(f => !f.ok).map(f => f.ym + '/' + f.name))); } catch (_) { /* shown again next time */ } },
  seen() { autoMark = null; render(); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (b.id === 'autoApply') applyAuto();
  else if (b.id === 'autoRefresh') { b.textContent = 'מרענן…'; refreshAuto(); }
  else if (d.av !== undefined) autoPick(d.aid, d.av);
  else if (d.ag) { autoGo[d.ag](); if (!/next|saverule|seen/.test(d.ag)) { autoKeep(); paintAuto(true); } }
  else if (d.aedit) { autoReopen(d.aedit); autoKeep(); paintAuto(true); }
  else if (d.aask) { autoAsk.add(d.aask); autoKeep(); paintAuto(true); }
  else if (d.ago) { const [y, m] = d.ago.split('|').map(Number); ui.year = y; ui.tab = m; render(); scrollTo(0, 0); }
  else if (d.apair) autoSendRules({ [d.apair]: ['pair'] });
  else if (d.adel) ask('למחוק את החוק? בפעם הבאה המחשב ישאל שוב.', { ok: 'מחק' }).then(ok => { if (ok) autoSendRules({ del: [d.adel] }); });
});
document.addEventListener('change', e => {
  const d = e.target.dataset || {};
  if (d.ach) { if (e.target.checked) autoOff.delete(d.ach); else autoOff.add(d.ach); autoKeep(); }
  if (d.arem) { autoAns[d.arem].remember = e.target.checked; autoKeep(); }
  if (d.re) { autoAns['+rule'].choice = ''; paintAuto(true); }
});
document.addEventListener('input', e => { const d = e.target.dataset; if (d && d.aq) { (autoAns[d.aq] = autoAns[d.aq] || {})[d.af] = e.target.value; autoKeep(); } });
setInterval(() => { if (document.visibilityState === 'visible' && !autoBusy) refreshAuto().catch(() => {}); }, 60000);
setInterval(() => { if (document.visibilityState === 'visible' && !autoBusy && ui.tab === 'docs' && autoFiles.length && autoPending().length) refreshAuto().catch(() => {}); }, 15000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !autoBusy && typeof loaded !== 'undefined' && loaded) refreshAuto().catch(() => {}); });
