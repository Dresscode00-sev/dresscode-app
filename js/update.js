// التحديث إجباري قبل ما البرنامج يفتح: لو فيه نسخة جديدة بتنزل وتتثبت الأول، وبعدها شاشة الدخول.
// من غير نت، أو لو السيرفر مردش بسرعة، البرنامج بيفتح بالنسخة اللي على الجهاز عشان الشغل ميقفش.
import { $, esc } from './ui.js';
import { leaving, askLeave, setLeave } from './leave.js';
import { cloudWindow, dressArt, brandRow } from './shell.js';

const CHECK = 7000;        // أقصى وقت نستنى فيه رد "فيه نسخة جديدة؟"
const INSTALL = 120000;    // أقصى وقت للتنزيل قبل ما نفتح بالنسخة القديمة
const wait = (ms, v) => new Promise((r) => setTimeout(r, ms, v));

// الدايرة: بتستخدم هنا وفي شاشة التحقق من الحساب (entry.js)
export const busyHTML = (id, title, text) => `
  <div class="busy" id="${id}" role="status" aria-live="polite">
    <div class="busy__ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="busy__t" cx="60" cy="60" r="52"/><circle class="busy__v" cx="60" cy="60" r="52" pathLength="100"/></svg>
      <img src="assets/icon-192.png" alt="" width="58" height="58"></div>
    <h2 class="busy__h">${title}</h2>
    <p class="busy__p">${esc(text)}</p>
  </div>`;
// pct = null: لسه مش عارفين هياخد قد إيه، فالدايرة بتلف
export function setBusy(box, { title, text, pct = null }) {
  if (!box) return;
  box.classList.toggle('is-spin', pct === null);
  box.style.setProperty('--p', pct === null ? 28 : Math.max(2, Math.min(100, pct)));
  if (title != null) $('.busy__h', box).innerHTML = title;
  if (text != null) $('.busy__p', box).textContent = text;
}

let el = null;
function screen(state) {
  if (!el) {
    el = document.createElement('div');
    el.className = 'lock entry';
    el.innerHTML = `${cloudWindow()}${dressArt()}<div class="lock__side"><div class="lock__in">${brandRow()}<section class="lock__step">${busyHTML('up-b', '', '')}</section></div></div>`;
    document.body.appendChild(el);
    document.documentElement.classList.add('locked');
  }
  setBusy($('#up-b', el), state);
}
// الفستان اترسم خلاص هنا، فشاشة الدخول بتظهر بعدها على طول من غير السبلاش تاني
function hide() { if (!el) return; document.documentElement.classList.add('no-splash'); el.remove(); el = null; document.documentElement.classList.remove('locked'); }

const TITLE = 'بينزل <em>تحديث</em>', NOTE = 'ثواني والبرنامج يفتح بالنسخة الجديدة';

// ---------- شباك الويندوز نفسه (electron-updater) ----------
async function shellUpdate() {
  const sh = window.dcShell;
  if (!sh?.checkUpdate || !navigator.onLine) return;
  let over = false;
  sh.onUpdate?.((s) => over || screen(s.state === 'install'
    ? { title: 'بيتثبت <em>التحديث</em>', text: 'البرنامج هيقفل ويفتح لوحده', pct: 100 }
    : { title: TITLE, text: NOTE, pct: s.pct ?? null }));
  await sh.checkUpdate().catch(() => {}); // لو فيه تحديث البرنامج بيقفل ويفتح لوحده، والسطر ده مش بيخلص
  over = true; // البرنامج فتح: خبر متأخر ميغطيش على الشاشة
}

// ---------- نسخة البرنامج (service worker) ----------
let reg = null, reloading = false;
const canSW = () => 'serviceWorker' in navigator && !(location.hostname === 'localhost' && !location.search.includes('sw'));

function apply(w) {
  return new Promise((res) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } }, { once: true });
    w.postMessage('skip');
    setTimeout(res, 10000);
  });
}
// بترجع النسخة الجديدة بعد ما تتثبت، أو null
async function pending() {
  if (reg.waiting) return reg.waiting;
  if (!navigator.onLine && !reg.installing) return null;
  if (!reg.installing) await Promise.race([reg.update().catch(() => {}), wait(CHECK)]);
  const w = reg.installing;
  if (!w) return reg.waiting;
  screen({ title: TITLE, text: NOTE });
  const ok = await Promise.race([
    new Promise((res) => { const f = () => { if (w.state === 'installed') res(true); else if (w.state === 'redundant') res(false); }; w.addEventListener('statechange', f); f(); }),
    wait(INSTALL, false),
  ]);
  return ok ? reg.waiting || w : null;
}

export async function updateFirst() {
  // الفحص سريع في العادي، فالشاشة بتظهر بس لو طوّل
  const t = setTimeout(() => el || screen({ title: 'لحظة <em>واحدة</em>', text: 'بنشوف لو فيه نسخة جديدة' }), 900);
  try {
    await shellUpdate();
    // أول زيارة مفيش نسخة قديمة تتحدث
    if (canSW() && navigator.serviceWorker.controller) {
      reg = await navigator.serviceWorker.getRegistration();
      const w = reg && await pending();
      if (w) { clearTimeout(t); screen({ title: TITLE, text: NOTE, pct: 100 }); await apply(w); if (reloading) await new Promise(() => {}); }
    }
  } catch { /* التحديث ميمنعش الشغل */ }
  clearTimeout(t); hide();
}

// البرنامج مقفول ومحدش شغال: النسخة اللي نزلت في الخلفية بتتطبق من غير ما حد يدوس حاجة
export const applyIdle = () => { if (!leaving() && reg?.waiting && navigator.serviceWorker.controller) apply(reg.waiting); };

// والبرنامج مفتوح: الشغل ميتقطعش، بيظهر زرار "حدّث دلوقتي"، ولو متداسش التحديث بينزل إجباري الفتحة الجاية
export async function watchUpdates() {
  if (!canSW()) return;
  reg = await navigator.serviceWorker.register('sw.js');
  const show = (w) => { $('#update').hidden = false; $('#update-go').onclick = async () => { const m = leaving(); if (m && !(await askLeave(m))) return; setLeave(null); apply(w); }; };
  if (reg.waiting && navigator.serviceWorker.controller) show(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) show(w); });
  });
  setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
}
