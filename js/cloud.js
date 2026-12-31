// السحابة (Supabase): كل جهاز شغال على نسخته، والتعديلات بتتنقل بين الأجهزة.
//
// - أي تعديل على الجهاز بيتسجل في outbox (db.js) وبيترفع أول ما النت يكون موجود.
// - التعديل بيترفع باسم اللي عملته بس (حسابها على السيرفر)، والسيرفر بيرفضه لو ملهاش صلاحية،
//   وساعتها الجهاز بيرجع للنسخة اللي على السيرفر.
// - الأجهزة التانية بتعرف على طول (Realtime) وبتجيب اللي اتغير بس (seq).
// - صور الفساتين في مخزن عام (هي أصلاً على الموقع). صور البطايق بتترفع متشفرة في مخزن خاص.
// - تمن الشرا بيترفع لوحده (dcost)، والسيرفر مبيدّيهوش غير للي معاها صلاحيته.
// - الأصل الكامل للصورة بيفضل على الجهاز اللي اتصورت منه (عشان مساحة السحابة)، والأجهزة التانية بتاخد أكبر نسخة.
import { db, STORES, NEW_STORES, LOCAL_META, onChange } from './db.js';
import { flat, mergeRec, mergeDeep, sameVal } from './merge.js';
import { adminStore, hasAdmin, toEmail, toUser } from './remember.js';
import * as A from './auth.js';
import { DEV } from './dev.js';

const STAFF_DOMAIN = 'staff.dresscode.app';
import { PROJECT } from './project.js';
export { PROJECT };
const LIB = new URL('./vendor/supabase.js', import.meta.url).href;

let cfg = null;      // meta 'cloud' (على الجهاز ده بس): { url, key, shopId, shopName, email, cursors, costs }
let sb = null;
let acct = null;     // الحساب الداخل على السيرفر دلوقتي: { uid, shopId, staffId, role, perms, kind }
let chan = null;
// نوع الجهاز ده ورقمه: عشان الأجهزة تعرف مين فاتح معاها (من غير أي أسامي)
export const KIND = !window.dcShell && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900 ? 'phone' : 'pc';
function readSeen() { try { return JSON.parse(localStorage.getItem('dc.seen')) || {}; } catch { return {}; } }
// pulled: آخر مرة البيانات نزلت كاملة. غير phase: سطر واحد مش راضي يترفع مايوقفش الرسايل ولا الموقع
const st = { phase: 'off', pending: 0, waiting: 0, last: null, pulled: 0, error: '', note: '', peers: {}, seen: readSeen() };
const subs = new Set();
const set = (p) => { Object.assign(st, p); subs.forEach((f) => f(st)); };
export const onCloud = (fn) => { subs.add(fn); fn(st); return () => subs.delete(fn); };
export const cloudState = () => st;
export const connected = () => !!cfg?.shopId;
export const cloudInfo = () => (cfg ? { url: cfg.url, shopId: cfg.shopId, shopName: cfg.shopName, email: toUser(cfg.email), admin: !!cfg.admin } : null);
export const account = () => acct;

// ---------- أدوات ----------
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const hex = (u) => [...u].map((x) => x.toString(16).padStart(2, '0')).join('');
const secret = () => btoa(String.fromCharCode(...rand(30))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));

export function msg(e) {
  const m = String(e?.message || e || '');
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(m)) return 'مفيش نت، أو السيرفر مش بيرد';
  if (/Invalid login credentials/i.test(m)) return 'اليوزر أو الباسورد غلط';
  if (/Email not confirmed/i.test(m)) return 'الإيميل لسه متأكدش. افتحي الرسالة اللي وصلتك على الإيميل ودوسي على اللينك';
  if (/already registered|already been registered/i.test(m)) return 'اليوزر ده متاخد. جربي اسم تاني';
  if (/Password should be|weak.?password/i.test(m)) return 'الباسورد ضعيف. خليه 10 حروف وأرقام على الأقل';
  if (/rate limit|too many/i.test(m)) return 'محاولات كتير ورا بعض. استني شوية وجربي تاني';
  if (/already in a shop/i.test(m)) return 'اليوزر ده عامل محل قبل كده. ارجعي وادخلي بيه';
  if (/shop exists/i.test(m)) return 'في محل متسجل قبل كده على المشروع ده. استخدمي "ربط جهاز" بإيميل صاحبة المحل';
  if (/relation .* does not exist|42P01|Could not find the (table|function)/i.test(m)) return 'جداول البرنامج مش موجودة في المشروع. لازم ملف الإعداد (schema.sql) يتشغّل الأول';
  if (/Invalid API key|No API key|JWT/i.test(m)) return 'المفتاح (anon key) غلط';
  return m || 'حصلت مشكلة';
}
// النت هو السبب (مش السطر نفسه): الدورة كلها بتقف وتكمل بعدين. "Load failed" هي نفس الرسالة على الآيفون
const netErr = (e) => !navigator.onLine || /Failed to fetch|NetworkError|Load failed|fetch failed|JWT|timeout/i.test(e?.message || '') || [502, 503, 504].includes(Number(e?.status || e?.statusCode));
// ملحوظة لازم اللي فاتحة البرنامج تشوفها (main.js بيطلعها)
const tell = (note) => set({ note, noteAt: Date.now() });
export const pulledLately = () => !!st.pulled && Date.now() - st.pulled < 10 * 60e3;
// الدورة تقف وتكمل بعدين من غير ما أي سطر يتمسح
const stop = (m) => Object.assign(new Error(m), { stop: true });
// النشر اللي لوحده بيقف على جهاز اتفصل عن السحابة أو رجعت عليه نسخة قديمة، لحد نشرة بالإيد (autopub.js)
export const PUB_HOLD = 'dc.pubhold';
const denied = (e) => e && (e.code === '42501' || /row-level security|permission denied|not allowed/i.test(e.message || ''));

