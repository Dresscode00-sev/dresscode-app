// نسخة احتياطي كاملة: ملف واحد متشفر بباسورد صاحبة المحل، فيه كل حاجة على الجهاز (فساتين وصور وعملاء وحجوزات وفلوس وموظفين).
// التشفير: PBKDF2 (300 ألف لفة) ← AES-GCM. من غير الباسورد الملف مالوش أي لازمة، حتى لو اتسرق.
// الملف (نسخة 2): سطر عنوان، وبعده أجزاء مشفرة كل واحد لوحده (كل جزء كام سطر أو صورة)، فمهما الصور كترت الذاكرة بتكفي.
// كل جزء مربوط بترتيبه، وفي الآخر جزء "خلصت": ملف ناقص أو متبدل ترتيبه مابيرجعش. النسخ القديمة (نسخة 1) لسه بتتقري.
// الاسترجاع بيبدّل اللي على الجهاز كله بالملف (والرقم السري بيرجع زي ما كان وقت النسخة).
import { db, STORES, NEW_STORES, LOCAL_META } from './db.js';
import { asBlob } from './images.js';
import { PUB_HOLD } from './cloud.js';

const MAGIC = 'dresscode-backup';
const V = 2, PART = 3e6;
const ROUNDS = 300000;
const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = crypto.subtle;

const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// الصور (Blob) بتتحط زي ما هي ورا النص، ومكانها في النص رقم أولها وطولها، وبترجع Blob تاني وقت الاسترجاع
async function pack(v, bin) {
  const put = (u, more) => { const r = { __bin: [bin.n, u.length], ...more }; bin.l.push(u); bin.n += u.length; return r; };
  if (v instanceof Blob) return put(new Uint8Array(await v.arrayBuffer()), { type: v.type });
  if (v instanceof ArrayBuffer) return put(new Uint8Array(v), {});
  if (ArrayBuffer.isView(v)) return put(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), {});
  if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await pack(x, bin)); return o; }
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = await pack(x, bin); return o; }
  return v;
}
function unpack(v, bin = null) {
  if (Array.isArray(v)) return v.map((x) => unpack(x, bin));
  if (v && typeof v === 'object') {
    if (bin && Array.isArray(v.__bin)) { const u = bin.slice(v.__bin[0], v.__bin[0] + v.__bin[1]); return 'type' in v ? new Blob([u], { type: v.type || '' }) : u.buffer; }
    if (typeof v.__blob === 'string') return new Blob([unb64(v.__blob)], { type: v.type || '' });
    if (typeof v.__buf === 'string') return unb64(v.__buf).buffer;
    const o = {}; for (const [k, x] of Object.entries(v)) o[k] = unpack(x, bin); return o;
  }
  return v;
}

