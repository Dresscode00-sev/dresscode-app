// الحجوزات: المواعيد، التعارض، الفلوس والتأمين، التسليم والاستلام، ورسايل الواتساب.
//
// الفلوس بتتسجل حركات (payments)، والأرقام كلها بتتحسب منها، عشان أي جنيه يبقى ليه أصل:
//   rent / sale  فلوس إيجار أو بيع (دخل للمحل)
//   ins_in       تأمين استلمناه (أمانة مش دخل)
//   ins_out      تأمين رجّعناه للعميلة
//   deduct       جزء من التأمين اتخصم بسبب تلف (اتحوّل من أمانة لدخل، من غير ما فلوس تتحرك)
//   damage       تعويض تلف دفعته العميلة فوق التأمين
//   refund       فلوس رجّعناها عند إلغاء الحجز
import { callName } from './names.js';
import { db, uid } from './db.js';
import { log, normalizePhone, settings, site, money, norm, markDays } from './store.js';
import { user, must, can, canAny } from './auth.js';
import { nextBookingNo } from './cloud.js';
import { today, addDays, overlaps, diffDays, fmt, rel, iso } from './dates.js';
import { sameVal } from './merge.js';
import { timeLabel } from './tasks.js';
import { nextInst, dueBy, cutPlan } from './payplan.js';
import { onDress } from './report.js';

export const BSTATUS = {
  reserved: { label: 'محجوز', tone: 'gold' },
  out: { label: 'مع العميلة', tone: 'info' },
  returned: { label: 'رجع', tone: 'ok' },
  sold: { label: 'اتباع واتسلّم', tone: 'mute' },
  cancelled: { label: 'اتلغى', tone: 'mute' },
};
export const PAY = {
  rent: 'إيجار', sale: 'تمن البيع', ins_in: 'تأمين', ins_out: 'رد التأمين',
  deduct: 'خصم من التأمين', damage: 'تعويض تلف', refund: 'رد فلوس',
};
export const isActive = (b) => b.status === 'reserved' || b.status === 'out';
export const isLate = (b) => b.status === 'out' && b.kind !== 'sale' && b.ret < today();
// آخر يوم الفستان مقفول فيه. لو متأخر، بيفضل مقفول لحد ما يرجع + أيام التنظيف
export const effectiveReturn = (b) => (isLate(b) ? today() : b.ret);
export const blockEnd = (b) => (b.kind === 'sale' ? '9999-12-31' : addDays(effectiveReturn(b), Number(b.cleanDays) || 0));
// أول يوم الفستان مقفول فيه. لو اتسلّم بدري، بيتقفل من يوم التسليم
export const blockStart = (b) => { const d = b.status === 'out' && b.outAt ? iso(new Date(b.outAt)) : ''; return d && d < b.pickup ? d : b.pickup; };
export const pickupMissed = (b) => b.status === 'reserved' && b.pickup < today();

export async function allBookings() {
  return (await db.all('bookings')).sort((a, b) => (a.pickup < b.pickup ? -1 : a.pickup > b.pickup ? 1 : 0));
}
export const paymentsOf = async (id) => (await db.byIndex('payments', 'bookingId', id)).sort((a, b) => a.at - b.at);

// الفستان مش متاح لو في حجز تاني شغال بيتقاطع معاه (ومعاه أيام التنظيف)
export async function conflicts(dressId, pickup, end, exceptId) {
  const list = await db.byIndex('bookings', 'dressId', dressId);
  const gone = (await db.get('dresses', dressId))?.status === 'sold'; // اتباع واتسلّم: مش راجع (إلا لو رجّعتيه متاح بإيدك)
  return list.filter((b) => b.id !== exceptId && (isActive(b) || (gone && b.status === 'sold')) && overlaps(pickup, end, blockStart(b), blockEnd(b)));
}

// حجزين شغالين على نفس الفستان في نفس الأيام (بيحصل لو جهازين حجزوا وهما من غير نت)
export async function doubleBookings() {
  const gone = new Set((await db.all('dresses')).filter((d) => d.status === 'sold').map((d) => d.id));
  const act = (await db.all('bookings')).filter((b) => isActive(b) || (b.status === 'sold' && gone.has(b.dressId)));
  const out = [];
  for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
    const a = act[i], b = act[j];
    if (a.status === 'sold' && b.status === 'sold') continue;
    if (a.dressId && a.dressId === b.dressId && overlaps(blockStart(a), blockEnd(a), blockStart(b), blockEnd(b))) out.push([a, b]);
  }
  return out;
}

