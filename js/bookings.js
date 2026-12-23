// الحجوزات: المواعيد، التعارض، الفلوس والتأمين، التسليم والاستلام، ورسايل الواتساب.
//
// الفلوس بتتسجل حركات (payments)، والأرقام كلها بتتحسب منها، عشان أي جنيه يبقى ليه أصل:
//   rent / sale  فلوس إيجار أو بيع (دخل للمحل)
//   ins_in       تأمين استلمناه (أمانة مش دخل)
//   ins_out      تأمين رجّعناه للعميلة
//   deduct       جزء من التأمين اتخصم بسبب تلف (اتحوّل من أمانة لدخل، من غير ما فلوس تتحرك)
//   damage       تعويض تلف دفعته العميلة فوق التأمين
//   refund       فلوس رجّعناها عند إلغاء الحجز
import { db, uid } from './db.js';
import { log, normalizePhone, settings, site, money } from './store.js';
import { user, must, can } from './auth.js';
import { nextBookingNo } from './cloud.js';
import { today, addDays, overlaps, diffDays, fmt, rel } from './dates.js';
import { timeLabel } from './tasks.js';
import { nextInst, dueBy } from './payplan.js';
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
export const pickupMissed = (b) => b.status === 'reserved' && b.pickup < today();

export async function allBookings() {
  return (await db.all('bookings')).sort((a, b) => (a.pickup < b.pickup ? -1 : a.pickup > b.pickup ? 1 : 0));
}
export const paymentsOf = async (id) => (await db.byIndex('payments', 'bookingId', id)).sort((a, b) => a.at - b.at);

// الفستان مش متاح لو في حجز تاني شغال بيتقاطع معاه (ومعاه أيام التنظيف)
export async function conflicts(dressId, pickup, end, exceptId) {
  const list = await db.byIndex('bookings', 'dressId', dressId);
  return list.filter((b) => b.id !== exceptId && isActive(b) && overlaps(pickup, end, b.pickup, blockEnd(b)));
}

// حجزين شغالين على نفس الفستان في نفس الأيام (بيحصل لو جهازين حجزوا وهما من غير نت)
export async function doubleBookings() {
  const act = (await db.all('bookings')).filter(isActive);
  const out = [];
  for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {
    const a = act[i], b = act[j];
    if (a.dressId && a.dressId === b.dressId && overlaps(a.pickup, blockEnd(a), b.pickup, blockEnd(b))) out.push([a, b]);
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
    if (b.status !== 'cancelled') { r.rentals += 1; if (!r.last || b.pickup > r.last) r.last = b.pickup; }
    out.set(b.dressId, r);
  }
  return out;
}

// الفلوس اللي لسه ليها عند العملاء (باقي الحجوزات الشغالة + تعويضات التلف اللي ماتدفعتش)
export async function moneyOut() {
  const books = await db.all('bookings'), pays = await db.all('payments');
  const by = new Map();
  for (const p of pays) { if (!by.has(p.bookingId)) by.set(p.bookingId, []); by.get(p.bookingId).push(p); }
  let due = 0, debt = 0, n = 0;
  for (const b of books) {
    if (b.status === 'cancelled') continue;
    const s = summary(b, by.get(b.id) || []);
    if (isActive(b) && s.due) { due += s.due; n++; }
    if (s.debt) { debt += s.debt; n++; }
  }
  return { due, debt, n };
}

// ملخص الفلوس لحجز واحد
export function summary(b, pays) {
  const sum = (k) => pays.filter((p) => p.kind === k).reduce((t, p) => t + (Number(p.amount) || 0), 0);
  const total = Number(b.price) || 0;
  const paid = sum('rent') + sum('sale') - sum('refund');
  const insReq = b.kind === 'sale' ? 0 : Number(b.insurance) || 0;
  const insIn = sum('ins_in'), insOut = sum('ins_out'), deducted = sum('deduct');
  const damage = Number(b.inspection?.deduction) || 0;
  return {
    total, paid, due: Math.max(0, total - paid), insReq, insIn,
    insMissing: Math.max(0, insReq - insIn), insHeld: insIn - insOut - deducted, insOut,
    deducted, damage, damagePaid: sum('damage'), debt: Math.max(0, damage - deducted - sum('damage')), refunded: sum('refund'),
  };
}

