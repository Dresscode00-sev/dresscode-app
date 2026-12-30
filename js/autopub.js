// النشر لوحده: الأيام المحجوزة بتنزل على الموقع بعد أي حجز أو إلغاء بدقيقتين من غير ما حد يدوس حاجة.
//
// - settings.pub.days: الأيام المحجوزة بس (والفستان اللي اتباع أو اتلف بيختفي). settings.pub.all: كل التعديلات كمان.
// - بيشتغل من أي جهاز داخل عليه حد معاه "تعديل الموقع" ومفتاح GitHub مفتوح. جهازين مع بعض؟ التاني بيلاقي الموقع محدّث ومابيعملش حاجة.
// - لو المحل على السحابة: مابينشرش غير والبيانات متزامنة، عشان جهاز قديم مايفضّيش يوم محجوز.
import { db, onChange } from './db.js';
import { settings, markDirty } from './store.js';
import { toast } from './ui.js';
import { getGithub, enabled, user, can, onAuth } from './auth.js';
import { connected, pulledLately, onCloud, PUB_HOLD } from './cloud.js';
import { publish, publishDays, daysOf } from './publish.js';
import { today } from './dates.js';

const QUIET = 2 * 60e3, LONGEST = 10 * 60e3, GAP = 6 * 60e3; // GAP: جيت هاب بيبني الموقع حوالي 10 مرات في الساعة
const RETRY = [60e3, 5 * 60e3, 15 * 60e3, 30 * 60e3];
const LS = 'dc.pub';
const read = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } };
const write = (o) => { try { localStorage.setItem(LS, JSON.stringify({ ...read(), ...o })); } catch { /* المساحة مليانة */ } };

let state = { st: 'idle', err: '', at: 0 };
const subs = new Set();
export const pubState = () => state;
export const onPub = (fn) => { subs.add(fn); fn(state); return () => subs.delete(fn); };
const set = (o) => { state = { ...state, ...o }; subs.forEach((f) => f(state)); };

let first = 0, due = 0, next = 0, fails = 0, busy = false;
export function pubKick(ms = QUIET) { const now = Date.now(); first ||= now; due = Math.min(now + ms, first + LONGEST); }
const fresh = () => !connected() || pulledLately();

// بترجع اللي حصل: '' = مفيش حاجة مطلوبة، 'wait' = يستنى، 'done' = راجع أو نشر
export async function pubNow() {
  const s = await settings(), p = s.pub;
  if (!p.days && !p.all) { set({ st: 'off', err: '' }); return ''; }
  if ((enabled() && !user()) || !can('site.edit')) return 'wait';
  if (localStorage.getItem(PUB_HOLD)) { set({ st: 'hold', err: '' }); return ''; }
  if (!(await db.meta('publishedAt', null))) { set({ st: 'never', err: '' }); return ''; }
  if (!navigator.onLine || !fresh()) { set({ st: 'wait', err: '' }); return 'wait'; }
  const full = p.all && await db.meta('siteDirty', false);
  const list = full ? null : await daysOf(s), sig = full ? '' : `${today()}|${JSON.stringify(list)}`;
  if (!full && read().sig === sig) { set({ st: 'ok', err: '', at: read().at || 0 }); return 'done'; }
  const gh = await getGithub();
  if (!gh.token) { set({ st: gh.locked ? 'locked' : 'nokey', err: '' }); return 'wait'; }
  set({ st: 'busy' });
  const r = full ? await publish(gh) : await publishDays(gh, list);
  if (r.changed !== false) next = Date.now() + GAP; // بعد نشرة فعلية بس
  // فستان ظاهر في البرنامج ومش على الموقع خالص (زي تالف اتصلّح): محتاج صوره وكلامه، يعني نشر كامل
  if (r?.missing && !(await db.meta('siteDirty', false))) await markDirty();
  const at = r?.changed === false ? read().at || 0 : Date.now();
  write({ sig: full ? `${today()}|${JSON.stringify(await daysOf(s))}` : sig, at });
  set({ st: 'ok', err: '', at }); return 'done';
}
async function tick() {
  const now = Date.now();
  if (busy || !due || now < due || now < next) return;
  busy = true; const was = due;
  try {
    const run = () => pubNow();
    // شباكين مفتوحين على نفس الجهاز: واحد بس
    const r = navigator.locks ? await navigator.locks.request('dc.pub', { ifAvailable: true }, (l) => (l ? run() : 'wait')) : await run();
    fails = 0;
    if (r === 'wait' && ['locked', 'nokey'].includes(state.st)) next = Math.max(next, Date.now() + 60e3);
    if (r !== 'wait' && due === was) { due = 0; first = 0; } else if (r !== 'wait') first = 0;
  } catch (e) {
    next = Date.now() + RETRY[Math.min(fails, RETRY.length - 1)]; fails++;
    set({ st: fails >= 3 ? 'bad' : 'retry', err: e.message || 'النت وقع' });
    if (fails === 3) toast('الموقع مابيتحدّثش لوحده: ' + state.err, 'bad', 7000);
  } finally { busy = false; }
}
export function initAutoPub() {
  onChange((n) => { if (['bookings', 'dresses', 'meta', 'meta-remote'].includes(n)) pubKick(); });
  let ph = ''; onCloud((s) => { if (s.phase !== ph) { ph = s.phase; if (ph === 'synced') pubKick(); } });
  onAuth(() => { if (state.st === 'locked') next = 0; pubKick(20e3); }); // المفتاح ممكن يكون اتفتح
  pubKick(20e3);
  setInterval(tick, 15e3);
  setInterval(() => pubKick(), 3 * 3600e3); // اليوم بيتغير
}

const when = (t) => new Date(t).toLocaleString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' });
// سطر الحالة: في التحكم وفي صفحة الموقع. [نوع، كلام]
export function pubLine(s, x = state) {
  if (!s.pub.days && !s.pub.all) return ['mute', 'مقفول. الموقع بيتحدّث لما تدوسي "انشري" بس.'];
  return {
    never: ['info', 'محتاج أول نشر بإيدك من صفحة الموقع، وبعدها هيكمّل لوحده.'],
    nokey: ['info', 'محتاج تربطي البرنامج بـ GitHub مرة واحدة من صفحة الموقع ← النشر.'],
    locked: ['info', 'مستني مفتاح النشر يتفتح. هيتفتح مع أول دخول بالباسورد أو الرقم السري.'],
    hold: ['bad', 'واقف: الجهاز ده اتفصل عن السحابة أو رجعت عليه نسخة قديمة. راجعي الحجوزات، ودوسي "انشري دلوقتي" من صفحة الموقع عشان يكمّل.'],
    wait: ['info', 'مستني النت أو المزامنة تخلص، وهيحدّث الموقع لوحده.'],
    busy: ['info', 'بيحدّث الموقع دلوقتي…'],
    retry: ['info', `النشر ماكملش، وهيجرب تاني لوحده. ${x.err}`],
    bad: ['bad', `الموقع مابيتحدّثش: ${x.err}`],
  }[x.st] || ['ok', x.at ? `الموقع محدّث. آخر تحديث لوحده ${when(x.at)}.` : 'شغال. أي حجز بينزل على الموقع بعد دقيقتين تقريباً.'];
}
