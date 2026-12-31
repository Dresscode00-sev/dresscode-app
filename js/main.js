// قلب البرنامج: القايمة، التنقل بين الشاشات، القفل والصلاحيات، والتحديث التلقائي.
import { $, esc, icon, ripple, reduced, modal, toast } from './ui.js';
import { boot } from './store.js';
import { initAuth, enabled, user, people, activePeople, usesPassword, PEOPLE, signedIn, can, canAny, onAuth, lock, startIdle } from './auth.js';
import { leaving, askLeave, setLeave } from './leave.js';
import { showLock, closeLock, avatar, changePinModal } from './lock.js';
import { showEntry, closeEntry, entryOpen } from './entry.js';
import { initShell, opened } from './shell.js';
import { initCloud, onCloud, syncNow, connected, cloudInfo, sendErrors } from './cloud.js';
import { initErrors, record } from './errors.js';
import { who } from './views/me.js';
import { forgetAdmin } from './remember.js';
import { initMotion, reveal } from './motion.js';
import { initQuick } from './quick.js';
import { initDates } from './datefield.js';
import { finishTrash } from './remove.js';
import { initSound, sound } from './sound.js';
import { initLink } from './link.js';
import { initWa } from './wa.js';
import { initAuto } from './auto.js';
import { initAutoBackup } from './autobackup.js';
import { initPush } from './push.js';
import { settings, feat, siteUrl } from './store.js';
import { onChange, db } from './db.js';
import { updateFirst, watchUpdates, applyIdle } from './update.js';
import { readCode } from './qr.js';
import { today } from './dates.js';
import { initAutoPub } from './autopub.js';

export const VERSION = '0.16.0';

// حالة المزامنة تحت في القايمة
const SYNC = {
  off: ['محفوظ على الجهاز', ''],
  syncing: ['بيزامن…', 'is-busy'],
  synced: ['متزامن مع السحابة', 'is-ok'],
  offline: ['من غير نت · هيترفع لما يرجع', 'is-off'],
  login: ['مستني حد يدخل برقمه', 'is-off'],
  pending: ['المحل مستني الموافقة · البيانات محفوظة على الجهاز', 'is-off'],
  suspended: ['المحل موقوف · كلمي الدعم', 'is-bad'],
  error: ['المزامنة واقفة', 'is-bad'],
};
let noted = 0;
function paintSync(s) {
  // تعديل اترفض أو رجع: بيتقال مرة واحدة، حتى لو سطر المزامنة مش باين (الموبايل)
  if (s.note && s.noteAt && s.noteAt !== noted && signedIn()) { noted = s.noteAt; toast(s.note, 'bad', 8000); }
  const el = document.getElementById('sync');
  if (!el) return;
  const [t, cls] = SYNC[s.phase] || SYNC.off;
  el.className = 'sync ' + cls;
  const extra = s.phase !== 'off' && s.pending ? ` · ${s.pending} لسه` : '';
  el.querySelector('span').textContent = t + extra;
  el.title = s.error || '';
}

// زرار الحساب: لو صفحة قديمة من الكاش مفيهاش الزرار، البرنامج بيعمله بنفسه
function meBtn(id) {
  let b = document.getElementById(id);
  if (b) return b;
  b = document.createElement('button');
  b.type = 'button'; b.id = id; b.hidden = true;
  b.className = id === 'me' ? 'me' : 'me me--top';
  b.setAttribute('aria-label', 'حسابي');
  if (id === 'me') document.querySelector('.side__foot')?.prepend(b);
  else document.querySelector('#top-title')?.after(b);
  b.addEventListener('click', () => navigate('me'));
  return b;
}

// لينك موقع الفساتين تحت في القايمة (بيفتح في المتصفح، حتى من برنامج الويندوز)
async function siteLink() {
  const url = await siteUrl(), old = document.getElementById('side-site');
  if (old) { if (url) old.href = url; old.hidden = !url; return; }
  const a = document.createElement('a');
  a.id = 'side-site'; a.className = 'side__site';
  a.href = url || '#'; a.hidden = !url; a.target = '_blank'; a.rel = 'noopener';
  a.innerHTML = `${icon('globe')}<span>موقع الفساتين</span><b aria-hidden="true">↗</b>`;
  const sync = document.getElementById('sync');
  if (sync) sync.before(a); else document.querySelector('.side__foot')?.append(a);
}

