// الموظفين والصلاحيات: كل واحدة ليها اسم ورقم سري، وصاحبة المحل بتحدد كل واحدة تشوف وتعمل إيه.
//
// التشفير (WebCrypto جوه المتصفح، من غير أي سيرفر):
// - الرقم السري عمره ما بيتحفظ. بيطلع منه مفتاح (PBKDF2) بيفتح "المفتاح الخاص" بتاع الموظفة.
// - كل موظفة ليها زوج مفاتيح RSA: العام مكشوف، والخاص مقفول برقمها السري.
// - في خزنتين: صور البطايق (id) ومفتاح GitHub (gh). كل خزنة ليها مفتاح AES،
//   ونسخة منه مقفولة بالمفتاح العام لكل موظفة معاها الصلاحية بس.
// - كل صورة بطاقة بمفتاح لوحدها، مقفول بالمفتاح العام للبطايق: اللي معاها "تصوّر البطاقة" تقدر تحفظ،
//   بس اللي معاها "تفتح صور البطايق" بس هي اللي تقدر تشوف.
// - لما صلاحية تتشال من حد أو حساب يتمسح، مفاتيح الخزنة بتتغير كلها، فاللي اتشالت منه ميقدرش يفتحها تاني.
//
// باقي البيانات (الحجوزات والفلوس…) الصلاحيات بتمنعها من الشاشات والزراير،
// ولما السحابة تبقى متوصلة السيرفر نفسه بيمنع (supabase/schema.sql).
//
// السحابة: كل واحدة ليها حساب على السيرفر بباسورد طويل عشوائي (u.cloud.sec)،
// الباسورد ده مقفول بمفتاحها العام، فمحدش يفتحه غير هي برقمها السري.
//
// صاحبة المحل بتدخل بيوزر وباسورد (u.pw = true): نفس باسورد حساب السحابة هو اللي بيقفل مفتاحها،
// فالدخول شغال من غير نت كمان. نسخة من الباسورد مقفولة بمفتاحها العام (u.apw) عشان كود الاسترجاع يقدر يغيّره على السيرفر.
import { db, uid, onChange, setActor } from './db.js';
import { useAccount, newAccount, connected, call, syncWait, account, isOff, accountOk, openLock, noFn } from './cloud.js';
import { toEmail, toUser } from './remember.js';

export const PERMS = [
  { g: 'الفساتين', icon: 'dress', items: [
    ['dress.edit', 'تضيف وتعدّل فساتين وصورها'],
    ['dress.status', 'تغيّر حالة الفستان', 'تنظيف، تعديل، تالف، متاح'],
    ['dress.delete', 'تمسح فساتين'],
    ['dress.cost', 'تشوف تمن الشرا وقيمة المخزن'],
  ] },
  { g: 'الحجوزات', icon: 'calendar', items: [
    ['booking.create', 'تعمل حجز جديد'],
    ['booking.edit', 'تعدّل حجز', 'المواعيد والفستان والسعر'],
    ['booking.handover', 'تسلّم الفستان وتستلمه وتفحصه'],
    ['booking.pay', 'تسجّل دفعات'],
    ['booking.cancel', 'تلغي حجز وترد فلوس'],
  ] },
  { g: 'العملاء', icon: 'users', items: [
    ['customer.view', 'تشوف قايمة العملاء'],
    ['customer.edit', 'تضيف وتعدّل بيانات العملاء'],
    ['customer.delete', 'تمسح عميلة'],
    ['customer.export', 'تنزّل القايمة إكسيل'],
    ['customer.campaign', 'تبعت حملات واتساب'],
  ] },
  { g: 'صور البطاقة', icon: 'eyeOff', items: [
    ['id.add', 'تصوّر البطاقة', 'بتتحفظ متشفرة، ومتقدرش تفتحها بعد كده'],
    ['id.view', 'تفتح صور البطايق', 'كل مرة بتتفتح بتتسجل باسمها'],
  ] },
  { g: 'الفلوس', icon: 'cash', items: [
    ['money.view', 'تشوف شاشة الفلوس والدخل والصافي'],
    ['money.expense', 'تسجّل مصروف'],
    ['money.withdraw', 'تسحب وتودع'],
    ['money.count', 'تعدّ الدرج'],
  ] },
  { g: 'الموقع والإعدادات', icon: 'globe', items: [
    ['site.edit', 'تعدّل الموقع وتنشره'],
    ['settings', 'تغيّر الإعدادات', 'الأنواع والمقاسات ورسايل الواتساب'],
  ] },
];
export const ALL = PERMS.flatMap((g) => g.items.map((i) => i[0]));
export const permLabel = (p) => PERMS.flatMap((g) => g.items).find((i) => i[0] === p)?.[1] || p;

export const PRESETS = [
  { id: 'front', label: 'استقبال', hint: 'حجوزات، تسليم واستلام، دفعات، عملاء', perms: ['dress.status', 'booking.create', 'booking.handover', 'booking.pay', 'customer.view', 'customer.edit', 'id.add', 'money.count'] },
  { id: 'manager', label: 'مديرة', hint: 'كل حاجة ما عدا تمن الشرا والموظفين', perms: ALL.filter((p) => p !== 'dress.cost') },
  { id: 'stock', label: 'مخزن', hint: 'الفساتين وصورها وحالتها', perms: ['dress.edit', 'dress.status'] },
];
export function presetOf(perms) {
  const k = [...perms].sort().join();
  return PRESETS.find((p) => [...p.perms].sort().join() === k) || null;
}

// كل خزنة بتتفتح بأنهي صلاحية
const SCOPES = { id: 'id.view', gh: 'site.edit' };
export const PIN_LEN = 6;
const MAX_TRIES = 5;