// كل فستان كسب كام: الإيجار والبيع وخصم التأمين والتعويض، ناقص اللي رجع للعميلة
const EARN = { rent: 1, sale: 1, deduct: 1, damage: 1, refund: -1 };
export async function dressEarnings() {
  const books = await db.all('bookings'), pays = await db.all('payments');
  const byBook = new Map();
  const out = new Map(), blank = () => ({ income: 0, rentals: 0, last: null, spent: 0 });
  for (const p of pays) if (onDress(p)) { const r = out.get(p.dressId) || blank(); r.spent += Number(p.amount) || 0; out.set(p.dressId, r); }
  for (const p of pays) if (EARN[p.kind]) byBook.set(p.bookingId, (byBook.get(p.bookingId) || 0) + EARN[p.kind] * (Number(p.amount) || 0));
  for (const b of books) {
    if (!b.dressId) continue;
    const r = out.get(b.dressId) || blank();
    r.income += byBook.get(b.id) || 0;
    // مرة إيجار = الفستان خرج فعلاً. الحجز اللي لسه ماتسلّمش مش محسوب
    if (b.status !== 'cancelled' && b.status !== 'reserved') { r.rentals += 1; if (!r.last || b.pickup > r.last) r.last = b.pickup; }
    out.set(b.dressId, r);
  }
  return out;
}

// الفلوس اللي لسه ليها عند العملاء (باقي أي حجز متلغاش، حتى لو الفستان رجع + تعويضات التلف اللي ماتدفعتش)
export async function moneyOut() {
  const books = await db.all('bookings'), pays = await db.all('payments');
  const by = new Map();
  for (const p of pays) { if (!by.has(p.bookingId)) by.set(p.bookingId, []); by.get(p.bookingId).push(p); }
  let due = 0, debt = 0, n = 0;
  for (const b of books) {
    if (b.status === 'cancelled') continue;
    const s = summary(b, by.get(b.id) || []);
    if (s.due) due += s.due;
    if (s.debt) debt += s.debt;
    if (s.due || s.debt) n++;
  }
  return { due, debt, n };
}

// ملخص الفلوس لحجز واحد
export function summary(b, pays) {
  const r2 = (n) => Math.round(n * 100) / 100; // 50.1 + 50.2 في الكمبيوتر مش 100.3 بالظبط
  const sum = (k) => r2(pays.filter((p) => p.kind === k).reduce((t, p) => t + (Number(p.amount) || 0), 0));
  const total = r2(Number(b.price) || 0);
  const paid = r2(sum('rent') + sum('sale') - sum('refund'));
  const insReq = b.kind === 'sale' ? 0 : Number(b.insurance) || 0;
  const insIn = sum('ins_in'), insOut = sum('ins_out'), deducted = sum('deduct');
  const damage = Number(b.inspection?.deduction) || 0;
  return {
    total, paid, due: r2(Math.max(0, total - paid)), over: b.status === 'cancelled' ? 0 : r2(Math.max(0, paid - total)), insReq, insIn,
    // قبل الرجوع: لو التأمين اتكتب غلط واترد، لسه مطلوب. بعد الرجوع: اللي اترد اترد
    insMissing: r2(Math.max(0, insReq - (['returned', 'cancelled', 'sold'].includes(b.status) ? insIn : insIn - insOut))), insHeld: r2(insIn - insOut - deducted), insOut,
    deducted, damage, damagePaid: sum('damage'), debt: r2(Math.max(0, damage - deducted - sum('damage'))), refunded: sum('refund'),
  };
}

// id: فلوس التسليم والرجوع والإلغاء ليها رقم ثابت، عشان لو الخطوة اتسجلت من جهازين تبقى دفعة واحدة (cloud.js: twice)
export async function addPayment(b, kind, amount, method, note = '', id = uid()) {
  amount = Number(amount) || 0;
  if (amount <= 0) return null;
  const p = { id, bookingId: b.id, customerId: b.customerId, kind, amount, method: method || 'كاش', note, at: Date.now(), by: user()?.name || 'الأدمن', byId: user()?.id || null };
  await db.put('payments', p);
  await log('payment', b.id, `${PAY[kind]} ${money(amount)} · حجز ${b.no}`);
  return p;
}