function lib() {
  if (self.supabase?.createClient) return Promise.resolve(self.supabase);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = LIB; s.onload = () => res(self.supabase); s.onerror = () => rej(new Error('مقدرتش أحمّل مكتبة السحابة'));
    document.head.append(s);
  });
}
async function client() {
  if (sb) return sb;
  const L = await lib();
  sb = L.createClient(cfg.url, cfg.key, { auth: { storageKey: 'dc.sb', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  return sb;
}
// الخروج من حساب السيرفر على الجهاز ده. من غير نت المكتبة بتفضل تحاول نص دقيقة وبتسيب الجلسة مكانها، فبنمسحها إحنا
let outN = 0;
async function leaveServer() {
  const n = ++outN;
  if (navigator.onLine) await Promise.race([sb.auth.signOut({ scope: 'local' }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  if (n === outN && !A.user()) localStorage.removeItem('dc.sb');
}
async function save() { await db.putRemote('meta', { key: 'cloud', value: cfg }); }

// المحل مستني موافقة الأدمن (pending) أو موقوف (suspended): السيرفر مقفول عليه، والبيانات بتفضل على الجهاز
let blocked = null;
export const shopBlocked = () => blocked;
async function shopStatus() {
  try { const { data, error } = await sb.rpc('my_shop_status'); return error ? null : data; } catch { return null; }
}
async function whoami() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return null;
  const { data, error } = await sb.from('members').select('*').eq('user_id', session.user.id).maybeSingle();
  if (error) throw error;
  if (!data) { const s = await shopStatus(); blocked = s === 'pending' || s === 'suspended' ? s : null; return null; }
  blocked = null;
  if (!data.active) return null;
  offMark(data.user_id, false);
  // حساب محل تاني (نسخة احتياطي قديمة، أو الجهاز اتنقل من محل لمحل): مفيش رفع ولا تنزيل ولا مسح
  if (cfg.shopId && data.shop_id !== cfg.shopId) throw new Error('الحساب ده مربوط بمحل تاني، فالمزامنة واقفة والبيانات على الجهاز زي ما هي');
  return { uid: data.user_id, shopId: data.shop_id, staffId: data.staff_id, role: data.role, perms: data.perms || [], kind: data.kind };
}
// حسابات السيرفر رفضها على الجهاز ده: القايمة اللي هنا ممكن تكون قديمة ولسه فاكراها شغالة (auth.js بيسأل قبل الدخول)
const OFF = 'dc.off';
const offs = () => { try { return JSON.parse(localStorage.getItem(OFF)) || []; } catch { return []; } };
function offMark(uid, on) { const l = offs(); if (l.includes(uid) === on) return; localStorage.setItem(OFF, JSON.stringify(on ? [...l, uid].slice(-50) : l.filter((x) => x !== uid))); }
export const isOff = (u) => !!u?.cloud?.uid && offs().includes(u.cloud.uid);
// الحساب رجع شغال؟ بيسأل السيرفر بحسابها من غير ما يغيّر اللي داخلة دلوقتي
export async function accountOk(email, password, uid) {
  if (!connected() || !navigator.onLine) return false;
  try {
    const tmp = (await lib()).createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'dc.sb.ok' } });
    const { error } = await tmp.auth.signInWithPassword({ email, password }); if (error) return false;
    const { data } = await tmp.from('members').select('active').eq('user_id', uid).maybeSingle();
    await tmp.auth.signOut({ scope: 'local' }).catch(() => {});
    if (!data?.active) return false;
    offMark(uid, false); return true;
  } catch { return false; }
}
// إثبات الرقم السري للسيرفر قبل الدخول (auth.js). null = السيرفر مايعرفش القفل ده
export async function openLock(id, proof) {
  await client();
  const ask = sb.rpc('open_lock', { p_shop: cfg.shopId, p_staff: id, p_proof: proof }), { data, error } = await Promise.race([ask, new Promise((r) => setTimeout(r, 12000, { error: { message: 'timeout' } }))]);
  if (error) { if (noFn(error)) return null; throw new Error(/timeout/.test(error.message) ? 'السيرفر مش بيرد. جربي تاني' : msg(error)); }
  return data?.error === 'none' ? null : data;
}
// السيرفر لسه ماخدش التحديث (الدالة مش موجودة)
export const noFn = (e) => e?.code === 'PGRST202' || e?.code === '42883' || /Could not find the function|does not exist/i.test(e?.message || '');
// اللي الحساب ده بيشوفه (نفس قواعد السيرفر). '*' = كل حاجة
const seesOf = (a) => (a.role === 'owner' ? ['*'] : [A.PEOPLE.some((p) => a.perms.includes(p)) && 'ppl', a.perms.includes('money.view') && 'money', a.perms.includes('customer.campaign') && 'camp', a.perms.includes('money.count') && 'count', a.perms.includes('settings') && 'set', (a.perms.includes('id.add') || a.perms.includes('id.view')) && 'ids'].filter(Boolean));
const covers = (x, y) => !!x && (x.includes('*') || y.every((k) => x.includes(k)));
const readsCost = (a) => a && (a.role === 'owner' || a.perms.includes('dress.cost'));

// ---------- الصور ----------
const publicUrl = (p) => `${cfg.url}/storage/v1/object/public/photos/${p}`;
const pathOf = (url) => (typeof url === 'string' && url.includes('/object/public/photos/') ? url.split('/object/public/photos/')[1] : null);
async function upload(bucket, path, body, type) {
  const { error } = await sb.storage.from(bucket).upload(path, body, { contentType: type, upsert: false, cacheControl: '31536000' });
  if (error && !/exists|Duplicate/i.test(error.message) && String(error.statusCode) !== '409') throw error;
}
async function packPhoto(p, base) {
  const versions = {};
  for (const [w, v] of Object.entries(p.versions || {})) {
    let path = p._up?.[w] || pathOf(v);
    if (!path && v instanceof Blob) { path = `${base}/${w}.webp`; await upload('photos', path, v, v.type || 'image/webp'); }
    if (path) versions[w] = { $f: path };
  }
  const { original, _up, ...rest } = p;
  return { ...rest, versions, original: null };
}
function unpackPhoto(d, old) {
  const versions = {}, up = {};
  for (const [w, v] of Object.entries(d.versions || {})) {
    up[w] = v.$f;
    versions[w] = old?.versions?.[w] instanceof Blob && old?._up?.[w] === v.$f ? old.versions[w] : publicUrl(v.$f);
  }
  return { ...d, versions, _up: up, original: old?.original instanceof Blob ? old.original : null };
}
async function removeFolder(bucket, folder) {
  try {
    const { data } = await sb.storage.from(bucket).list(folder);
    if (data?.length) await sb.storage.from(bucket).remove(data.map((f) => `${folder}/${f.name}`));
  } catch { /* مش مهم: ملف زيادة على السيرفر */ }
}

// ---------- تحويل سجل الجهاز لسطر على السيرفر والعكس ----------
async function toRows(store, id, rec, cost = true) {
  const S = cfg.shopId;
  const row = (st2, k, data) => ({ shop_id: S, store: st2, id: k, data, deleted: data == null });
  if (store === 'meta') {
    if ((id === 'staff' || id === 'vault') && acct.role !== 'owner') return [];
    if (!rec) return [row('meta', id, null)];
    let value = rec.value;
    if (id === 'visitPhoto' && value) value = await packPhoto(value, `${S}/visit/${value.id}`);
    if (id === 'github' && value) { const { token, ...r } = value; value = r; }
    return [row('meta', id, { value })];
  }
  if (!rec) {
    if (store === 'photos') await removeFolder('photos', `${S}/${id}`);
    if (store === 'idcards') { try { await sb.storage.from('private').remove([`${S}/idcards/${id}`]); } catch { /* */ } }
    const rows = [row(store, id, null)];
    if (store === 'dresses' && readsCost(acct)) rows.push(row('dcost', id, null));
    return rows;
  }
  if (store === 'dresses') {
    const rows = [row('dresses', id, noCost(rec))];
    // تمن الشرا بيترفع بس لو اتغير على الجهاز ده (ممكن يكون لسه مانزلش هنا، ومينفعش نمسحه)
    if (cost && readsCost(acct)) rows.push(row('dcost', id, { cost: rec.cost ?? null }));
    return rows;
  }
  if (store === 'photos') {
    const packed = await packPhoto(rec, `${S}/${id}`);
    const up = Object.fromEntries(Object.entries(packed.versions).map(([w, v]) => [w, v.$f]));
    if (JSON.stringify(up) !== JSON.stringify(rec._up || {})) await db.patchRemote('photos', id, (p) => ({ ...p, _up: up }));
    return [row('photos', id, packed)];
  }
  if (store === 'idcards') {
    if (rec.blob) return null; // لسه متشفرتش: تستنى
    const path = `${S}/idcards/${id}`;
    if (!rec._up) { await upload('private', path, new Blob([rec.data]), 'application/octet-stream'); await db.patchRemote('idcards', id, (c) => ({ ...c, _up: path })); }
    const { data, _up, ...rest } = rec;
    return [row('idcards', id, { ...rest, data: { $f: path } })];
  }
  return [row(store, id, rec)];
}

async function fromRow(store, id, d) {
  if (store === 'meta') {
    let value = d?.value ?? null;
    if (id === 'staff') value = A.keepLocks(value, (await db.get('meta', 'staff'))?.value);
    if (id === 'visitPhoto' && value) value = unpackPhoto(value, (await db.get('meta', 'visitPhoto'))?.value);
    return { key: id, value };
  }
  if (store === 'photos') return unpackPhoto(d, await db.get('photos', id));
  if (store === 'dresses') {
    const old = await db.get('dresses', id);
    const cost = id in (cfg.costs || {}) ? cfg.costs[id] : old?.cost ?? null;
    if (cfg.costs) delete cfg.costs[id];
    return { ...d, cost };
  }
  if (store === 'bookings' && d?.lite) {
    // نسخة مختصرة (اللي داخلة مابتشوفش العميلات): مابتمسحش الاسم والسعر من على جهاز المحل المشترك
    const old = await db.get('bookings', id);
    if (old && !old.lite) { const { lite, ...r } = d; return { ...old, ...r }; }
    return d;
  }
  if (store === 'idcards') {
    const old = await db.get('idcards', id);
    if (old?.data && old.ek === d.ek) return { ...d, data: old.data, _up: d.data.$f };
    const { data, error } = await sb.storage.from('private').download(d.data.$f);
    if (error) throw error;
    return { ...d, data: await data.arrayBuffer(), _up: d.data.$f };
  }
  return d;
}

// ---------- الرفع ----------
const noCost = ({ cost, ...r }) => r;
const LABEL = { dresses: (r) => `فستان ${r?.code || ''}`, bookings: (r) => `حجز ${r?.no || ''}`, customers: (r) => `العميلة ${r?.name || ''}`, payments: () => 'حركة فلوس', photos: () => 'صورة', idcards: () => 'صورة بطاقة', tasks: () => 'مهمة', accessories: () => 'إكسسوار', requests: () => 'طلب', waits: () => 'قايمة الانتظار', msgs: () => 'رسالة', meta: () => 'الإعدادات' };
const label = (store, r) => (LABEL[store]?.(r) || 'تعديل').trim();
const serverRow = async (store, id) => {
  const { data, error } = await sb.from('records').select('store,id,data,deleted,seq').eq('shop_id', cfg.shopId).eq('store', store).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
};
// السيرفر رفض: الجهاز بيرجع لنسخة السيرفر. (لو السيرفر مردش، بنرمي الغلط ومبنمسحش حاجة)
async function revert(it, rec, uid) {
  const data = await serverRow(it.store, it.id);
  // "مفيش سطر" ممكن معناها إن الحساب اتغير أو وقف في النص، مش إن السجل مش موجود: لازم نتأكد قبل ما نمسح حاجة
  if (!(await sameUser(uid)) || !(await whoami())) throw stop('الحساب اتغير والتعديلات بتترفع. هتكمل لوحدها');
  if (!data && acct.role !== 'owner') forgetOthers(); // يمكن السطر موجود بس مش من اللي بتشوفه: الحساب اللي بعدها بيجيب كل حاجة من الأول
  if (!data && !rec) { await db.settle(it); return; } // اتضاف واتمسح قبل ما يترفع أصلاً
  const back = data && !data.deleted ? await fromRow(it.store, it.id, data.data) : it.store === 'meta' ? undefined : null;
  await db.settle(it, back);
  if (it.store === 'meta' && (it.id === 'staff' || it.id === 'vault')) db.changed('meta-remote');
  db.changed(it.store);
  // الرسايل التلقائية بتتسجل لوحدها، فرفضها مش تعديل عملته اللي فاتحة
  if (it.store !== 'msgs') tell(`${label(it.store, rec || it.base)}: التعديل محتاج صلاحية، ورجع زي ما كان`);
}
const sameUser = async (uid) => { const { data } = await sb.auth.getSession(); return acct?.uid === uid && data.session?.user.id === uid; };
// الكتابة: سطر موجود بيتكتب بس لو محدش غيّره من ساعة ما قريناه (seq). false = اتغير، اقرا وادمج تاني
async function write(rows, main, seq) {
  for (const r of rows) {
    const mine = r.store === main, T = sb.from('records');
    if (mine && seq === null) {
      const { error } = await T.insert(r);
      if (error?.code === '23505') return false;
      if (error) throw error;
    } else if (mine && seq !== undefined) {
      const { data, error } = await T.update({ data: r.data, deleted: r.deleted }).eq('shop_id', r.shop_id).eq('store', r.store).eq('id', r.id).eq('seq', seq).select('id');
      if (error) throw error;
      if (!data?.length) { const now = await serverRow(r.store, r.id); if (now && sameVal(now.data, r.data) && now.deleted === r.deleted) continue; if (now?.seq === seq) throw Object.assign(new Error('not allowed'), { code: '42501' }); return false; }
    } else { const { error } = await T.upsert(r, { onConflict: 'shop_id,store,id' }); if (error) throw error; }
  }
  return true;
}
// مسح فستان عليه حجز شغال، أو عميلة ليها حجز، والحجز اتعمل على جهاز تاني: المسح بيترفض، وكل حاجة بترجع
const CHILD = { dresses: ['photos', 'dressId'], customers: ['idcards', 'customerId'] };
async function refused(it, box, skip) {
  const [child, key] = CHILD[it.store];
  // السيرفر هو اللي بيقول: اللي بتمسح ممكن ماتكونش بتشوف الحجوزات
  const q = await sb.rpc('is_booked', { p_store: it.store, p_id: it.id });
  if (q.error && !noFn(q.error)) throw q.error;
  if (q.error) {
    const { data, error } = await sb.from('records').select('data').eq('shop_id', cfg.shopId).eq('store', 'bookings').eq('deleted', false).eq('data->>' + key, it.id).limit(300);
    if (error) throw error;
    if (!data.some((r) => it.store === 'customers' || ['reserved', 'out'].includes(r.data?.status))) return false;
  } else if (!q.data) return false;
  const old = await serverRow(it.store, it.id);
  if (!old || old.deleted) return false;
  await db.settle(it, await fromRow(it.store, it.id, old.data)); db.changed(it.store);
  for (const c of box) {
    if (c.store !== child || await db.get(child, c.id)) continue;
    const r = await serverRow(child, c.id); if (!r || r.deleted || r.data?.[key] !== it.id) continue;
    skip.add(c.k); await db.settle(c, await fromRow(child, c.id, r.data)); db.changed(child);
  }
  tell(`${label(it.store, old.data)}: ${it.store === 'dresses' ? 'اتعمل عليه حجز من جهاز تاني، فالمسح اتلغى والفستان رجع' : 'اتعمل لها حجز من جهاز تاني، فالمسح اتلغى وبياناتها رجعت'}`);
  return true;
}
// التسليم أو الرجوع أو الإلغاء اتسجل من جهازين: اللي وصل السيرفر الأول هو اللي بيتحسب، وفلوس المرة التانية ماتتكررش
const STEP = { out: 'out', sold: 'out', returned: 'ret', cancelled: 'cancel' }, STEP_AT = { out: 'outAt', ret: 'returnedAt', cancel: 'cancelledAt' };
async function twice(it, rec, box, skip) {
  if (it.store !== 'bookings' || !it.base || !rec || it.base.status === rec.status || !STEP[rec.status]) return false;
  const r = await serverRow('bookings', it.id);
  if (!r || r.deleted || r.data?.status !== rec.status || r.data[STEP_AT[STEP[rec.status]]] === rec[STEP_AT[STEP[rec.status]]]) return false;
  const FIELDS = ['status', 'outAt', 'returnedAt', 'inspection', 'cancelledAt', 'cancelReason', 'acc'];
  const keep = { ...rec }; for (const k of FIELDS) if (r.data[k] === undefined) delete keep[k]; else keep[k] = r.data[k];
  const pre = `${it.id}-${STEP[rec.status]}-`;
  for (const c of box) if (c.store === 'payments' && String(c.id).startsWith(pre)) {
    const p = await serverRow('payments', c.id); // نفس الدفعة من الجهاز التاني وصلت خلاص؟ هي اللي تفضل
    skip.add(c.k); await db.settle(c, p && !p.deleted ? await fromRow('payments', c.id, p.data) : null); db.changed('payments');
  }
  tell(`حجز ${rec.no}: ${{ out: 'التسليم', ret: 'الرجوع', cancel: 'الإلغاء' }[STEP[rec.status]]} كان متسجل من جهاز تاني خلاص، فاتحسب مرة واحدة. راجعي الفلوس فيه`);
  return keep;
}
// بيدمج تعديل الجهاز مع اللي على السيرفر. rows فاضية = مفيش حاجة تترفع. rec = اللي المفروض يبقى على الجهاز بعدها
async function merged(it, rec) {
  const base = it.base, remote = await serverRow(it.store, it.id);
  const cost = it.store !== 'dresses' || !base || !sameVal(base.cost ?? null, rec.cost ?? null);
  const seq = remote ? remote.seq : null;
  if (!remote) return { rows: await toRows(it.store, it.id, rec, cost), rec, seq };
  if (it.store === 'meta') {
    if (it.id === 'staff' && remote.data?.value) remote.data = { ...remote.data, value: A.keepLocks(remote.data.value, rec.value) };
    if (remote.deleted) return { rows: await toRows('meta', it.id, rec), rec, seq };
    // الخزنة مابتتدمجش خانة خانة: مفتاح من هنا على قفل من هناك = صور بطايق مابتفتحش
    if (it.id === 'vault' && base?.value && rec.value && remote.data?.value && !sameVal(remote.data.value, base.value)) {
      const v = await A.rebaseVault(remote.data.value, rec.value, base.value);
      if (!v) throw Object.assign(new Error('vault'), { skip: true }); // مستنية صاحبة المحل تدخل
      cfg.vaultFix = true; await save();
      const o = { key: 'vault', value: v };
      return { rows: await toRows('meta', 'vault', o), rec: o, seq };
    }
    // نشرنا وفي نفس الوقت جهاز تاني عدّل: علامته بتفضل
    if (it.id === 'siteDirty' && !rec.value && remote.data?.value && !sameVal(remote.data.value, base?.value)) return { rows: [], rec: { key: 'siteDirty', value: remote.data.value }, seq };
    const strip = (v) => { if (it.id !== 'github' || !v) return v; const { token, ...r } = v; return r; };
    const value = mergeDeep(strip(base?.value), strip(rec.value), remote.data?.value);
    const out = { key: it.id, value: it.id === 'github' && value ? { ...value, token: rec.value?.token || '' } : value };
    return { rows: sameVal(value, remote.data?.value) ? [] : await toRows('meta', it.id, out), rec: out, seq };
  }
  if (remote.deleted) {
    // اتمسح من جهاز تاني واحنا بنعدّله: المسح بيكسب، إلا فستان اتحجز أو خرج في نفس الوقت
    const booked = it.store === 'dresses' && base?.status !== rec.status && ['booked', 'out'].includes(rec.status);
    if (base && !booked) return { rows: [], rec: null };
    return { rows: await toRows(it.store, it.id, rec, cost), rec, seq };
  }
  const plain = it.store === 'dresses' ? noCost : (x) => x;
  const data = base ? mergeRec(plain(base), plain(rec), remote.data) : plain(rec);
  const out = it.store === 'dresses' ? { ...data, cost: rec.cost ?? null } : data;
  const rows = (await toRows(it.store, it.id, out, cost)).filter((r) => r.store !== it.store || !sameVal(r.data, remote.data));
  return { rows, rec: out, seq };
}
// سطر وقع لسبب مش النت (مساحة السحابة خلصت مثلاً): بيستنى شوية ويتجرب تاني، والباقي بيكمل
const held = new Map();
async function push(only) {
  const box = (await db.all('outbox')).filter((it) => !only || (it.store === 'meta' && it.id === only)).sort((a, b) => a.at - b.at);
  const here = new Set(A.people().filter((u) => u.active !== false).map((u) => u.id));
  let bad = null;
  const uid = acct.uid, skip = new Set();
  for (const it of box) {
    if (skip.has(it.k)) continue;
    // تعديل حد تاني: بيترفع لما هي تدخل. لو حسابها اتمسح أو وقف، صاحبة المحل بترفعه عشان مايضيعش
    if (it.sid && it.sid !== acct.staffId && !(acct.role === 'owner' && here.size && !here.has(it.sid))) continue;
    const h = held.get(it.k);
    if (h && h.v === it.v && Date.now() < h.until) { bad = bad || h.e; continue; }
    let rec = it.fz ? it.val : await db.get(it.store, it.id);
    try {
      let rows, after, seq;
      if (!(await sameUser(uid))) throw stop('الحساب اتغير والتعديلات بتترفع. هتكمل لوحدها');
      if (!rec && CHILD[it.store] && await refused(it, box, skip)) continue;
      const first = await twice(it, rec, box, skip); if (first) rec = first;
      const mayWrite = !(it.store === 'meta' && (it.id === 'staff' || it.id === 'vault') && acct.role !== 'owner');
      for (let i = 0; ; i++) {
        if ('base' in it && rec && mayWrite) ({ rows, rec: after, seq } = await merged(it, rec));
        else rows = await toRows(it.store, it.id, rec);
        // رفع صورة بياخد وقت: لو حد تاني دخل في النص مانرفعش بحسابه
        if (!rows?.length || !(await sameUser(uid))) break;
        if (await write(rows, it.store, seq)) break;
        if (i > 5) throw new Error('السجل بيتغير من جهاز تاني، وهيتجرب تاني');
      }
      if (rows === null) continue;
      if (rows.length && !(await sameUser(uid))) throw stop('الحساب اتغير والتعديلات بتترفع. هتكمل لوحدها');
      const diff = first || (after !== undefined && !it.fz && !sameVal(after, rec));
      const wrote = await db.settle(it, after !== undefined && (diff || it.fz) ? after : undefined);
      if (wrote) { db.changed(it.store); if (it.store === 'meta' && (it.id === 'staff' || it.id === 'vault')) db.changed('meta-remote'); }
      held.delete(it.k);
    } catch (e) {
      if (e.skip) continue;
      if (e.stop) throw e;
      if (denied(e)) { await revert(it, rec, uid); continue; }
      if (netErr(e)) throw e;
      const n = (h?.v === it.v ? h.n : 0) + 1;
      const err = new Error(`${label(it.store, rec || it.base)} مقدرش يترفع: ${msg(e)}`);
      held.set(it.k, { v: it.v, n, e: err, until: Date.now() + Math.min(15 * 60000, 20000 * 2 ** (n - 1)) });
      bad = bad || err;
    }
  }
  return bad;
}

// ---------- التنزيل ----------
// نفس البيانات اللي على الجهاز بالظبط (غالباً تعديل الجهاز ده وراجع له): الشاشة مالهاش لازمة تترسم تاني
const bare = ({ versions, original, _up, ...r }) => r;
function sameRow(store, id) {
  if (store === 'photos') return (old, rec) => flat(old._up) === flat(rec._up) && flat(bare(old)) === flat(bare(rec));
  if (store === 'idcards') { const lite = ({ data, ...r }) => r; return (old, rec) => !!old.data && flat(lite(old)) === flat(lite(rec)); }
  if (store === 'meta' && id === 'visitPhoto') return (old, rec) => flat(old.value?._up) === flat(rec.value?._up) && flat(bare(old.value || {})) === flat(bare(rec.value || {}));
  return sameVal;
}
async function apply(r, touched) {
  if (r.store === 'dcost') {
    const cost = r.deleted ? null : r.data?.cost ?? null;
    if (await db.get('dresses', r.id)) {
      const row = await db.get('outbox', 'dresses:' + r.id);
      if (!row) { if (await db.costRemote(r.id, cost)) touched.add('dresses'); return; }
      // عليه تعديل مستني: لو التعديل مالمسش التمن، التمن الجديد بيتكتب عليه وعلى أصله
      if (row.base && await db.costRemote(r.id, cost, true)) touched.add('dresses');
    } else { cfg.costs = cfg.costs || {}; cfg.costs[r.id] = cost; }
    return;
  }
  if (!STORES.includes(r.store) || (r.store === 'meta' && LOCAL_META.has(r.id))) return;
  let rec = null;
  if (r.deleted && CHILD[r.store] && await stillUsed(r)) return;
  if (!r.deleted) {
    rec = await fromRow(r.store, r.id, r.data);
    // السطر لازم يبقى عليه رقمه زي ما هو على السيرفر (سطر بايظ ميوقفش المزامنة)
    if (!rec || typeof rec !== 'object') return;
    if (r.store !== 'meta') rec.id = r.id;
  }
  if (await db.applyRemote(r.store, r.id, rec, sameRow(r.store, r.id))) touched.add(r.store);
}
// اتمسح من جهاز تاني، بس الجهاز ده عنده عليه حجز (اتعمل من غير نت): بيفضل، وبيترفع تاني لو اللي داخلة تقدر
async function stillUsed(r) {
  const rec = await db.get(r.store, r.id); if (!rec) return false;
  const bs = await db.byIndex('bookings', CHILD[r.store][1], r.id);
  if (!bs.some((b) => r.store === 'customers' || b.status === 'reserved' || b.status === 'out')) return false;
  const k = r.store + ':' + r.id, may = r.store === 'customers' ? ['customer.edit', 'booking.create', 'booking.edit'] : ['dress.edit'];
  if ((acct?.role === 'owner' || may.some((p) => acct?.perms.includes(p))) && !(await db.get('outbox', k))) {
    await db.putRemote('outbox', { k, store: r.store, id: r.id, sid: acct.staffId, at: Date.now(), v: 'back-' + Date.now() });
    again = true;
  }
  return true;
}
const isTeam = (r) => r.store === 'meta' && (r.id === 'staff' || r.id === 'vault');
// سطور مقدرتش تتحفظ (صورة بطاقة منزلتش، الجهاز مليان…): بتتجرب تاني كل دورة، وبعد 30 مرة كل 10 دقايق.
// عمرها ما بتتنسي (دفعة ناقصة = حساب غلط)، إلا صورة بطاقة ملفها مش موجود على السيرفر أصلاً
async function retryMissed(touched) {
  const list = cfg.missed || {};
  let ch = false, late = false;
  for (const k of Object.keys(list)) {
    if (list[k] > 30 && Date.now() - (cfg.missAt || 0) < 10 * 60e3) continue;
    const i = k.indexOf(':'), store = k.slice(0, i), id = k.slice(i + 1);
    try { const [r] = await rows({ id, store, from: 0, n: 1 }); if (r) await apply(r, touched); delete list[k]; ch = true; }
    catch (e) { if (netErr(e)) throw e; if (++list[k] > 30) { late = true; if (store === 'idcards' && /not.?found|404/i.test(`${e.message} ${e.status} ${e.statusCode}`)) delete list[k]; } ch = true; }
  }
  if (late) { cfg.missAt = Date.now(); tell('في بيانات مش راضية تتحفظ على الجهاز ده (غالباً مساحته مليانة). فضّي مساحة، وهتكمل لوحدها'); }
  if (ch) { cfg.missed = list; await save(); }
}
// السطور اللي الحساب ده بيشوفها، من السيرفر (pull_records بتختصر اللي محتاج يتختصر)
async function rows({ from, store = null, id = null, n = 300 }) {
  const { data, error } = await sb.rpc('pull_records', { p_after: from, p_store: store, p_id: id, p_limit: n });
  if (!error) return data || [];
  if (!noFn(error)) throw error;
  let q = sb.from('records').select('store,id,data,deleted,seq').eq('shop_id', cfg.shopId).gt('seq', from).order('seq').limit(n);
  if (store) q = q.eq('store', store); if (id) q = q.eq('id', id);
  const r = await q; if (r.error) throw r.error; return r.data;
}
const forgetOthers = () => { cfg.cursors = { [acct.uid]: cfg.cursors?.[acct.uid] ?? 0 }; cfg.partial = true; };
// الجهاز عليه جزء من البيانات بس، ولسه الحساب اللي داخل مانزّلش بتاعته (النت فاصل)
export const partial = () => !!cfg?.partial && !!A.user()?.cloud?.uid && !(cfg.cursors?.[A.user().cloud.uid] > 0);
// موبايل موظفة: اللي مش من صلاحياتها بيتشال من عليه (الجهاز اتربط بحساب صاحبة المحل، فكل حاجة كانت نزلت).
// كمبيوتر المحل المشترك مابيتشالش منه حاجة: لو النت فصل صاحبة المحل لازم تلاقي حساباتها.
async function prune() {
  if (!acct || acct.role === 'owner' || KIND !== 'phone') return;
  const who = acct;
  const sees = seesOf(acct), sig = acct.uid + '|' + [...sees].sort().join(); if (cfg.pruned === sig) return;
  // الأول بننسى مكان وقوف الباقيين: لو البرنامج اتقفل في نص التنضيف، صاحبة المحل برضو بتنزّل كل حاجة من الأول
  forgetOthers(); await save();
  const wait = new Set((await db.all('outbox')).map((o) => o.k)), mine = acct.staffId, ppl = sees.includes('ppl'), money = sees.includes('money'), touched = new Set();
  const keep = { customers: () => ppl, waits: () => ppl, requests: () => ppl, msgs: () => ppl || sees.includes('set'), idcards: () => ppl || sees.includes('ids'),
    payments: (p) => money || p.byId === mine || (ppl && !!(p.bookingId || p.customerId)), log: (l) => money || l.byId === mine };
  for (const [s, ok] of Object.entries(keep)) for (const r of await db.all(s)) if (!ok(r) && !wait.has(s + ':' + r.id)) { await db.delRemote(s, r.id); touched.add(s); }
  const LITE = ['id', 'no', 'kind', 'status', 'dressId', 'dressCode', 'event', 'pickup', 'ret', 'cleanDays', 'blockTo', 'acc', 'outAt', 'returnedAt', 'createdAt', 'updatedAt'];
  if (!ppl) for (const b of await db.all('bookings')) if (!b.lite && !wait.has('bookings:' + b.id)) { await db.putRemote('bookings', { ...Object.fromEntries(LITE.filter((k) => k in b).map((k) => [k, b[k]])), lite: true }); touched.add('bookings'); }
  if (!sees.includes('camp') && !wait.has('meta:campaigns')) await db.delRemote('meta', 'campaigns');
  if (!money && !sees.includes('count') && !wait.has('meta:drawerCounts')) await db.delRemote('meta', 'drawerCounts');
  if (!readsCost(who)) for (const d of await db.all('dresses')) if (d.cost != null && !wait.has('dresses:' + d.id)) { await db.costRemote(d.id, null); touched.add('dresses'); }
  if (!wait.has('meta:staff')) await db.patchRemote('meta', 'staff', (r) => ({ ...r, value: A.dropLocks(r.value, mine) }));
  cfg.pruned = sig; delete cfg.costs; cfg.reads = { [who.uid]: !!readsCost(who) }; await save();
  touched.forEach((s) => db.changed(s)); db.changed('meta-remote');
}
async function pullFrom(cur, only) {
  const touched = new Set(), uid = acct?.uid;
  let staffCh = false;
  if (!only) await retryMissed(touched);
  // بنرجع شوية لورا: حفظ بدأ قبل التاني وخلص بعده بياخد رقم أقدم، وكان ممكن يفوتنا. (اللي متغيرش مبيتكتبش تاني)
  let from = only ? cur : Math.max(0, cur - 40);
  for (;;) {
    const data = await rows({ from, store: only || null });
    // اللي داخلة اتغيرت والتنزيل شغال: السطور دي بصلاحيات حد تاني، فمكان الوقوف مايتسجلش باسمها
    if (!(await sameUser(uid))) throw stop('الحساب اتغير والبيانات بتنزل. هتكمل لوحدها');
    for (const r of data) {
      // سطر واحد بايظ (أو صورة بطاقة مش موجودة على السيرفر) ميوقفش المزامنة كلها: بيتساب ويكمل
      const t = new Set();
      try { await apply(r, t); t.forEach((x) => touched.add(x)); }
      catch (e) {
        if (netErr(e)) throw e;
        console.warn('سطر اتساب في المزامنة', r.store, r.id, e);
        const k = r.store + ':' + r.id;
        if (r.seq > cur || only) { cfg.missed = { ...cfg.missed, [k]: cfg.missed?.[k] || 1 }; tell(`${label(r.store, r.data)} مقدرش ينزل على الجهاز ده، وهيتجرب تاني لوحده`); }
      }
      if (isTeam(r) && t.size) staffCh = true;
      from = r.seq;
    }
    if (!only && from > cur) { cur = from; cfg.cursors[uid] = cur; await save(); }
    if (data.length < 300) break;
  }
  await save();
  touched.forEach((s) => db.changed(s));
  if (staffCh) db.changed('meta-remote');
  return cur;
}
async function pull() {
  cfg.cursors = cfg.cursors || {}; cfg.sees = cfg.sees || {};
  const sees = seesOf(acct);
  // صلاحيات زادت: اللي ماكانش بيوصلها بينزل من الأول
  if (cfg.cursors[acct.uid] > 0 && cfg.sees[acct.uid] && !covers(cfg.sees[acct.uid], sees)) { cfg.cursors[acct.uid] = 0; delete cfg.pruned; }
  if (cfg.cursors[acct.uid] == null) {
    // حساب جديد على الجهاز ده: بيكمّل من آخر حتة، وبيجيب تمن الشرا لو مسموحله
    // (من آخر حتة وصلها حساب بيشوف كل اللي هي بتشوفه، وإلا من الأول)
    const start = Math.max(0, ...Object.entries(cfg.cursors).filter(([k]) => covers(cfg.sees[k] || (cfg.old ? null : ['*']), sees)).map(([, v]) => v));
    cfg.cursors[acct.uid] = start;
  }
  // أول مرة الحساب ده يبقى مسموحله بتمن الشرا (أو الصلاحية رجعتله): بينزّل كل الأتمان قبل ما يرفع أي حاجة
  const reads = !!readsCost(acct);
  if ((cfg.reads?.[acct.uid] || false) !== reads) {
    if (reads && cfg.cursors[acct.uid] > 0) await pullFrom(0, 'dcost');
    cfg.reads = { ...cfg.reads, [acct.uid]: reads }; await save();
  }
  // كان على نسخة أقدم ماتعرفش الأنواع الجديدة، فعدّى عليها: بيجيبها مرة واحدة من الأول
  if (cfg.stores !== 2) { if (cfg.cursors[acct.uid] > 0) for (const s of NEW_STORES) await pullFrom(0, s); cfg.stores = 2; await save(); }
  cfg.sees[acct.uid] = sees; cfg.old = true;
  await pullFrom(cfg.cursors[acct.uid]);
  if (sees[0] === '*' && cfg.pruned) { delete cfg.pruned; await save(); }
  await prune();
}

async function counts() {
  const box = await db.all('outbox');
  const mine = box.filter((o) => !o.sid || o.sid === (acct?.staffId || A.user()?.id)).length;
  set({ pending: mine, waiting: box.length - mine });
}

// تعديلات لسه على الجهاز ده بس، وأصحابها (للخروج من الجهاز)
export async function unsent() {
  const box = await db.all('outbox');
  const names = [...new Set(box.map((o) => o.sid).filter((x) => x && x !== A.user()?.id))].map((id) => A.people().find((u) => u.id === id)?.name || 'حساب اتمسح');
  return { n: box.length, names };
}

// ---------- الدورة ----------
let running = false, again = false, timer = null;
export function kick(ms = 1200) { clearTimeout(timer); timer = setTimeout(run, ms); }
async function run() {
  if (!connected()) return;
  if (running) { again = true; return; }
  running = true;
  let slow = null;
  try {
    if (!navigator.onLine) { await counts(); set({ phase: 'offline' }); return; }
    await client();
    if (A.enabled() && !A.user()) { await counts(); set({ phase: 'login' }); return; }
    // كل دورة بتتأكد إن الحساب لسه شغال (صاحبة المحل ممكن تكون وقفته من جهاز تاني)
    acct = await whoami();
    // داخلة على الجهاز بس مفيش جلسة على السيرفر (النت كان فاصل وقت الدخول، أو الجلسة خلصت)
    if (!acct && !blocked && A.vaultOpen() && !(await sb.auth.getSession()).data.session) { await useAccount(A.user()); if (!acct && !blocked) { await counts(); return; } }
    if (!acct && blocked) { await counts(); set({ phase: blocked, error: '' }); return; }
    if (!acct) { await stopped(); await counts(); set({ phase: 'login' }); return; }
    // شباك تاني على نفس الجهاز دخل بحساب حد تاني: ماينفعش شغل دي يترفع بحساب دي
    const u = A.user();
    if (A.enabled() && u && acct.staffId !== u.id) {
      if (document.hidden || !A.vaultOpen()) { await counts(); set({ phase: 'login' }); return; }
      await useAccount(u);
      if (acct?.staffId !== u.id) { await counts(); return; }
    }
    // المحل اتوافق عليه بعد ما اتعمل: حسابات الموظفين بتتعمل دلوقتي
    if (acct.role === 'owner' && A.isOwner() && A.vaultOpen() && A.people().some((u) => !u.cloud || u.cloud.stale)) await team();
    // المزامنة العادية بتحصل في الخلفية من غير ما حاجة تلف قدام حد. العلامة بتظهر لو المزامنة كانت واقفة، أو لو طوّلت
    if (st.phase !== 'synced') set({ phase: 'syncing' });
    slow = setTimeout(() => set({ phase: 'syncing' }), 4000);
    const work = async () => {
      // اللي مترفعش مايمنعش التنزيل
      const bad = await push();
      await pull();
      st.pulled = Date.now();
      await A.settled();
      if (acct?.role === 'owner' && A.isOwner() && A.vaultOpen()) {
        if (cfg.vaultFix) { await A.fixVault(); delete cfg.vaultFix; await save(); again = true; }
        // صلاحية اتغيرت أو حساب وقف وماوصلش السيرفر (النت كان فاصل، أو البرنامج اتقفل بسرعة)
        if (localStorage.getItem(TEAM) !== teamSig()) await team();
      }
      if (bad) throw bad;
    };
    if (navigator.locks) await navigator.locks.request('dc-sync', work); else await work();
    await counts();
    clearTimeout(slow);
    set({ phase: 'synced', last: Date.now(), error: '' });
  } catch (e) {
    await counts().catch(() => {});
    set({ phase: navigator.onLine ? 'error' : 'offline', error: msg(e) });
  } finally {
    clearTimeout(slow);
    running = false;
    if (again) { again = false; kick(300); }
  }
}

function live() {
  if (!sb || !cfg?.shopId) return;
  if (chan) sb.removeChannel(chan);
  const ch = chan = sb.channel('dc-' + cfg.shopId, { config: { presence: { key: DEV } } });
  chan.on('presence', { event: 'sync' }, () => { if (ch === chan) peers(ch.presenceState()); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `shop_id=eq.${cfg.shopId}` }, () => kick(400))
    .subscribe((s) => {
      if (ch !== chan) return;
      if (s === 'SUBSCRIBED') ch.track({ k: KIND }).catch(() => {}); else peers({});
    });
}
// الأجهزة التانية اللي فاتحة على نفس المحل دلوقتي، وآخر مرة كل نوع كان فاتح
function peers(state) {
  const n = {}, now = Date.now(), seen = { ...st.seen };
  for (const [key, list] of Object.entries(state)) { const k = list?.[0]?.k; if (key !== DEV && (k === 'pc' || k === 'phone')) n[k] = (n[k] || 0) + 1; }
  for (const k of ['pc', 'phone']) if (n[k] || st.peers[k]) seen[k] = now;
  try { localStorage.setItem('dc.seen', JSON.stringify(seen)); } catch { /* */ }
  set({ peers: n, seen });
}

// البرنامج اتقفل: الجهاز بيخرج من حساب السيرفر، فمفيش "مفتاح" لحد متساب على جهاز مقفول
// (حد فاهم كان ممكن ياخده من المتصفح ويوصل للسيرفر بصلاحيات اللي كانت داخلة). أول ما حد يدخل برقمه بيرجع.
// (بيتسجل في initCloud: auth.js وcloud.js بيستوردوا بعض، فمينفعش يتعمل وقت تحميل الملف)
let authHooked = false;
const onLocked = (u) => {
  if (u || !sb || !connected()) return;
  leaveServer();
  acct = null;
  if (chan) { sb.removeChannel(chan); chan = null; }
  set({ phase: 'login', error: '', peers: {} });
};

let started = false;
function start() {
  if (started) return;
  started = true;
  // حسابات الموظفين على السيرفر بتتحدث بس لما حاجة فيهم تتغير فعلاً
  let tt = null;
  onChange((name) => {
    if (name === 'outbox') kick();
    if (name !== 'meta' || !A.isOwner() || !A.vaultOpen()) return;
    clearTimeout(tt);
    tt = setTimeout(() => {
      if (localStorage.getItem(TEAM) !== teamSig()) team();
    }, 1500);
  });
  addEventListener('online', () => { const u = A.user(); if (u && acct?.staffId !== u.id) useAccount(u).catch(() => {}); else kick(200); });
  addEventListener('offline', () => set({ phase: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(300); });
  setInterval(() => kick(0), 60000);
  live();
  kick(200);
}

export async function initCloud() {
  if (!authHooked) { authHooked = true; A.onAuth(onLocked); }
  cfg = await db.meta('cloud', null);
  if (!connected()) { set({ phase: 'off' }); return; }
  set({ phase: 'syncing' });
  try {
    await client();
    // البرنامج فتح مقفول: أي حساب سيرفر متساب من قبل كده بيتقفل لحد ما حد يدخل برقمه
    if (A.enabled() && !A.user()) { leaveServer(); set({ phase: 'login' }); }
    else if (navigator.onLine) acct = await whoami();
  } catch { /* هيجرب تاني في الدورة */ }
  start();
}

// ---------- الحسابات ----------
// بعد ما حد يدخل برقمه السري: الجهاز بيدخل السيرفر بحسابها هي، عشان تعديلاتها تترفع باسمها وبصلاحياتها
export async function useAccount(u) {
  if (!connected() || !u) return;
  await client();
  if (!u.cloud || u.cloud.stale) {
    // المحل كان مستني الموافقة لما البرنامج اتقفل: بندخل بحساب المحل نفسه ونكمّل، وأول ما يتوافق عليه الحسابات بتتعمل
    if (u.role !== 'owner') return;
    if (!navigator.onLine) { set({ phase: 'offline' }); return; }
    const { data: { session } } = await sb.auth.getSession();
    if (session?.user.email !== cfg.email) {
      const p = await A.accountPassword();
      if (!p) return;
      const { error } = await sb.auth.signInWithPassword({ email: cfg.email, password: p });
      if (error) { set({ phase: 'error', error: msg(error) }); return; }
    }
    acct = await whoami();
    if (!acct && blocked) { set({ phase: blocked, error: '' }); return; }
    if (!acct) return stopped();
    await team();
    live();
    return kick(100);
  }
  if (acct?.uid === u.cloud.uid) return kick(200);
  if (!navigator.onLine) { set({ phase: 'offline' }); return; }
  const pw = await A.mySecret();
  if (!pw) return;
  const { error } = await sb.auth.signInWithPassword({ email: u.cloud.email, password: pw });
  if (error) { set({ phase: 'error', error: msg(error) }); return; }
  acct = await whoami();
  if (!acct && blocked) { set({ phase: blocked, error: '' }); return; }
  if (!acct) return stopped();
  live();
  kick(100);
}

// الحساب اتوقف أو اتمسح على السيرفر: الجهاز بيقفل على طول
async function stopped() {
  const { data: { session } } = await sb.auth.getSession();
  const u = A.user();
  if (!session || !u || u.role === 'owner' || u.cloud?.uid !== session.user.id) return;
  if (u.cloud?.uid) offMark(u.cloud.uid, true);
  tell(`حساب ${u.name} وقف، أو رقمه السري اتغير من جهاز تاني. لو الرقم الجديد مش شغال هنا، صاحبة المحل تدخل على الجهاز ده مرة وهو عليه نت`);
  await sb.auth.signOut().catch(() => {});
  A.lock();
}

// صاحبة المحل: كل موظفة ليها حساب على السيرفر بنفس صلاحياتها (بيتعمل ويتحدث لوحده)
// TEAM: بصمة آخر قايمة وصلت السيرفر فعلاً. مابتتكتبش غير بعد ما تخلص
const TEAM = 'dc.team';
const teamSig = () => { let h = 5381; for (const c of JSON.stringify([cfg?.shopId, A.people().map((u) => [u.id, u.role, u.perms, u.active !== false, u.cloud?.uid, !!u.cloud?.stale])])) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
let teamBusy = null, teamAgain = false;
function team() {
  if (teamBusy) { teamAgain = true; return teamBusy; }
  teamBusy = syncTeam().catch((e) => set({ error: msg(e) })).finally(() => { teamBusy = null; if (teamAgain) { teamAgain = false; team(); } });
  return teamBusy;
}
// حساب سيرفر جديد لموظفة (auth.js: رقم سري جديد). null لو مفيش نت أو سحابة
export async function newAccount(u) {
  if (!connected() || !navigator.onLine || !acct) return null;
  try { return await makeAccount(u); } catch { return null; }
}
async function makeAccount(u) {
  const L = await lib();
  const tmp = L.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'dc.sb.tmp' } });
  const pw = secret();
  const email = `p${hex(rand(8))}@${STAFF_DOMAIN}`;
  const { data, error } = await tmp.auth.signUp({ email, password: pw });
  if (error) throw error;
  if (!data.session) throw new Error('لازم "Confirm email" يتقفل في إعدادات Supabase عشان حسابات الموظفين تتعمل');
  return { uid: data.user.id, email, sec: await A.sealFor(u, pw) };
}
async function syncTeam() {
  if (!connected() || !navigator.onLine || !A.isOwner() || !A.vaultOpen()) return;
  await client();
  if (!acct) acct = await whoami();
  if (acct?.role !== 'owner') return;
  const sig = teamSig();
  const { data: rows, error } = await sb.from('members').select('*').eq('shop_id', cfg.shopId);
  if (error) throw error;
  for (const u of A.people()) {
    let c = u.cloud;
    if (!c || c.stale) { c = await makeAccount(u); await A.setCloud(u.id, c); }
    const want = { user_id: c.uid, shop_id: cfg.shopId, staff_id: u.id, role: u.role, perms: u.role === 'owner' ? [] : u.perms, active: u.active !== false, kind: 'pin' };
    const have = rows.find((r) => r.user_id === c.uid);
    if (!have || have.role !== want.role || have.active !== want.active || [...(have.perms || [])].sort().join() !== [...want.perms].sort().join()) {
      const { error: e2 } = await sb.from('members').upsert(want);
      if (e2) throw e2;
    }
  }
  const live2 = new Set(A.people().map((u) => u.cloud?.uid).filter(Boolean));
  for (const r of rows) {
    if (r.kind === 'pin' && !live2.has(r.user_id)) { const { error: e3 } = await sb.from('members').delete().eq('user_id', r.user_id); if (e3) throw e3; }
  }
  localStorage.setItem(TEAM, sig);
}

// ---------- أول مرة: صاحبة المحل بتربط البرنامج بالسحابة ----------
async function signIn(email, password, create) {
  if (create) {
    const { data, error } = await sb.auth.signUp({ email, password });
    if (!error && data.session) return;
    if (error && !/already registered|already been registered/i.test(error.message)) throw error;
  }
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

// before: بيجهّز حساب صاحبة المحل على الجهاز بعد ما السيرفر يقبل اليوزر (فمفيش حساب بيتعمل على الجهاز ليوزر متاخد)
export async function createShop({ url, key, email, password, shopName }, before = async () => {}) {
  if (password.length < 10) throw new Error('الباسورد لازم 10 حروف على الأقل');
  if (!navigator.onLine) throw new Error('محتاجة نت عشان الحساب يتعمل. جربي تاني لما النت يرجع');
  email = toEmail(email);
  cfg = { url, key, cursors: {}, costs: {} }; sb = null; acct = null;
  try {
    await client();
    await signIn(email, password, true).catch((e) => { throw /Invalid login/i.test(e?.message || '') ? new Error('already registered') : e; });
    if (await whoami() || blocked) throw new Error('already in a shop');
    await before();
    if (!A.enabled() || !A.isOwner() || !A.vaultOpen()) throw new Error('ادخلي بحساب صاحبة المحل الأول');
    const { data: shopId, error } = await sb.rpc('create_shop', { shop_name: shopName, owner_staff_id: A.user().id });
    if (error) throw error;
    Object.assign(cfg, { shopId, shopName, email, admin: await isAdmin(sb) });
  } catch (e) {
    await sb?.auth.signOut({ scope: 'local' }).catch(() => {});
    cfg = null; sb = null; acct = null; blocked = null;
    throw new Error(msg(e));
  }
  // كل اللي على الجهاز بيترفع (باسم صاحبة المحل). لازم يتسجل قبل أي كلام مع السيرفر: لو النت فصل بعد كده يكمل لوحده
  const sid = A.user().id;
  localStorage.removeItem(PUB_HOLD);
  for (const o of await db.all('outbox')) await db.delRemote('outbox', o.k);
  for (const s of STORES) {
    for (const r of await db.all(s)) {
      if (r._up) { const { _up, ...rest } = r; await db.putRemote(s, rest); } // الملفات لازم تترفع في فولدر المحل الجديد
      const k = s === 'meta' ? r.key : r.id;
      if (s === 'meta' && LOCAL_META.has(k)) continue;
      await db.putRemote('outbox', { k: s + ':' + k, store: s, id: k, sid, at: Date.now() });
    }
  }
  await save();
  // حسابات سيرفر من محل قديم (نسخة احتياطي مثلاً) مالهاش مكان في المحل الجديد: بتتعمل من الأول
  await A.dropClouds();
  try { acct = await whoami(); await syncTeam(); } catch (e) { console.warn('الحسابات هتكمل في المزامنة', e); }
  db.changed('outbox');
  started = false; start();
  // الجهاز يدخل بحساب الرقم السري بتاعها (مش الإيميل) زي أي جهاز تاني
  await useAccount(A.people().find((u) => u.id === sid)).catch(() => {});
}

const isAdmin = async (c) => { try { const { data } = await c.rpc('is_admin'); return data === true; } catch { return false; } };

// صاحبة المحل بتغيّر الباسورد: السيرفر الأول، وبعده الجهاز (auth.js)
export async function changeCloudPassword(email, old, next) {
  if (!connected()) return;
  if (!navigator.onLine) throw new Error('محتاجة نت عشان الباسورد يتغير على كل الأجهزة');
  const tmp = (await lib()).createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'dc.sb.chg' } });
  let { error } = await tmp.auth.signInWithPassword({ email: toEmail(email), password: old });
  if (error && /invalid login/i.test(error.message)) {
    // النت فصل المرة اللي فاتت بعد ما السيرفر اتغير؟
    ({ error } = await tmp.auth.signInWithPassword({ email: toEmail(email), password: next }));
    if (!error) { await tmp.auth.signOut({ scope: 'local' }).catch(() => {}); return; }
    throw new Error('الباسورد متغيّر من جهاز تاني. ادخلي بالباسورد الجديد');
  }
  if (error) throw new Error(msg(error));
  const r = await tmp.auth.updateUser({ password: next });
  await tmp.auth.signOut({ scope: 'local' }).catch(() => {});
  if (r.error && !/different from the old/i.test(r.error.message)) throw new Error(msg(r.error));
}
// الباسورد اتغير من جهاز تاني والجهاز ده لسه مايعرفش: بندخل بحساب المحل ونجيب الجديد. بترجع true لو الباسورد صح
export async function refreshOwner(email, password) {
  if (!connected() || !navigator.onLine) return false;
  await client();
  // دورة مزامنة لسه شغالة بحساب اللي قبلها: بنستناها، ومفيش واحدة تبدأ في النص
  for (let i = 0; running && i < 150; i++) await new Promise((r) => setTimeout(r, 100));
  if (running) return false;
  running = true;
  try {
  const { error } = await sb.auth.signInWithPassword({ email: toEmail(email), password });
  if (error) return false;
  try {
    acct = await whoami();
    if (!acct || acct.shopId !== cfg.shopId) return false;
    await push('staff');
    // قايمة الموظفين والإعدادات بس. الباقي بينزل بعد ما تدخل
    await pullFrom(0, 'meta'); db.changed('meta-remote'); await A.settled();
    return true;
  } finally { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); acct = null; }
  } finally { running = false; }
}

