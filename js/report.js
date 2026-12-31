// تقرير الفساتين: كل فستان كسب كام مقابل تمنه، ومين واقف، واقتراح بسببه. حساب بس (بيتجرب في tests).
// الربح = الدخل − تمن الشرا − المصاريف اللي اتسجلت على الفستان نفسه (تنظيف، تصليح).
// الدخل = إيجار + بيع + خصم من التأمين + تعويض − اللي اترد، بتاريخ الدفع نفسه، فمجموعه بيساوي دخل الفترة في شاشة الفلوس.
import { iso, diffDays, addDays, workDay } from './dates.js';

const EARN = { rent: 1, sale: 1, deduct: 1, damage: 1, refund: -1 };
const amt = (p) => (EARN[p.kind] || 0) * (Number(p.amount) || 0);
// تمن الشرا متسجل في الفستان نفسه، فمصروف "شرا فساتين" مايتخصمش مرة تانية
export const onDress = (p) => p.kind === 'expense' && !!p.dressId && p.category !== 'شرا فساتين';
const dayOf = (ts) => iso(new Date(ts));
export const monthRange = (ym) => { const [y, m] = ym.split('-').map(Number); return [`${ym}-01`, iso(new Date(y, m, 0))]; };
export const shiftMonth = (ym, k) => { const [y, m] = ym.split('-').map(Number); return iso(new Date(y, m - 1 + k, 1)).slice(0, 7); };

export function dressReport({ dresses, bookings, payments, waits = [], from, to, today, idle = 90 }) {
  const byB = new Map(bookings.map((b) => [b.id, b])), R = new Map();
  for (const d of dresses) R.set(d.id, { d, total: 0, period: 0, spent: 0, periodSpent: 0, times: 0, periodTimes: 0, recent: 0, next: null, last: null, waits: 0, first: null });
  let other = 0; // فلوس حجز لفستان اتمسح
  for (const p of payments) {
    if (p.kind === 'expense' && p.dressId) {
      if (!onDress(p)) continue;
      const r = R.get(p.dressId), v = Number(p.amount) || 0, day = workDay(p.at); if (r) { r.spent += v; if (day >= from && day <= to) r.periodSpent += v; } continue; }
    const a = amt(p); if (!a || !p.bookingId) continue;
    const r = R.get(byB.get(p.bookingId)?.dressId), day = workDay(p.at), inP = day >= from && day <= to;
    if (!r) { if (inP) other += a; continue; }
    r.total += a; if (inP) r.period += a;
  }
  for (const b of bookings) {
    const r = R.get(b.dressId); if (!r || b.status === 'cancelled') continue;
    // مرة إيجار = الفستان خرج فعلاً، مش حجز لسه جاي
    if (b.status !== 'reserved') { r.times++; if (b.pickup >= from && b.pickup <= to) r.periodTimes++; }
    if (b.pickup >= addDays(today, -90) && b.pickup <= today) r.recent++;
    // "محجوز جاي" = لسه هيتسلّم أو مع عميلة دلوقتي
    if (b.status === 'reserved' || b.status === 'out') { if (!r.next || b.pickup < r.next) r.next = b.pickup; }
    const used = b.status === 'reserved' ? null : b.returnedAt ? dayOf(b.returnedAt) : b.ret || b.pickup;
    if (used && (!r.last || used > r.last)) r.last = used;
  }
  for (const w of waits) { const r = R.get(w.dressId); if (r && w.createdAt && dayOf(w.createdAt) >= addDays(today, -90)) r.waits++; }
  const rows = [...R.values()].filter((r) => r.d.status !== 'sold' || r.period || r.periodSpent);
  for (const r of rows) {
    r.cost = Number(r.d.cost) || 0; r.net = r.total - r.spent - r.cost; r.back = r.cost ? Math.max(0, r.total - r.spent) / r.cost : null;
    r.age = r.d.createdAt ? Math.max(0, diffDays(dayOf(r.d.createdAt), today)) : 0;
    r.idle = r.next || r.d.status === 'sold' ? 0 : r.last ? Math.max(0, diffDays(r.last, today)) : r.age;
    r.tip = advice(r, idle);
  }
  return { rows, other, period: rows.reduce((t, r) => t + r.period, 0) + other };
}
// اقتراح واحد لكل فستان، ومعاه السبب بالأرقام. مفيش اقتراح لو البيانات لسه قليلة
export function advice(r, idle = 90) {
  const d = r.d, times = (n) => (n === 1 ? 'مرة' : n === 2 ? 'مرتين' : n <= 10 ? `${n} مرات` : `${n} مرة`);
  if (d.status === 'sold') return null;
  if (d.status === 'damaged') return { k: 'fix', tone: 'bad', t: 'صلّحيه أو بيعيه', why: 'تالف ومش بيتأجر' };
  if (r.waits >= 2) return { k: 'up', tone: 'ok', t: 'هاتي زيه أو زوّدي سعره', why: `${times(r.waits)} حد استنى عليه في آخر 3 شهور` };
  if (r.recent >= 4) return { k: 'up', tone: 'ok', t: 'مطلوب: زوّدي سعره', why: `اتأجر ${times(r.recent)} في آخر 3 شهور` };
  if (r.spent > r.total && r.times >= 2) return { k: 'down', tone: 'info', t: 'مصاريفه أكتر من دخله', why: 'راجعي سعره أو اعرضيه للبيع' };
  if (r.next || r.idle < idle) return null;
  if (r.times && r.back != null && r.back >= 1) return { k: 'sell', tone: 'gold', t: 'اعرضيه للبيع', why: `جاب تمنه وواقف من ${r.idle} يوم` };
  if (!r.times && r.idle >= idle * 2) return { k: 'sell', tone: 'gold', t: 'اعرضيه للبيع', why: `ماتأجرش خالص من ${r.idle} يوم` };
  if (!r.times) return { k: 'photo', tone: 'info', t: 'صوّريه تاني أو نزّلي سعره', why: `ماتأجرش من ساعة ما اتسجل (${r.idle} يوم)` };
  return { k: 'down', tone: 'info', t: 'نزّلي سعره', why: `آخر مرة كان مع عميلة من ${r.idle} يوم` };
}
// أنهي نوع بيكسب أكتر للفستان الواحد: ده اللي يتشترى منه
export function byType(rows) {
  const m = new Map();
  for (const r of rows) { const k = r.d.type || 'من غير نوع', x = m.get(k) || { k, n: 0, total: 0, times: 0, waits: 0 }; x.n++; x.total += r.total - r.spent; x.times += r.times; x.waits += r.waits; m.set(k, x); }
  return [...m.values()].map((x) => ({ ...x, each: x.total / x.n, perDress: x.times / x.n })).sort((a, b) => b.each - a.each);
}