// العميلة: لو الرقم موجود قبل كده بنستخدم نفس العميلة
// الرقم ده متسجل باسم تاني؟ بترجع العميلة، والشاشة بتسأل قبل ما الاسم يتغير
const tidy = (v) => String(v || '').replace(/\s+/g, ' ').trim();
export async function nameClash({ name, phone }) {
  const p = normalizePhone(phone), hit = p ? (await db.byIndex('customers', 'phone', p))[0] : null;
  return hit && tidy(hit.name) && tidy(name) && tidy(hit.name) !== tidy(name) ? hit : null;
}
// rename: بس لو اتسألت ووافقت. الاسم الفاضي بيتملى من غير سؤال
export async function findOrCreateCustomer({ name, phone, rename = false }) {
  const p = normalizePhone(phone);
  const hit = p ? (await db.byIndex('customers', 'phone', p))[0] : null;
  if (hit) {
    if (name && hit.name !== name && (rename || !tidy(hit.name))) { hit.name = name; hit.updatedAt = Date.now(); await db.put('customers', hit); }
    return hit;
  }
  const c = { id: uid(), name: name || '', phone: p, createdAt: Date.now(), updatedAt: Date.now(), source: 'حجز' };
  await db.put('customers', c);
  await log('customer', c.id, `عميلة جديدة: ${c.name}`);
  return c;
}
// من أول حرف في الاسم، أو أول 3 أرقام من الموبايل. اللي اسمها بيبدأ باللي اتكتب الأول، وبعدها اللي في نص اسمها، والأحدث قبل الأقدم
export const normName = norm;
export function rankCustomers(all, q) {
  const x = normName(q), num = /^[+\d٠-٩۰-۹\s()-]+$/.test(q), digits = num ? normalizePhone(q).replace(/^(20|0)/, '') : '';
  const score = (c) => {
    if (num) return digits.length >= 2 && c.phone?.replace(/^20/, '').includes(digits) ? (c.phone.replace(/^20/, '').startsWith(digits) ? 0 : 1) : 9;
    const n = normName(c.name); return !x ? 9 : n.startsWith(x) ? 0 : n.includes(' ' + x) ? 1 : x.length > 1 && n.includes(x) ? 2 : 9;
  };
  return all.map((c) => [score(c), c]).filter((r) => r[0] < 9).sort((a, b) => a[0] - b[0] || (b[1].updatedAt || 0) - (a[1].updatedAt || 0)).map((r) => r[1]);
}
export async function searchCustomers(q) {
  q = String(q || '').trim(); if (!q) return [];
  return rankCustomers(await db.all('customers'), q).slice(0, 6);
}

const TO = { reserved: 'رجع محجوز', out: 'اتسلّم', returned: 'رجع من العميلة', sold: 'اتباع واتسلّم', cancelled: 'اتلغى' };
// تعديل على آخر نسخة من الحجز، مش اللي الشاشة فتحتها من بدري. want: الحالات اللي الخطوة دي تنفع فيها
async function step(id, want, make) {
  let out;
  await db.edit('bookings', id, (cur) => {
    if (!cur) throw new Error('الحجز ده اتمسح من جهاز تاني');
    if (want && !want.includes(cur.status)) throw new Error(`الحجز ${TO[cur.status] || 'اتغير'} خلاص (من هنا أو من جهاز تاني)`);
    out = { ...cur, ...make(cur), updatedAt: Date.now() };
    out.blockTo = blockEnd(out);
    return out;
  });
  await markDays(); // الأيام المحجوزة بتظهر على الموقع
  return out;
}

// base: الحجز زي ما كان لما الفورم اتفتح. اللي اتغير بعدها في الفورم هو بس اللي بيتكتب، فتعديل جهاز تاني مايضيعش
export async function saveBooking(b, { isNew, base = null } = {}) {
  if (!isNew && base) {
    const pays = await paymentsOf(b.id);
    const ch = Object.fromEntries(Object.keys(b).filter((k) => !sameVal(b[k] ?? null, base[k] ?? null)).map((k) => [k, b[k]]));
    const out = await step(b.id, [base.status], (cur) => ('price' in ch && cur.plan?.length && !('plan' in ch)
      ? { ...ch, plan: cutPlan(cur, summary(cur, pays).due, summary({ ...cur, ...ch }, pays).due) } : ch));
    await log('booking', b.id, `تعديل حجز ${out.no} · ${out.dressCode}`);
    await syncDress(out.dressId);
    return out;
  }
  b.updatedAt = Date.now();
  if (isNew && !b.createdAt) b.createdAt = b.updatedAt;
  if (!b.no) {
    // من السحابة لو متوصلة (عشان جهازين ميدوش نفس الرقم)، ومن غير نت من الجهاز
    const last = await db.meta('bookingSeq', 1000), local = last + 1;
    // السيرفر بيدّي الرقم اللي بعد أكبر رقم يعرفه (أو بعد last لو الجهاز شاف رقم أكبر وهو أوفلاين)
    const n = (await nextBookingNo(last)) ?? local;
    await db.setMeta('bookingSeq', Math.max(n, local)); b.no = n;
  }
  b.blockTo = blockEnd(b);
  await db.put('bookings', b);
  await markDays(); // الأيام المحجوزة بتظهر على الموقع
  await log('booking', b.id, `${isNew ? 'حجز جديد' : 'تعديل حجز'} ${b.no} · ${b.dressCode}`);
  await syncDress(b.dressId);
  return b;
}