// الفلوس بتتفتح لأي حد معاه صلاحية فيها (اللي مش بتشوف الفلوس بتسجّل وتعدّ بس)
const MONEY = ['money.view', 'money.expense', 'money.withdraw', 'money.count'];
// perm: الصلاحية اللي لازم تبقى معاها عشان تشوف الشاشة. staff = صاحبة المحل بس
// تقفيل اليوم: للي بتشوف الفلوس أو بتعدّ الدرج
const DAY = ['money.view', 'money.count'];
const NAV = [
  { id: '', label: 'الرئيسية', icon: 'home', tab: true },
  { id: 'dresses', label: 'الفساتين', icon: 'dress', tab: true },
  { id: 'bookings', label: 'الحجوزات', icon: 'calendar', tab: true },
  { id: 'customers', label: 'العملاء', icon: 'users', tab: true, perm: 'customer.view' },
  // على الموبايل دول تحت زرار "المزيد". on: الشاشة بتظهر بس لو متشغلة من الإعدادات ← التحكم
  { id: 'requests', label: 'طلبات الموقع', icon: 'bell', perm: ['booking.create', 'booking.edit'], on: () => feat().req },
  { id: 'tasks', label: 'البروفات والتعديلات', icon: 'scissors', on: () => feat().fit },
  { id: 'scan', label: 'صوّري الكود', icon: 'qr', on: () => feat().qr && matchMedia('(pointer: coarse)').matches },
  { id: 'msgs', label: 'الرسايل', icon: 'wa', perm: ['settings', 'booking.edit', 'booking.create'], on: () => autoOn },
  { id: 'money', label: 'الفلوس', icon: 'cash', perm: MONEY },
  { id: 'site', label: 'الموقع', icon: 'globe', perm: 'site.edit' },
  { id: 'staff', label: 'الموظفين', icon: 'shield', perm: 'staff' },
  { id: 'cloud', label: 'السحابة', icon: 'cloud', perm: 'staff' },
  // الشكل بتاع الجهاز لأي حد، وباقي التبويبات بصلاحية الإعدادات (جوه الشاشة)
  { id: 'settings', label: 'الإعدادات', icon: 'gear' },
];

const ROUTES = [
  [/^$/, () => import('./views/home.js')],
  [/^dresses$/, () => import('./views/dresses.js')],
  [/^dress\/(new)$/, () => import('./views/dress.js'), 'dress.edit'],
  [/^dress\/([\w-]+)$/, () => import('./views/dress.js')],
  [/^site$/, () => import('./views/site.js'), 'site.edit'],
  [/^settings$/, () => import('./views/settings.js')],
  [/^bookings$/, () => import('./views/bookings.js')],
  [/^booking\/(new)$/, () => import('./views/booking.js'), 'booking.create'],
  [/^booking\/([\w-]+)$/, () => import('./views/booking.js'), PEOPLE],
  [/^customers$/, () => import('./views/customers.js'), 'customer.view'],
  [/^customer\/([\w-]+)$/, () => import('./views/customer.js'), 'customer.view'],
  [/^money$/, () => import('./views/money.js'), MONEY],
  [/^day$/, () => import('./views/day.js'), DAY],
  [/^report$/, () => import('./views/report.js'), 'money.view'],
  [/^bulk$/, () => import('./views/bulk.js'), 'dress.edit'],
  [/^staff(?:\/(new|[\w-]+))?$/, () => import('./views/staff.js'), 'staff'],
  [/^cloud$/, () => import('./views/cloud.js'), 'staff'],
  [/^me$/, () => import('./views/me.js')],
  [/^tasks$/, () => import('./views/tasks.js')],
  [/^accessories$/, () => import('./views/accessories.js')],
  [/^scan$/, () => import('./views/scan.js')],
  [/^msgs$/, () => import('./views/msgs.js'), ['settings', 'booking.edit', 'booking.create']],
  [/^requests$/, () => import('./views/requests.js'), ['booking.create', 'booking.edit']],
];

