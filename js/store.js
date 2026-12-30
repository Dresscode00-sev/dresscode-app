// منطق الشغل: الفساتين، الأنواع والمقاسات، ومحتوى الموقع.
import { db, uid } from './db.js';
import { SITE, SAMPLE } from './seed.js';
import { user, must, can } from './auth.js';
import { AUTO_DEFAULT, mergeAuto } from './plan.js';
import { mergeDeep, mergeIds } from './merge.js';

export const STATUSES = [
  { id: 'available', label: 'متاح', tone: 'ok' },
  { id: 'booked', label: 'محجوز', tone: 'gold' },
  { id: 'out', label: 'مع العميلة', tone: 'info' },
  { id: 'cleaning', label: 'تنظيف', tone: 'cyan' },
  { id: 'alteration', label: 'تعديل', tone: 'violet' },
  { id: 'damaged', label: 'تالف', tone: 'bad' },
  { id: 'sold', label: 'اتباع', tone: 'mute' },
];
export const statusOf = (id) => STATUSES.find((s) => s.id === id) || STATUSES[0];

const DEFAULT_SETTINGS = {
  types: [
    { name: 'زفاف', prefix: 'W' },
    { name: 'سواريه', prefix: 'E' },
    { name: 'خطوبة', prefix: 'S' },
  ],
  sizes: ['S', 'M', 'L', 'XL'],
  currency: 'ج.م',
  cleanDays: 2,        // أيام التنظيف بعد رجوع الفستان، الفستان بيفضل مقفول فيها
  pickupBefore: 1,     // الاستلام بيبقى قبل المناسبة بيوم
  returnAfter: 1,      // والرجوع بعدها بيوم
  // تشغيل وقفل كل حاجة من الإعدادات ← التحكم. sign: off / ask / must
  feat: { fit: true, acc: true, qr: true, plan: true, wait: true, sign: 'ask', req: false },
  idleDays: 90, // تقرير الفساتين: الفستان بيتحسب واقف بعد كام يوم
  pub: { days: true, all: false }, // الموقع بيتحدّث لوحده: الأيام المحجوزة، وكل التعديلات (autopub.js)
  auto: AUTO_DEFAULT, // الرسايل اللي بتتبعت لوحدها (plan.js)
  methods: ['كاش', 'إنستاباي', 'فودافون كاش', 'تحويل بنكي'],
  // رسايل الواتساب: الكلام اللي بين {} البرنامج بيحط مكانه البيانات الحقيقية
  templates: {
    confirm: 'أهلاً يا {الاسم} 🤍\nحجزك في Dress Code اتأكد.\n\nالفستان: {الكود}\nيوم المناسبة: {المناسبة}\nالاستلام: {الاستلام}\nالرجوع: {الرجوع}\n\nالمدفوع: {المدفوع}\nالباقي: {الباقي}\nالتأمين وقت الاستلام: {التأمين}\n\nرقم الحجز: {رقم_الحجز}\nمستنيينك 🤍',
    pickup: 'أهلاً يا {الاسم} 🤍\nبنفكّرك إن استلام فستانك {الكود} {يوم_الاستلام}، {الاستلام}.\nالباقي {الباقي}، والتأمين {التأمين} بيترد لك لما الفستان يرجع.\nالعنوان: {العنوان}',
    return: 'أهلاً يا {الاسم} 🤍\nنتمنى تكون المناسبة كانت تجنن.\nبنفكّرك إن رجوع الفستان {الكود} {يوم_الرجوع}، {الرجوع}.\nشكراً ليكي!',
    late: 'أهلاً يا {الاسم}،\nالفستان {الكود} كان ميعاد رجوعه {الرجوع} ولسه مرجعش.\nياريت تكلّمينا نتفق على ميعاد، عشان في عروسة تانية مستنياه 🙏',
    thanks: 'شكراً يا {الاسم} إنك اخترتي Dress Code 🤍\nالفستان رجع بالسلامة{رد_التأمين}.\nنتشرف بيكي في أي مناسبة جاية، ولو عجبتك الخدمة ابعتيلنا صورتك بالفستان 📸',
    debt: 'أهلاً يا {الاسم}،\nبعد ما الفستان {الكود} رجع لقينا: {سبب_الخصم}.\nقيمة التصليح {الخصم}، اتخصم منها {اتخصم_من_التأمين} من التأمين، وفاضل {المديونية}.\nرقم الحجز: {رقم_الحجز}',
    fitting: 'أهلاً يا {الاسم} 🤍\nبنفكّرك ببروفة فستانك {الكود} {يوم_البروفة}، {ميعاد_البروفة}.\nالعنوان: {العنوان}\nلو الميعاد مش مناسب كلمينا نغيره.',
    inst: 'أهلاً يا {الاسم} 🤍\nبنفكّرك بقسط فستانك {الكود}: {القسط}، ميعاده {يوم_القسط} ({ميعاد_القسط}).\nالمدفوع لحد دلوقتي {المدفوع}، والباقي كله {الباقي}.\nلو دفعتي خلاص اعتبري الرسالة مش موجودة 🙏',
    free: 'أهلاً يا {الاسم} 🤍\nفستان {الكود} اللي كنتي عايزاه ليوم {المناسبة} فضي!\nلو لسه عايزاه ردي علينا النهارده ونحجزهولك، عشان في غيرك مستنيينه.',
    reqGot: 'أهلاً يا {الاسم} 🤍\nوصلنا طلبك على فستان {الكود} ليوم {المناسبة}.\nهنراجعه ونكلمك نأكد معاكي. الفستان لسه ماتحجزش لحد ما نأكدلك.',
    reqNo: 'أهلاً يا {الاسم} 🤍\nشكراً إنك اخترتينا. للأسف فستان {الكود} مش متاح يوم {المناسبة}.\nتحبي نرشحلك فساتين تانية متاحة في نفس اليوم؟',
  },
};