// الفستان بيبقى "محجوز" لو استلامه قرّب (خلال 3 أيام) أو فات ومحدش استلمه.
// البرنامج مبيلمسش الحالات اللي إنتي حطيتيها بإيدك (تنظيف، تعديل، تالف…).
export async function syncDress(dressId) {
  const d = await db.get('dresses', dressId); if (!d) return;
  const soon = (await db.byIndex('bookings', 'dressId', dressId)).some((b) => b.status === 'reserved' && b.pickup <= addDays(today(), 3));
  let st = d.status;
  if (st === 'available' && soon) st = 'booked';
  else if (st === 'booked' && d.autoStatus && !soon) st = 'available';
  if (st !== d.status) await db.edit('dresses', dressId, (cur) => (cur && cur.status === d.status ? { ...cur, status: st, autoStatus: true, updatedAt: Date.now() } : undefined));
}
// اللي مالهاش في الفساتين ولا الحجوزات بتشوف بس: لو جهازها غيّر الحالة السيرفر هيرفض ويفضل يرجّعها
export async function syncAll() {
  if (!canAny(['dress.edit', 'dress.status', 'booking.create', 'booking.edit', 'booking.handover', 'booking.cancel'])) return;
  for (const d of await db.all('dresses')) await syncDress(d.id);
}
async function setDressStatus(dressId, status) {
  await db.edit('dresses', dressId, (d) => (d ? { ...d, status, autoStatus: true, updatedAt: Date.now(), ...(status === 'sold' ? { visible: false } : {}) } : undefined));
  await markDays();
}

// التسليم: العميلة بتاخد الفستان
export async function deliver(b, { rent = 0, insurance = 0, method }) {
  must('booking.handover');
  const cur = await db.get('bookings', b.id);
  // الفستان لسه في إيد عميلة تانية: لازم يتسجل إنه رجع الأول
  const held = cur && (await db.byIndex('bookings', 'dressId', cur.dressId)).find((x) => x.id !== b.id && x.status === 'out');
  if (held) throw new Error(`الفستان متسجل إنه لسه مع عميلة حجز ${held.no}. سجّلي رجوعه الأول`);
  const gone = cur && (await db.get('dresses', cur.dressId))?.status === 'sold' && (await db.byIndex('bookings', 'dressId', cur.dressId)).find((x) => x.id !== b.id && x.status === 'sold');
  if (gone) throw new Error(`الفستان ده اتباع واتسلّم في حجز ${gone.no}`);
  if (cur && rent > summary(cur, await paymentsOf(b.id)).due) throw new Error('المبلغ أكبر من الباقي على الحجز');
  // الحالة الأول: دوسة تانية أو جهاز تاني بيقفوا هنا قبل ما أي فلوس تتسجل مرتين
  b = await step(b.id, ['reserved'], (x) => ({ status: x.kind === 'sale' ? 'sold' : 'out', outAt: Date.now() }));
  await addPayment(b, b.kind === 'sale' ? 'sale' : 'rent', rent, method, '', `${b.id}-out-rent`);
  if (b.kind !== 'sale') await addPayment(b, 'ins_in', insurance, method, '', `${b.id}-out-ins`);
  await setDressStatus(b.dressId, b.kind === 'sale' ? 'sold' : 'out');
  await log('booking', b.id, `${b.kind === 'sale' ? 'اتسلّم (بيع)' : 'اتسلّم'} ${b.dressCode} · حجز ${b.no}`);
  return b;
}

