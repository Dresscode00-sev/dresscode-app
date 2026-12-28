// أدوات صغيرة للشاشات: أيقونات، تنبيهات، نوافذ، وأنيميشن.
import { sound } from './sound.js';

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('no-motion');

const P = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  dress: '<path d="M9 2.5v3.5l-1.2 3 2 1.5L5 21.5h14l-4.8-11 2-1.5-1.2-3V2.5"/><path d="M9.6 6q2.4 1.6 4.8 0M8 21.5q1.5-5 4-10.5 2.5 5.5 4 10.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-5-6.7"/>',
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9v.01M18 15v.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
  star: '<path d="M12 3l2.7 5.6 6.2.9-4.5 4.4 1 6.1L12 17.3 6.6 20l1-6.1L3.1 9.5l6.2-.9z"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/>',
  back: '<path d="M9 6l6 6-6 6"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  desktop: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  wa: '<path d="M3 21l1.6-4.8A8.5 8.5 0 1 1 8 19.6z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-1.8-1-.9.8a4 4 0 0 1-2.4-2.4l.8-.9-1-1.8z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>',
  grip: '<path d="M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01"/>',
  map: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4.5 4.5 0 0 1-.5 9.5z"/>',
  devices: '<rect x="2" y="4" width="14" height="10" rx="1.5"/><path d="M6 18h6M9 14v4"/><rect x="16" y="9" width="6" height="11" rx="1.5"/>',
  erase: '<path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 15v2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M9 8l-4 4 4 4M5 12h10"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>',
  user: '<circle cx="12" cy="8" r="4.2"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="M11.2 11.8L20 3M16.5 6.5l2.5 2.5M14 9l2 2"/>',
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  crown: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM21 14v.01M21 18v3h-3M14 21h.01"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  shield: '<path d="M12 2.8l7.5 3v5.6c0 4.7-3.2 8.4-7.5 9.8-4.3-1.4-7.5-5.1-7.5-9.8V5.8z"/><path d="M8.8 12l2.2 2.2 4.4-4.6"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="3.5"/>',
};
// علامة تيك توك: نفس النوتة متكررة 3 مرات (سماوي وأحمر وأبيض فوقهم) زي اللوجو الأصلي
const TT = '<path d="M12.53.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>';
export const icon = (name, cls = '') => name === 'tiktok'
  ? `<span class="tt-ico ${cls}" aria-hidden="true">${`<svg viewBox="0 0 24 24">${TT}</svg>`.repeat(3)}</span>`
  : `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;

// تنبيه صغير بيطلع تحت
// act: زرار جوه التنبيه زي "رجّعي"، ومعاه خط بيوري الوقت الفاضل
export function toast(text, tone = 'ok', ms = 2600, act = null) {
  sound(act ? 'away' : tone === 'bad' ? 'bad' : tone === 'info' ? 'info' : 'done');
  const t = document.createElement('div');
  t.className = `toast toast--${tone}`;
  t.innerHTML = `${icon(tone === 'bad' ? 'alert' : tone === 'info' ? 'info' : 'check')}<span>${esc(text)}</span>`;
  const out = () => { clearTimeout(tm); if (t.classList.contains('is-out')) return; t.classList.add('is-out'); setTimeout(() => t.remove(), reduced() ? 0 : 300); };
  if (act) {
    t.classList.add('toast--act'); t.style.setProperty('--ms', ms + 'ms');
    const b = document.createElement('button'); b.type = 'button'; b.textContent = act.label;
    b.addEventListener('click', () => { out(); act.run(); });
    t.append(b, document.createElement('i'));
  }
  $('#toasts').appendChild(t);
  const tm = setTimeout(out, ms);
  lift();
}
// التنبيه فوق أي نافذة مفتوحة (النافذة في طبقة لوحدها فوق الصفحة كلها)
function lift() {
  const b = $('#toasts'); if (!b?.childElementCount || !b.showPopover) return;
  try { b.popover = 'manual'; if (b.matches(':popover-open')) b.hidePopover(); b.showPopover(); } catch { /* المتصفح قديم: بيفضل مكانه */ }
}

// نافذة: بترجع Promise بالنتيجة
let live = null;
export function modal(html, setup) {
  live?.end(); // نافذة لسه بتتقفل أو اتنسيت مفتوحة: بتخلص دلوقتي بدل ما تقفل اللي بعدها
  // كل نافذة بتاخد حاوية جديدة، عشان أحداث النافذة اللي قبلها متشتغلش فيها
  const dlg = $('#modal'), old = $('#modal-in'), box = old.cloneNode(false);
  old.replaceWith(box);
  box.innerHTML = html;
  return new Promise((resolve) => {
    const me = { v: null, t: 0, end() { if (live !== me) return; live = null; clearTimeout(me.t); dlg.classList.remove('is-closing'); resolve(me.v); } };
    live = me;
    // دوستين ورا بعض: أول واحدة بس هي اللي بتتحسب
    const done = (v) => { if (me.t || live !== me) return; me.v = v; dlg.classList.add('is-closing'); me.t = setTimeout(() => { if (live !== me) return; dlg.close(); me.end(); }, reduced() ? 0 : 180); };
    // تحديد كلام بالماوس وسابته برة النافذة: دي مش دوسة برة
    let out = true;
    dlg.onpointerdown = (e) => { out = e.target === dlg; };
    dlg.onclick = (e) => { if (e.target === dlg && out) done(null); };
    dlg.oncancel = (e) => { e.preventDefault(); done(null); };
    dlg.onclose = () => { if (!dlg.open) me.end(); }; // اتقفلت من برة (قفل البرنامج)
    setup?.(box, done);
    if (!dlg.open) dlg.showModal();
    sound('open'); lift();
  });
}

export function confirmBox(title, text, { ok = 'أيوه', tone = 'bad' } = {}) {
  return modal(`<h3 class="modal__t">${esc(title)}</h3><p class="modal__p">${esc(text)}</p>
    <div class="modal__acts"><button class="btn btn--${tone === 'bad' ? 'danger' : 'gold'}" data-ok>${esc(ok)}</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => { $('[data-ok]', box).onclick = () => done(true); $('[data-no]', box).onclick = () => done(false); });
}