// ترتيب المقاسات زي ما بتتقال في المحل: S قبل M قبل L قبل XL، والأرقام بعدها بالترتيب
const SIZE_RANK = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', 'XXXL', '4XL', '5XL'];
export function sizeRank(z) {
  const v = String(z).trim().toUpperCase();
  const i = SIZE_RANK.indexOf(v);
  if (i >= 0) return i;
  const n = parseFloat(v);
  return Number.isFinite(n) ? 100 + n : 1000;
}
export const sortSizes = (arr) => [...arr].map(String).sort((a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b, 'ar'));

// نسخة 0.3: المقاسات بقت S / M / L / XL بدل الأرقام.
// بتتغير بس لو المقاسات لسه زي ما البرنامج حطها أول مرة، والفساتين التجريبية بس هي اللي بتتحول.
async function migrateSizes() {
  if (await db.meta('sizesV2')) return;
  const s = await db.meta('settings');
  const OLD = ['34', '36', '38', '40', '42', '44', '46'];
  if (s && JSON.stringify(s.sizes) === JSON.stringify(OLD)) { s.sizes = [...DEFAULT_SETTINGS.sizes]; await db.setMeta('settings', s); }
  const map = { 34: 'S', 36: 'S', 38: 'M', 40: 'L', 42: 'XL', 44: 'XL', 46: 'XL' };
  for (const d of await db.all('dresses')) {
    if (!d.sample || !d.sizes?.some((z) => map[z])) continue;
    d.sizes = sortSizes([...new Set(d.sizes.map((z) => map[z] || z))]);
    await db.put('dresses', d);
    await markDirty();
  }
  await db.setMeta('sizesV2', true);
}

export async function boot() {
  if (await db.meta('seeded')) { await migrateSizes(); return; }
  await db.setMeta('sizesV2', true);
  await db.setMeta('settings', DEFAULT_SETTINGS);
  await db.setMeta('site', SITE);
  const now = Date.now();
  for (const [i, d] of SAMPLE.dresses.entries()) {
    await db.put('dresses', {
      id: uid(), code: d.code, name: d.name, type: d.type, sizes: d.sizes.map(String), color: d.color,
      status: 'available', visible: d.visible, forSale: d.forSale,
      rentPrice: null, salePrice: null, deposit: null, cost: null,
      description: '', photos: [], art: d.art, sample: true,
      createdAt: now + i, updatedAt: now + i,
    });
  }
  await db.setMeta('seeded', true);
}

