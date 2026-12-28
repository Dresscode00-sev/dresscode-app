// تخزين على الجهاز (IndexedDB): البرنامج شغال حتى من غير نت.
// المزامنة مع السحابة فوق الطبقة دي: كل تعديل بيتسجل في outbox، وcloud.js بيرفعه وبيجيب تعديلات الأجهزة التانية.

import { sameVal } from './merge.js';

const NAME = 'dresscode';
const VERSION = 5;
// idcards: صور البطايق لوحدها، عشان متتقريش مع أي حاجة تانية ومتطلعش على الموقع أبداً
export const STORES = ['dresses', 'photos', 'customers', 'bookings', 'payments', 'log', 'meta', 'idcards', 'tasks', 'accessories', 'requests', 'msgs', 'waits'];
// الأنواع اللي اتضافت بعد 0.10: الجهاز اللي كان على نسخة أقدم بيجيبها من السحابة مرة من الأول (cloud.js)
export const NEW_STORES = ['tasks', 'accessories', 'requests', 'msgs', 'waits'];
// outbox: التعديلات اللي لسه مترفعتش على السحابة (بتفضل هنا لحد ما النت يرجع)
const ALL_STORES = [...STORES, 'outbox'];
// حاجات تخص الجهاز ده بس ومبتترفعش
export const LOCAL_META = new Set(['pinFails', 'seeded', 'sizesV2', 'cloud', 'solo', 'autoBackup', 'push']);
// الفهارس: بتخلي البحث سريع. لو اتضاف فهرس جديد بيتعمل لوحده على الأجهزة القديمة من غير ما البيانات تضيع
const INDEXES = { photos: ['dressId'], bookings: ['dressId', 'customerId'], payments: ['bookingId', 'customerId'], customers: ['phone'], idcards: ['customerId'], tasks: ['bookingId'] };

let dbp;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ALL_STORES) {
        const os = db.objectStoreNames.contains(s) ? req.transaction.objectStore(s) : db.createObjectStore(s, { keyPath: s === 'meta' ? 'key' : s === 'outbox' ? 'k' : 'id' });
        for (const ix of INDEXES[s] || []) if (!os.indexNames.contains(ix)) os.createIndex(ix, ix);
      }
    };
    // تاب تاني فاتح بنسخة أحدث: بنسيبله القاعدة، والتاب ده بيفتح من الأول
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); location.reload(); }; resolve(req.result); };
    req.onerror = () => reject(req.error);
    // تاب قديم لسه فاتح وماسك القاعدة
    req.onblocked = () => { const p = document.createElement('p'); p.className = 'dbwait'; p.textContent = 'البرنامج مفتوح في مكان تاني على نفس الجهاز. اقفليه عشان التحديث يكمل.'; document.body.append(p); };
  });
  return dbp;
}

const wrap = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

// كل تغيير بيتبلّغ للشاشات المفتوحة (وللتابات التانية على نفس الجهاز)
const bc = 'BroadcastChannel' in self ? new BroadcastChannel('dresscode') : null;
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(name) { listeners.forEach((fn) => fn(name)); bc?.postMessage(name); }

// مين عملت التعديل (بيتحدد من auth.js)، عشان يترفع باسمها هي بس
let actor = () => null;
export const setActor = (fn) => { actor = fn; };
const tracked = (name, key) => name !== 'outbox' && !(name === 'meta' && LOCAL_META.has(key));
// الأنواع اللي بتتعدّل من كذا جهاز: السطر بيفتكر شكل السجل قبل التعديل (base)، عشان يترفع اللي اتغير بس (merge.js).
// الصور لأ (ملفات كبيرة)، والدفعات والسجل بيتضافوا بس
const BASED = new Set(['dresses', 'bookings', 'customers', 'tasks', 'accessories', 'requests', 'msgs', 'waits', 'meta']);
const based = (name, key) => BASED.has(name) && !(name === 'meta' && key === 'visitPhoto');
const kOf = (name, id) => name + ':' + id;
const isRowOf = (k, row) => row === k || String(row).startsWith(k + '#');
const stamp = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// التعديل والسطر بتاعه في outbox بيتكتبوا مع بعض: يا الاتنين يا ولا واحد (البرنامج اتقفل في النص مثلاً).
// fn بياخد النسخة القديمة ويرجّع الجديدة، null = مسح، undefined = مفيش تغيير
async function change(name, id, fn) {
  const d = await open(), log = tracked(name, id), k = kOf(name, id);
  const tx = d.transaction(log ? [name, 'outbox'] : [name], 'readwrite');
  const os = tx.objectStore(name), box = log ? tx.objectStore('outbox') : null;
  const sid = actor();
  let value;
  await new Promise((res, rej) => {
    tx.oncomplete = res; tx.onabort = () => rej(tx.error || new Error('الحفظ وقف')); tx.onerror = () => rej(tx.error);
    os.get(id).onsuccess = (e) => {
      const old = e.target.result;
      try { value = fn(old); } catch (x) { rej(x); tx.abort(); return; }
      if (value === undefined) return;
      if (value === null) os.delete(id); else os.put(value);
      if (!box) return;
      box.get(k).onsuccess = (ev) => {
        const row = ev.target.result;
        const next = { k, store: name, id, sid, at: Date.now(), v: stamp() };
        if (based(name, id)) {
          if (row && row.sid && sid && row.sid !== sid) {
            // تعديل حد تاني لسه مترفعش: بيفضل لوحده باسمها زي ما كان، وده سطر جديد
            box.put({ ...row, k: `${k}#${row.v || stamp()}`, fz: true, val: old ?? null });
            next.base = old ?? null;
          } else if (!row) next.base = old ?? null;
          else if ('base' in row) next.base = row.base;
        }
        box.put(next);
      };
    };
  });
  if (value === undefined) return false;
  if (log) emit('outbox');
  emit(name);
  return true;
}
bc && (bc.onmessage = (e) => listeners.forEach((fn) => fn(e.data)));

