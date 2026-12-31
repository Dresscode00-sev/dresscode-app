// العملاء: أرقام كل عميلة (حجوزات، فلوس، مديونية)، التصنيفات للعروض، وصور البطاقة.
// صور البطاقة بتتحفظ في مكان لوحدها (idcards) ومبتدخلش في النشر أبداً.
import { callName } from './names.js';
import { db, uid } from './db.js';
import { log, normalizePhone, validPhone, showPhone } from './store.js';
export { showPhone };
import { summary, isActive } from './bookings.js';
import { today, addDays, iso } from './dates.js';
import { must, sealImage, openImage } from './auth.js';

export const TAG_SUGGEST = ['VIP', 'عروسة', 'بتحب العروض', 'جارة المحل', 'جات من تيك توك', 'جات من فيسبوك', 'متعبة'];

export const initials = (name) => (String(name || '؟').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '؟');

// كل حاجة محتاجينها عن العملاء مرة واحدة: الحجوزات والفلوس متجمعة لكل عميلة
export async function customerStats() {
  const [cs, bs, ps, ds] = await Promise.all([db.all('customers'), db.all('bookings'), db.all('payments'), db.all('dresses')]);
  const dress = new Map(ds.map((d) => [d.id, d]));
  const paysBy = new Map();
  for (const p of ps) if (p.bookingId) (paysBy.get(p.bookingId) || paysBy.set(p.bookingId, []).get(p.bookingId)).push(p);
  const stats = new Map(cs.map((c) => [c.id, { c, bookings: [], spent: 0, debt: 0, due: 0, insHeld: 0, active: 0, last: '', types: new Set() }]));
  for (const b of bs) {
    const s = stats.get(b.customerId); if (!s) continue;
    s.bookings.push(b);
    const m = summary(b, paysBy.get(b.id) || []);
    s.insHeld += Math.max(0, m.insHeld); // حتى لو الحجز اتلغى والتأمين لسه مارجعلهاش
    if (b.status === 'cancelled') continue;
    // اللي دفعته فعلاً للمحل: إيجار أو بيع، وتعويضات التلف (من التأمين أو فوقه)
    s.spent += m.paid + m.deducted + m.damagePaid;
    s.debt += m.debt;
    s.due += m.due;
    if (isActive(b)) s.active++;
    const d = b.event || b.pickup;
    if (d > s.last) s.last = d;
    const t = dress.get(b.dressId)?.type; if (t) s.types.add(t);
  }
  for (const s of stats.values()) {
    s.count = s.bookings.filter((b) => b.status !== 'cancelled').length;
    s.bookings.sort((a, b) => (b.pickup > a.pickup ? 1 : -1));
  }
  return stats;
}

// التصنيفات اللي بنبعت لها عروض. كل واحدة بترجع true لو العميلة تبعها
export function segments(types) {
  const t = today(), monthAgo = Date.now() - 30 * 864e5, halfYear = addDays(t, -180);
  return [
    { id: '', label: 'الكل', test: () => true },
    { id: 'active', label: 'عندها حجز دلوقتي', test: (s) => s.active > 0 },
    { id: 'owe', label: 'عليها فلوس', tone: 'bad', test: (s) => s.debt > 0 || s.due > 0 },
    { id: 'repeat', label: 'رجعت أكتر من مرة', test: (s) => s.count >= 2 },
    ...types.map((x) => ({ id: 'type:' + x.name, label: `لبست ${x.name}`, test: (s) => s.types.has(x.name) })),
    { id: 'new', label: 'جديدة (آخر شهر)', test: (s) => (s.c.createdAt || 0) >= monthAgo },
    { id: 'miss', label: 'وحشتنا (من 6 شهور)', test: (s) => s.count > 0 && s.last && s.last < halfYear && !s.active },
    { id: 'vip', label: 'VIP', test: (s) => s.c.tags?.includes('VIP') },
  ];
}

export async function saveCustomer(c, what = 'تعديل بيانات') {
  c.updatedAt = Date.now();
  if (!c.createdAt) c.createdAt = c.updatedAt;
  await db.put('customers', c);
  await log('customer', c.id, `${what}: ${c.name || showPhone(c.phone)}`);
  return c;
}

// تعديل خانات بس على آخر نسخة: جهاز تاني عدّل خانة تانية في نفس الوقت، تعديله بيفضل
export async function patchCustomer(id, ch, what = 'تعديل بيانات') {
  const c = (await db.edit('customers', id, (r) => (r ? { ...r, ...ch, updatedAt: Date.now() } : undefined))) ? await db.get('customers', id) : null;
  if (c) await log('customer', id, `${what}: ${c.name || showPhone(c.phone)}`);
  return c;
}

// عميلة جديدة من غير حجز. لو الرقم موجود بنرجع العميلة الموجودة
export async function createCustomer({ name, phone }) {
  const p = normalizePhone(phone);
  if (!validPhone(p)) throw new Error('الرقم ناقص أو غلط');
  const hit = (await db.byIndex('customers', 'phone', p))[0];
  if (hit) return { c: hit, existed: true };
  const c = { id: uid(), name: name.trim(), phone: p, tags: [], source: 'إضافة يدوي' };
  await saveCustomer(c, 'عميلة جديدة');
  return { c, existed: false };
}

export async function phoneTaken(phone, exceptId) {
  const p = normalizePhone(phone);
  return (await db.byIndex('customers', 'phone', p)).find((x) => x.id !== exceptId) || null;
}

