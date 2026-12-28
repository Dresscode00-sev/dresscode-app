// البروفات والتعديلات: كل واحدة سطر لوحده (tasks)، فجهازين يعدّلوا في نفس الوقت من غير ما حد يمسح شغل التاني.
//   fit = بروفة: يوم وساعة.  alt = تعديل: المطلوب، ومين مسؤولة عنه، ولازم يخلص إمتى.
// تعديل من غير حجز = تصليح في الفستان نفسه (رجع تالف مثلاً)، ولما يخلص الفستان بيرجع متاح.
import { db, uid } from './db.js';
import { log } from './store.js';
import { user, can, canAny } from './auth.js';
import { today, addDays } from './dates.js';

export const canTask = () => canAny(['booking.create', 'booking.edit', 'booking.handover', 'dress.status']);
// المهمة ليها لازمة: التصليح لحد ما يخلص، وبروفة الحجز وتعديله طول ما الفستان لسه ماتسلّمش
export const isOpen = (t, b) => !t.done && (t.bookingId ? b?.status === 'reserved' : true);
export const tasksOf = async (bookingId) => sortTasks(await db.byIndex('tasks', 'bookingId', bookingId));
export const sortTasks = (l) => l.sort((a, b) => !!a.done - !!b.done || (a.date || '9999').localeCompare(b.date || '9999') || (a.time || '99').localeCompare(b.time || '99') || a.createdAt - b.createdAt);
export const timeLabel = (t) => { const [h, m] = String(t || '').split(':').map(Number); if (!Number.isFinite(h)) return ''; return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'الصبح' : h < 16 ? 'الضهر' : h < 18 ? 'العصر' : 'بالليل'}`; };

export async function saveTask(t) {
  if (!canTask()) throw new Error('مش مسموح: محتاجة صلاحية من صاحبة المحل');
  const isNew = !t.createdAt, n = Date.now();
  const rec = { done: null, ...t, id: t.id || uid(), createdAt: t.createdAt || n, updatedAt: n, by: t.by || user()?.name || 'الأدمن' };
  await db.put('tasks', rec);
  await log('task', rec.id, `${isNew ? '' : 'تعديل '}${rec.kind === 'fit' ? 'بروفة' : 'تعديل على فستان'}${rec.code ? ' ' + rec.code : ''}${rec.text ? `: ${rec.text.slice(0, 60)}` : ''}`);
  return rec;
}
export const deleteTask = (t) => db.del('tasks', t.id);

// بترجع اسم الفستان لو رجع متاح (آخر تصليح فيه خلص)
export async function doneTask(t, on = true) {
  if (!canTask()) throw new Error('مش مسموح: محتاجة صلاحية من صاحبة المحل');
  await db.edit('tasks', t.id, (cur) => (cur ? { ...cur, done: on ? Date.now() : null, doneBy: on ? user()?.name || 'الأدمن' : null, updatedAt: Date.now() } : undefined));
  if (on) await log('task', t.id, `${t.kind === 'fit' ? 'بروفة تمت' : 'تعديل خلص'}${t.code ? ' ' + t.code : ''}`);
  if (!on || t.bookingId || !t.dressId || !(can('dress.status') || can('dress.edit'))) return null;
  const d = await db.get('dresses', t.dressId);
  const left = (await db.all('tasks')).some((x) => x.dressId === t.dressId && !x.bookingId && !x.done && x.id !== t.id);
  if (d?.status !== 'alteration' || left) return null;
  await db.edit('dresses', d.id, (x) => (x ? { ...x, status: 'available', updatedAt: Date.now() } : undefined)); await db.setMeta('siteDirty', true);
  return d.code;
}
// التعديلات المكتوبة في فورم الحجز بتبقى مهمة لوحدها، آخرها قبل الاستلام بيوم
export async function syncAlter(b) {
  const id = 'alt-' + b.id, old = await db.get('tasks', id), text = (b.alter || '').trim();
  if (!text) { if (old && !old.done) await db.del('tasks', id); return; }
  if ((old?.done && old.text === text && old.dressId === b.dressId) || !canTask()) return;
  const before = addDays(b.pickup, -1), date = before < today() ? b.pickup : before;
  if (old && old.text === text && old.dressId === b.dressId && (old.date <= b.pickup)) return;
  await saveTask({ ...(old || {}), id, done: null, doneBy: null, kind: 'alt', bookingId: b.id, dressId: b.dressId, customerId: b.customerId, code: b.dressCode, text, date: old && old.date <= b.pickup ? old.date : date, who: old?.who || '', whoName: old?.whoName || '' });
}
// كل المفتوح دلوقتي مع حجزه: للرئيسية وشاشة البروفات
export async function openTasks() {
  const [ts, bs] = await Promise.all([db.all('tasks'), db.all('bookings')]);
  const by = new Map(bs.map((b) => [b.id, b]));
  return sortTasks(ts.filter((t) => isOpen(t, by.get(t.bookingId)))).map((t) => ({ t, b: by.get(t.bookingId) || null }));
}
export const dayGroup = (d) => { const t = today(); return !d ? 'none' : d < t ? 'late' : d === t ? 'today' : d === addDays(t, 1) ? 'tomorrow' : d <= addDays(t, 7) ? 'week' : 'later'; };