export const db = {
  async all(name) { return wrap((await store(name)).getAll()); },
  async get(name, id) { return wrap((await store(name)).get(id)); },
  async byIndex(name, index, value) { return wrap((await store(name)).index(index).getAll(value)); },
  async put(name, value) { await change(name, name === 'meta' ? value.key : value.id, () => value); },
  async del(name, id) { await change(name, id, () => null); },
  // تعديل على آخر نسخة محفوظة (مش نسخة اتقرت من بدري). fn بترجّع السجل الجديد، أو undefined عشان مايتغيرش حاجة
  edit: change,
  // تعديلات جاية من السحابة: بتتحفظ من غير ما ترجع تترفع تاني
  async putRemote(name, value) { await wrap((await store(name, 'readwrite')).put(value)); },
  async delRemote(name, id) { await wrap((await store(name, 'readwrite')).delete(id)); },
  // تعديل على الجهاز بس (مبيترفعش)، ولو السجل اتمسح في النص مبيرجعش
  async patchRemote(name, id, fn) {
    const tx = (await open()).transaction(name, 'readwrite'), os = tx.objectStore(name);
    await new Promise((res, rej) => {
      tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error);
      os.get(id).onsuccess = (e) => { if (e.target.result) os.put(fn(e.target.result)); };
    });
  },
  // سجل جه من السيرفر: بيتكتب بس لو مفيش تعديل مستني عليه (حتى لو اتعمل واحنا بننزّل)، ولو مختلف فعلاً. بيرجع اتغير ولا لأ
  async applyRemote(name, id, rec, same = sameVal) {
    const tx = (await open()).transaction([name, 'outbox'], 'readwrite'), os = tx.objectStore(name), k = kOf(name, id);
    let hit = false;
    await new Promise((res, rej) => {
      tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error);
      tx.objectStore('outbox').getAllKeys(IDBKeyRange.bound(k, k + '\uffff')).onsuccess = (e) => {
        if (e.target.result.some((x) => isRowOf(k, x))) return;
        os.get(id).onsuccess = (ev) => {
          const old = ev.target.result;
          if (rec == null) { if (old) { os.delete(id); hit = true; } } else if (!old || !same(old, rec)) { os.put(rec); hit = true; }
        };
      };
    });
    return hit;
  },
  // تمن الشرا نزل من السيرفر. pending: على الفستان تعديل مستني، فبيتكتب بس لو التعديل مغيّرش التمن
  async costRemote(id, cost, pending = false) {
    const tx = (await open()).transaction(['dresses', 'outbox'], 'readwrite'), os = tx.objectStore('dresses'), box = tx.objectStore('outbox');
    let hit = false;
    await new Promise((res, rej) => {
      tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error);
      os.get(id).onsuccess = (e) => {
        const d = e.target.result;
        if (!d || (d.cost ?? null) === cost) return;
        box.get('dresses:' + id).onsuccess = (ev) => {
          const row = ev.target.result;
          if (row && (!pending || !row.base || (row.base.cost ?? null) !== (d.cost ?? null))) return;
          if (row) box.put({ ...row, base: { ...row.base, cost } });
          os.put({ ...d, cost }); hit = true;
        };
      };
    });
    return hit;
  },
  // سطر outbox خلص. rec = النسخة بعد الدمج (بتتكتب بس لو السجل متلمسش من ساعتها ومفيش تعديل تاني مستني عليه)
  async settle(it, rec) {
    const tx = (await open()).transaction([it.store, 'outbox'], 'readwrite'), box = tx.objectStore('outbox'), k = kOf(it.store, it.id);
    let wrote = false;
    await new Promise((res, rej) => {
      tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error);
      box.get(it.k).onsuccess = (e) => {
        const cur = e.target.result;
        if (!cur || cur.at !== it.at || cur.v !== it.v) return;
        box.delete(it.k);
        if (rec === undefined) return;
        box.getAllKeys(IDBKeyRange.bound(k, k + '\uffff')).onsuccess = (ev) => {
          if (ev.target.result.some((x) => isRowOf(k, x))) return;
          if (rec === null) tx.objectStore(it.store).delete(it.id); else tx.objectStore(it.store).put(rec);
          wrote = true;
        };
      };
    });
    return wrote;
  },
  async clearAll() { const d = await open(); await Promise.all(ALL_STORES.map((s) => wrap(d.transaction(s, 'readwrite').objectStore(s).clear()))); STORES.forEach(emit); },
  // استرجاع نسخة: المسح والكتابة مرة واحدة. لو وقف في النص كل حاجة بتفضل زي ما كانت
  async replaceAll(rows) {
    const tx = (await open()).transaction(ALL_STORES, 'readwrite');
    await new Promise((res, rej) => {
      tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error || new Error('الاسترجاع وقف في النص، ومفيش حاجة اتغيرت'));
      try { for (const s of ALL_STORES) { const os = tx.objectStore(s); os.clear(); for (const r of rows[s] || []) os.put(r); } } catch (e) { tx.abort(); rej(e); }
    });
    STORES.forEach(emit);
  },
  changed: emit,
  async meta(key, fallback = null) { const r = await this.get('meta', key); return r ? r.value : fallback; },
  async setMeta(key, value) { return this.put('meta', { key, value }); },
};

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