// إعادة رسم هادية: البيانات اتغيرت والشاشة هي هي، فمفيش داعي الكروت تدخل والأرقام تعدّ من الأول
let quiet = false;
export function still(fn) { quiet = true; try { return fn(); } finally { quiet = false; } }

// تبويبات الصفحة: tabBar بيرسم الزراير، وtabs بيشغّلها. كل قسم عليه data-pane، والتبويب المفتوح بيتكتب في الرابط
export const tabBar = (list) => `<div class="set-tabs" role="tablist">${list.map(([k, l, ic, n]) => `<button type="button" class="chip" role="tab" data-tab="${k}">${icon(ic)}${l}${n ? ` <b>${n}</b>` : ''}</button>`).join('')}</div>`;
export function tabs(el, base, cur, on) {
  const keys = $$('[data-tab]', el).map((b) => b.dataset.tab);
  let moved = false; // الحركة مع الدوسة بس، مش مع كل إعادة رسم
  const go = (k) => {
    $$('[data-tab]', el).forEach((b) => { const y = b.dataset.tab === k; b.classList.toggle('is-on', y); b.setAttribute('aria-selected', y); if (y) b.parentElement.scrollTo?.({ left: b.offsetLeft - b.parentElement.clientWidth / 2 + b.offsetWidth / 2, behavior: reduced() ? 'auto' : 'smooth' }); });
    $$('[data-pane]', el).forEach((p) => { p.hidden = p.dataset.pane !== k; p.classList.toggle('pane-in', moved && !p.hidden); });
  };
  const first = keys.includes(cur) ? cur : keys[0];
  go(first); moved = true;
  $('.set-tabs', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    go(b.dataset.tab); history.replaceState(null, '', `#/${base}?t=${b.dataset.tab}`); on?.(b.dataset.tab);
  });
  return go;
}
export const askedTab = () => new URLSearchParams(location.hash.split('?')[1] || '').get('t');

// أرقام بتعد لحد قيمتها
export function countUp(el, to, { dur = 900, fmt = (n) => Math.round(n).toLocaleString('ar-EG-u-nu-latn') } = {}) {
  if (reduced() || quiet) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = fmt(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// موجة لمسة على الزراير
export function ripple(root) {
  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.btn, .chip, .navi, .tab');
    if (!b || reduced()) return;
    const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2;
    const w = document.createElement('span');
    w.className = 'rpl';
    w.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
    b.appendChild(w);
    w.addEventListener('animationend', () => w.remove(), { once: true });
  });
}

// العناصر بتدخل ورا بعض
export function stagger(el, sel = '.st') {
  el.classList.toggle('is-calm', quiet);
  if (quiet) { $$(sel, el).forEach((n) => n.classList.remove('st')); return; }
  $$(sel, el).forEach((n, i) => n.style.setProperty('--i', Math.min(i, 14)));
}
