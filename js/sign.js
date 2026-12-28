// توقيع العميلة على الشاشة (موبايل أو ماوس). بيتحفظ خطوط (SVG) مع نسخة من الشروط والأرقام اللي وقّعت عليها.
// لو الحجز اتغير بعدها (سعر، فستان، ميعاد) التوقيع القديم مابيحسبش، والبرنامج بيطلب واحد جديد.
import { esc, icon, $, modal, toast } from './ui.js';
import { db } from './db.js';
import { settings, money, log } from './store.js';
import { summary, paymentsOf } from './bookings.js';
import { DEFAULT_TERMS } from './receipt.js';
import { fmt } from './dates.js';
import { user, can } from './auth.js';
import { accText } from './acc.js';
import { planRows } from './payplan.js';

// الأقساط كنص واحد. من غير تقسيط = فاضي، عشان التوقيعات اللي قبلها تفضل سارية
const planOf = (b) => (b.plan || []).filter((x) => Number(x.amount) > 0).map((x) => `${x.date}:${Number(x.amount)}`).sort().join('|');
const snapOf = (b) => ({ plan: planOf(b), dress: b.dressId, price: Number(b.price) || 0, ins: Number(b.insurance) || 0, pickup: b.pickup, ret: b.ret || '', cust: b.customerId || '', acc: (b.acc || []).map((a) => `${a.id}:${a.qty}`).sort().join('|') });
const LATER = new Set(['cust', 'acc']); // اتضافوا بعدين: التوقيع القديم من غيرهم بيفضل ساري
// مقارنة بند بند: السيرفر بيرجّع البيانات بترتيب تاني، فمقارنة النص كله كانت هتقول "اتعدل" وهو زي ما هو
const same = (x, y) => !!x && Object.keys(y).every((k) => (LATER.has(k) && !(k in x)) || (x[k] ?? '') === (y[k] ?? ''));
export const signed = (b) => !!b.sign?.d && same(b.sign.snap, snapOf(b));
export const signStale = (b) => !!b.sign?.d && !signed(b);
export const canSign = () => can('booking.handover') || can('booking.edit');
export const signSVG = (g) => `<svg class="sgn" viewBox="0 0 ${Number(g.w) || 300} ${Number(g.h) || 150}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="توقيع العميلة"><path d="${esc(String(g.d).replace(/[^MLl0-9.,\s-]/g, ''))}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export async function signFlow(id) {
  if (!canSign()) { toast('محتاجة صلاحية من صاحبة المحل', 'bad'); return false; }
  const b = await db.get('bookings', id), s = await settings(), c = await db.get('customers', b.customerId);
  const m = summary(b, await paymentsOf(id)), $m = (n) => money(n, s.currency), sale = b.kind === 'sale';
  const terms = String(s.receiptTerms ?? DEFAULT_TERMS), inst = planRows(b, m.due).rows.filter((r) => r.left);
  const r = await modal(`<div class="sg"><h3 class="modal__t">${icon('pen')} ${esc(c?.name || 'العميلة')}، راجعي ووقّعي</h3>
    <div class="sg__i"><div><span>الفستان</span><b class="code">${esc(b.dressCode)}</b></div>${sale ? '' : `<div><span>الاستلام والرجوع</span><b>${fmt(b.pickup, { day: 'numeric', month: 'short' })} ← ${fmt(b.ret, { day: 'numeric', month: 'short' })}</b></div>`}<div><span>${sale ? 'التمن' : 'الإيجار'}</span><b>${$m(m.total)}</b></div><div><span>الباقي</span><b>${$m(m.due)}</b></div>${sale ? '' : `<div><span>التأمين</span><b>${$m(m.insReq)}</b></div>`}${b.acc?.length ? `<div><span>معاه</span><b>${esc(accText(b.acc))}</b></div>` : ''}</div>
    ${inst.length ? `<p class="sg__q"><b>مواعيد الباقي:</b> ${inst.map((r) => `${fmt(r.date, { day: 'numeric', month: 'long' })} ${$m(r.left)}`).join('، ')}</p>` : ''}
    ${sale ? '' : `<ol class="sg__t">${terms.split('\n').map((x) => x.trim()).filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`}
    <div class="sg__p"><svg id="sg-s" aria-label="مكان التوقيع"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span id="sg-h">وقّعي هنا بصباعك</span></div>
    <div class="modal__acts" style="margin-top:14px"><button class="btn btn--gold" data-ok disabled>${icon('check')}موافقة على الشروط</button><button class="btn btn--ghost" data-clr>امسحي</button><button class="btn btn--ghost" data-no>بعدين</button></div></div>`,
  (box, done) => {
    const svg = $('#sg-s', box), path = $('path', svg), ok = $('[data-ok]', box);
    let d = '', on = false, x0 = 0, y0 = 0, len = 0;
    const pt = (e) => { const q = svg.getBoundingClientRect(); return [Math.round((e.clientX - q.left) * 10) / 10, Math.round((e.clientY - q.top) * 10) / 10]; };
    const draw = () => { path.setAttribute('d', d); $('#sg-h', box).hidden = !!d; ok.disabled = len < 60; };
    svg.addEventListener('pointerdown', (e) => { e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch { /* */ } on = true; [x0, y0] = pt(e); d += `M${x0} ${y0}l.1 0`; draw(); });
    svg.addEventListener('pointermove', (e) => { if (!on) return; const [x, y] = pt(e), k = Math.hypot(x - x0, y - y0); if (k < 1.6 || d.length > 24000) return; d += `L${x} ${y}`; len += k; x0 = x; y0 = y; draw(); });
    for (const n of ['pointerup', 'pointercancel']) svg.addEventListener(n, () => { on = false; });
    $('[data-clr]', box).onclick = () => { d = ''; len = 0; draw(); };
    $('[data-no]', box).onclick = () => done(null);
    ok.onclick = () => { const q = svg.getBoundingClientRect(); done({ d, w: Math.round(q.width), h: Math.round(q.height) }); };
  });
  if (!r) return false;
  const now = await db.get('bookings', id); if (!now) return false; // ممكن يكون اتعدل من جهاز تاني وهي بتوقّع
  if (!same(snapOf(now), snapOf(b))) { toast('الحجز اتعدل من جهاز تاني دلوقتي. راجعوه ووقّعوا تاني', 'bad', 5000); return false; }
  const sign = { ...r, at: Date.now(), name: c?.name || '', by: user()?.name || '', terms: sale ? '' : terms, snap: snapOf(now) };
  await db.edit('bookings', id, (cur) => (cur ? { ...cur, sign, updatedAt: Date.now() } : undefined)); await log('booking', id, `العميلة وقّعت · حجز ${now.no}`);
  toast('التوقيع اتحفظ مع العقد');
  return true;
}