export async function deleteCustomer(c) {
  must('customer.delete');
  const bs = await db.byIndex('bookings', 'customerId', c.id);
  if (bs.length) throw new Error(`العميلة دي عليها ${bs.length} حجز، فمينفعش تتمسح عشان حسابات الحجوزات.`);
  await db.del('customers', c.id);
  for (const x of await db.byIndex('idcards', 'customerId', c.id)) await db.del('idcards', x.id);
  // اسمها ورقمها كمان في الانتظار وطلبات الموقع ورسايلها
  // (إلا لو الرقم ده متسجل لعميلة تانية: دي نسخة مكررة، والحاجات دي بتاعتها)
  if (c.phone && !(await db.byIndex('customers', 'phone', c.phone)).length) {
    for (const w of await db.all('waits')) if (w.phone === c.phone) await db.del('waits', w.id);
    const rq = new Set((await db.all('requests')).filter((r) => r.phone === c.phone).map((r) => r.id));
    for (const m of await db.all('msgs')) if (m.r && rq.has(m.r)) await db.del('msgs', m.id);
    for (const id of rq) await db.del('requests', id);
  }
  await log('customer', c.id, `مسح عميلة: ${c.name}`);
}

// ---------- صورة البطاقة ----------
// بتتصغّر لـ 1600 بكسل (كفاية تتقري بوضوح) وبتتحفظ على الجهاز بس، ومتشفرة لو الحماية متفعّلة
export async function saveIdCard(customer, side, file) {
  must('id.add');
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { bmp = await createImageBitmap(file); }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
  // نفس السجل بيتبدّل، فجهازين غيّروا الصورة مايطلعوش صورتين لنفس الوش
  const olds = (await db.byIndex('idcards', 'customerId', customer.id)).filter((o) => o.side === side);
  for (const old of olds.slice(1)) await db.del('idcards', old.id);
  await db.put('idcards', { id: olds[0]?.id || `${customer.id}-${side}`, customerId: customer.id, side, at: Date.now(), ...(await sealImage(blob)) });
  await log('idcard', customer.id, `صورة بطاقة (${side === 'front' ? 'وش' : 'ضهر'}): ${customer.name}`);
}
export const idCards = (customerId) => db.byIndex('idcards', 'customerId', customerId);
export const idCardBlob = (card) => openImage(card);
export async function deleteIdCard(card, customer) {
  must('id.view');
  await db.del('idcards', card.id);
  await log('idcard', customer.id, `مسح صورة بطاقة: ${customer.name}`);
}
export const logIdView = (customer) => log('idcard', customer.id, `فتح صورة البطاقة: ${customer.name}`);

// ---------- حملات الواتساب ----------
// الواتساب مبيسمحش ببعت جماعي من لينك، فالحملة بتفتح محادثة ورا التانية وإنتي بتدوسي إرسال.
export const CAMPAIGN_IDEAS = [
  { label: 'خصم', text: 'أهلاً يا {الاسم} 🤍\nعندنا في Dress Code خصم 15% على كل الفساتين لحد آخر الشهر.\nلو عندك مناسبة قريب ابعتيلنا التاريخ ونقولك المتاح.' },
  { label: 'فساتين جديدة', text: 'أهلاً يا {الاسم} 🤍\nنزل عندنا فساتين جديدة تجنن ✨\nشوفيها على الموقع واختاري تاريخك: {الموقع}' },
  { label: 'وحشتينا', text: 'أهلاً يا {الاسم} 🤍\nوحشتينا! لو في مناسبة جاية عندك أو عند حد من حبايبك، احنا موجودين ونتشرف بيكي.' },
  { label: 'تهنئة', text: 'كل سنة وإنتي طيبة يا {الاسم} 🤍\nمن كل فريق Dress Code.' },
];
export function fillCampaign(text, c, siteUrl) {
  return text.replace(/\{الاسم\}/g, callName(c.name) || 'حبيبتي').replace(/\{الموقع\}/g, siteUrl);
}
export async function saveCampaign(cmp) {
  const all = await db.meta('campaigns', []);
  const i = all.findIndex((x) => x.id === cmp.id);
  if (i >= 0) all[i] = cmp; else all.unshift(cmp);
  await db.setMeta('campaigns', all.slice(0, 50));
}
export const campaigns = () => db.meta('campaigns', []);

// ملف للإكسيل أو لقايمة بث في واتساب بيزنس (الأرقام بس، من غير صور بطايق)
export function exportCSV(list) {
  must('customer.export');
  // اسم بيبدأ بـ = أو + أو - أو @ الإكسيل بيعتبره معادلة (ممكن تبقى خطر)، فبنحط قبله '
  // والرقم بمسافة بعد كود البلد، عشان الإكسيل ميحولهوش لرقم علمي (2.01E+11)
  const safe = (v) => (/^[=+\-@\t\r]/.test(String(v ?? '')) ? "'" + v : v);
  const tel = (p) => (p ? '+' + String(p).replace(/^(20)(?=1)/, '$1 ') : '');
  const rows = [['الاسم', 'الموبايل', 'عدد الحجوزات', 'آخر مناسبة', 'تاجات'], ...list.map((s) => [safe(s.c.name), tel(s.c.phone), s.count, s.last, safe((s.c.tags || []).join(' / '))])];
  const csv = '\ufeff' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `عملاء-${iso(new Date())}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