// أي إعداد جديد بيتضاف في نسخة جديدة بياخد قيمته الافتراضية، من غير ما يمسح اللي اتعدّل قبل كده
let featNow = DEFAULT_SETTINGS.feat;
export const feat = () => featNow; // آخر حالة اتقرت (للقايمة والزراير)
let curNow = DEFAULT_SETTINGS.currency; // عملة المحل، لأي رقم اتكتب من غير ما حد يحدد عملته
export async function settings() {
  const s = await db.meta('settings', {});
  if (s.currency) s.currency = String(s.currency).replace(/[<>&"'`]/g, '').trim(); // بتتكتب في كل الشاشات
  curNow = s.currency ||= DEFAULT_SETTINGS.currency;
  featNow = { ...DEFAULT_SETTINGS.feat, ...(s.feat || {}) };
  return { ...structuredClone(DEFAULT_SETTINGS), ...s, feat: { ...featNow }, auto: mergeAuto(s.auto), pub: { ...DEFAULT_SETTINGS.pub, ...(s.pub || {}) }, templates: { ...DEFAULT_SETTINGS.templates, ...(s.templates || {}) } };
}
export const DEFAULT_TEMPLATES = DEFAULT_SETTINGS.templates;
export const saveSettings = (s) => db.setMeta('settings', s);
// أي كلام أو إعداد جديد في الموقع بيتضاف للنسخة المحفوظة من غير ما يمسح تعديلاتك
export async function site() {
  const s = await db.meta('site', null) || structuredClone(SITE);
  s.texts = { ...SITE.texts, ...s.texts };
  s.brand = { ...SITE.brand, ...s.brand, social: { ...SITE.brand.social, ...(s.brand?.social || {}) } };
  return s;
}
// ختم جديد مع كل تعديل (مش "true"): نشرة شغالة أو جهاز تاني مايمسحوش علامة تعديل حصل بعدهم
export const markDirty = () => db.setMeta('siteDirty', uid());
// لينك موقع المحل ده، من المستودع المربوط. '' = المحل لسه مالوش موقع
export async function siteUrl() {
  const g = await db.meta('github', null) || {}, v = await db.meta('vault', null), had = g.token || v?.gh || await db.meta('publishedAt', null);
  const owner = g.owner || (had ? 'Dresscode00-sev' : ''), repo = g.repo || (had ? 'dresscode' : '');
  return owner && repo ? `https://${owner.toLowerCase()}.github.io/${repo.toLowerCase() === `${owner}.github.io`.toLowerCase() ? '' : repo + '/'}` : '';
}
// حجز اتغير: لو الأيام بتنزل على الموقع لوحدها مايبقاش "تعديل مستني النشر"
export async function markDays() {
  const { pub } = await settings();
  if (pub.days && await db.meta('publishedAt', null) && ((await db.meta('vault', null))?.gh || (await db.meta('github', null))?.token)) return;
  await markDirty();
}
// was: المحتوى زي ما كان لما الصفحة اتفتحت. اللي اتغير بعدها هنا بس هو اللي بيتكتب، فتعديل جهاز تاني مايضيعش. بترجع اللي اتحفظ
export async function saveSite(s, was = null) {
  let out = s;
  if (was) await db.edit('meta', 'site', (cur) => ({ key: 'site', value: (out = structuredClone(cur?.value ? mergeDeep(was, s, cur.value) : s)) })); else await db.setMeta('site', s);
  await markDirty(); return out;
}

// فساتين اتمسحت ولسه في مهلة الرجوع (js/remove.js): مخفية من كل الشاشات
const TRASH = 'dc.trash';
export function trashed() { try { return new Set(JSON.parse(localStorage.getItem(TRASH)) || []); } catch { return new Set(); } }
export function setTrashed(id, on) { const t = trashed(); if (on) t.add(id); else t.delete(id); localStorage.setItem(TRASH, JSON.stringify([...t])); }
export async function dresses() {
  const hide = trashed();
  const all = (await db.all('dresses')).filter((d) => !hide.has(d.id));
  return all.sort((a, b) => (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0));
}

// كود جديد على حسب النوع: W-015 بعد آخر زفاف مثلاً
export async function nextCode(type) {
  const s = await settings();
  const prefix = (s.types.find((t) => t.name === type) || {}).prefix || 'X';
  const nums = (await db.all('dresses')).map((d) => d.code).filter((c) => c?.startsWith(prefix + '-')).map((c) => parseInt(c.split('-')[1], 10) || 0);
  return `${prefix}-${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0')}`;
}

export async function saveDress(d) {
  d.updatedAt = Date.now();
  if (!d.id) d.id = uid();
  if (!d.createdAt) d.createdAt = d.updatedAt;
  await db.put('dresses', d);
  // لو الكود اتغير، الحجوزات بتاخد الكود الجديد
  for (const b of await db.byIndex('bookings', 'dressId', d.id)) if (b.dressCode !== d.code) { b.dressCode = d.code; await db.put('bookings', b); }
  await markDirty();
  await log('dress', d.id, `تعديل فستان ${d.code}`);
  return d;
}

// تعديل خانات بس على آخر نسخة: لو الفستان اتحجز أو اتسلّم والصفحة مفتوحة، حالته الجديدة بتفضل
// was: الفستان زي ما كان لما الصفحة اتفتحت. الصور اللي جهاز تاني ضافها في النص بتفضل
export async function patchDress(id, ch, was = null) {
  const ok = await db.edit('dresses', id, (r) => {
    if (!r) return undefined;
    const n = { ...r, ...ch, updatedAt: Date.now() };
    if (was && ch.photos) n.photos = mergeIds(was.photos, ch.photos, r.photos || []);
    for (const k of Object.keys(ch)) if (ch[k] === undefined) delete n[k];
    return n;
  });
  if (!ok) return null;
  const d = await db.get('dresses', id);
  // على السحابة السيرفر بيغيّر الكود في الحجوزات بنفسه: التعديل من هنا بس للي معاها تعديل الحجوزات
  if (ch.code && (can('booking.edit') || !(await db.meta('cloud', null))?.shopId)) for (const b of await db.byIndex('bookings', 'dressId', id)) if (b.dressCode !== d.code) await db.edit('bookings', b.id, (x) => (x ? { ...x, dressCode: d.code } : undefined));
  await markDirty();
  await log('dress', id, `تعديل فستان ${d.code}`);
  return d;
}

export async function deleteDress(d) {
  must('dress.delete');
  const active = (await db.byIndex('bookings', 'dressId', d.id)).filter((b) => b.status === 'reserved' || b.status === 'out');
  if (active.length) throw new Error(`الفستان ده عليه ${active.length} حجز شغال. الغيه أو خلّصيه الأول.`);
  // الفستان الأول: لو السيرفر رفض (اتحجز من جهاز تاني) الصور بترجع معاه (cloud.js)
  await db.del('dresses', d.id);
  for (const p of await db.byIndex('photos', 'dressId', d.id)) await db.del('photos', p.id);
  await markDirty();
  await log('dress', d.id, `مسح فستان ${d.code}`);
}

export async function log(kind, ref, text) {
  // كل حركة بتتسجل باسم اللي عملتها
  await db.put('log', { id: uid(), at: Date.now(), kind, ref, text, by: user()?.name || 'الأدمن', byId: user()?.id || null });
}

// الأرقام العربي (٠-٩) والفارسي (۰-۹) بتبقى 0-9
// كود متكتب والكيبورد عربي (قارئ الباركود بيكتب كده كمان): "ص-٠٠١" تبقى W-001
const KEYS = Object.fromEntries([...'ضصثقفغعهخحشسيبلاتنمئءؤرىةو'].map((c, i) => [c, 'QWERTYUIOPASDFGHJKLZXCVNM,'[i]]));
export const fromArabicKeys = (v) => latin(v).split('').map((c) => KEYS[c] || c).join('').toUpperCase();
export const latin = (v) => String(v ?? '').replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (c) => c.charCodeAt(0) - 0x6f0);
// أي مبلغ مكتوب بإيد: ١٬٥٠٠ و 1,500 = 1500، و ٥٠٫٥ = 50.5. فاضي أو كلام = null
export function num(v) {
  const t = latin(v).replace(/٫/g, '.').replace(/[٬\s]/g, '').replace(/[,،](?=\d{3}(\D|$))/g, '').replace(/[,،]/g, '.').replace(/[^\d.]/g, '');
  const n = parseFloat(t); return Number.isFinite(n) ? n : null;
}
// للبحث: حروف متشابهة (أ/ا، ة/ه، ى/ي) والأرقام العربي واحدة
export const norm = (v) => latin(v).toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[ً-ْـ]/g, '').replace(/\s+/g, ' ').trim();

// أرقام مصر: 01xxxxxxxxx → 201xxxxxxxxx (الصيغة اللي الواتساب عايزها)
export function normalizePhone(v) {
  let p = latin(v).replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (/^00[1-9]/.test(p)) p = p.slice(2);          // 0020… و 00966…
  if (/^2001\d{9}$/.test(p)) p = '2' + p.slice(2);  // +20 01…
  if (/^01\d{9}$/.test(p)) p = '2' + p;
  if (/^1[0125]\d{8}$/.test(p)) p = '20' + p;       // من غير الصفر
  return p;
}
export const validPhone = (p) => /^[1-9]\d{9,14}$/.test(p) && (!p.startsWith('201') || /^201\d{9}$/.test(p));
// زي ما بيتكتب: مصر 01…، وبرة مصر +كود البلد
export const showPhone = (p) => { p = String(p || ''); return !p ? '' : /^20\d/.test(p) ? '0' + p.slice(2) : /^[1-9]\d{9,14}$/.test(p) ? '+' + p : p; };

export const money = (n, cur = curNow) => (n == null || n === '' ? '—' : `${Number(n).toLocaleString('ar-EG-u-nu-latn')} ${cur}`);