// جهاز جديد: صاحبة المحل بتدخل باليوزر والباسورد، والجهاز بيجيب كل حاجة
export async function linkDevice({ url, key, email, password }, onStep = () => {}) {
  cfg = { url, key, cursors: {}, costs: {} }; sb = null; acct = null;
  await client();
  onStep('بدخل بحسابك');
  email = toEmail(email);
  try { await signIn(email, password, false); } catch (e) { cfg = null; sb = null; throw e; }
  const a = await whoami();
  if (!a && blocked) {
    await sb.auth.signOut({ scope: 'local' }); cfg = null;
    throw new Error(blocked === 'pending' ? 'المحل لسه مستني الموافقة. أول ما يتوافق عليه تقدري تدخلي من هنا' : 'المحل ده موقوف دلوقتي. كلمي الدعم');
  }
  if (!a) { await sb.auth.signOut({ scope: 'local' }); cfg = null; throw Object.assign(new Error('الحساب ده مش مربوط بمحل على المشروع ده'), { noShop: true }); }
  if (a.role !== 'owner') { await sb.auth.signOut({ scope: 'local' }); cfg = null; throw new Error('ربط جهاز جديد لصاحبة المحل بس'); }
  acct = a;
  const { data: shop } = await sb.from('shop').select('name').maybeSingle();
  // الجهاز الأول لسه مارفعش بياناته: مبنمسحش حاجة ومننربطش بمحل فاضي
  const { data: up, error: upErr } = await sb.from('records').select('id').eq('shop_id', a.shopId).eq('store', 'meta').eq('id', 'staff');
  if (upErr || !up?.length) {
    await sb.auth.signOut({ scope: 'local' }).catch(() => {}); cfg = null; sb = null; acct = null;
    if (upErr) throw upErr;
    throw new Error('المحل اتفتح بس بياناته لسه مترفعتش. افتحي البرنامج على الجهاز الأول وهو عليه نت، وجربي تاني');
  }
  onStep('بفضّي الجهاز من البيانات التجريبية');
  await db.clearAll();
  localStorage.removeItem(PUB_HOLD);
  Object.assign(cfg, { shopId: a.shopId, shopName: shop?.name || '', email, admin: await isAdmin(sb) });
  await save();
  await db.putRemote('meta', { key: 'seeded', value: true });
  await db.putRemote('meta', { key: 'sizesV2', value: true });
  onStep('بجيب البيانات من السحابة');
  await pull();
  // حساب الإيميل خلص شغله: الجهاز بعد كده بيدخل بحساب الرقم السري بتاع كل واحدة
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  acct = null;
  start();
  onStep('خلصت');
}