// الاستلام: الفستان رجع. الفحص بيحدد الخصم، والخصم بيتاخد من التأمين الأول، والباقي بيبقى مديونية
export async function receive(b, { result, deduction = 0, note = '', dressStatus, refund = true, method, acc = null }) {
  must('booking.handover');
  const pays = await paymentsOf(b.id);
  const s0 = summary(b, pays);
  // الخصم = تمن التصليح + غرامة التأخير (لو في)
  deduction = Number(deduction) || 0;
  b = await step(b.id, ['out'], (x) => ({
    status: 'returned', returnedAt: Date.now(),
    inspection: { result, deduction, note, lateDays: x.ret < today() ? diffDays(x.ret, today()) : 0, at: Date.now() },
    ...(acc && x.acc?.length ? { acc: x.acc.map((a) => ({ ...a, back: Math.max(0, Math.min(a.qty, acc[a.id] ?? a.qty)) })) } : {}),
  }));
  const fromIns = Math.min(deduction, Math.max(0, s0.insHeld));
  if (fromIns) await addPayment(b, 'deduct', fromIns, 'من التأمين', note, `${b.id}-ret-deduct`);
  if (refund) await addPayment(b, 'ins_out', s0.insHeld - fromIns, method, '', `${b.id}-ret-ins_out`);
  const st = dressStatus || (result === 'ready' ? 'available' : result === 'damaged' ? 'damaged' : 'cleaning');
  await setDressStatus(b.dressId, st);
  // رايح تصليح: بيبقى مهمة في البروفات والتعديلات، ولما تخلص الفستان يرجع متاح
  if (st === 'alteration') await db.put('tasks', { id: 'fix-' + b.id, kind: 'alt', bookingId: null, dressId: b.dressId, code: b.dressCode, text: note || 'تصليح بعد الرجوع', date: '', who: '', whoName: '', done: null, createdAt: Date.now(), updatedAt: Date.now(), by: user()?.name || 'الأدمن' });
  await syncDress(b.dressId);
  await log('booking', b.id, `رجع ${b.dressCode}${deduction ? ` · خصم ${money(deduction)}` : ''} · حجز ${b.no}`);
  return b;
}

// مواعيد تقسيط الباقي (null = شيلي التقسيط). مش بيلمس أي حاجة تانية في الحجز
export async function savePlan(id, plan) {
  if (!can('booking.pay') && !can('booking.edit')) throw new Error('مش مسموح: محتاجة صلاحية من صاحبة المحل');
  let b;
  await db.edit('bookings', id, (cur) => (cur ? (b = { ...cur, plan: plan || [], planAt: Date.now(), updatedAt: Date.now() }) : undefined));
  if (!b) throw new Error('الحجز ده اتمسح من جهاز تاني');
  await log('booking', id, `${plan ? `الباقي اتقسّط على ${plan.length} مواعيد` : 'اتشال التقسيط'} · حجز ${b.no}`);
}

// insBack: رد التأمين اللي معانا (محتاج صلاحية التسليم والاستلام)
export async function cancel(b, { refund = 0, method, reason = '', insBack = false }) {
  must('booking.cancel');
  if (insBack) must('booking.handover');
  b = await step(b.id, ['reserved'], () => ({ status: 'cancelled', cancelReason: reason, cancelledAt: Date.now() }));
  await addPayment(b, 'refund', refund, method, reason, `${b.id}-cancel-refund`);
  if (insBack) await addPayment(b, 'ins_out', summary(b, await paymentsOf(b.id)).insHeld, method, '', `${b.id}-cancel-ins_out`);
  await log('booking', b.id, `اتلغى حجز ${b.no} · ${b.dressCode}`);
  const d = await db.get('dresses', b.dressId);
  if (d?.status === 'booked') await setDressStatus(b.dressId, 'available');
  await syncDress(b.dressId);
}

// ---------- رسايل الواتساب ----------
export const waLink = (phone, text) => `https://wa.me/${normalizePhone(phone)}?text=${encodeURIComponent(text)}`;

