// الفلوس: كل الأرقام بتتحسب من الحركات، مفيش رقم متخزّن لوحده يبوظ.
//
// كل نوع حركة ليه 3 أثار:
//   cash  الفلوس الحقيقية اللي دخلت أو خرجت (في الدرج أو الحساب)
//   rev   دخل المحل (التأمين مش دخل، ده أمانة)
//   ins   التأمينات اللي معانا للعملاء
import { db, uid } from './db.js';
import { log, money } from './store.js';
import { PAY, summary } from './bookings.js';
import { addDays, iso, workDay } from './dates.js';
import { user, must, can, isOwner } from './auth.js';

export const KIND = {
  rent:     { cash: 1,  rev: 1,  ins: 0,  label: PAY.rent, group: 'in' },
  sale:     { cash: 1,  rev: 1,  ins: 0,  label: PAY.sale, group: 'in' },
  damage:   { cash: 1,  rev: 1,  ins: 0,  label: PAY.damage, group: 'in' },
  deduct:   { cash: 0,  rev: 1,  ins: -1, label: PAY.deduct, group: 'in' },
  refund:   { cash: -1, rev: -1, ins: 0,  label: PAY.refund, group: 'in' },
  ins_in:   { cash: 1,  rev: 0,  ins: 1,  label: PAY.ins_in, group: 'ins' },
  ins_out:  { cash: -1, rev: 0,  ins: -1, label: PAY.ins_out, group: 'ins' },
  expense:  { cash: -1, rev: 0,  ins: 0,  label: 'مصروف', group: 'exp' },
  withdraw: { cash: -1, rev: 0,  ins: 0,  label: 'سحب', group: 'box' },
  deposit:  { cash: 1,  rev: 0,  ins: 0,  label: 'إيداع', group: 'box' },
};
export const MANUAL = ['expense', 'withdraw', 'deposit'];
export const EXPENSE_CATS = ['تنظيف ودراي كلين', 'تصليح وخياطة', 'شرا فساتين', 'إيجار المحل', 'مرتبات', 'كهربا ونت ومية', 'إعلانات', 'حاجات تانية'];

// الفترات: الأسبوع بيبدأ السبت زي المحل
export function periods() {
  const t = workDay(), d = new Date(t + 'T12:00:00');
  const wkStart = addDays(t, -((d.getDay() + 1) % 7));
  const mStart = t.slice(0, 8) + '01';
  const pm = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const pmStart = iso(pm), pmEnd = addDays(mStart, -1);
  return [
    { id: 'today', label: 'النهارده', from: t, to: t },
    { id: 'week', label: 'الأسبوع ده', from: wkStart, to: t },
    { id: 'month', label: 'الشهر ده', from: mStart, to: t },
    { id: 'last', label: 'الشهر اللي فات', from: pmStart, to: pmEnd },
    { id: 'year', label: 'السنة دي', from: t.slice(0, 4) + '-01-01', to: t },
    { id: 'all', label: 'من الأول', from: '0000-01-01', to: '9999-12-31' },
  ];
}
// يوم الشغل: دفعة الساعة 12:30 بالليل من نفس يوم الشغل، مش من بكرة (dates.js)
export const dayOf = (p) => workDay(p.at);

export async function ledger() {
  const [ps, bs, cs] = await Promise.all([db.all('payments'), db.all('bookings'), db.all('customers')]);
  return { pays: ps.sort((a, b) => b.at - a.at), bookings: new Map(bs.map((b) => [b.id, b])), customers: new Map(cs.map((c) => [c.id, c])), bs };
}

// أرقام فترة: الدخل، المصاريف، الصافي، وتقسيم الدخل
export function periodTotals(pays, from, to) {
  const inP = pays.filter((p) => { const d = dayOf(p); return d >= from && d <= to; });
  const by = {};
  let rev = 0, exp = 0, cashIn = 0, cashOut = 0;
  for (const p of inP) {
    const k = KIND[p.kind]; if (!k) continue;
    const a = Number(p.amount) || 0;
    by[p.kind] = (by[p.kind] || 0) + a;
    rev += k.rev * a;
    if (p.kind === 'expense') exp += a;
    if (k.cash > 0) cashIn += a; else if (k.cash < 0) cashOut += a;
  }
  return { list: inP, by, rev, exp, net: rev - exp, cashIn, cashOut };
}

// اللي دخل واللي خرج فعلاً في يوم، كل طريقة دفع لوحدها ("من التأمين" مش فلوس اتحركت)
export function dayMoves(pays, day) {
  const by = new Map();
  for (const p of pays) {
    const k = KIND[p.kind]; if (!k?.cash || !p.method || p.method === 'من التأمين' || dayOf(p) !== day) continue;
    const x = by.get(p.method) || by.set(p.method, { method: p.method, in: 0, out: 0 }).get(p.method), a = Number(p.amount) || 0;
    if (k.cash > 0) x.in = r2(x.in + a); else x.out = r2(x.out + a);
  }
  return [...by.values()].sort((a, b) => b.in + b.out - a.in - a.out);
}

// الأرصدة من أول ما بدأنا: فين الفلوس دلوقتي (كل طريقة دفع لوحدها) والتأمينات اللي معانا
const r2 = (n) => Math.round(n * 100) / 100;
export function balances(pays, methods) {
  const by = Object.fromEntries(methods.map((m) => [m, 0]));
  let ins = 0;
  for (const p of pays) {
    const k = KIND[p.kind]; if (!k) continue;
    const a = Number(p.amount) || 0;
    ins = r2(ins + k.ins * a);
    if (k.cash && p.method && p.method !== 'من التأمين') by[p.method] = r2((by[p.method] || 0) + k.cash * a);
  }
  return { by, ins };
}