const okPerm = (p) => !p || (Array.isArray(p) ? canAny(p) : can(p));
let autoOn = false;
const allowed = (n) => okPerm(n.perm) && (!n.on || n.on());
const link = (cls, n) => `<a class="${cls}" href="#/${n.id}" data-id="${n.id}">${icon(n.icon)}<span>${n.label}</span></a>`;
function navHTML(cls) {
  const list = NAV.filter(allowed);
  if (cls === 'navi') return list.map((n) => link(cls, n)).join('');
  const tabs = list.filter((n) => n.tab), more = list.filter((n) => !n.tab);
  // لو مفيش غير شاشة واحدة زيادة بتبقى زرار لوحدها بدل "المزيد"
  if (more.length === 1) { tabs.push(more[0]); more.length = 0; }
  $('#tabbar').style.gridTemplateColumns = `repeat(${tabs.length + (more.length ? 1 : 0)},1fr)`;
  return tabs.map((n) => link(cls, n)).join('') + (more.length ? `<button type="button" class="tab tab--more" id="more" aria-expanded="false" aria-controls="more-sheet" data-more="${more.map((n) => n.id).join(' ')}">${icon('grid')}<span>المزيد</span></button>
    <div class="more" id="more-sheet" hidden>${more.map((n) => link('more__a', n)).join('')}</div>` : '');
}