// ضغط gzip لو المتصفح بيدعمه (الصور مضغوطة أصلاً، بس النصوص بتصغر كتير)
async function gz(bytes, mode) {
  if (typeof CompressionStream === 'undefined') return bytes;
  const s = new Blob([bytes]).stream().pipeThrough(mode === 'in' ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function keyFrom(password, salt) {
  const base = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// اللي مايتنقلش من جهاز لجهاز: إعدادات السحابة بتاعة الجهاز ده، وعداد المحاولات الغلط
const SKIP_META = new Set(['cloud', 'pinFails', 'autoBackup', 'push']);

export async function counts() {
  const out = {};
  for (const s of STORES) out[s] = (await db.all(s)).length;
  return out;
}

// ready: مفتاح جاهز للنسخة اليومية (autobackup.js). light: من غير الأصول الكاملة للصور
export async function makeBackup(password, { shop = '', ready = null, light = false } = {}) {
  if (!ready && (!password || password.length < 8)) throw new Error('الباسورد لازم 8 حروف على الأقل');
  let missing = 0;
  const salt = ready?.salt || crypto.getRandomValues(new Uint8Array(16)), key = ready?.key || await keyFrom(password, salt);
  const head = { app: MAGIC, v: V, at: Date.now(), shop, gz: typeof CompressionStream !== 'undefined', salt: b64(salt) };
  // كل جزء: [طوله 4 بايت][iv 12][المشفر]. بيتحول Blob على طول، فالمتصفح يقدر يشيله برة الذاكرة
  // وجوه المشفر: [طول النص 4 بايت][النص مضغوط][الصور]
  const out = [], n = {}; let part = 0, buf = [], bin = { l: [], n: 0 }, size = 0, cur = '';
  const add = async (o) => {
    const iv = crypto.getRandomValues(new Uint8Array(12)), text = await gz(enc.encode(JSON.stringify(o)), 'in'), plain = new Uint8Array(4 + text.length + bin.n);
    new DataView(plain.buffer).setUint32(0, text.length); plain.set(text, 4);
    let at = 4 + text.length; for (const u of bin.l) { plain.set(u, at); at += u.length; }
    bin = { l: [], n: 0 };
    const ct = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${head.at}:${part++}`) }, key, plain);
    const len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, ct.byteLength);
    out.push(new Blob([len, iv, ct]));
  };
  const flush = async () => { if (buf.length) await add({ s: cur, rows: buf }); buf = []; size = 0; };
  // الصور اللي على السحابة بس بتنزل جوه النسخة، عشان الملف يكفي لوحده
  const grab = async (v) => { if (typeof v !== 'string' || !v) return v; try { return await asBlob(v); } catch { missing++; return v; } };
  for (const s of STORES) {
    let rows = await db.all(s);
    if (s === 'meta') rows = rows.filter((r) => !SKIP_META.has(r.key));
    if (light && s === 'photos') rows = rows.map((r) => ({ ...r, original: null }));
    cur = s; n[s] = rows.length;
    for (let r of rows) {
      if (s === 'photos') { const versions = {}; for (const [k, v] of Object.entries(r.versions || {})) versions[k] = await grab(v); r = { ...r, original: await grab(r.original), versions }; }
      buf.push(await pack(r, bin)); size = bin.n + buf.length * 300;
      if (size > PART) await flush();
    }
    await flush();
  }
  await add({ end: true, counts: n });
  return Object.assign(new Blob([JSON.stringify({ ...head, counts: n }) + '\n', ...out], { type: 'application/octet-stream' }), { missing });
}

export function backupName(shop = '') {
  const d = new Date(), p = (x) => String(x).padStart(2, '0');
  const name = String(shop || 'Dress Code').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 40);
  return `${name} - نسخة احتياطي ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}.dcbackup`;
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

// بيقرا الملف من غير ما يغيّر حاجة: بيرجع البيانات لو الباسورد صح
export async function readBackup(file, password) {
  let f, at = 0;
  try {
    // نسخة 2: العنوان أول سطر. نسخة 1: الملف كله سطر JSON واحد
    const top = new Uint8Array(await file.slice(0, 65536).arrayBuffer()), nl = top.indexOf(10);
    if (nl > 0) { f = JSON.parse(dec.decode(top.subarray(0, nl))); at = nl + 1; }
    if (!(f?.v >= 2)) f = JSON.parse(await file.text());
  } catch { throw new Error('الملف ده مش نسخة احتياطي من Dress Code'); }
  if (f?.app !== MAGIC) throw new Error('الملف ده مش نسخة احتياطي من Dress Code');
  if (f.v > V) throw new Error('النسخة دي معمولة من برنامج أحدث. حدّثي البرنامج الأول');
  if (f.v >= 2) return { info: { at: f.at, shop: f.shop, counts: f.counts }, data: await readParts(file, at, f, password), live: true };
  let plain;
  try { plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, await keyFrom(password, unb64(f.salt)), unb64(f.data))); }
  catch { throw new Error('الباسورد غلط'); }
  if (f.gz) plain = await gz(plain, 'out');
  const data = JSON.parse(dec.decode(plain));
  return { info: { at: f.at, shop: f.shop, counts: f.counts }, data };
}

async function readParts(file, at, f, password) {
  const key = await keyFrom(password, unb64(f.salt)), data = Object.fromEntries(STORES.map((s) => [s, []])), cut = new Error('الملف ناقص أو بايظ');
  for (let i = 0; ; i++) {
    if (at + 16 > file.size) throw cut;
    const h = new Uint8Array(await file.slice(at, at + 16).arrayBuffer()), len = new DataView(h.buffer).getUint32(0);
    if (at + 16 + len > file.size) throw cut;
    let o, bin;
    try {
      const ct = await file.slice(at + 16, at + 16 + len).arrayBuffer();
      const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: h.subarray(4), additionalData: enc.encode(`${f.at}:${i}`) }, key, ct));
      const n = new DataView(plain.buffer).getUint32(0), text = plain.subarray(4, 4 + n); bin = plain.subarray(4 + n);
      o = JSON.parse(dec.decode(f.gz ? await gz(text, 'out') : text));
    } catch { throw i ? cut : new Error('الباسورد غلط'); }
    at += 16 + len;
    if (o.end) { for (const [s, n] of Object.entries(o.counts)) if ((data[s]?.length ?? n) !== n) throw cut; return data; }
    if (data[o.s]) for (const r of o.rows) data[o.s].push(unpack(r, bin));
  }
}

// بيبدّل كل اللي على الجهاز باللي في النسخة. الحاجات الخاصة بالجهاز ده (السحابة) بتتشال.
export async function restoreBackup({ data, live = false }) {
  // نسخة قديمة من قبل البروفات والإكسسوارات: الأنواع الجديدة بترجع فاضية
  for (const s of STORES) { if (!data[s] && NEW_STORES.includes(s)) data[s] = []; if (!Array.isArray(data[s])) throw new Error('الملف ناقص أو بايظ'); }
  const rows = {};
  for (const s of STORES) rows[s] = data[s].filter((row) => !(s === 'meta' && (SKIP_META.has(row.key) || (LOCAL_META.has(row.key) && !['seeded', 'sizesV2', 'solo'].includes(row.key))))).map((r) => (live ? r : unpack(r))); // live: نسخة 2، الصور فيها Blob جاهزة
  // النسخة اليومية إعداد الجهاز ده: الاسترجاع مايوقفهاش
  const daily = await db.get('meta', 'autoBackup'); if (daily) rows.meta.push(daily);
  await db.replaceAll(rows);
  // النسخة ممكن تكون قديمة: الموقع مايتحدّثش منها لوحده غير لما تتراجع وتتنشر بالإيد
  localStorage.setItem(PUB_HOLD, '1');
  // البيانات اتجابت من ملف، فمفيش حاجة "لسه هتترفع" على أي سحابة
  sessionStorage.removeItem('dc.session');
}