// فلوس جاية: باقي أي حجز متلغاش (حتى لو الفستان رجع أو اتباع)، والتعويضات اللي على العملاء
export function receivables(bs, pays) {
  const byB = new Map();
  for (const p of pays) if (p.bookingId) (byB.get(p.bookingId) || byB.set(p.bookingId, []).get(p.bookingId)).push(p);
  const due = [], debts = [];
  for (const b of bs) {
    if (b.status === 'cancelled') continue;
    const m = summary(b, byB.get(b.id) || []);
    if (m.due > 0) due.push({ b, amount: m.due });
    if (m.debt > 0) debts.push({ b, amount: m.debt });
  }
  due.sort((a, b) => (a.b.pickup < b.b.pickup ? -1 : 1));
  return { due, debts, dueTotal: due.reduce((t, x) => t + x.amount, 0), debtTotal: debts.reduce((t, x) => t + x.amount, 0) };
}

export async function addManual({ kind, amount, method, category = '', note = '', day, dress = null }) {
  must(kind === 'expense' ? 'money.expense' : 'money.withdraw');
  amount = Number(amount) || 0;
  if (amount <= 0) throw new Error('اكتبي المبلغ');
  // لو اختارتي يوم قديم، الحركة بتتسجل في اليوم ده (الضهر)
  const at = day && day !== workDay() ? new Date(day + 'T12:00:00').getTime() : Date.now();
  const p = { id: uid(), kind, amount, method, category, note, at, createdAt: Date.now(), by: user()?.name || 'الأدمن', byId: user()?.id || null, manual: true };
  if (kind === 'expense' && dress) { p.dressId = dress.id; p.dressCode = dress.code; }
  await db.put('payments', p);
  await log('money', p.id, `${KIND[kind].label}${category ? ` (${category})` : ''} ${money(amount)}${p.dressCode ? ` · ${p.dressCode}` : ''}${note ? ` · ${note}` : ''}`);
  return p;
}
export async function deleteManual(p) {
  if (!p.manual) throw new Error('الحركة دي تبع حجز، اتعاملي معاها من صفحة الحجز');
  // الموظفة تمسح اللي سجلته هي بس، وصاحبة المحل تمسح أي حاجة
  if (!isOwner() && p.byId !== user()?.id) throw new Error('تقدري تمسحي الحركات اللي إنتي سجلتيها بس');
  await db.del('payments', p.id);
  await log('money', p.id, `مسح ${KIND[p.kind].label} ${money(p.amount)}`);
}

// عدّ الدرج: بنقارن اللي المفروض يبقى موجود باللي اتعدّ فعلاً، ونسجل الفرق
export async function saveCount({ method, expected, counted, note, tell = true }) {
  must('money.count');
  // اللي بتعدّ من غير ما تشوف الفلوس: جهازها مش عليه كل الحركات، فالمفروض بيتحسب عند صاحبة المحل (drawerCounts)
  const blind = !can('money.view');
  const rec = { id: uid(), at: Date.now(), method, expected: blind ? null : expected, counted, diff: blind ? null : r2(counted - expected), note, by: user()?.name || 'الأدمن', byId: user()?.id || null };
  const all = await db.meta('drawerCounts', []);
  all.unshift(rec);
  await db.setMeta('drawerCounts', all.slice(0, 300));
  if (tell) tellCounts([rec]);
  await log('money', rec.id, `عدّ ${method}: اتعدّ ${money(counted)}`); // المفروض والفرق بيظهروا للي بتشوف الفلوس بس (countLog)
  return rec;
}
// إشعار صاحبة المحل: مرة واحدة حتى لو اتعدّ كذا محفظة مع بعض
export function tellCounts(recs) {
  if (recs.some((r) => r.diff || r.diff == null)) import('./push.js').then((p) => p.notify('drawer')).catch(() => {});
}
// سطر العدّ في السجل: الرقم المفروض والفرق للي معاها "تشوف الفلوس" بس (والسطور القديمة كان مكتوب فيها)
export function countLog(l, counts, full) {
  if (l.kind !== 'money' || !/^عدّ /.test(l.text || '')) return l.text;
  if (!full) return l.text.replace(/: المفروض .*?(?=، اتعدّ )، /, ': ').replace(/، فرق .*$/, '');
  const c = counts.find((x) => x.id === l.ref);
  return !c || /المفروض/.test(l.text) ? l.text : `${l.text}${c.diff ? `، ${c.diff < 0 ? 'ناقص' : 'زيادة'} ${money(Math.abs(c.diff))}` : '، مظبوط'}`;
}
export async function drawerCounts() {
  const l = await db.meta('drawerCounts', []);
  if (!can('money.view') || !l.some((c) => c.expected == null)) return l;
  const ps = (await db.all('payments')).map((p) => ({ ...p, t: p.createdAt || p.at }));
  return l.map((c) => { if (c.expected != null) return c; const expected = balances(ps.filter((p) => p.t <= c.at), [c.method]).by[c.method] || 0; return { ...c, expected, diff: r2(c.counted - expected) }; });
}

// قيمة المخزن: تمن الشرا لكل الفساتين اللي لسه عندنا
export async function stockValue() {
  const ds = (await db.all('dresses')).filter((d) => d.status !== 'sold');
  const cost = ds.reduce((t, d) => t + (Number(d.cost) || 0), 0);
  const sale = ds.reduce((t, d) => t + (d.forSale ? Number(d.salePrice) || 0 : 0), 0);
  return { count: ds.length, cost, sale, missing: ds.filter((d) => !Number(d.cost)).length };
}
