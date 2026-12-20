// قلب البرنامج: القايمة، التنقل بين الشاشات، والتحديث التلقائي.
import { $, icon, ripple, reduced } from './ui.js';
import { boot } from './store.js';
import { onChange } from './db.js';

export const VERSION = '0.2.0';

const NAV = [
  { id: '', label: 'الرئيسية', icon: 'home', tab: true },
  { id: 'dresses', label: 'الفساتين', icon: 'dress', tab: true },
  { id: 'bookings', label: 'الحجوزات', icon: 'calendar', tab: true },
  { id: 'customers', label: 'العملاء', icon: 'users', soon: true },
  { id: 'money', label: 'الفلوس', icon: 'cash', soon: true },
  { id: 'site', label: 'الموقع', icon: 'globe', tab: true },
  { id: 'settings', label: 'الإعدادات', icon: 'gear', tab: true },
];

const ROUTES = [
  [/^$/, () => import('./views/home.js')],
  [/^dresses$/, () => import('./views/dresses.js')],
  [/^dress\/(new|[\w-]+)$/, () => import('./views/dress.js')],
  [/^site$/, () => import('./views/site.js')],
  [/^settings$/, () => import('./views/settings.js')],
  [/^bookings$/, () => import('./views/bookings.js')],
  [/^booking\/(new|[\w-]+)$/, () => import('./views/booking.js')],
  [/^(customers|money)$/, () => import('./views/soon.js')],
];

function navHTML(cls) {
  return NAV.filter((n) => cls === 'navi' || n.tab).map((n) =>
    `<a class="${cls}" href="#/${n.id}" data-id="${n.id}">${icon(n.icon)}<span>${n.label}</span>${n.soon && cls === 'navi' ? '<em>قريب</em>' : ''}</a>`).join('');
}

let cleanup = null, token = 0;
async function route() {
  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  const my = ++token;
  const hit = ROUTES.find(([re]) => re.test(path)) || ROUTES[0];
  const params = path.match(hit[0]) || [];
  const mod = await hit[1]();
  if (my !== token) return;

  const first = path.split('/')[0];
  const top = first === 'dress' ? 'dresses' : first === 'booking' ? 'bookings' : first;
  document.querySelectorAll('.navi, .tab').forEach((a) => a.classList.toggle('is-on', a.dataset.id === top));
  const swap = async () => {
    cleanup?.(); cleanup = null;
    // كل شاشة بتاخد حاوية جديدة، عشان أحداث الشاشة اللي فاتت متفضلش شغالة
    const old = $('#view'), view = old.cloneNode(false);
    old.replaceWith(view);
    view.classList.remove('is-in'); void view.offsetWidth; view.classList.add('is-in');
    cleanup = (await mod.render(view, params, { navigate })) || null;
    $('#top-title').textContent = mod.title || '';
    document.title = `${mod.title ? mod.title + ' — ' : ''}Dress Code`;
  };
  if (document.startViewTransition && !reduced() && !document.hidden) {
    const vt = document.startViewTransition(swap);
    vt.ready.catch(() => {}); vt.finished.catch(() => {});
  } else await swap();
  scrollTo(0, 0);
}

export function navigate(to) { location.hash = '#/' + to; }

async function start() {
  $('#side-nav').innerHTML = navHTML('navi');
  $('#tabbar').innerHTML = navHTML('tab');
  $('#ver').textContent = 'نسخة ' + VERSION;
  ripple(document.body);
  await boot();
  addEventListener('hashchange', route);
  await route();
  // لو اتغيرت بيانات من تاب تاني نعيد الشاشة
  onChange(() => {});
  registerSW();
  try { await navigator.storage?.persist?.(); } catch {}
}

// التحديث التلقائي: كل ما ترفعي نسخة جديدة، البرنامج بيعرضها بزرار "حدّث دلوقتي"
async function registerSW() {
  if (!('serviceWorker' in navigator) || location.hostname === 'localhost' && !location.search.includes('sw')) return;
  const reg = await navigator.serviceWorker.register('sw.js');
  const show = (w) => {
    $('#update').hidden = false;
    $('#update-go').onclick = () => w.postMessage('skip');
  };
  if (reg.waiting) show(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) show(w); });
  });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  setInterval(() => reg.update(), 30 * 60 * 1000);
}

start();