const subtle = crypto.subtle;
const enc = new TextEncoder(), dec = new TextDecoder();
const ITER = 300000;
const RSA = { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const OAEP = { name: 'RSA-OAEP' };
const OAEP_KEY = { name: 'RSA-OAEP', hash: 'SHA-256' };
const AES = { name: 'AES-GCM', length: 256 };
const AES_USE = ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'];
const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const aesKey = () => subtle.generateKey(AES, true, AES_USE);

async function passKey(secret, salt, iter) {
  const base = await subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, AES, false, ['wrapKey', 'unwrapKey']);
}
// المفتاح الخاص بيتقفل بالرقم السري (أو بكود الاسترجاع)
async function lockPriv(priv, secret) {
  const salt = rand(16), iv = rand(12);
  const data = await subtle.wrapKey('pkcs8', priv, await passKey(secret, salt, ITER), { name: 'AES-GCM', iv });
  return { salt: b64(salt), iv: b64(iv), iter: ITER, data: b64(data) };
}
async function openPriv(box, secret) {
  const k = await passKey(secret, unb64(box.salt), box.iter);
  return subtle.unwrapKey('pkcs8', unb64(box.data), k, { name: 'AES-GCM', iv: unb64(box.iv) }, OAEP_KEY, true, ['decrypt', 'unwrapKey']);
}
// إثبات إن اللي بتدخل عارفة الرقم، من غير ما الرقم نفسه يطلع من الجهاز. السيرفر بيقارنه وبيعد الغلطات
async function proofOf(id, pin) {
  const base = await subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode('dc-proof|' + id), iterations: ITER, hash: 'SHA-256' }, base, 256));
}
// اللي دخلوا من الجهاز ده قبل كده: أقفالهم بس اللي بتفضل عليه (عشان الدخول من غير نت)
const USED = 'dc.used';
const usedHere = () => { try { return JSON.parse(localStorage.getItem(USED)) || []; } catch { return []; } };
const markUsed = (id) => { const l = usedHere(); if (!l.includes(id)) localStorage.setItem(USED, JSON.stringify([...l, id].slice(-40))); };
// قايمة الموظفين جاية من السيرفر من غير أقفال: القفل اللي على الجهاز بيفضل لو هو نفسه (نفس المفتاح ورقم القفل)
export function keepLocks(value, old) {
  if (!Array.isArray(value?.users)) return value;
  const by = new Map((old?.users || []).map((u) => [u.id, u])), used = usedHere();
  return { ...value, users: value.users.map((u) => {
    const o = by.get(u.id); if (u.box || !o?.box || o.pub !== u.pub || (o.bn || 0) !== (u.bn || 0) || (u.bs && !used.includes(u.id))) return u;
    const n = { ...u, box: o.box }; if (u.role === 'owner') for (const k of ['rec', 'acct']) if (o[k] && !u[k]) n[k] = o[k];
    return n;
  }) };
}
// موبايل موظفة: أقفال غيرها (وصاحبة المحل) مالهاش لازمة عليه
export const dropLocks = (value, id) => (Array.isArray(value?.users) ? { ...value, users: value.users.map((u) => { if (u.id === id || (!u.bs && u.role !== 'owner')) return u; const { box, rec, acct, ph, ...r } = u; return r; }) } : value);
const pubOf = (u) => subtle.importKey('spki', unb64(u.pub), OAEP_KEY, false, ['encrypt', 'wrapKey']);
const grant = async (u, S) => b64(await subtle.wrapKey('raw', S, await pubOf(u), OAEP));
async function seal(S, bytes) { const iv = rand(12); return { iv: b64(iv), data: b64(await subtle.encrypt({ name: 'AES-GCM', iv }, S, bytes)) }; }
const unseal = (S, box) => subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, S, unb64(box.data));

