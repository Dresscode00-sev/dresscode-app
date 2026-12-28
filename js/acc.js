// الإكسسوارات (طرحة، تاج، جيبونة…): كل نوع ليه عدد، والبرنامج بيمنع حجز أكتر من الموجود في نفس الأيام.
// على الحجز: b.acc = [{ id, name, qty, back, off }]
//   back = رجع كام وقت الاستلام.  off = اللي ضاع واتشال من العدد. الباقي (qty - back - off) ضايع ولسه محسوب ناقص.
import { db, uid } from './db.js';
import { log } from './store.js';
import { must } from './auth.js';
import { isActive, blockStart, blockEnd } from './bookings.js';
import { overlaps } from './dates.js';

export const ACC_TYPES = ['طرحة', 'تاج', 'جيبونة', 'حزام', 'بوليرو', 'شنطة', 'جوانتي', 'اكسسوار شعر'];
export const missingOf = (b, a) => (b.status === 'returned' ? Math.max(0, a.qty - (a.back ?? a.qty) - (a.off || 0)) : 0);
export const accText = (list) => (list || []).map((a) => a.name + (a.qty > 1 ? ` × ${a.qty}` : '')).join('، ');

export async function accessories() { return (await db.all('accessories')).sort((a, b) => (a.type || '').localeCompare(b.type || '', 'ar') || a.name.localeCompare(b.name, 'ar')); }
export async function saveAcc(a) {
  must('dress.edit');
  const isNew = !a.createdAt, n = Date.now();
  const rec = { ...a, id: a.id || uid(), createdAt: a.createdAt || n, updatedAt: n };
  await db.put('accessories', rec); await log('acc', rec.id, `${isNew ? 'إكسسوار جديد' : 'تعديل إكسسوار'}: ${rec.name} (${rec.qty})`);
  return rec;
}
export async function deleteAcc(a) {
  must('dress.edit');
  const n = (await db.all('bookings')).filter((b) => isActive(b) && b.acc?.some((x) => x.id === a.id)).length;
  if (n) throw new Error(`عليه ${n} حجز شغال. استني لما يرجع`);
  await db.del('accessories', a.id); await log('acc', a.id, `مسح إكسسوار ${a.name}`);
}
// أكبر عدد محجوز من النوع ده في يوم واحد جوه الفترة (مش مجموع الحجوزات: اتنين ورا بعض محتاجين قطعة واحدة)
export function peak(bookings, accId, from, to, exceptId) {
  const l = bookings.filter((b) => b.id !== exceptId && isActive(b) && b.acc?.some((x) => x.id === accId) && overlaps(from, to, blockStart(b), blockEnd(b)));
  const qty = (b) => b.acc.filter((x) => x.id === accId).reduce((t, x) => t + x.qty, 0);
  let max = 0;
  for (const d of [from, ...l.map(blockStart).filter((p) => p > from)]) max = Math.max(max, l.filter((b) => blockStart(b) <= d && blockEnd(b) >= d).reduce((t, b) => t + qty(b), 0));
  return max;
}
export const lostOf = (bookings, accId) => bookings.reduce((t, b) => t + (b.acc || []).filter((x) => x.id === accId).reduce((n, x) => n + missingOf(b, x), 0), 0);
export const freeOf = (bookings, a, from, to, exceptId) => Math.max(0, a.qty - lostOf(bookings, a.id) - peak(bookings, a.id, from, to, exceptId));

// ناقص من حجز رجع: لقيناها، أو نشيلها من العدد خالص
export async function settleMissing(bookingId, accId, found) {
  must('booking.handover'); if (!found) must('dress.edit');
  let b, x, n = 0;
  await db.edit('bookings', bookingId, (cur) => {
    x = cur?.acc?.find((i) => i.id === accId); n = x ? missingOf(cur, x) : 0; if (!n) return undefined;
    return b = { ...cur, updatedAt: Date.now(), acc: cur.acc.map((i) => (i.id !== accId ? i : found ? { ...i, back: (i.back ?? 0) + n } : { ...i, off: (i.off || 0) + n })) };
  });
  if (!n) return;
  if (!found) { const a = await db.get('accessories', accId); if (a) await saveAcc({ ...a, qty: Math.max(0, a.qty - n) }); }
  await log('acc', accId, `${found ? 'اتلاقى' : 'اتشال من العدد'} ${x.name} · حجز ${b.no}`);
}
