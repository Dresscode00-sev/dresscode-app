// مواعيد الرسايل اللي بتتبعت لوحدها: أنهي رسالة، لمين، وإمتى. حساب بس، من غير تخزين ولا إرسال (بيتجرب لوحده في tests).
//
// القواعد:
// - كل رسالة ليها رقم ثابت (الحجز + النوع + الميعاد)، فمستحيل نفس الرسالة تتبعت مرتين.
// - الميعاد اتغير؟ الرقم بيتغير، فالتذكير بيتبعت بالميعاد الجديد.
// - تذكير الرجوع مابيتبعتش يوم الفرح نفسه: بيستنى اليوم اللي بعده.
// - الحجز اللي اتعمل النهارده واستلامه بكرة مابيتبعتلوش تذكير: التأكيد لسه واصل.
// - الكمبيوتر كان مقفول يوم التذكير؟ بيتبعت اليوم اللي بعده لو لسه ليه لازمة، والكلام بيتكتب بيوم الإرسال.
import { addDays, iso, diffDays } from './dates.js';
import { planRows } from './payplan.js';

export const AUTO_KINDS = [
  { k: 'confirm', label: 'تأكيد الحجز', hint: 'بعد ما الحجز يتسجل بشوية، عشان لو في حاجة هتتعدل', opt: ['min', [[2, 'بعد دقيقتين'], [10, 'بعد 10 دقايق'], [30, 'بعد نص ساعة'], [60, 'بعد ساعة']]] },
  { k: 'fitting', label: 'تذكير بالبروفة', hint: 'لكل بروفة متسجلة على الحجز', opt: ['days', [[0, 'نفس اليوم'], [1, 'قبلها بيوم'], [2, 'قبلها بيومين']]] },
  { k: 'inst', label: 'تذكير بالقسط', hint: 'للحجوزات المتقسطة، وبيقف أول ما الدفعة تتسجل', opt: ['days', [[0, 'نفس اليوم'], [1, 'قبله بيوم'], [2, 'قبله بيومين'], [3, 'قبله بـ3 أيام']]], opt2: ['again', [[0, 'مرة واحدة'], [2, 'وتاني لو فات بيومين'], [5, 'وتاني لو فات بـ5 أيام']]] },
  { k: 'pickup', label: 'تذكير بالاستلام', hint: 'فيه الباقي والتأمين والعنوان', opt: ['days', [[0, 'نفس اليوم'], [1, 'قبلها بيوم'], [2, 'قبلها بيومين'], [3, 'قبلها بـ3 أيام']]] },
  { k: 'return', label: 'تذكير بالرجوع', hint: 'عمره ما بيتبعت يوم المناسبة نفسه', opt: ['days', [[0, 'يوم الرجوع الصبح'], [1, 'قبلها بيوم']]] },
  { k: 'late', label: 'الفستان اتأخر', hint: 'بيقف لوحده أول ما الفستان يرجع', opt: ['every', [[1, 'كل يوم'], [2, 'كل يومين'], [3, 'كل 3 أيام']]], opt2: ['max', [[1, 'مرة واحدة'], [2, 'مرتين بالكتير'], [3, '3 مرات بالكتير'], [5, '5 مرات بالكتير']]] },
  { k: 'thanks', label: 'شكر بعد الرجوع', hint: 'تاني يوم، ولو مفيش عليها تعويض', opt: null },
  { k: 'reqGot', label: 'وصلنا طلبك', hint: 'رد على طلب الحجز اللي جاي من الموقع', opt: null },
];
export const AUTO_DEFAULT = {
  on: false, dev: '', since: 0, from: 11, to: 21, cap: 30,
  kinds: { confirm: { on: true, min: 10 }, fitting: { on: true, days: 1 }, inst: { on: true, days: 1, again: 2 }, pickup: { on: true, days: 1 }, return: { on: true, days: 0 }, late: { on: true, every: 2, max: 3 }, thanks: { on: false }, reqGot: { on: false } },
};
export function mergeAuto(a = {}) {
  const kinds = {};
  for (const [k, d] of Object.entries(AUTO_DEFAULT.kinds)) kinds[k] = { ...d, ...(a.kinds?.[k] || {}) };
  return { ...AUTO_DEFAULT, ...a, kinds };
}

const H = 3600e3;
const at = (day, h) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, h).getTime(); };
const dayOf = (ts) => iso(new Date(ts));
// جوه ساعات الإرسال: قبلها بيستنى، وبعدها لتاني يوم
export function clip(ts, a) {
  const d = dayOf(ts);
  if (ts < at(d, a.from)) return at(d, a.from);
  if (ts >= at(d, a.to)) return at(addDays(d, 1), a.from);
  return ts;
}
const fitTime = (t) => { const [h, m] = String(t.time || '').split(':').map(Number); return Number.isFinite(h) ? at(t.date, h) + (m || 0) * 60e3 : null; };