export async function addPayment(b, kind, amount, method, note = '') {
  amount = Number(amount) || 0;
  if (amount <= 0) return null;
  const p = { id: uid(), bookingId: b.id, customerId: b.customerId, kind, amount, method: method || 'كاش', note, at: Date.now(), by: user()?.name || 'الأدمن', byId: user()?.id || null };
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
export const normName = (v) => String(v || '').toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[ً-ْـ]/g, '').replace(/\s+/g, ' ').trim();
export function rankCustomers(all, q) {
  const x = normName(q), num = /^[+\d٠-٩\s()-]+$/.test(q), digits = num ? normalizePhone(q).replace(/^(20|0)/, '') : '';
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

export async function saveBooking(b, { isNew } = {}) {
  b.updatedAt = Date.now();
  if (!b.createdAt) b.createdAt = b.updatedAt;
  if (!b.no) {
    // من السحابة لو متوصلة (عشان جهازين ميدوش نفس الرقم)، ومن غير نت من الجهاز
    const last = await db.meta('bookingSeq', 1000), local = last + 1;
    // السيرفر بيدّي الرقم اللي بعد أكبر رقم يعرفه (أو بعد last لو الجهاز شاف رقم أكبر وهو أوفلاين)
    const n = (await nextBookingNo(last)) ?? local;
    await db.setMeta('bookingSeq', Math.max(n, local)); b.no = n;
  }
  b.blockTo = blockEnd(b);
  await db.put('bookings', b);
  await db.setMeta('siteDirty', true); // الأيام المحجوزة بتظهر على الموقع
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
  if (st !== d.status) { d.status = st; d.autoStatus = true; d.updatedAt = Date.now(); await db.put('dresses', d); }
}
export async function syncAll() {
  for (const d of await db.all('dresses')) await syncDress(d.id);
}
async function setDressStatus(dressId, status) {
  const d = await db.get('dresses', dressId); if (!d) return;
  d.status = status; d.autoStatus = true; d.updatedAt = Date.now();
  if (status === 'sold') d.visible = false;
  await db.put('dresses', d);
  await db.setMeta('siteDirty', true);
}

// التسليم: العميلة بتاخد الفستان
export async function deliver(b, { rent = 0, insurance = 0, method }) {
  must('booking.handover');
  await addPayment(b, b.kind === 'sale' ? 'sale' : 'rent', rent, method);
  if (b.kind !== 'sale') await addPayment(b, 'ins_in', insurance, method);
  b.status = b.kind === 'sale' ? 'sold' : 'out';
  b.outAt = Date.now();
  await saveBooking(b);
  await setDressStatus(b.dressId, b.kind === 'sale' ? 'sold' : 'out');
  await log('booking', b.id, `${b.kind === 'sale' ? 'اتسلّم (بيع)' : 'اتسلّم'} ${b.dressCode} · حجز ${b.no}`);
}

// الاستلام: الفستان رجع. الفحص بيحدد الخصم، والخصم بيتاخد من التأمين الأول، والباقي بيبقى مديونية
export async function receive(b, { result, deduction = 0, note = '', dressStatus, refund = true, method, acc = null }) {
  must('booking.handover');
  const pays = await paymentsOf(b.id);
  const s0 = summary(b, pays);
  // الخصم = تمن التصليح + غرامة التأخير (لو في)
  deduction = Number(deduction) || 0;
  const lateDays = b.ret < today() ? diffDays(b.ret, today()) : 0;
  b.inspection = { result, deduction, note, lateDays, at: Date.now() };
  b.status = 'returned';
  b.returnedAt = Date.now();
  if (acc) b.acc = (b.acc || []).map((x) => ({ ...x, back: Math.max(0, Math.min(x.qty, acc[x.id] ?? x.qty)) }));
  const fromIns = Math.min(deduction, Math.max(0, s0.insHeld));
  if (fromIns) await addPayment(b, 'deduct', fromIns, 'من التأمين', note);
  if (refund) await addPayment(b, 'ins_out', s0.insHeld - fromIns, method);
  await saveBooking(b);
  const st = dressStatus || (result === 'ready' ? 'available' : result === 'damaged' ? 'damaged' : 'cleaning');
  await setDressStatus(b.dressId, st);
  // رايح تصليح: بيبقى مهمة في البروفات والتعديلات، ولما تخلص الفستان يرجع متاح
  if (st === 'alteration') await db.put('tasks', { id: 'fix-' + b.id, kind: 'alt', bookingId: null, dressId: b.dressId, code: b.dressCode, text: note || 'تصليح بعد الرجوع', date: '', who: '', whoName: '', done: null, createdAt: Date.now(), updatedAt: Date.now(), by: user()?.name || 'الأدمن' });
  await syncDress(b.dressId);
  await log('booking', b.id, `رجع ${b.dressCode}${deduction ? ` · خصم ${money(deduction)}` : ''} · حجز ${b.no}`);
}

// مواعيد تقسيط الباقي (null = شيلي التقسيط). مش بيلمس أي حاجة تانية في الحجز
export async function savePlan(id, plan) {
  if (!can('booking.pay') && !can('booking.edit')) throw new Error('مش مسموح: محتاجة صلاحية من صاحبة المحل');
  const b = await db.get('bookings', id);
  await db.put('bookings', { ...b, plan: plan || [], planAt: Date.now(), updatedAt: Date.now() });
  await log('booking', id, `${plan ? `الباقي اتقسّط على ${plan.length} مواعيد` : 'اتشال التقسيط'} · حجز ${b.no}`);
}

export async function cancel(b, { refund = 0, method, reason = '' }) {
  must('booking.cancel');
  await addPayment(b, 'refund', refund, method, reason);
  b.status = 'cancelled'; b.cancelReason = reason; b.cancelledAt = Date.now();
  await saveBooking(b);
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
    'الاسم': (c?.name || '').split(' ')[0] || 'حبيبتي',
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
  return fill(s.templates[key], map);
}
const plainAddr = (st) => (String(st.brand?.address || '').startsWith('[') ? '' : st.brand?.address || '');
// مكان فاضي (زي العنوان لو لسه ماتكتبش): السطر كله بيتشال بدل ما يتبعت "العنوان: " وبس
function fill(t, map) {
  return String(t || '').split('\n').filter((l) => !/^[^{}]*:\s*\{([^}]+)\}\s*$/.test(l) || (() => { const k = l.match(/\{([^}]+)\}/)[1]; return !(k in map) || map[k] !== ''; })())
    .join('\n').replace(/\{([^}]+)\}/g, (all, k) => (k in map ? map[k] : all));
}
// رسايل طلبات الموقع: لسه مفيش حجز ولا عميلة متسجلة
export async function fillRequest(key, r) {
  const [s, st] = await Promise.all([settings(), site()]);
  return fill(s.templates[key], { 'الاسم': (r.name || '').split(' ')[0], 'الاسم_كامل': r.name || '', 'الكود': r.code, 'المناسبة': fmt(r.event), 'العنوان': plainAddr(st) });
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