// زرار المزيد على الموبايل
let moreOff = null;
function wireMore() {
  moreOff?.();
  const btn = $('#more'), sheet = $('#more-sheet');
  if (!btn) { moreOff = null; return; }
  const close = () => { if (sheet.hidden) return; sheet.classList.add('is-out'); btn.setAttribute('aria-expanded', 'false'); setTimeout(() => { sheet.hidden = true; sheet.classList.remove('is-out'); }, reduced() ? 0 : 180); };
  btn.addEventListener('click', () => { if (sheet.hidden) { sheet.hidden = false; btn.setAttribute('aria-expanded', 'true'); sheet.querySelector('a')?.focus(); } else close(); });
  sheet.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  const down = (e) => { if (!sheet.hidden && !e.target.closest('#more, #more-sheet')) close(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
  moreOff = () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
}

function buildNav() {
  $('#side-nav').innerHTML = navHTML('navi');
  $('#tabbar').innerHTML = navHTML('tab');
  wireMore();
  // زرار حسابي ظاهر للكل (حتى من غير رقم سري): فيه الإيميل والنسخة الاحتياطي والخروج
  const u = who();
  const sub2 = connected() ? (cloudInfo()?.email || 'متربط بالسحابة') : (u?.role === 'owner' ? 'صاحبة المحل' : 'موظفة');
  for (const id of ['#me', '#me-top']) {
    const b = meBtn(id.slice(1));
    b.hidden = !u;
    if (u) b.innerHTML = id === '#me'
      ? `${avatar(u, 'ava--sm')}<span><b>${esc(u.name)}</b><small class="ltr-ok">${esc(sub2)}</small></span>${icon('user')}`
      : avatar(u, 'ava--sm');
  }
}

// القايمة بتتبني من جديد لو حاجة اتشغلت أو اتقفلت من التحكم، ورقم الطلبات الجديدة بيتكتب جنبها
let navSig = '', reqN = -1;
async function badges() {
  if (!signedIn()) return;
  const s = await settings(); autoOn = s.auto.on;
  const sig = JSON.stringify([s.feat, autoOn]);
  if (navSig && sig !== navSig) { buildNav(); const id = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]; document.querySelectorAll('.navi, .tab, .more__a').forEach((a) => a.classList.toggle('is-on', a.dataset.id === id)); }
  navSig = sig;
  const n = s.feat.req && canAny(['booking.create', 'booking.edit']) ? (await db.all('requests')).filter((r) => r.status === 'new').length : 0;
  document.querySelectorAll('.nb').forEach((b) => b.remove());
  if (n) for (const a of document.querySelectorAll('[data-id="requests"], #more')) a.insertAdjacentHTML('beforeend', `<b class="nb">${n}</b>`);
  // طلب جديد وصل والبرنامج مفتوح
  if (reqN >= 0 && n > reqN) { sound('hello'); toast(n - reqN === 1 ? 'طلب حجز جديد من الموقع' : 'طلبات حجز جديدة من الموقع', 'info', 6000); }
  reqN = n;
}
let badgeT; onChange((n) => { if (n === 'meta') siteLink().catch(() => {});
  if (n === 'requests' || n === 'meta') { clearTimeout(badgeT); badgeT = setTimeout(() => badges().catch(() => {}), 200); } });

const first0 = (p) => p.split('/')[0] || 'home';
// الشاشة وقعت: بدل صفحة فاضية، رسالة واضحة وزرار يجرب تاني. الخطأ اتسجل في سجل الأخطاء
function crashed(view, e) {
  const net = /fetch|import|module/i.test(String(e?.message || ''));
  view.innerHTML = `<div class="empty deny st">${icon('alert')}<h2>الشاشة دي مفتحتش</h2><p>${net ? 'غالباً النت فصل وإحنا بنحمّل نسخة جديدة. اتأكدي من النت وجربي تاني.' : 'حصلت مشكلة في البرنامج واتسجلت عشان تتصلح. بياناتك سليمة.'}</p>
    <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn btn--dark" data-reload>${icon('refresh')}جربي تاني</button><a class="btn btn--ghost" href="#/">${icon('home')}الرئيسية</a></div></div>`;
  view.querySelector('[data-reload]').addEventListener('click', () => location.reload());
}

function deny(view, mod) {
  view.innerHTML = `<div class="empty deny st">${icon('lock')}<h2>الشاشة دي مش ليكي</h2><p>محتاجة صلاحية من صاحبة المحل عشان تفتحيها.</p><a class="btn btn--dark" href="#/">${icon('home')}الرئيسية</a></div>`;
  return mod;
}

let cleanup = null, token = 0, was = null, at = '';
const DETAIL = /^(dress|booking|customer)\/|^staff\/./;
async function route(calm = false) {
  calm = calm === true; // بيتنده من hashchange كمان
  if (!signedIn()) return; // مقفول: شاشة الدخول أو القفل هي اللي ظاهرة
  if (location.hash.startsWith('#/d/')) { const { id } = readCode(location.hash); history.replaceState(null, '', '#/' + (id ? 'dress/' + id : 'dresses')); } // لينك الليبل المختصر
  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  // شاشة فيها شغل متحفظش: تحديث أو قفل ورجوع مابيمسحهاش، والخروج منها بيسأل الأول
  const lv = leaving();
  if (lv && $('#view').childElementCount) {
    const to = location.hash;
    if (to === at) { if (okPerm((ROUTES.find(([re]) => re.test(path)) || ROUTES[0])[2])) return; }
    else { history.replaceState(null, '', at); if (await askLeave(lv)) { setLeave(null); location.hash = to; } return; }
  }
  at = location.hash;
  const my = ++token;
  const hit = ROUTES.find(([re]) => re.test(path)) || ROUTES[0];
  const params = path.match(hit[0]) || [];
  const ok = okPerm(hit[2]);
  let mod;
  try { mod = ok ? await hit[1]() : { title: 'مش مسموح' }; } catch (e) { record(e, first0(path)); mod = { title: 'حصلت مشكلة', render: (v) => crashed(v, e) }; }
  if (my !== token) return;

  const first = path.split('/')[0];
  const top = { dress: 'dresses', bulk: 'dresses', accessories: 'dresses', booking: 'bookings', customer: 'customers', report: 'money', day: 'money' }[first] || first;
  document.querySelectorAll('#me, #me-top').forEach((b) => b.classList.toggle('is-on', first === 'me'));
  document.querySelectorAll('.navi, .tab, .more__a').forEach((a) => a.classList.toggle('is-on', a.dataset.id === top));
  $('#more')?.classList.toggle('is-on', $('#more').dataset.more.split(' ').includes(top));
  // اتجاه الحركة: داخلة على تفاصيل، راجعة لورا، أو شاشة جنب شاشة
  const deep = DETAIL.test(path), dir = was === null ? '' : deep && !was.deep ? 'in' : !deep && was.deep ? 'out' : 'side';
  was = { deep };
  const y = scrollY;
  const swap = async () => {
    cleanup?.(); cleanup = null;
    // كل شاشة بتاخد حاوية جديدة، عشان أحداث الشاشة اللي فاتت متفضلش شغالة
    const old = $('#view'), view = old.cloneNode(false);
    old.replaceWith(view);
    view.classList.remove('is-in'); void view.offsetWidth;
    // حركة الدخول مرة واحدة بس: أي تحديث بعدها بيحصل في مكانه من غير ما الشاشة تتحرك
    if (!calm) { view.classList.add('is-in'); setTimeout(() => view.classList.remove('is-in'), 1600); }
    if (ok) {
      try {
        const off = (await mod.render(view, params, { navigate })) || null;
        // شاشة بطيئة خلصت بعد ما فتحت غيرها: بتقفل اللي شغّلته وماتلمسش الشاشة الجديدة
        if (my !== token) { off?.(); return; }
        cleanup = off;
      } catch (e) { record(e, first); if (my !== token) return; crashed(view, e); }
    } else deny(view);
    if (calm) { view.querySelectorAll('.st').forEach((n) => n.classList.remove('st')); scrollTo(0, y); } else reveal(view);
    $('#top-title').textContent = mod.title || '';
    document.title = `${mod.title ? mod.title + ' — ' : ''}Dress Code`;
  };
  if (calm) { await swap(); return; }
  if (document.startViewTransition && !reduced() && !document.hidden) {
    const root = document.documentElement;
    root.dataset.nav = dir;
    let began = false;
    const vt = document.startViewTransition(() => { began = true; return swap(); });
    // النافذة متغطية والمتصفح مش بيرسم: منستناش الحركة، الشاشة تفتح على طول
    setTimeout(() => { if (!began) vt.skipTransition(); }, 400);
    vt.ready.catch(() => {}); vt.finished.catch(() => {}).finally(() => { if (my === token) delete root.dataset.nav; });
  } else await swap();
  scrollTo(0, 0);
}

// اليوم اتغير والبرنامج مفتوح: "النهارده" والمتأخرين بيتحسبوا من جديد، من غير ما نقطع شغل حد
let theDay = today();
function newDay() {
  if (today() === theDay || !signedIn() || leaving() || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
  theDay = today(); route(true);
}

export function navigate(to) { location.hash = '#/' + to; }

// شاشة الدخول واحدة (entry.js): يوزر وباسورد لصاحبة المحل.
// لو فيه موظفين بتظهر الأسامي الأول (lock.js): الموظفة برقمها، وصاحبة المحل بترجع لشاشة الدخول.
function signInScreen() {
  const o = people().find((u) => u.role === 'owner');
  if (!enabled() || (activePeople().length === 1 && usesPassword(o))) return showEntry();
  return showLock({ owner: usesPassword(o) ? () => showEntry({ back: { text: 'اختيار الاسم', go: signInScreen } }) : null });
}
let shown = '', inId = '', held = '';
const wipeView = () => { cleanup?.(); cleanup = null; shown = ''; $('#view').innerHTML = ''; };
// قفل لوحده وفي شغل متحفظش: الشاشة بتستنى تحت القفل لنفس الشخص بس. حد تاني دخل؟ بتتمسح
function letIn() {
  const id = who()?.id || '';
  if (held && held !== id) { setLeave(null); wipeView(); }
  held = ''; inId = id;
}
async function gate() {
  if (signedIn()) { closeLock(); closeEntry(); letIn(); }
  else if (entryOpen()) return; // بيدخل دلوقتي: البيانات وهي بتنزل متفتحش شاشة الأسامي فوقيها
  if (!signedIn()) {
    if (inId && leaving()) held = inId; else if (!held) wipeView();
    inId = '';
    await signInScreen();
    if (!signedIn()) return; // اللي فتح الشاشة هو اللي هيكمّل
    letIn();
  }
  opened();
  autoOn = (await settings()).auto.on; navSig = '';
  buildNav(); badges().catch(() => {});
  // نفس الشخص بنفس الصلاحيات والبيانات بس اتحدثت في الخلفية: الشاشة المفتوحة متتحركش
  const u = who(), sig = JSON.stringify([u?.id, u?.role, u?.perms, enabled()]);
  const calm = sig === shown && !!$('#view').children.length; shown = sig;
  if (!calm) await route();
  else if (/^#\/(staff|me|cloud)\/?(\?|$)/.test(location.hash) && !$('#modal').open) await route(true);
  finishTrash().catch((e) => record(e, 'trash'));
}

// الموبايل: من غير حاجات المتصفح (قايمة الضغطة الطويلة على الصور واللينكات)
function appFeel() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input, textarea, .can-sel')) e.preventDefault(); });
  document.addEventListener('dragstart', (e) => e.preventDefault());
}

async function start() {
  initErrors(VERSION, sendErrors);
  initShell();
  $('#ver').textContent = 'نسخة ' + VERSION;
  siteLink().catch(() => {});
  // شباك الويندوز بيسأل قبل ما يتقفل: في حاجة لسه متحفظتش؟
  window.dcLeaving = () => { const m = leaving(); return m ? { title: String(m.title || ''), text: String(m.text || '') } : null; };
  ripple(document.body);
  initMotion(); initQuick(); initDates(); initSound(); initLink(); initWa(); appFeel();
  await updateFirst(); // قبل أي حاجة: مفيش بيانات بتتقرا بنسخة قديمة لو فيه أحدث
  await boot();
  await initAuth();
  if (enabled() && !user()) forgetAdmin();
  await initCloud();
  onCloud(paintSync);
  initAuto(); initAutoPub(); initAutoBackup(); initPush();
  document.getElementById('sync')?.addEventListener('click', () => syncNow());
  for (const id of ['me', 'me-top']) { const b = document.getElementById(id); if (b) b.addEventListener('click', () => navigate('me')); else meBtn(id); }
  addEventListener('hashchange', route);
  // الدوسة على لينك بتسأل قبل ما العنوان يتغير، عشان زرار الرجوع يفضل مظبوط
  document.addEventListener('click', async (e) => {
    const a = e.target.closest?.('a[href^="#/"]'), lv = a && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && leaving();
    if (!lv || a.getAttribute('href') === location.hash) return;
    e.preventDefault(); if (await askLeave(lv)) { setLeave(null); location.hash = a.getAttribute('href'); }
  });
  // أي دخول أو خروج: القايمة والشاشة بيتعملوا من جديد على حسب الصلاحيات
  // البرنامج اتقفل: لوحة المحلات متفضلش مفتوحة للي هتمسك الجهاز بعدها
  let inside = signedIn();
  onAuth(() => { const now = signedIn(); if (now !== inside) { inside = now; sound(now ? 'hello' : 'lock'); if (!now) document.querySelectorAll('dialog[open]').forEach((d) => d.close()); } if (enabled() && !user()) { forgetAdmin(); if (!leaving()) applyIdle(); } gate(); });
  startIdle();
  setInterval(newDay, 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) newDay(); });
  // أول شاشة من الإعدادات: مرة واحدة أول ما البرنامج يفتح
  if (!sessionStorage.getItem('dc.started')) {
    sessionStorage.setItem('dc.started', '1');
    const st = window.dcPrefs?.get().start;
    if (st && location.hash.length < 3) history.replaceState(null, '', '#/' + st);
  }
  // قبل الدخول: عشان الجهاز الجديد يشتغل أوفلاين ويجيله التحديث وهو لسه على شاشة الدخول
  watchUpdates().catch(() => {});
  // جاية من لوحة المحلات: نفس شاشة الدخول، بس الدخول بيودّي على اللوحة
  if (new URLSearchParams(location.search).has('admin')) {
    history.replaceState(null, '', location.pathname + location.hash);
    showEntry({ admin: true, back: { text: 'البرنامج', go: gate } });
  } else await gate();
  try { await navigator.storage?.persist?.(); } catch {}
}

start();