// كل رسايل الحجز: from = أول يوم تنفع تتبعت فيه، to = آخر يوم. need = حالة الحجز اللازمة
// due = الباقي على الحجز دلوقتي (القسط اللي اتدفع مابيتبعتلوش)
const LIVE = ['reserved', 'out', 'returned', 'sold'];
export const needs = (o, st) => (Array.isArray(o.need) ? o.need.includes(st) : o.need === st);
export function occurrences(b, a, tasks = [], debt = 0, due = Infinity) {
  const K = a.kinds, out = [];
  const add = (key, sub, from, to, need, more = {}) => { if (from <= to) out.push({ id: `${b.id}|${key}|${sub}`, key, from, to, need, ...more }); };
  const made = dayOf(b.createdAt || 0);
  if (b.status === 'cancelled') return out;
  if (K.confirm.on) add('confirm', 'x', made, addDays(made, 1), 'reserved', { soon: (b.createdAt || 0) + K.confirm.min * 60e3, end: (b.createdAt || 0) + 24 * H });
  if (K.fitting.on) for (const t of tasks) {
    if (t.kind !== 'fit' || t.done || t.bookingId !== b.id || !t.date) continue;
    const from = addDays(t.date, -K.fitting.days);
    if (K.fitting.days && dayOf(t.createdAt || 0) >= from) continue;
    const ft = fitTime(t);
    add('fitting', `${t.id}@${t.date}${t.time || ''}`, from, t.date, 'reserved', { task: t, ...(ft ? { stop: ft - H } : {}) });
  }
  if (K.inst.on && b.plan?.length) for (const r of planRows(b, due).rows) {
    // قسط يوم الاستلام نفسه: تذكير الاستلام فيه الباقي، فمفيش داعي لرسالتين
    if (!r.left || (r.date === b.pickup && K.pickup.on)) continue;
    const from = addDays(r.date, -K.inst.days), more = { inst: r.date };
    if (!K.inst.days || dayOf(b.planAt || b.createdAt || 0) < from) add('inst', r.date, from, r.date, LIVE, more);
    if (K.inst.again) add('inst', `${r.date}#2`, addDays(r.date, K.inst.again), addDays(r.date, K.inst.again + 1), LIVE, more);
  }
  if (K.pickup.on && b.pickup) {
    const from = addDays(b.pickup, -K.pickup.days);
    if (made < from) add('pickup', b.pickup, from, b.pickup, 'reserved');
  }
  if (b.kind !== 'sale' && b.ret) {
    if (K.return.on) {
      let from = addDays(b.ret, -K.return.days);
      if (b.event && from <= b.event && b.event < b.ret) from = addDays(b.event, 1);
      add('return', b.ret, from, b.ret, 'out');
    }
    if (K.late.on) for (let i = 0; i < K.late.max; i++) { const from = addDays(b.ret, 1 + i * K.late.every); add('late', `${b.ret}#${i + 1}`, from, addDays(from, K.late.every - 1), 'out', { late: true }); }
    if (K.thanks.on && b.returnedAt && !debt) { const from = addDays(dayOf(b.returnedAt), 1); add('thanks', 'x', from, addDays(from, 2), 'returned'); }
  }
  return out;
}

// الرسايل اللي ميعادها النهارده: { id, key, b, c, after, until }. اللي اتبعت أو اتلغى قبل كده (handled) مابيرجعش
export function dueToday({ now, auto, bookings, customers, tasks = [], requests = [], debtOf = () => 0, dueOf = () => Infinity, handled = () => false }) {
  if (!auto.on) return [];
  const t = dayOf(now), end = at(t, auto.to), out = [];
  const push = (o, after, until, more) => { if (after < until && now < until && !handled(o.id)) out.push({ id: o.id, key: o.key, after, until, ...more }); };
  for (const b of bookings) {
    const c = customers.get(b.customerId);
    if (!c?.phone || c.noAuto) continue;
    for (const o of occurrences(b, auto, tasks, debtOf(b), dueOf(b))) {
      if (!needs(o, b.status)) continue;
      const more = { b, c, task: o.task, inst: o.inst };
      if (o.soon) { if (b.createdAt >= (auto.since || 0) && now < o.end) push(o, Math.max(o.soon, 0), o.end, more); continue; }
      if (t < o.from || t > o.to) continue;
      push(o, Math.max(at(t, auto.from), 0), Math.min(end, t === o.to && o.stop ? o.stop : end), more);
    }
  }
  if (auto.kinds.reqGot.on) for (const r of requests) {
    if (r.status !== 'new' || r.at < (auto.since || 0) || now - r.at > 24 * H) continue;
    const after = clip(r.at + 60e3, auto);
    if (dayOf(after) <= t) push({ id: `${r.id}|reqGot|x`, key: 'reqGot' }, after, end, { r });
  }
  const pri = { confirm: 0, reqGot: 1, fitting: 2, pickup: 3, late: 4, return: 5, inst: 6, thanks: 7 };
  return out.sort((x, y) => pri[x.key] - pri[y.key] || x.after - y.after);
}

// رسالة بعتّيها بإيدك دلوقتي بتغطي أنهي ميعاد؟ (عشان ماتتبعتش تاني لوحدها)
export function coveredBy(key, b, a, tasks, now, taskId, due = Infinity) {
  const t = dayOf(now), all = { ...a, kinds: Object.fromEntries(Object.entries(a.kinds).map(([k, v]) => [k, { ...v, on: true }])) };
  const list = occurrences(b, all, tasks, 0, due).filter((o) => o.key === key && (!taskId || o.task?.id === taskId));
  if (key === 'confirm' || key === 'thanks') return list[0]?.id || `${b.id}|${key}|x`;
  if (key === 'late') return list.find((o) => t >= o.from && t <= o.to)?.id || null;
  // التذكير اتبعت بإيدك قبل ميعاده بيومين بالكتير: كفاية
  return list.find((o) => t <= o.to && diffDays(t, o.from) <= 2)?.id || null;
}
