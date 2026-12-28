// قايمة الانتظار: فستان محجوز في يوم، والعميلة عايزاه لو فضي. أول ما الحجز يتلغى أو ميعاده يتغير البرنامج بيقول مين كانت مستنياه.
// محدش بيتحجز له لوحده: إنتي اللي بتكلمي وتأكدي، بالترتيب (اللي سجلت الأول قبل اللي بعدها).
import { db, uid } from './db.js';
import { log, settings, normalizePhone, validPhone } from './store.js';
import { isActive, blockStart, blockEnd } from './bookings.js';
import { user, canAny } from './auth.js';
import { today, addDays, overlaps, validDate, fmt } from './dates.js';

export const canWait = () => canAny(['booking.create', 'booking.edit']);
export const isOpenWait = (w, t = today()) => ['wait', 'told'].includes(w.st) && w.event >= t;
// الأيام اللي الفستان محتاج يبقى فاضي فيها عشان المناسبة دي
export function waitRange(event, s, t = today()) { const p = addDays(event, -s.pickupBefore); return [p < t ? t : p, addDays(event, s.returnAfter + s.cleanDays)]; }
export const isFree = (w, bookings, s, t = today()) => { const [a, z] = waitRange(w.event, s, t); return !bookings.some((b) => b.dressId === w.dressId && isActive(b) && overlaps(a, z, blockStart(b), blockEnd(b))); };
// المفتوح كله: { w, free, pos } بالدور، والفاضي فوق
export function sortWaits(ws, bookings, s, dress = () => true, t = today()) {
  const l = ws.filter((w) => isOpenWait(w, t)).sort((x, y) => x.createdAt - y.createdAt).map((w) => ({ w, free: !!dress(w.dressId) && isFree(w, bookings, s, t) }));
  for (const x of l) x.pos = l.filter((y) => y.w.dressId === x.w.dressId && y.w.createdAt < x.w.createdAt && overlaps(...waitRange(y.w.event, s, t), ...waitRange(x.w.event, s, t))).length + 1;
  return l.sort((x, y) => y.free - x.free || x.w.event.localeCompare(y.w.event) || x.pos - y.pos);
}
export async function openWaits() {
  const [ws, bs, s, ds] = await Promise.all([db.all('waits'), db.all('bookings'), settings(), db.all('dresses')]);
  const ok = new Set(ds.filter((d) => !['sold', 'damaged'].includes(d.status)).map((d) => d.id));
  return sortWaits(ws, bs, s, (id) => ok.has(id));
}
export async function addWait({ dress, event, name, phone, note = '' }) {
  if (!canWait()) throw new Error('مش مسموح: محتاجة صلاحية من صاحبة المحل');
  name = String(name || '').trim(); phone = normalizePhone(phone);
  if (!dress) throw new Error('اختاري الفستان');
  if (!validDate(event) || event < today()) throw new Error('اختاري يوم مناسبة جاي');
  if (!name) throw new Error('اكتبي اسم العميلة');
  if (!validPhone(phone)) throw new Error('رقم الموبايل مش مظبوط');
  const dup = (await db.all('waits')).find((w) => isOpenWait(w) && w.dressId === dress.id && w.phone === phone && w.event === event);
  if (dup) throw new Error('العميلة دي مستنية نفس الفستان في نفس اليوم قبل كده');
  const w = { id: uid(), dressId: dress.id, code: dress.code, event, name, phone, note: note.trim(), st: 'wait', createdAt: Date.now(), updatedAt: Date.now(), by: user()?.name || 'الأدمن' };
  await db.put('waits', w); await log('wait', w.id, `انتظار ${dress.code} يوم ${fmt(event, { day: 'numeric', month: 'long' })}: ${name}`);
  return w;
}
export async function setWait(id, st, more = {}) { const w = await db.get('waits', id); if (w) await db.put('waits', { ...w, ...more, st, updatedAt: Date.now() }); }
