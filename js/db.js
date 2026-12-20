// تخزين على الجهاز (IndexedDB): البرنامج شغال حتى من غير نت.
// المزامنة مع السحابة هتتضاف فوق الطبقة دي من غير ما الشاشات تتغير.

const NAME = 'dresscode';
const VERSION = 3;
// idcards: صور البطايق لوحدها، عشان متتقريش مع أي حاجة تانية ومتطلعش على الموقع أبداً
export const STORES = ['dresses', 'photos', 'customers', 'bookings', 'payments', 'log', 'meta', 'idcards'];
// الفهارس: بتخلي البحث سريع. لو اتضاف فهرس جديد بيتعمل لوحده على الأجهزة القديمة من غير ما البيانات تضيع
const INDEXES = { photos: ['dressId'], bookings: ['dressId', 'customerId'], payments: ['bookingId', 'customerId'], customers: ['phone'], idcards: ['customerId'] };

let dbp;
function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) {
        const os = db.objectStoreNames.contains(s) ? req.transaction.objectStore(s) : db.createObjectStore(s, { keyPath: s === 'meta' ? 'key' : 'id' });
        for (const ix of INDEXES[s] || []) if (!os.indexNames.contains(ix)) os.createIndex(ix, ix);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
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
bc && (bc.onmessage = (e) => listeners.forEach((fn) => fn(e.data)));

export const db = {
  async all(name) { return wrap((await store(name)).getAll()); },
  async get(name, id) { return wrap((await store(name)).get(id)); },
  async byIndex(name, index, value) { return wrap((await store(name)).index(index).getAll(value)); },
  async put(name, value) { const r = await wrap((await store(name, 'readwrite')).put(value)); emit(name); return r; },
  async del(name, id) { await wrap((await store(name, 'readwrite')).delete(id)); emit(name); },
  async meta(key, fallback = null) { const r = await this.get('meta', key); return r ? r.value : fallback; },
  async setMeta(key, value) { return this.put('meta', { key, value }); },
};

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
