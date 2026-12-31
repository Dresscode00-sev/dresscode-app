// قطع مشتركة لشاشات الحجوزات والرئيسية: صف الحجز، صورة الفستان، وزرار الواتساب السريع.
import { esc, icon, toast } from './ui.js';
import { db } from './db.js';
import { thumb } from './images.js';
import { dressSVG } from './art.js';
import { BSTATUS, isLate, pickupMissed, paymentsOf, summary, fillTemplate } from './bookings.js';
import { sendWA } from './wa.js';
import { short, rel, today } from './dates.js';
import { can, seesPeople } from './auth.js';
import { validPhone, normalizePhone } from './store.js';

// كل اللي الشاشة محتاجاه مرة واحدة: الفساتين والعملاء وصور الغلاف
export async function loadCtx() {
  const [ds, cs] = await Promise.all([db.all('dresses'), db.all('customers')]);
  const dresses = new Map(ds.map((d) => [d.id, d]));
  const customers = new Map(seesPeople() ? cs.map((c) => [c.id, c]) : []);
  const covers = new Map();
  await Promise.all(ds.filter((d) => d.photos?.length).map(async (d) => { const p = await db.get('photos', d.photos[0]); if (p) covers.set(d.id, p); }));
  return { dresses, customers, covers, urls: [] };
}

export function dressThumb(d, ctx) {
  const p = d && ctx.covers.get(d.id);
  if (p) { const u = thumb(p); ctx.urls.push(u); return `<img src="${u}" alt="" style="object-position:${p.focus?.x ?? 50}% ${p.focus?.y ?? 40}%" loading="lazy">`; }
  return dressSVG(d?.art || {});
}

export function statusPill(b) {
  if (isLate(b)) return '<span class="pill t-bad">متأخر</span>';
  if (pickupMissed(b)) return '<span class="pill t-bad">ميعاد الاستلام فات</span>';
  const st = BSTATUS[b.status];
  return `<span class="pill t-${st.tone}">${st.label}</span>`;
}

// صف حجز: بيفتح الحجز، وجنبه زرار واتساب برسالة مناسبة للموقف
export function rowHTML(b, ctx, { note = '', wa = '' } = {}) {
  const d = ctx.dresses.get(b.dressId), c = ctx.customers.get(b.customerId);
  // الخطوة الجاية من الصف على طول، لما ميعادها يبقى النهارده أو فات
  const act = !can('booking.handover') ? null
    : b.status === 'reserved' && b.pickup <= today() ? ['deliver', 'upload', 'سلّمي']
    : b.status === 'out' && b.kind !== 'sale' && b.ret <= today() ? ['receive', 'download', 'استلمي'] : null;
  const dates = b.kind === 'sale' ? `بيع · استلام ${short(b.pickup)}` : `${short(b.pickup)} ← ${short(b.ret)}`;
  return `<article class="brow st${isLate(b) ? ' is-late' : ''}">
    <div class="brow__img">${dressThumb(d, ctx)}</div>
    <div class="brow__b">
      ${seesPeople() ? `<a class="brow__a" href="#/booking/${b.id}"><b class="code">${esc(b.dressCode)}</b> <span>${esc(c?.name || 'من غير اسم')}</span></a>` : `<a class="brow__a" href="#/dress/${b.dressId}"><b class="code">${esc(b.dressCode)}</b> <span>${esc(d?.name || d?.type || '')}</span></a>`}
      <div class="brow__m">${icon('calendar')}<span>${dates}${b.event ? ` · المناسبة ${short(b.event)}` : ''}</span></div>
    </div>
    <div class="brow__e">
      ${statusPill(b)}
      <span class="brow__no">#${b.no}</span>
    </div>
    ${note || act || (wa && c?.phone) ? `<div class="brow__f"><div class="brow__n">${note}</div>
      ${wa && c?.phone ? `<button class="btn btn--wa btn--sm btn--icon" data-wa="${wa}" data-b="${b.id}" aria-label="ابعتي واتساب" title="ابعتي واتساب">${icon('wa')}</button>` : ''}
      ${act ? `<a class="btn btn--dark btn--sm" href="#/booking/${b.id}?do=${act[0]}">${icon(act[1])}${act[2]}</a>` : ''}
    </div>` : ''}
  </article>`;
}

// زرار الواتساب: بيجهّز الرسالة. لو الواتساب مربوط بتتراجع وتتبعت من هنا، وإلا المحادثة بتفتح جاهزة
export async function openWA(key, bookingId, ctx) {
  const b = await db.get('bookings', bookingId);
  const c = ctx.customers.get(b.customerId) || await db.get('customers', b.customerId);
  if (!c?.phone || !validPhone(normalizePhone(c.phone))) { toast('رقم العميلة مش مظبوط', 'bad'); return; }
  const sum = summary(b, await paymentsOf(b.id));
  const text = await fillTemplate(key, b, c, ctx.dresses.get(b.dressId), sum);
  if (await sendWA(c.phone, text, c.name)) (await import('./auto.js')).markSent(key, b).catch(() => {});
}

export const relTag = (s) => `<span class="rel">${rel(s)}</span>`;
