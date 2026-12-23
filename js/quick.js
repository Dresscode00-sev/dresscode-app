// دوّري في كل حاجة: فستان أو عميلة أو حجز أو شاشة، من مكان واحد. (Ctrl+K على الكمبيوتر)
import { esc, icon, $, reduced } from './ui.js';
import { dresses, statusOf, normalizePhone } from './store.js';
import { can, canAny, signedIn } from './auth.js';
import { feat } from './store.js';
import { loadCtx, dressThumb } from './bookui.js';
import { allBookings, isActive, isLate, BSTATUS } from './bookings.js';
import { short } from './dates.js';

let dlg, data, items = [], at = 0;
const norm = (s) => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));

function actions() {
  return [
    can('booking.create') && ['حجز جديد', 'calendar', 'booking/new'],
    can('dress.edit') && ['فستان جديد', 'dress', 'dress/new'],
    can('customer.view') && ['العملاء', 'users', 'customers'],
    ['مواعيد النهارده', 'clock', 'bookings?v=today'],
    ['التقويم', 'calendar', 'bookings?v=cal'],
    ['الفساتين المتاحة', 'check', 'dresses?s=available'],
    can('money.view') && ['تقرير الفساتين', 'chart', 'report'],
    feat().wait && canAny(['booking.create', 'booking.edit']) && ['قايمة الانتظار', 'clock', 'bookings?v=wait'],
    can('dress.edit') && ['فساتين كتير بصورهم', 'image', 'bulk'],
    feat().qr && ['صوّري كود فستان', 'qr', 'scan'],
    feat().fit && ['البروفات والتعديلات', 'scissors', 'tasks'],
    feat().acc && ['الإكسسوارات', 'crown', 'accessories'],
    can('settings') && ['التحكم: الرسايل والإشعارات والنسخ', 'sliders', 'settings?t=ctl'],
    ['لون البرنامج وحجم الخط', 'eye', 'settings?t=look'],
    can('settings') && ['العملة وبيانات المحل', 'cash', 'settings?t=shop'],
    can('settings') && ['رسايل الواتساب', 'wa', 'settings?t=msgs'],
    ['حسابي', 'user', 'me'],
  ].filter(Boolean).map(([t, ic, to]) => ({ t, ic, to }));
}
function find(v) {
  const x = norm(v.trim());
  const acts = actions().filter((a) => !x || norm(a.t).includes(x));
  if (!x) return [['روحي على', acts.slice(0, 6)]];
  const digits = normalizePhone(x).replace(/^20/, '');
  const { ds, ctx, bs } = data;
  const D = ds.filter((d) => [d.code, d.name, d.color, d.type].some((k) => norm(k).includes(x))).slice(0, 5)
    .map((d) => ({ t: d.code, s: [d.name, d.type, d.sizes?.length && 'مقاس ' + d.sizes.join('، ')].filter(Boolean).join(' · '), img: dressThumb(d, ctx), pill: statusOf(d.status), to: 'dress/' + d.id }));
  const hitC = (c) => c && (norm(c.name).includes(x) || (digits.length >= 3 && c.phone?.includes(digits)));
  const C = can('customer.view') ? [...ctx.customers.values()].filter(hitC).slice(0, 5)
    .map((c) => ({ t: c.name || 'من غير اسم', s: '0' + String(c.phone || '').replace(/^20/, ''), ltr: 1, ic: 'user', to: 'customer/' + c.id })) : [];
  const B = bs.filter((b) => String(b.no) === x.replace('#', '') || norm(b.dressCode).includes(x) || hitC(ctx.customers.get(b.customerId)))
    .sort((a, b) => isActive(b) - isActive(a) || b.createdAt - a.createdAt).slice(0, 5)
    .map((b) => ({ t: `حجز #${b.no}`, s: `${ctx.customers.get(b.customerId)?.name || ''} · ${b.dressCode} · ${short(b.pickup)}`, ic: 'calendar', pill: isLate(b) ? { tone: 'bad', label: 'متأخر' } : BSTATUS[b.status], to: 'booking/' + b.id }));
  return [['الحجوزات', B], ['الفساتين', D], ['العملاء', C], ['شاشات', acts.slice(0, 4)]].filter((g) => g[1].length);
}
function paint(v) {
  const g = find(v); items = g.flatMap((x) => x[1]); at = 0;
  let i = 0;
  $('.qk__l', dlg).innerHTML = items.length ? g.map(([h, l]) => `<h4>${h}</h4>${l.map((r) => `<a class="qk__i" role="option" id="qk-${i}" href="#/${r.to}" style="--i:${i}" data-i="${i++}">${r.img ? `<span class="qk__img">${r.img}</span>` : `<span class="qk__ic">${icon(r.ic)}</span>`}<span class="qk__t"><b${r.img ? ' class="code"' : ''}>${esc(r.t)}</b>${r.s ? `<small${r.ltr ? ' dir="ltr"' : ''}>${esc(r.s)}</small>` : ''}</span>${r.pill ? `<span class="pill t-${r.pill.tone}">${r.pill.label}</span>` : ''}</a>`).join('')}`).join('')
    : `<div class="empty" style="padding:34px 10px">${icon('search')}<p style="margin:0">مفيش نتيجة لـ "${esc(v)}"</p></div>`;
  mark();
}
function mark() {
  dlg.querySelectorAll('.qk__i').forEach((n) => { const on = +n.dataset.i === at; n.classList.toggle('is-at', on); n.setAttribute('aria-selected', on); if (on) n.scrollIntoView({ block: 'nearest' }); });
  $('input', dlg).setAttribute('aria-activedescendant', items.length ? 'qk-' + at : '');
}
function close() {
  if (!dlg?.open || dlg.classList.contains('is-closing')) return;
  dlg.classList.add('is-closing');
  setTimeout(() => { dlg.close(); dlg.classList.remove('is-closing'); }, reduced() ? 0 : 160);
}
export async function openQuick() {
  if (!signedIn() || dlg?.open || document.querySelector('dialog[open]')) return;
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'qk'; dlg.setAttribute('aria-label', 'دوّري في كل حاجة');
    dlg.innerHTML = `<label class="qk__s">${icon('search')}<input type="search" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="qk-l" placeholder="كود فستان، اسم عميلة، رقم حجز…" aria-label="دوّري"><button type="button" class="qk__x" aria-label="اقفلي">✕</button></label><div class="qk__l" id="qk-l" role="listbox"></div>`;
    document.body.append(dlg);
    dlg.addEventListener('input', (e) => paint(e.target.value));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('.qk__i, .qk__x')) close(); });
    dlg.addEventListener('pointermove', (e) => { const n = e.target.closest('.qk__i'); if (n && +n.dataset.i !== at) { at = +n.dataset.i; mark(); } });
    dlg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; mark(); } }
      if (e.key === 'Enter' && items[at]) { e.preventDefault(); location.hash = '#/' + items[at].to; close(); }
    });
  }
  const [ds, ctx, bs] = await Promise.all([dresses(), loadCtx(), allBookings()]);
  data = { ds, ctx, bs };
  $('input', dlg).value = '';
  paint('');
  dlg.showModal(); $('input', dlg).focus();
}
export function initQuick() {
  const mk = (cls, html) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.innerHTML = html; b.setAttribute('aria-label', 'دوّري في كل حاجة'); b.addEventListener('click', openQuick); return b; };
  $('#side-nav')?.before(mk('qk-side', `${icon('search')}<span>دوّري</span><kbd>Ctrl K</kbd>`));
  $('#me-top')?.before(mk('qk-top', icon('search')));
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); openQuick(); } });
}