// حساب الأدمن من شاشة الدخول: لو الإيميل مش بتاع محل، نشوف هو أدمن ولا لأ.
// الجلسة بتتحفظ بنفس المفتاح اللي صفحة الأدمن بتقرا منه (remember.js)، فبتفتح على طول من غير دخول تاني.
// السيرفر نفسه (is_admin) هو اللي بيقرر، والجلسة بتتمسح لما الشباك يتقفل، إلا لو "افتكرني" متعلّم.
const adminClient = async () => (await lib()).createClient(PROJECT.url, PROJECT.key, { auth: { storage: adminStore, storageKey: 'dc.admin', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
// "افتكرني": جلسة الأدمن لسه على الجهاز؟ بيرجع الإيميل، أو null
export async function adminResume() {
  if (!hasAdmin() || !navigator.onLine) return null;
  const tmp = await adminClient();
  const { data: { session } } = await tmp.auth.getSession();
  if (!session) return null;
  const { data: ok } = await tmp.rpc('is_admin');
  return ok === true ? session.user.email : null;
}
export async function adminLogin(email, password) {
  const tmp = await adminClient();
  const { error } = await tmp.auth.signInWithPassword({ email: toEmail(email), password });
  if (error) return false;
  const { data: ok } = await tmp.rpc('is_admin');
  if (ok === true) return true;
  await tmp.auth.signOut({ scope: 'local' }).catch(() => {});
  return false;
}

// بيتأكد إن الإيميل والباسورد بتوع حساب صاحبة المحل فعلاً (من غير ما يغيّر الحساب اللي الجهاز داخل بيه)
export async function checkOwnerLogin(email, password) {
  if (!connected()) throw new Error('البرنامج مش مربوط بالسحابة على الجهاز ده');
  if (!navigator.onLine) throw new Error('محتاجة نت عشان نتأكد من الباسورد');
  if (toEmail(email) !== String(cfg.email || '').toLowerCase()) throw new Error('ده مش يوزر حساب المحل');
  const L = await lib();
  const tmp = L.createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'dc.sb.chk' } });
  const { error } = await tmp.auth.signInWithPassword({ email: toEmail(email), password });
  if (!error) await tmp.auth.signOut({ scope: 'local' }).catch(() => {});
  if (error) throw new Error(/invalid/i.test(error.message) ? 'الباسورد غلط' : msg(error));
}

