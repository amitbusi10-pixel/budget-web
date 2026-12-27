// Applying a prepared monthly update (written by the program on the PC) to the budget data.
// Pure functions, shared by the app and by the PC program's own tests. No personal data here.
(function (root) {
  'use strict';
  const C = typeof module !== 'undefined' && module.exports ? require('./calc.js') : root.BudgetCalc;
  const t = s => String(s == null ? '' : s).trim();
  const same = (a, b) => typeof a === 'number' || typeof b === 'number' ? Math.abs(C.num(a) - C.num(b)) <= 0.005 : t(a) === t(b);
  const mon = (S, c) => ((S.years[c.y] || {}).months || {})[c.m];
  const rowOf = (S, c) => { const m = mon(S, c); return m && (m[c.sec] || []).find(r => t(r.name || r.source) === c.row); };

  // How many identical rows there are (two people may pay the same amount on the same day, so one row is not enough to tell).
  const copies = (S, c) => { const m = mon(S, c), v = x => x.amount != null ? x.amount : x.monthly; return m ? (m[c.sec] || []).filter(r => same(v(r), v(c.obj)) && t(r.date) === t(c.obj.date) && t(r.name || r.source) === t(c.obj.name || c.obj.source)).length : 0; };
  // The value that is in the budget now (the user may have changed it since the documents were read).
  function current(S, c) {
    if (c.op === 'open') return mon(S, c) ? c.value : null;
    if (c.op === 'openUsd') return (S.years[c.y] || {}).openUsd;
    if (c.op === 'rate') return (mon(S, c) || {}).rate;
    if (c.op === 'add') return copies(S, c) >= (c.nth || 1) ? c.value : null;
    const r = rowOf(S, c); return r ? r[c.op === 'bal' ? 'balance' : c.field] : undefined;
  }
  // Rows with the same amount and date as a question (more than when the question was written = it is already in the budget).
  const rowsLike = (S, q) => { const m = mon(S, q); return m ? (m[q.kind === 'in' ? 'income' : 'transfers'] || []).filter(r => same(r.amount, q.amount) && t(r.date) === t(q.date)).length : 0; };
  const isAnswered = (S, q) => (q.kind === 'in' || q.kind === 'out') && rowsLike(S, q) > (q.have || 0);
  const isDone = (S, c) => { const v = current(S, c); return v != null && v !== '' && same(v, c.value); };

  function applyOne(S, c) {
    if (c.op === 'open') {
      if (mon(S, c)) return;
      if (!S.years[c.y]) S.years[c.y] = { months: {} };
      const prev = c.m > 1 ? S.years[c.y].months[c.m - 1] : ((S.years[c.y - 1] || {}).months || {})[12];
      const m = prev ? C.deriveMonth(prev) : C.emptyMonth(); m.period = c.period || '';
      // last month's one-time income names are not carried over (the amounts are zero anyway)
      m.income = m.income.filter(x => t(x.type) === 'משכורת');
      S.years[c.y].months[c.m] = m; return;
    }
    if (c.op === 'openUsd') { if (S.years[c.y]) S.years[c.y].openUsd = c.value; return; }
    const m = mon(S, c); if (!m) throw new Error('צריך לסמן גם את השורה "פתיחת חודש"');
    if (c.op === 'rate') { m.rate = c.value; return; }
    if (c.op === 'add') { (m[c.sec] = m[c.sec] || []).push(JSON.parse(JSON.stringify(c.obj))); return; }
    const r = rowOf(S, c); if (!r) throw new Error('השורה לא נמצאה: ' + c.row);
    if (c.op === 'bal') { C.recomputeSavings(S); C.setFundBalance(S, c.y, c.m, m[c.sec].indexOf(r), c.value); return; }
    r[c.field] = c.value; if (c.extra) Object.assign(r, c.extra);
  }

  // An answered question → the row to add (or null: leave it out of the budget).
  function answerToChange(q, a) {
    if (!a || !a.choice || a.choice === 'out') return null;
    const name = t(a.name) || q.suggest || q.text, base = { op: 'add', y: q.y, m: q.m, value: q.amount };
    if (q.kind === 'card') return { ...base, op: 'addTo', sec: 'cards', row: a.choice, date: q.date };
    if (a.choice === 'income') return { ...base, sec: 'income', obj: { source: name, type: q.type || '', amount: q.amount, date: q.date, internal: false } };
    if (a.choice === 'internal') return { ...base, sec: 'income', obj: { source: name, type: 'העברה פנימית', amount: q.amount, date: q.date, internal: true } };
    if (a.choice === 'deposit') return { ...base, sec: 'transfers', obj: { name: 'הפקדה אינטראקטיב', amount: q.amount, date: q.date, cat: 'deposit', note: q.note || '' } };
    if (a.choice === 'regular') return { ...base, sec: 'transfers', obj: { name, amount: q.amount, date: q.date, cat: 'regular', note: q.type || '' } };
    return null;
  }
  function cashChanges(q, a) {
    const out = [], n = v => C.r2(C.num(v));
    if (a && n(a.in) > 0) out.push({ op: 'add', y: q.y, m: q.m, sec: 'income', value: n(a.in), obj: { source: t(a.inName) || 'מזומן', type: 'מזומן', amount: n(a.in), date: '', internal: false } });
    if (a && n(a.out) > 0) out.push({ op: 'add', y: q.y, m: q.m, sec: 'transfers', value: n(a.out), obj: { name: t(a.outName) || 'מזומן', amount: n(a.out), date: '', cat: 'regular', note: 'מזומן' } });
    return out;
  }

  // picks: Set of change ids the user left checked. Returns a NEW data object; the given one is not touched.
  function apply(S0, result, picks, answers, today) {
    const S = JSON.parse(JSON.stringify(S0)); let n = 0;
    for (const c of result.changes || []) if (picks.has(c.id) && !isDone(S, c)) { applyOne(S, c); n++; }
    for (const q of result.questions || []) {
      const a = (answers || {})[q.id];
      if (q.kind === 'cash') { for (const c of cashChanges(q, a)) { applyOne(S, c); n++; } continue; }
      const c = answerToChange(q, a); if (!c) continue;
      if (c.op === 'addTo') { const r = rowOf(S, c); if (!r) throw new Error('הכרטיס לא נמצא: ' + c.row); r.amount = C.r2(C.num(r.amount) + c.value); r.date = c.date; }
      else applyOne(S, c);
      n++;
    }
    C.recomputeSavings(S);
    const ups = Array.isArray(S.updates) ? S.updates : [];
    if (n) S.updates = ups.concat([{ n: ups.reduce((a, u) => Math.max(a, +u.n || 0), 0) + 1, date: today, note: result.note || 'עדכון ממסמכים' }]);
    return { S, n };
  }
  const api = { rowsLike, isAnswered, copies, current, isDone, apply, same };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BudgetAuto = api;
})(typeof window !== 'undefined' ? window : globalThis);
