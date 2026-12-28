// نسخة احتياطي كاملة: ملف واحد متشفر بباسورد صاحبة المحل، فيه كل حاجة على الجهاز (فساتين وصور وعملاء وحجوزات وفلوس وموظفين).
// التشفير: PBKDF2 (300 ألف لفة) ← AES-GCM. من غير الباسورد الملف مالوش أي لازمة، حتى لو اتسرق.
// الاسترجاع بيبدّل اللي على الجهاز كله بالملف (والرقم السري بيرجع زي ما كان وقت النسخة).
import { db, STORES, NEW_STORES, LOCAL_META } from './db.js';
import { asBlob } from './images.js';

const MAGIC = 'dresscode-backup';
const V = 1;
const ROUNDS = 300000;
const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = crypto.subtle;

const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// الصور (Blob) بتتحول لنص عشان تدخل في JSON، وبترجع Blob تاني وقت الاسترجاع
async function pack(v) {
  if (v instanceof Blob) return { __blob: b64(await v.arrayBuffer()), type: v.type };
  if (v instanceof ArrayBuffer) return { __buf: b64(v) };
  if (ArrayBuffer.isView(v)) return { __buf: b64(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)) };
  if (Array.isArray(v)) return Promise.all(v.map(pack));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = await pack(x); return o; }
  return v;
}
function unpack(v) {
  if (Array.isArray(v)) return v.map(unpack);
  if (v && typeof v === 'object') {
    if (typeof v.__blob === 'string') return new Blob([unb64(v.__blob)], { type: v.type || '' });
    if (typeof v.__buf === 'string') return unb64(v.__buf).buffer;
    const o = {}; for (const [k, x] of Object.entries(v)) o[k] = unpack(x); return o;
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
  const data = {}; let missing = 0;
  // الصور اللي على السحابة بس بتنزل جوه النسخة، عشان الملف يكفي لوحده
  const grab = async (v) => { if (typeof v !== 'string' || !v) return v; try { return await asBlob(v); } catch { missing++; return v; } };
  for (const s of STORES) {
    let rows = await db.all(s);
    if (s === 'meta') rows = rows.filter((r) => !SKIP_META.has(r.key));
    if (light && s === 'photos') rows = rows.map((r) => ({ ...r, original: null }));
    if (s === 'photos') {
      const out = [];
      for (const r of rows) { const versions = {}; for (const [k, v] of Object.entries(r.versions || {})) versions[k] = await grab(v); out.push({ ...r, original: await grab(r.original), versions }); }
      rows = out;
    }
    data[s] = await pack(rows);
  }
  const plain = await gz(enc.encode(JSON.stringify(data)), 'in');
  const salt = ready?.salt || crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, ready?.key || await keyFrom(password, salt), plain);
  const n = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  const file = { app: MAGIC, v: V, at: Date.now(), shop, counts: n, gz: typeof CompressionStream !== 'undefined', salt: b64(salt), iv: b64(iv), data: b64(ct) };
  return Object.assign(new Blob([JSON.stringify(file)], { type: 'application/json' }), { missing });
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
  let f;
  try { f = JSON.parse(await file.text()); } catch { throw new Error('الملف ده مش نسخة احتياطي من Dress Code'); }
  if (f?.app !== MAGIC) throw new Error('الملف ده مش نسخة احتياطي من Dress Code');
  if (f.v > V) throw new Error('النسخة دي معمولة من برنامج أحدث. حدّثي البرنامج الأول');
  let plain;
  try { plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, await keyFrom(password, unb64(f.salt)), unb64(f.data))); }
  catch { throw new Error('الباسورد غلط'); }
  if (f.gz) plain = await gz(plain, 'out');
  const data = JSON.parse(dec.decode(plain));
  return { info: { at: f.at, shop: f.shop, counts: f.counts }, data };
}

// بيبدّل كل اللي على الجهاز باللي في النسخة. الحاجات الخاصة بالجهاز ده (السحابة) بتتشال.
export async function restoreBackup({ data }) {
  // نسخة قديمة من قبل البروفات والإكسسوارات: الأنواع الجديدة بترجع فاضية
  for (const s of STORES) { if (!data[s] && NEW_STORES.includes(s)) data[s] = []; if (!Array.isArray(data[s])) throw new Error('الملف ناقص أو بايظ'); }
  const rows = {};
  for (const s of STORES) rows[s] = data[s].filter((row) => !(s === 'meta' && (SKIP_META.has(row.key) || (LOCAL_META.has(row.key) && !['seeded', 'sizesV2', 'solo'].includes(row.key))))).map(unpack);
  await db.replaceAll(rows);
  // البيانات اتجابت من ملف، فمفيش حاجة "لسه هتترفع" على أي سحابة
  sessionStorage.removeItem('dc.session');
}