async function newUser({ name, role, perms }, pin) {
  const pair = await subtle.generateKey(RSA, true, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']);
  const u = {
    id: uid(), name: name.trim(), role, perms: role === 'owner' ? [] : [...new Set(perms)].filter((p) => ALL.includes(p)),
    active: true, createdAt: Date.now(), lastAt: null,
    pub: b64(await subtle.exportKey('spki', pair.publicKey)), box: await lockPriv(pair.privateKey, pin), keys: {}, bn: 1,
  };
  if (role !== 'owner') u.ph = await proofOf(u.id, pin);
  return { u, priv: pair.privateKey };
}

// كود الاسترجاع: 16 حرف من غير الحروف اللي بتتلخبط (O و0 و I و1)
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function recoveryCode() {
  const r = rand(16);
  return [...r].map((x) => ABC[x % ABC.length]).join('').replace(/(.{4})(?=.)/g, '$1-');
}
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// ---------- الحالة ----------
let staff = null;          // meta 'staff': { users, autoLock }
let me = null;             // الموظفة اللي داخلة
let myPriv = null;         // المفتاح الخاص بتاعها (في الذاكرة بس)
const scope = {};          // مفاتيح الخزن المفتوحة
let idPriv = null, idPub = null;
let idOld = [];            // مفاتيح البطايق القديمة: صورة اتصورت على جهاز لسه ماعرفش بالمفتاح الجديد بتفتح بيها
// من غير رقم سري: صاحبة المحل لوحدها على الجهاز، والبرنامج بيفتح على طول (meta 'solo': { name })
let solo = null, soloIn = false;
const subs = new Set();
const fire = () => subs.forEach((f) => f(me));
export const onAuth = (fn) => { subs.add(fn); return () => subs.delete(fn); };
// البرنامج اتقفل وفيه حفظ لسه شغال (صور كتير مثلاً): بيتسجل باسم اللي بدأته، مش باسم اللي هتدخل بعدها
let lastId = null;
setActor(() => me?.id || (enabled() ? lastId : null));

export const enabled = () => !!staff?.users?.length;
export const user = () => me;
// البرنامج مفتوح دلوقتي؟ (حد داخل برقمه، أو مفيش رقم سري خالص والجهاز اتجهز قبل كده)
export const signedIn = () => !!me || (!enabled() && !!solo && soloIn);
export const soloName = () => solo?.name || '';
// جهاز شغال من قبل ما الحسابات تتعمل: شاشة الدخول بتعرض عليها تعمل يوزر وباسورد، أو تكمّل دلوقتي وتعمله بعدين
const SOLO_IN = 'dc.solo';
export const isSolo = () => !enabled() && !!solo;
export function continueSolo() { if (!isSolo()) return; soloIn = true; sessionStorage.setItem(SOLO_IN, '1'); fire(); }
export const people = () => staff?.users || [];
export const autoLock = () => staff?.autoLock ?? 10;
export const isOwner = () => !enabled() || me?.role === 'owner';
export function can(p) {
  if (!enabled()) return true;
  if (!me) return false;
  if (me.role === 'owner') return true;
  return me.perms.includes(p);
}
export const canAny = (ps) => ps.some((p) => can(p));
// شغلها مع العميلات (نفس sees_people على السيرفر): غير كده بتشوف مواعيد الحجز وفستانه بس، من غير اسم ولا سعر
export const PEOPLE = ['booking.create', 'booking.edit', 'booking.handover', 'booking.pay', 'booking.cancel', 'customer.view', 'customer.edit', 'customer.delete', 'customer.export', 'customer.campaign', 'money.view'];
export const seesPeople = () => canAny(PEOPLE);
export function must(p) { if (!can(p)) throw new Error('مش مسموح ليكي تعملي ده. اطلبي الصلاحية من صاحبة المحل.'); }
// الخزن مفتوحة؟ (بتتقفل لما الصفحة تتعمل من الأول، والموظفة بتكتب رقمها تاني)
export const vaultOpen = () => !!myPriv;
export const canOpenIds = () => !!idPriv;
const scopesOf = (u) => (u.active === false ? [] : Object.keys(SCOPES).filter((sc) => u.role === 'owner' || u.perms.includes(SCOPES[sc])));
export const needsVault = (p) => Object.values(SCOPES).includes(p);

async function saveStaff() { await db.setMeta('staff', staff); }
// أي تعديل على الموظفين بيبدأ من آخر نسخة محفوظة (ممكن تكون نزلت من جهاز تاني حالاً)، ولو وقع في النص مبيسيبش نص تعديل في الذاكرة
let turn = Promise.resolve();
function edit(fn) {
  const run = async () => {
    const fresh = async () => { staff = await db.meta('staff', null) || staff; if (me) me = people().find((x) => x.id === me.id) || me; };
    await fresh();
    try { const r = await fn(); await saveStaff(); return r; } catch (e) { await fresh(); throw e; }
  };
  const p = turn.then(run);
  turn = p.catch(() => {});
  return p;
}
// تغيير صلاحيات أو مفاتيح: بنجيب آخر تعديلات الأجهزة التانية الأول (لو فيه نت، ومن غير ما نستنى كتير)
const latest = async () => { if (connected() && navigator.onLine) { await Promise.race([syncWait().catch(() => {}), new Promise((r) => setTimeout(r, 6000))]); await reloading; } };
// آخر دخول: بيتسجل على الجهاز ده بس. لو اترفع مع قايمة الموظفين كان ممكن قايمة قديمة تمسح الجديدة
const sawIn = async (u) => { u.lastAt = Date.now(); await db.patchRemote('meta', 'staff', (r) => { const x = r.value?.users?.find((y) => y.id === u.id); if (x) x.lastAt = u.lastAt; return r; }); };
async function audit(ref, text) {
  await db.put('log', { id: uid(), at: Date.now(), kind: 'staff', ref, text, by: me?.name || 'البرنامج', byId: me?.id || null });
}

// ---------- الجلسة ----------
// الجلسة بتفضل لحد ما التاب يتقفل أو البرنامج يتقفل لوحده من قلة الاستخدام
const SK = 'dc.session';
let lastAct = Date.now(), lastSaved = 0;
function remember() { lastSaved = Date.now(); sessionStorage.setItem(SK, JSON.stringify({ id: me.id, at: lastSaved })); }

// لما بيانات الموظفين تتغير من جهاز تاني (صلاحيات، حساب اتوقف، رقم اتغير) بتتطبق هنا على طول
let reloading = null;
async function reloadStaff() {
  staff = await db.meta('staff', null);
  if (!me) return fire();
  const u = people().find((x) => x.id === me.id);
  if (!u || u.active === false || u.pub !== me.pub) { lock(); return; }
  me = u; idPub = null;
  if (myPriv) await openVault(myPriv);
  fire();
}
onChange((name) => { if (name === 'meta-remote') reloading = (reloading || Promise.resolve()).then(reloadStaff).catch(() => {}); });

export const settled = async () => { await reloading; };

export async function initAuth() {
  await loadKept();
  staff = await db.meta('staff', null);
  solo = await db.meta('solo', null);
  soloIn = sessionStorage.getItem(SOLO_IN) === '1';
  if (!enabled()) return;
  try {
    const s = JSON.parse(sessionStorage.getItem(SK) || 'null');
    const u = s && people().find((x) => x.id === s.id && x.active !== false);
    const lim = autoLock() * 60000;
    if (u && (!lim || Date.now() - s.at < lim)) {
      me = u; lastAct = Date.now(); remember();
      // "افتكريني": الصفحة اتعملت من الأول، فالخزن بتتفتح لوحدها من غير ما تكتب الباسورد تاني
      if (canResume()) { const priv = await keptKey(); if (priv) await openVault(priv); }
    }
  } catch { /* جلسة بايظة: هيطلب الرقم السري */ }
}

export function touch() {
  if (!me) return;
  lastAct = Date.now();
  if (lastAct - lastSaved > 15000) remember();
}
export function startIdle() {
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => addEventListener(ev, touch, { passive: true, capture: true }));
  const check = () => { const lim = autoLock() * 60000; if (me && lim && Date.now() - lastAct > lim) lock(); };
  setInterval(check, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}

export function lock() {
  if (!me) return;
  lastId = me.id;
  me = null; myPriv = null; idPriv = null; idOld = [];
  for (const k of Object.keys(scope)) delete scope[k];
  sessionStorage.removeItem(SK);
  fire();
}

// ---------- المحاولات الغلط ----------
// بعد 5 محاولات غلط البرنامج بيستنى 30 ثانية، وبعدها المدة بتتضاعف لحد ربع ساعة
export async function waitFor(id) {
  const f = (await db.meta('pinFails', {}))[id];
  return f?.until > Date.now() ? f.until - Date.now() : 0;
}
async function failed(id) {
  const all = await db.meta('pinFails', {});
  const f = all[id] || { n: 0 };
  f.n++;
  if (f.n >= MAX_TRIES) f.until = Date.now() + Math.min(15 * 60000, 30000 * 2 ** (f.n - MAX_TRIES));
  all[id] = f;
  await db.setMeta('pinFails', all);
  return f;
}
async function clearFails(id) { const all = await db.meta('pinFails', {}); if (all[id]) { delete all[id]; await db.setMeta('pinFails', all); } }

class PinError extends Error {}
// القفل مش على الجهاز، أو الرقم اتغير من جهاز تاني: السيرفر بيتأكد من الرقم وبيدّي القفل
async function askServer(u, pin) {
  const r = await openLock(u.id, await proofOf(u.id, pin));
  if (r?.wait && r.left === undefined) throw Object.assign(new PinError(`استني ${r.wait} ثانية وجربي تاني`), { wait: r.wait * 1000 });
  if (r?.left !== undefined) throw Object.assign(new PinError(r.wait ? 'الرقم غلط كذا مرة. البرنامج هيستنى شوية قبل ما تجربي تاني' : 'الرقم غلط'), { wrong: true, wait: (r.wait || 0) * 1000 });
  if (r?.error === 'off') throw new Error('الحساب ده موقوف');
  if (!r?.user) return null;
  const priv = await openPriv(r.user.box, pin);
  Object.assign(u, r.user);
  await db.patchRemote('meta', 'staff', (m) => { const i = m.value?.users?.findIndex((y) => y.id === u.id) ?? -1; if (i >= 0) m.value.users[i] = { ...m.value.users[i], ...r.user }; return m; });
  return priv;
}
async function checkPin(u, pin, box = u.box, key = u.id) {
  const online = connected() && navigator.onLine, mine = key === u.id && u.role !== 'owner';
  if (!box) {
    if (!mine) throw Object.assign(new PinError(online ? 'الباسورد غلط' : 'الجهاز ده محتاج نت عشان تدخلي منه'), { wrong: true });
    if (!connected()) throw new Error('الحساب ده محتاج رقم سري جديد. صاحبة المحل تعمله من صفحة الموظفين');
    if (!online) throw new Error('أول دخول ليكي من الجهاز ده محتاج نت');
    const w = await waitFor(key); if (w) throw Object.assign(new PinError(`استني ${Math.ceil(w / 1000)} ثانية وجربي تاني`), { wait: w });
    const priv = await askServer(u, pin);
    if (!priv) throw new Error('مقدرتش أتأكد من الرقم. صاحبة المحل تدخل مرة من جهازها والنت شغال، وجربي تاني');
    await clearFails(key); return priv;
  }
  const word = u.pw && box === u.box ? 'الباسورد غلط' : 'الرقم غلط';
  const w = await waitFor(key);
  if (w) throw Object.assign(new PinError(`استني ${Math.ceil(w / 1000)} ثانية وجربي تاني`), { wait: w });
  try {
    const priv = await openPriv(box, pin);
    await clearFails(key);
    return priv;
  } catch {
    // يمكن الرقم اتغير من جهاز تاني والجهاز ده لسه مايعرفش
    if (mine && u.bs && online) { const p = await askServer(u, pin).catch(() => null); if (p) { await clearFails(key); return p; } }
    const f = await failed(key);
    const left = MAX_TRIES - f.n;
    throw Object.assign(new PinError(f.until ? `غلط ${f.n} مرات. البرنامج هيستنى شوية قبل ما تجربي تاني` : left === 1 ? `${word}. فاضل محاولة واحدة` : `${word}. فاضل ${left} محاولات`), { wrong: true, wait: f.until ? f.until - Date.now() : 0 });
  }
}

async function openVault(priv) {
  const who = me, keys = {};
  myPriv = priv; idPub = null;
  // نسخة المفتاح ممكن تكون في الخزنة نفسها (v.keys، بتتكتب مع كل تغيير مفاتيح فعمرها ما تبعد عنها) أو عند الموظفة
  const v = await db.meta('vault');
  let now = null, olds = [];
  for (const sc of Object.keys(SCOPES)) {
    for (const w of [v?.keys?.[sc]?.[who.id], who.keys?.[sc]]) {
      if (!w || keys[sc]) continue;
      try {
        const S = await subtle.unwrapKey('raw', unb64(w), priv, OAEP, AES, true, AES_USE);
        if (sc === 'id') now = await openBox(S, v.idPriv); // مش راكب؟ صور البطايق بس اللي بتستنى، والدخول شغال عادي
        else if (v?.gh) await unseal(S, v.gh);
        keys[sc] = S;
      } catch { /* مفتاح قديم بعد تغيير */ }
    }
  }
  if (now) for (const o of v.oldIds || []) { try { olds.push(await openBox(keys.id, o.priv)); } catch { /* */ } }
  if (me !== who && me?.id !== who.id) return; // اتقفل واحنا بنفتح
  for (const k of Object.keys(scope)) delete scope[k];
  Object.assign(scope, keys); idPriv = now; idOld = olds;
}
const openBox = (S, box) => subtle.unwrapKey('pkcs8', unb64(box.data), S, { name: 'AES-GCM', iv: unb64(box.iv) }, OAEP_KEY, true, ['decrypt', 'unwrapKey']);
const lockBox = async (S, key) => { const iv = rand(12); return { iv: b64(iv), data: b64(await subtle.wrapKey('pkcs8', key, S, { name: 'AES-GCM', iv })) }; };

export async function login(id, pin) {
  await turn;
  const u = people().find((x) => x.id === id && x.active !== false);
  if (!u) throw new Error('الحساب ده مش موجود أو موقوف');
  const priv = await checkPin(u, pin);
  // السيرفر رفض الحساب ده قبل كده على الجهاز ده: مابيفتحش غير لما السيرفر يقول إنه رجع
  if (isOff(u) && u.role !== 'owner') {
    const pw = u.cloud.sec ? dec.decode(await subtle.decrypt(OAEP, priv, unb64(u.cloud.sec))) : '';
    if (!pw || !(await accountOk(u.cloud.email, pw, u.cloud.uid))) throw new Error('الحساب ده صاحبة المحل وقفته أو غيّرت رقمه. لو رجع شغال، ادخلي والنت شغال');
  }
  markUsed(u.id);
  await enter(u, priv, `دخول: ${u.name}`);
  if (u.role !== 'owner' && !u.bs && connected()) moveLock(u, pin).catch(() => {});
}
// موظفة من قبل التحديث: قفلها لسه في القايمة اللي بتنزل على الأجهزة، فبيتنقل للسيرفر مع أول دخول
async function moveLock(u, pin) {
  const ph = await proofOf(u.id, pin);
  for (let i = 0; i < 20 && me?.id === u.id; i++) {
    if (account()?.staffId === u.id) { await setLock(u.box, ph); return; }
    await new Promise((r) => setTimeout(r, 500));
  }
}
async function setLock(box, ph) {
  const id = me.id, bn = await call(null, 'set_my_lock', { p_box: box, p_proof: ph });
  await db.patchRemote('meta', 'staff', (r) => { const x = r.value?.users?.find((y) => y.id === id); if (x) { Object.assign(x, { box, bn, bs: true }); delete x.ph; } return r; });
  if (me?.id === id) { Object.assign(me, { box, bn, bs: true }); const x = people().find((y) => y.id === id); if (x) Object.assign(x, { box, bn, bs: true }); }
}
async function enter(u, priv, text) {
  me = u;
  await openVault(priv);
  await sawIn(u);
  remember(); lastAct = Date.now();
  await audit(u.id, text);
  await sealLeftovers();
  fire();
  useAccount(u).catch(() => {});
}

// ---------- يوزر وباسورد صاحبة المحل ----------
export const usesPassword = (u = me) => !!u?.pw;
export const activePeople = () => people().filter((u) => u.active !== false);
// اليوزر اللي الجهاز ده شغال بيه
export const ownerId = () => toUser(owner()?.acctEmail || '');
export const isOwnerId = (id) => !!owner()?.acctEmail && owner().acctEmail === toEmail(id);
export async function loginAccount(id, password) {
  const o = owner();
  if (!o || !isOwnerId(id)) throw new Error('اليوزر ده مش بتاع المحل اللي على الجهاز');
  // قفل صاحبة المحل مابينزلش على أجهزة الموظفين: بيتجاب بالباسورد والنت (refreshOwner)
  if (!o.box && !o.acct) throw Object.assign(new Error(navigator.onLine ? 'الباسورد غلط' : 'الجهاز ده محتاج نت عشان تدخلي منه'), { wrong: true });
  if (o.pw) return login(o.id, password);
  // حساب قديم كان برقم سري: مفتاحها مقفول كمان بباسورد الحساب، فبيتحول للباسورد من دلوقتي
  if (!o.acct) throw new Error('ادخلي برقمك السري الأول');
  let priv;
  try { priv = await checkPin(o, acctSecret(o.acctEmail, password), o.acct); }
  catch (e) { throw Object.assign(e, { message: e.message.replace('الرقم غلط', 'الباسورد غلط') }); }
  await edit(() => putPassword(owner(), priv, o.acctEmail, password));
  await enter(owner(), priv, `دخول: ${o.name}`);
}
async function putPassword(o, priv, email, password) {
  o.box = await lockPriv(priv, password);
  o.bn = (o.bn || 0) + 1; markUsed(o.id);
  o.pw = true; o.acctEmail = toEmail(email); o.apw = await sealFor(o, password);
  delete o.acct;
}
// صاحبة محل داخلة: يوزر وباسورد لأول مرة، أو باسورد جديد
export async function setPassword(email, password, note = 'غيّرت الباسورد') {
  needOwner();
  await edit(() => putPassword(me, myPriv, email, password));
  await audit(me.id, note);
  fire();
}
export async function accountPassword() {
  if (!me?.apw || !myPriv) return null;
  return dec.decode(await subtle.decrypt(OAEP, myPriv, unb64(me.apw)));
}
// اسم المحل بيتسجل لحد ما التسجيل على السيرفر يخلص، عشان لو النت فصل في النص يكمل لوحده
export const pendingShop = () => me?.newShop || '';
export async function setPendingShop(name) { if (!me) return; await edit(() => { if (name) me.newShop = name; else delete me.newShop; }); }
// نسيت الباسورد: الكود بيفتح مفتاحها، وchange بيغيّر الباسورد على السيرفر الأول (القديم، الجديد)
export async function recoverPassword(code, password, change) {
  const o = owner();
  if (!o?.rec) throw new Error('الكود مابيشتغلش من الجهاز ده. جربيه من جهاز بتدخلي منه بنفسك');
  let priv;
  try { priv = await checkPin(o, normCode(code), o.rec, 'recovery'); }
  catch (e) { throw Object.assign(e, { message: e.message.replace('الرقم غلط', 'الكود غلط') }); }
  const old = o.apw ? dec.decode(await subtle.decrypt(OAEP, priv, unb64(o.apw))) : '';
  await change(o.acctEmail, old, password);
  await edit(() => putPassword(owner(), priv, o.acctEmail, password));
  await clearFails(o.id);
  await enter(owner(), priv, 'دخول بكود الاسترجاع وباسورد جديد');
}

// ---------- "افتكريني" ----------
// المفتاح الخاص بيتحفظ على الجهاز مقفول بمفتاح تاني المتصفح نفسه مش بيطلّعه. الباسورد عمره ما بيتحفظ.
// لما يبقى فيه موظفين مبيشتغلش: أي واحدة ماسكة الجهاز كانت هتدخل بحساب صاحبة المحل.
let kept = null;
const keepStore = async (mode) => {
  const d = await new Promise((res, rej) => {
    const q = indexedDB.open('dresscode-keep', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('k');
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
  return { d, s: d.transaction('k', mode).objectStore('k') };
};
async function keepDo(mode, fn) {
  const { d, s } = await keepStore(mode);
  try { return await new Promise((res, rej) => { const q = fn(s); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); } finally { d.close(); }
}
export async function loadKept() { kept = await keepDo('readonly', (s) => s.get('me')).catch(() => null) || null; }
export const canResume = () => { const o = owner(); return !!kept && !!o?.pw && activePeople().length === 1 && kept.id === o.id && kept.box === o.box?.data; };
export async function keepMe() {
  if (!me?.pw || !myPriv || activePeople().length > 1) return;
  const key = await subtle.generateKey(AES, false, ['wrapKey', 'unwrapKey']), iv = rand(12);
  const data = await subtle.wrapKey('pkcs8', myPriv, key, { name: 'AES-GCM', iv });
  const row = { id: me.id, box: me.box.data, key, iv, data };
  await keepDo('readwrite', (s) => s.put(row, 'me'));
  kept = row;
}
export async function forgetMe() { kept = null; await keepDo('readwrite', (s) => s.delete('me')).catch(() => {}); }
async function keptKey() {
  try { return await subtle.unwrapKey('pkcs8', kept.data, kept.key, { name: 'AES-GCM', iv: kept.iv }, OAEP_KEY, true, ['decrypt', 'unwrapKey']); }
  catch { await forgetMe(); return null; }
}
export async function resume() {
  if (!canResume()) throw new Error('اكتبي الباسورد');
  const priv = await keptKey();
  if (!priv) throw new Error('اكتبي الباسورد');
  await enter(owner(), priv, `دخول: ${owner().name}`);
}

// ---------- مفاتيح حسابات السحابة ----------
// بيقفل نص بالمفتاح العام لحد (صاحبة المحل بتعمل كده لكل موظفة من غير ما تعرف رقمها)
export async function sealFor(u, text) { return b64(await subtle.encrypt(OAEP, await pubOf(u), enc.encode(text))); }
// بيفتح الباسورد بتاع حساب السحابة للي داخلة دلوقتي بس
export async function mySecret() {
  if (!me?.cloud?.sec || !myPriv) return null;
  return dec.decode(await subtle.decrypt(OAEP, myPriv, unb64(me.cloud.sec)));
}
export async function setCloud(id, cloud) {
  await edit(() => { const u = people().find((x) => x.id === id); if (u) u.cloud = cloud; });
}
export const dropClouds = () => edit(() => { for (const u of people()) { delete u.cloud; delete u.bs; } });

// بعد ما الصفحة تتعمل من الأول: نفس الموظفة بتكتب رقمها تاني عشان تفتح الخزن
export async function unlock(pin) {
  if (!me) throw new Error('مفيش حد داخل');
  await openVault(await checkPin(me, pin));
  useAccount(me).catch(() => {});
}

// ---------- صاحبة المحل: أول مرة ----------
// account: { email } يوزر وباسورد بدل الرقم السري. الشاشة مبتفتحش هنا: اللي نادى بيخلّص تسجيل المحل الأول وبعدين announce()
export async function setupOwner(name, pin, account = null) {
  if (enabled()) throw new Error('الحماية متفعّلة قبل كده');
  const { u, priv } = await newUser({ name, role: 'owner' }, pin);
  const S = { id: await aesKey(), gh: await aesKey() };
  const pair = await subtle.generateKey(RSA, true, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']);
  const iv = rand(12);
  await db.setMeta('vault', {
    idPub: b64(await subtle.exportKey('spki', pair.publicKey)),
    idPriv: { iv: b64(iv), data: b64(await subtle.wrapKey('pkcs8', pair.privateKey, S.id, { name: 'AES-GCM', iv })) },
    gh: null,
  });
  u.keys = { id: await grant(u, S.id), gh: await grant(u, S.gh) };
  const code = recoveryCode();
  u.rec = await lockPriv(priv, normCode(code));
  if (account) await putPassword(u, priv, account.email, pin);
  // لوحدها على الجهاز: مفيش قفل تلقائي لحد ما تضيف موظفين
  staff = { users: [u], autoLock: account ? 0 : 10 };
  await saveStaff();
  me = u; await openVault(priv); remember();
  // اللي كان محفوظ من غير تشفير بيتشفر دلوقتي
  await sealLeftovers();
  const gh = await db.meta('github', null);
  if (gh?.token) await saveGithub(gh);
  await audit(u.id, account ? 'حساب المحل اتعمل' : 'تفعيل الرقم السري والصلاحيات');
  if (!account) fire();
  return code;
}
export const announce = () => fire();

async function newBox(priv, newPin) {
  await edit(async () => { const o = owner(); o.box = await lockPriv(priv, newPin); o.bn = (o.bn || 0) + 1; });
  me = owner(); markUsed(me.id); await openVault(priv);
  await sawIn(me); remember();
}
// نسيت الرقم السري: كود الاسترجاع بيفتح المفتاح الخاص، ونعمل رقم جديد
export async function recover(code, newPin) {
  const o = people().find((x) => x.role === 'owner');
  if (!o?.rec) throw new Error('مفيش كود استرجاع');
  const priv = await checkPin(o, normCode(code), o.rec, 'recovery');
  await newBox(priv, newPin);
  await audit(o.id, 'دخول بكود الاسترجاع وتغيير الرقم السري');
  fire();
  useAccount(o).catch(() => {});
}
// الاسترجاع بحساب المحل: نسخة من مفتاح صاحبة المحل مقفولة بإيميل وباسورد حساب المحل.
// بتتزامن مع باقي البيانات، فأي جهاز داخل على المحل يقدر يرجّع بيها (حتى من غير نت).
const acctSecret = (email, pw) => 'acct|' + toEmail(email) + '|' + pw;
const owner = () => people().find((x) => x.role === 'owner');
export const acctRecovery = () => toUser(owner()?.acctEmail || '');
export async function bindAccount(email, password) {
  needOwner();
  await edit(async () => { me.bn = (me.bn || 0) + 1; me.acct = await lockPriv(myPriv, acctSecret(email, password)); me.acctEmail = toEmail(email); });
  await audit(me.id, 'الاسترجاع اتربط بحساب المحل');
}
export async function recoverWithAccount(email, password, newPin) {
  const o = owner();
  if (!o?.acct) throw new Error('الاسترجاع بحساب المحل مش متفعّل لسه. استخدمي كود الاسترجاع');
  let priv;
  try { priv = await checkPin(o, acctSecret(email, password), o.acct, 'recovery'); }
  catch (e) { throw new Error(e.message.replace('الرقم غلط', 'الإيميل أو الباسورد غلط')); }
  await newBox(priv, newPin);
  await audit(o.id, 'دخول بحساب المحل وتغيير الرقم السري');
  fire();
  useAccount(o).catch(() => {});
}
export async function newRecoveryCode() {
  needOwner();
  const code = recoveryCode();
  await edit(async () => { me.bn = (me.bn || 0) + 1; me.rec = await lockPriv(myPriv, normCode(code)); });
  await audit(me.id, 'كود استرجاع جديد (القديم مبقاش شغال)');
  return code;
}
export async function changeMyPin(oldPin, newPin) {
  const priv = await checkPin(me, oldPin), box = await lockPriv(priv, newPin);
  if (me.role !== 'owner' && connected()) {
    // قايمة الموظفين صاحبة المحل بس اللي بتكتبها، فالسيرفر بيغيّر قفل الموظفة دي لوحدها. من غير كده الرقم القديم كان بيرجع
    if (!navigator.onLine) throw new Error('محتاجة نت عشان الرقم يتغير على كل الأجهزة');
    // شباك تاني على الجهاز ممكن يكون داخل بحساب حد تاني: القفل كان هيتكتب عليه هو
    await syncWait().catch(() => {});
    if (account()?.staffId !== me.id) throw new Error('الجهاز لسه بيدخل بحسابك على السيرفر. جربي تاني بعد ثواني');
    try { await setLock(box, await proofOf(me.id, newPin)); }
    catch (e) {
      if (!noFn(e)) throw e;
      // السيرفر لسه ماخدش تحديث الأقفال
      await call(null, 'set_my_box', { p_box: box });
      await db.patchRemote('meta', 'staff', (r) => { const x = r.value?.users?.find((y) => y.id === me.id); if (x) x.box = box; return r; });
      me.box = box;
    }
  } else { const ph = me.role === 'owner' ? null : await proofOf(me.id, newPin); await edit(() => { me.box = box; me.bn = (me.bn || 0) + 1; if (ph) me.ph = ph; }); }
  await audit(me.id, `غيّرت رقمها السري: ${me.name}`);
}

// ---------- إدارة الموظفين (صاحبة المحل بس) ----------
function needOwner() {
  if (!me || me.role !== 'owner') throw new Error('دي لصاحبة المحل بس');
  if (!myPriv) throw new Error(me.pw ? 'اكتبي الباسورد الأول' : 'اكتبي رقمك السري الأول');
}
export const validPin = (p) => new RegExp(`^\\d{${PIN_LEN}}$`).test(p) && !/^(\d)\1+$/.test(p) && !'0123456789'.includes(p) && !'9876543210'.includes(p);

export async function addStaff(o) { needOwner(); await latest(); const u = await edit(() => addOne(o)); await forgetMe(); await audit(u.id, `حساب جديد: ${u.name}`); return u; }
async function addOne({ name, perms, pin }) {
  needOwner();
  if (!name?.trim()) throw new Error('اكتبي الاسم');
  if (people().some((x) => x.name === name.trim())) throw new Error('في حد بنفس الاسم');
  const { u } = await newUser({ name, role: 'staff', perms }, pin);
  for (const sc of scopesOf(u)) u.keys[sc] = await grant(u, scope[sc]);
  staff.users.push(u);
  if (!staff.autoLock && !staff.lockSet) staff.autoLock = 10; // بقى فيه موظفين: دخول صاحبة المحل لازم بالباسورد (forgetMe)
  return u;
}

export async function updateStaff(id, o) { needOwner(); await latest(); const { u, text } = await edit(() => updateOne(id, o)); if (text) await audit(u.id, text); return u; }
async function updateOne(id, { name, perms, active }) {
  needOwner();
  const u = people().find((x) => x.id === id);
  if (!u || u.role === 'owner') throw new Error('الحساب ده مش موجود');
  const before = scopesOf(u), oldPerms = [...u.perms], wasActive = u.active !== false;
  if (name != null) {
    if (!name.trim()) throw new Error('اكتبي الاسم');
    if (people().some((x) => x.id !== id && x.name === name.trim())) throw new Error('في حد بنفس الاسم');
    u.name = name.trim();
  }
  if (perms) u.perms = [...new Set(perms)].filter((p) => ALL.includes(p));
  if (active != null) u.active = !!active;
  const after = scopesOf(u);
  for (const sc of after) if (!before.includes(sc)) u.keys[sc] = await grant(u, scope[sc]);
  for (const sc of before) if (!after.includes(sc)) { delete u.keys[sc]; await rotate(sc); }
  const added = u.perms.filter((p) => !oldPerms.includes(p)), removed = oldPerms.filter((p) => !u.perms.includes(p));
  const bits = [];
  if (added.length) bits.push(`زودت: ${added.map(permLabel).join('، ')}`);
  if (removed.length) bits.push(`شالت: ${removed.map(permLabel).join('، ')}`);
  if (wasActive !== (u.active !== false)) bits.push(u.active === false ? 'وقفت الحساب' : 'رجّعت الحساب');
  return { u, text: bits.length ? `صلاحيات ${u.name}: ${bits.join(' · ')}` : '' };
}

export async function resetPin(id, pin) { needOwner(); await latest(); const u = await edit(() => resetOne(id, pin)); await audit(u.id, `رقم سري جديد لـ ${u.name}`); }
async function resetOne(id, pin) {
  needOwner();
  const u = people().find((x) => x.id === id);
  if (!u || u.role === 'owner') throw new Error('الحساب ده مش موجود');
  const pair = await subtle.generateKey(RSA, true, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']);
  u.pub = b64(await subtle.exportKey('spki', pair.publicKey));
  u.box = await lockPriv(pair.privateKey, pin); u.bn = (u.bn || 0) + 1; u.ph = await proofOf(u.id, pin); delete u.bs;
  u.keys = {};
  for (const sc of scopesOf(u)) u.keys[sc] = await grant(u, scope[sc]);
  // باسورد السحابة القديم كان مقفول بالمفتاح القديم: بيتعمل حساب سحابة جديد ليها، وينزل مع الرقم الجديد في مرة واحدة
  if (u.cloud) u.cloud = await newAccount(u) || { ...u.cloud, stale: true };
  await clearFails(u.id);
  return u;
}

export async function removeStaff(id) { needOwner(); await latest(); const u = await edit(() => removeOne(id)); await audit(id, `مسح حساب ${u.name}`); }
async function removeOne(id) {
  needOwner();
  const u = people().find((x) => x.id === id);
  if (!u || u.role === 'owner') throw new Error('الحساب ده مش موجود');
  const had = scopesOf(u);
  staff.users = staff.users.filter((x) => x.id !== id);
  for (const sc of had) await rotate(sc);
  return u;
}

// شيل الرقم السري: لما صاحبة المحل لوحدها (مفيش موظفين) والجهاز مش مربوط بالسحابة.
// صور البطايق ومفتاح GitHub بيرجعوا يتحفظوا على الجهاز من غير تشفير، والبرنامج بيفتح على طول.
export async function disableProtection(pin, isConnected) {
  needOwner();
  if (people().length > 1) throw new Error('امسحي حسابات الموظفين الأول');
  if (isConnected) throw new Error('البرنامج مربوط بالسحابة، والسحابة محتاجة الرقم السري');
  await checkPin(me, pin);
  const gh = await getGithub();
  for (const c of await db.all('idcards')) {
    if (c.blob || !c.ek) continue;
    const blob = await openImage(c);
    const { ek, iv, data, type, ...rest } = c;
    await db.put('idcards', { ...rest, blob });
  }
  const name = me.name;
  await audit(me.id, 'شالت الرقم السري: البرنامج بيفتح من غير رقم');
  staff = null; me = null; myPriv = null; idPriv = null; idPub = null;
  for (const k of Object.keys(scope)) delete scope[k];
  sessionStorage.removeItem(SK);
  await db.setMeta('staff', null);
  await db.setMeta('vault', null);
  await db.setMeta('pinFails', {});
  const { locked, hasToken, ...plain } = gh;
  await db.setMeta('github', plain);
  solo = { name, at: Date.now() }; soloIn = true; sessionStorage.setItem(SOLO_IN, '1');
  await db.setMeta('solo', solo);
  fire();
}

export async function setAutoLock(min) {
  needOwner();
  await edit(() => { staff.lockSet = true; staff.autoLock = Math.max(0, Math.min(240, Number(min) || 0)); });
}

// تغيير مفاتيح خزنة: مفتاح جديد، والبيانات بتتقفل بيه، ونسخة لكل حد لسه معاه الصلاحية
async function rotate(sc) {
  const S = await aesKey();
  const v = await db.meta('vault');
  if (sc === 'id') {
    const pair = await subtle.generateKey(RSA, true, ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']);
    for (const card of await db.all('idcards')) {
      if (!card.ek) continue;
      const k = await cardKey(card, true).catch(() => null);
      if (!k) continue; // صورة مقفولة بمفتاح مش معانا: بتفضل زي ما هي، ومبتوقفش مسح الموظفة
      card.ek = b64(await subtle.wrapKey('raw', k, pair.publicKey, OAEP));
      await db.put('idcards', card);
    }
    // المفاتيح القديمة بتتشال جوه الخزنة الجديدة: جهاز كان من غير نت ممكن يكون لسه بيقفل بيها
    const olds = [idPriv, ...idOld].filter(Boolean).slice(0, 24);
    v.oldIds = await Promise.all(olds.map(async (key) => ({ id: uid(), priv: await lockBox(S, key) })));
    v.idPub = b64(await subtle.exportKey('spki', pair.publicKey));
    v.idPriv = await lockBox(S, pair.privateKey);
    idPriv = pair.privateKey; idPub = null; idOld = olds;
  } else if (sc === 'gh') {
    const token = v.gh && scope.gh ? dec.decode(await unseal(scope.gh, v.gh)) : '';
    v.gh = token ? await seal(S, enc.encode(token)) : null;
  }
  const all = {};
  for (const u of people()) {
    if (scopesOf(u).includes(sc)) { all[u.id] = await grant(u, S); u.keys = { ...u.keys, [sc]: all[u.id] }; }
    else if (u.keys) delete u.keys[sc];
  }
  v.keys = { ...v.keys, [sc]: all };
  await db.setMeta('vault', v);
  scope[sc] = S;
}

// جهازين غيّروا المفاتيح في نفس الوقت: نسخة السيرفر هي اللي بتكسب كاملة، ومفاتيح الجهاز ده بتتشال جواها عشان الصور اللي اتقفلت بيها تفتح.
// null = الخزنة مقفولة هنا، تستنى
const sameJ = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export async function rebaseVault(server, mine, base) {
  if (me?.role !== 'owner' || !myPriv) return null;
  const v = structuredClone(server), take = (sc, ks) => { for (const k of ks) if (mine[k] === undefined) delete v[k]; else v[k] = mine[k]; v.keys = { ...v.keys }; if (mine.keys?.[sc]) v.keys[sc] = mine.keys[sc]; };
  const open = async (sc) => { try { return await subtle.unwrapKey('raw', unb64(server.keys[sc][me.id]), myPriv, OAEP, AES, true, AES_USE); } catch { return null; } };
  if (mine.idPub !== server.idPub) {
    if (server.idPub === base.idPub) take('id', ['idPub', 'idPriv', 'oldIds']);
    else if (mine.idPub !== base.idPub) {
      const S = await open('id'); if (!S || !idPriv) return null;
      const raw = async (k) => b64(await subtle.exportKey('pkcs8', k)), have = new Set([await raw(await openBox(S, server.idPriv))]);
      for (const o of server.oldIds || []) try { have.add(await raw(await openBox(S, o.priv))); } catch { /* */ }
      const add = []; for (const k of [idPriv, ...idOld]) { const r = await raw(k); if (!have.has(r)) { have.add(r); add.push({ id: uid(), priv: await lockBox(S, k) }); } }
      v.oldIds = [...add, ...(server.oldIds || [])];
    }
  }
  if (!sameJ(mine.gh, server.gh) && !sameJ(mine.gh, base.gh)) {
    if (sameJ(server.gh, base.gh) && sameJ(server.keys?.gh, base.keys?.gh)) take('gh', ['gh']);
    else if (!(await open('gh'))) take('gh', ['gh']); // المفتاح على السيرفر مابيفتحش هنا: اللي معانا شغال
  }
  return v;
}
// بعد الدمج: اللي معاهم نسخة من المفاتيح لازم يبقوا هم نفسهم اللي معاهم الصلاحية، وإلا المفاتيح بتتغير تاني
export const fixVault = () => edit(async () => {
  const v = await db.meta('vault'); if (!v) return;
  for (const sc of Object.keys(SCOPES)) {
    if (!scope[sc] || !v.keys?.[sc]) continue;
    const has = Object.keys(v.keys[sc]).sort().join(), want = people().filter((u) => scopesOf(u).includes(sc)).map((u) => u.id).sort().join();
    if (has !== want) await rotate(sc);
  }
});

// ---------- صور البطاقة ----------
async function idPubKey() {
  if (!idPub) { const v = await db.meta('vault'); idPub = await subtle.importKey('spki', unb64(v.idPub), OAEP_KEY, false, ['wrapKey']); }
  return idPub;
}
// قبل التفعيل الصورة بتتحفظ زي ما هي، وبعده بتتشفر
export async function sealImage(blob) {
  if (!enabled()) return { blob };
  const k = await subtle.generateKey(AES, true, ['encrypt', 'decrypt']);
  const iv = rand(12);
  const data = await subtle.encrypt({ name: 'AES-GCM', iv }, k, await blob.arrayBuffer());
  return { ek: b64(await subtle.wrapKey('raw', k, await idPubKey(), OAEP)), iv: b64(iv), data, type: blob.type || 'image/jpeg' };
}
async function cardKey(card, raw = false) {
  let err;
  for (const p of [idPriv, ...idOld]) { if (!p) continue; try { return await subtle.unwrapKey('raw', unb64(card.ek), p, OAEP, AES, raw, raw ? ['encrypt', 'decrypt'] : ['decrypt']); } catch (e) { err = e; } }
  throw err || new Error('locked');
}
export async function openImage(card) {
  if (card.blob) return card.blob;
  if (!idPriv) throw new Error('locked');
  const k = await cardKey(card);
  return new Blob([await subtle.decrypt({ name: 'AES-GCM', iv: unb64(card.iv) }, k, card.data)], { type: card.type || 'image/jpeg' });
}
// أي صورة اتحفظت من غير تشفير (قبل التفعيل) بتتشفر
async function sealLeftovers() {
  if (!enabled()) return;
  for (const c of await db.all('idcards')) {
    if (!c.blob) continue;
    const { blob, ...rest } = c;
    await db.put('idcards', { ...rest, ...(await sealImage(blob)) });
  }
}

// ---------- مفتاح GitHub ----------
const GH0 = { owner: 'Dresscode00-sev', repo: 'dresscode', branch: 'main', token: '' };
export async function getGithub() {
  // المستودع الافتراضي لمحل كان مربوط من زمان بس. محل جديد بيكتب مستودعه: موقع محل تاني ماينفعش يبقى هو الافتراضي
  const had = (await db.meta('vault', null))?.gh || await db.meta('publishedAt', null);
  const gh = { ...GH0, ...(had ? {} : { owner: '', repo: '' }), ...(await db.meta('github', {})) };
  if (!enabled()) return gh;
  const v = await db.meta('vault');
  gh.token = '';
  gh.hasToken = !!v?.gh;
  gh.locked = !!v?.gh && !scope.gh;
  if (v?.gh && scope.gh) gh.token = dec.decode(await unseal(scope.gh, v.gh));
  return gh;
}
export async function saveGithub(gh) {
  const { token = '', locked, hasToken, ...rest } = gh;
  if (!enabled()) { await db.setMeta('github', { ...rest, token }); return; }
  if (!scope.gh) throw new Error('اكتبي رقمك السري الأول عشان تفتحي مفتاح GitHub');
  const v = await db.meta('vault');
  v.gh = token ? await seal(scope.gh, enc.encode(token)) : null;
  await db.setMeta('vault', v);
  await db.setMeta('github', { ...rest, token: '' });
}