export async function nextBookingNo(atLeast) {
  if (!connected() || !acct || !navigator.onLine) return null;
  // نت واقف: الحجز مايستناش أكتر من 4 ثواني، وبياخد رقم من الجهاز
  const ask = async () => { try { const { data, error } = await sb.rpc('next_booking_no', { at_least: atLeast }); return error ? null : Number(data); } catch { return null; } };
  return Promise.race([ask(), new Promise((r) => setTimeout(r, 4000, null))]);
}

// دالة على السيرفر بحساب اللي داخلة. من غير fn = دالة الإشعارات (push.js)
export async function call(body, fn = '', args = null) {
  if (!connected() || !acct || !sb) throw new Error('محتاجة نت والسحابة متصلة');
  if (fn) { const { data, error } = await sb.rpc(fn, args); if (error) throw Object.assign(new Error(msg(error)), { code: error.code }); return data; }
  const { data } = await sb.auth.getSession();
  const r = await fetch(`${cfg.url}/functions/v1/push`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: `Bearer ${data.session?.access_token || ''}` }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('خدمة الإشعارات مش بترد');
  return r.json();
}

// بعت أخطاء البرنامج للأدمن (من errors.js). لو مش مربوط أو مفيش نت بترجع false وتستنى
export async function sendErrors(list) {
  if (!connected() || !acct || !navigator.onLine || !sb) return false;
  for (const e of list) {
    const { error } = await sb.rpc('report_error', { version: e.v, route: e.r, message: e.m, stack: e.s, agent: e.a, n: e.n });
    if (error) return false;
  }
  return true;
}

// فصل الجهاز ده عن السحابة (البيانات بتفضل عليه)
export async function unlink() {
  // local بس: الأجهزة التانية الداخلة بنفس الحساب متخرجش
  try { await sb?.auth.signOut({ scope: 'local' }); } catch { /* */ }
  if (chan) sb?.removeChannel(chan);
  cfg = null; sb = null; acct = null; chan = null;
  await db.delRemote('meta', 'cloud');
  localStorage.removeItem('dc.sb');
  localStorage.removeItem('dc.seen');
  localStorage.setItem(PUB_HOLD, '1');
  set({ phase: 'off', pulled: 0, pending: 0, waiting: 0, error: '', note: '', peers: {}, seen: {} });
}

export const syncNow = () => kick(0);
export async function syncWait() { clearTimeout(timer); for (let i = 0; running && i < 100; i++) await new Promise((r) => setTimeout(r, 100)); await run(); }
