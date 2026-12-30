// تقسيط الباقي على مواعيد. حساب بس، من غير تخزين (بيتجرب في tests).
//
// الحجز بيتخزن فيه المواعيد والمبالغ بس (b.plan = [{date, amount}])، ومفيش علامة "اتدفعت" تتنسي:
// الدفعات بتتسجل زي أي دفعة، والباقي على الحجز بيتوزع على المواعيد من الآخر للأول،
// فأي فلوس تدخل بتقفل أقرب ميعاد الأول، حتى لو دفعت أكتر أو أقل من القسط.
import { addDays, parse, iso, validDate } from './dates.js';

const n0 = (v) => Number(v) || 0;
// كل ميعاد: كان كام، وفاضل منه كام. extra = باقي مش على أي ميعاد (السعر زاد بعد التقسيط مثلاً)
export function planRows(b, due) {
  const list = (b.plan || []).filter((x) => validDate(x.date) && n0(x.amount) > 0).sort((x, y) => x.date.localeCompare(y.date));
  let left = Math.max(0, due); const rows = [];
  for (const x of [...list].reverse()) { const a = n0(x.amount), l = Math.min(a, left); left -= l; rows.unshift({ date: x.date, amount: a, left: l, paid: l === 0 }); }
  return { rows, extra: list.length ? left : 0 };
}
// الدفعة اللي عليها الدور: أول ميعاد لسه مادفعش، ومعاه أي ميعاد قبله فات (بتتطلب مرة واحدة)
export function nextInst(b, due, today) {
  const { rows } = planRows(b, due), open = rows.filter((r) => r.left > 0); if (!open.length) return null;
  const late = open.filter((r) => r.date < today), row = late.at(-1) || open[0];
  return { date: row.date, amount: open.filter((r) => r.date <= row.date).reduce((t, r) => t + r.left, 0), late: !!late.length };
}
// المطلوب لحد يوم معين (للرسالة: لو فات عليها قسط بيتضاف على اللي بعده)
export const dueBy = (b, due, date) => planRows(b, due).rows.filter((r) => r.date <= date).reduce((t, r) => t + r.left, 0);

// السعر قل: الفرق بيتشال من آخر المواعيد. من غير كده الأقساط الأولى كانت بتبان "اتدفعت" وهي لسه
export function cutPlan(b, was, now) {
  const rows = planRows(b, was).rows; let cut = Math.max(0, rows.reduce((t, r) => t + r.left, 0) - Math.max(0, now));
  if (!cut) return b.plan;
  for (const r of [...rows].reverse()) { const c = Math.min(r.left, cut); cut -= c; r.amount = Math.round((r.amount - c) * 100) / 100; }
  return rows.filter((r) => r.amount > 0).map((r) => ({ date: r.date, amount: r.amount }));
}

export function addMonths(s, k) { const d = parse(s), x = new Date(d.getFullYear(), d.getMonth() + k, 1); x.setDate(Math.min(d.getDate(), new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return iso(x); }
export const EVERY = [['w', 'كل أسبوع'], ['2w', 'كل أسبوعين'], ['m', 'كل شهر']];
const stepDate = (first, i, every) => (every === 'm' ? addMonths(first, i) : addDays(first, i * (every === '2w' ? 14 : 7)));
// تقسيمة جاهزة: أرقام مدوّرة، والفرق كله على آخر قسط
export function splitPlan(total, n, first, every) {
  n = Math.max(1, Math.min(12, n)); const raw = total / n, r = raw >= 500 ? 50 : raw >= 50 ? 10 : 1, each = Math.floor(raw / r) * r;
  return Array.from({ length: n }, (_, i) => ({ date: stepDate(first, i, every), amount: i === n - 1 ? Math.round((total - each * (n - 1)) * 100) / 100 : each }));
}
// '' = تمام، أو سبب الرفض
export function planError(rows, due) {
  if (!rows.length) return 'حطي ميعاد واحد على الأقل';
  if (rows.some((r) => !validDate(r.date))) return 'في ميعاد من غير تاريخ';
  if (rows.some((r) => !(n0(r.amount) > 0))) return 'في ميعاد من غير مبلغ';
  if (new Set(rows.map((r) => r.date)).size !== rows.length) return 'في ميعادين في نفس اليوم';
  const d = Math.round((due - rows.reduce((t, r) => t + n0(r.amount), 0)) * 100) / 100;
  return d ? { diff: d } : '';
}
// تعديل المواعيد: اللي اتدفع بيفضل مكتوب، والجديد مكان اللي لسه مادفعش بس
export function mergePlan(b, due, rows) {
  const old = planRows(b, due).rows.filter((r) => r.left < r.amount).map((r) => ({ date: r.date, amount: Math.round((r.amount - r.left) * 100) / 100 }));
  return [...old, ...rows.map((r) => ({ date: r.date, amount: n0(r.amount) }))];
}
