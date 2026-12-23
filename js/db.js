// تخزين على الجهاز (IndexedDB): البرنامج شغال حتى من غير نت.
// المزامنة مع السحابة فوق الطبقة دي: كل تعديل بيتسجل في outbox، وcloud.js بيرفعه وبيجيب تعديلات الأجهزة التانية.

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
async function queue(name, key) {
  if (name === 'outbox' || (name === 'meta' && LOCAL_META.has(key))) return;
  await wrap((await store('outbox', 'readwrite')).put({ k: name + ':' + key, store: name, id: key, sid: actor(), at: Date.now() }));
  emit('outbox');
}
bc && (bc.onmessage = (e) => listeners.forEach((fn) => fn(e.data)));

export const db = {
  async all(name) { return wrap((await store(name)).getAll()); },
  async get(name, id) { return wrap((await store(name)).get(id)); },
  async byIndex(name, index, value) { return wrap((await store(name)).index(index).getAll(value)); },
  async put(name, value) { const r = await wrap((await store(name, 'readwrite')).put(value)); await queue(name, name === 'meta' ? value.key : value.id); emit(name); return r; },
  async del(name, id) { await wrap((await store(name, 'readwrite')).delete(id)); await queue(name, id); emit(name); },
  // تعديلات جاية من السحابة: بتتحفظ من غير ما ترجع تترفع تاني
  async putRemote(name, value) { await wrap((await store(name, 'readwrite')).put(value)); },
  async delRemote(name, id) { await wrap((await store(name, 'readwrite')).delete(id)); },
  async clearAll() { const d = await open(); await Promise.all(ALL_STORES.map((s) => wrap(d.transaction(s, 'readwrite').objectStore(s).clear()))); STORES.forEach(emit); },
  changed: emit,
  async meta(key, fallback = null) { const r = await this.get('meta', key); return r ? r.value : fallback; },
  async setMeta(key, value) { return this.put('meta', { key, value }); },
};

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
