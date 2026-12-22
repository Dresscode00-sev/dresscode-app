// سجل أخطاء البرنامج: أي خطأ بيحصل بيتسجل على الجهاز، ولو المحل على السحابة بيتبعت للأدمن.
// بيتبعت الرسالة ومكانها في الكود ونسخة البرنامج والشاشة بس. أي رقم طويل (تليفون، بطاقة) أو إيميل بيتشال قبل ما يتحفظ.
const KEY = 'dc.errors';
const MAX = 40;
let version = '?', sender = null, timer = null;

const clean = (t, n) => String(t ?? '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
  .replace(/[0-9٠-٩]{6,}/g, '[#]')
  .replace(/(https?:\/\/[^/\s)]+)/g, '')
  .slice(0, n);

const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const write = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l.slice(-MAX))); } catch { /* المساحة مليانة */ } };

// شاشة الحجز /booking/<id> بتتسجل booking بس، من غير الـ id
const route = () => (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home').slice(0, 40);

export function record(err, where = '') {
  const m = clean(err?.message || err?.reason?.message || err, 300);
  if (!m || /ResizeObserver loop|Load failed|Failed to fetch|NetworkError|AbortError/i.test(m)) return;
  const s = clean(err?.stack || '', 1200);
  const r = (where || route()).slice(0, 40);
  const l = read();
  const same = l.find((x) => x.m === m && x.r === r && x.v === version && !x.sent);
  if (same) { same.n = Math.min(1000, (same.n || 1) + 1); same.t = Date.now(); }
  else l.push({ t: Date.now(), v: version, r, m, s, a: navigator.userAgent.slice(0, 120), n: 1 });
  write(l);
  flushSoon();
}

export const errors = () => read();
export const clearErrors = () => write([]);

function flushSoon() { clearTimeout(timer); timer = setTimeout(flush, 4000); }
export async function flush() {
  if (!sender) return;
  const l = read(), todo = l.filter((x) => !x.sent);
  if (!todo.length) return;
  try { if (await sender(todo)) { todo.forEach((x) => { x.sent = 1; }); write(l); } } catch { /* المرة الجاية */ }
}

export function initErrors(v, send) {
  version = v; sender = send;
  addEventListener('error', (e) => record(e.error || e.message));
  addEventListener('unhandledrejection', (e) => record(e.reason));
  addEventListener('online', flushSoon);
  flushSoon();
}