export async function fillTemplate(key, b, c, d, sum, task = null, inst = '') {
  // القسط المقصود، أو اللي عليه الدور دلوقتي. لو في قسط قبله لسه مادفعش بيتحسب معاه
  const ni = nextInst(b, sum.due, today()), idate = inst || ni?.date || '';
  const s = await settings();
  const st = await site();
  const cur = s.currency;
  const m = (n) => money(n, cur);
  const map = {
    'الاسم': callName(c?.name) || 'حبيبتي',
    'الاسم_كامل': c?.name || '',
    'الكود': b.dressCode + (d?.name ? ` (${d.name})` : ''),
    'المناسبة': fmt(b.event),
    'الاستلام': fmt(b.pickup),
    'الرجوع': b.kind === 'sale' ? '—' : fmt(b.ret),
    'يوم_الاستلام': rel(b.pickup),
    'يوم_الرجوع': rel(b.ret),
    'المدفوع': m(sum.paid),
    'الباقي': m(sum.due),
    'التأمين': m(sum.insReq),
    'الخصم': m(sum.damage),
    'اتخصم_من_التأمين': m(sum.deducted),
    'المديونية': m(sum.debt),
    'سبب_الخصم': b.inspection?.note || 'تلف في الفستان',
    'رد_التأمين': sum.insOut ? ` واترد لك التأمين ${m(sum.insOut)}` : '',
    'رقم_الحجز': String(b.no),
    'العنوان': plainAddr(st),
    'يوم_البروفة': task ? rel(task.date) : '',
    'ميعاد_البروفة': task ? `${fmt(task.date)}${task.time ? ' الساعة ' + timeLabel(task.time) : ''}` : '',
    'القسط': idate ? m(dueBy(b, sum.due, idate)) : m(sum.due),
    'يوم_القسط': idate ? rel(idate) : '',
    'ميعاد_القسط': idate ? fmt(idate) : '',
    'الإكسسوارات': (b.acc || []).map((a) => a.name).join('، '),
  };
  return fill(b.kind === 'sale' ? saleText(s.templates[key]) : s.templates[key], map);
}
const plainAddr = (st) => (String(st.brand?.address || '').startsWith('[') ? '' : st.brand?.address || '');
// اللي اشترت: الفستان مش راجع ومفيش تأمين، فأي جملة عنهم بتتشال من الرسالة
export const saleText = (t) => String(t || '').split('\n').map((l) => {
  const gone = /\{(الرجوع|يوم_الرجوع|التأمين|رد_التأمين|اتخصم_من_التأمين)\}/; if (!gone.test(l)) return l;
  const keep = l.split(/(?<=[،.!])/).filter((x) => !gone.test(x) && /[\p{L}\d{]/u.test(x)).join('').trim().replace(/،$/, '.');
  return keep || null;
}).filter((l) => l !== null).join('\n');
// مكان فاضي (زي العنوان لو لسه ماتكتبش): السطر كله بيتشال بدل ما يتبعت "العنوان: " وبس
function fill(t, map) {
  return String(t || '').split('\n').filter((l) => !/^[^{}]*:\s*\{([^}]+)\}\s*$/.test(l) || (() => { const k = l.match(/\{([^}]+)\}/)[1]; return !(k in map) || map[k] !== ''; })())
    .join('\n').replace(/\{([^}]+)\}/g, (all, k) => (k in map ? map[k] : all));
}
// رسايل طلبات الموقع: لسه مفيش حجز ولا عميلة متسجلة
export async function fillRequest(key, r) {
  const [s, st] = await Promise.all([settings(), site()]);
  return fill(s.templates[key], { 'الاسم': callName(r.name), 'الاسم_كامل': r.name || '', 'الكود': r.code, 'المناسبة': fmt(r.event), 'العنوان': plainAddr(st) });
}
export const TEMPLATE_LABELS = {
  confirm: 'تأكيد الحجز', fitting: 'تذكير بالبروفة', inst: 'تذكير بالقسط', pickup: 'تذكير بالاستلام', return: 'تذكير بالرجوع',
  late: 'الفستان اتأخر', thanks: 'شكر بعد الرجوع', debt: 'مبلغ التلف الباقي',
  reqGot: 'وصلنا طلبك من الموقع', reqNo: 'اعتذار عن طلب', free: 'الفستان فضي (قايمة الانتظار)',
};
// أنهي رسايل تنفع دلوقتي على حسب حالة الحجز
export function templatesFor(b, sum) {
  const inst = b.status !== 'cancelled' && sum.due && nextInst(b, sum.due, today()) ? ['inst'] : [];
  return [...byStatus(b, sum), ...inst];
}
function byStatus(b, sum) {
  if (b.status === 'reserved') return ['confirm', 'pickup'];
  if (b.status === 'out') return isLate(b) ? ['late', 'return'] : ['return'];
  if (b.status === 'returned') return sum.debt ? ['debt', 'thanks'] : ['thanks'];
  if (b.status === 'sold') return ['thanks'];
  return [];
}
