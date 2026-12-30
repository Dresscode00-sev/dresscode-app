// طلبات الحجز اللي العميلات بعتوها من موقع الفساتين. الطلب مابيقفلش الفستان: إنتي اللي بتأكدي.
import { esc, icon, $, stagger, still, toast, tabBar, tabs, askedTab } from '../ui.js';
import { db, onChange } from '../db.js';
import { conflicts, fillRequest } from '../bookings.js';
import { loadCtx, dressThumb } from '../bookui.js';
import { settings } from '../store.js';
import { sendWA } from '../wa.js';
import { can, user } from '../auth.js';
import { markReq } from '../auto.js';
import { rel, fmt, addDays, today } from '../dates.js';

export const title = 'طلبات الموقع';
const ago = (t) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.floor(m / 60)} ساعة` : new Date(t).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' }); };
export async function render(el) {
  let tab = askedTab() || 'new';
  async function paint() {
    const s = await settings(), ctx = await loadCtx(), all = (await db.all('requests')).sort((a, b) => b.at - a.at);
    const fresh = all.filter((r) => r.status === 'new'), old = all.filter((r) => r.status !== 'new').slice(0, 60);
    const card = async (r) => {
      const d = ctx.dresses.get(r.dressId), past = r.event < today(), pick = addDays(r.event, -s.pickupBefore), end = addDays(r.event, s.returnAfter + s.cleanDays);
      const busy = r.status === 'new' && d ? await conflicts(r.dressId, pick < today() ? today() : pick, end) : [];
      const twin = fresh.filter((x) => x.id !== r.id && x.dressId === r.dressId && Math.abs(new Date(x.event) - new Date(r.event)) / 864e5 <= s.pickupBefore + s.returnAfter + s.cleanDays);
      const known = [...ctx.customers.values()].find((c) => c.phone === r.phone);
      return `<section class="card st rq"><span class="rq__i">${d ? dressThumb(d, ctx) : ''}</span><div class="rq__b"><div class="rq__h"><b>${esc(r.name)}</b><small>${ago(r.at)}</small></div>
        <p><b class="code">${esc(d?.code || r.code)}</b> ليوم ${fmt(r.event)} <span class="rel">${rel(r.event)}</span></p>
        <p dir="ltr" class="rq__p">${esc('+' + r.phone)}</p>${r.note ? `<p class="rq__n">"${esc(r.note)}"</p>` : ''}
        ${known ? `<p class="hint">عميلة عندك قبل كده: <a href="#/customer/${known.id}">${esc(known.name)}</a></p>` : ''}
        ${r.status === 'new' ? `${past ? '<p class="hint bad">اليوم ده عدّى</p>' : !d ? '<p class="hint bad">الفستان اتمسح من البرنامج</p>' : ['sold', 'damaged'].includes(d.status) ? `<p class="hint bad">الفستان ${d.status === 'sold' ? 'اتباع' : 'متسجل تالف'}</p>` : busy.length ? `<p class="hint bad">الفستان اتحجز في الأيام دي بعد الطلب (حجز #${busy[0].no})</p>` : twin.length ? `<p class="hint bad">في طلب تاني على نفس الفستان في نفس الأيام: ${esc(twin.map((x) => x.name).join('، '))}</p>` : '<p class="hint" style="color:var(--ok)">الفستان لسه فاضي في الأيام دي</p>'}
        <div class="wa-acts">${can('booking.create') && !past && d && d.status !== 'sold' ? `<a class="btn btn--gold btn--sm" href="#/booking/new?req=${r.id}">${icon('calendar')}احجزيه</a>` : ''}<button class="btn btn--wa btn--sm" data-chat="${r.id}">${icon('wa')}كلميها</button><button class="btn btn--ghost btn--sm" data-nope="${r.id}">اعتذري</button><button class="btn btn--ghost btn--sm" data-hide="${r.id}">شيليه</button></div>`
          : `<p class="hint">${r.status === 'done' ? `اتحجز ✓ ${r.bookingId ? `<a href="#/booking/${r.bookingId}">افتحي الحجز</a>` : ''}` : r.status === 'no' ? 'اعتذرتي' : 'اتشال'}${r.by ? ` · ${esc(r.by)}` : ''}</p>`}</div></section>`;
    };
    el.innerHTML = `<div class="head"><div><h1>طلبات الموقع</h1><p>${s.feat.req ? 'الفستان مابيتقفلش غير لما تحجزيه إنتي.' : 'استقبال الطلبات مقفول دلوقتي.'}</p></div>${can('settings') ? `<div class="head__acts"><a class="btn btn--ghost" href="#/settings?t=ctl">${icon('sliders')}التحكم</a></div>` : ''}</div>
      ${tabBar([['new', 'جديدة', 'bell', fresh.length], ['old', 'اللي فات', 'check', 0]])}
      <div data-pane="new" class="rqs">${(await Promise.all(fresh.map(card))).join('') || `<div class="empty">${icon('globe')}<p>مفيش طلبات جديدة.</p></div>`}</div>
      <div data-pane="old" class="rqs">${(await Promise.all(old.map(card))).join('') || `<div class="empty">${icon('globe')}<p>لسه مفيش.</p></div>`}</div>`;
    tabs(el, 'requests', tab, (k) => { tab = k; }); stagger(el);
  }
  await paint();
  const close = async (id, status) => { const r = await db.get('requests', id); await db.put('requests', { ...r, status, doneAt: Date.now(), by: user()?.name || 'الأدمن' }); };
  el.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-chat]'), n = e.target.closest('[data-nope]'), h = e.target.closest('[data-hide]');
    if (c) { const r = await db.get('requests', c.dataset.chat); if (await sendWA(r.phone, await fillRequest('reqGot', r), r.name)) await markReq(r); }
    if (n) { const r = await db.get('requests', n.dataset.nope); if (await sendWA(r.phone, await fillRequest('reqNo', r), r.name)) { await close(r.id, 'no'); toast('اتسجل الاعتذار'); } }
    if (h) { await close(h.dataset.hide, 'hidden'); toast('اتشال من الجديد'); }
  });
  let tm;
  const off = onChange((n) => { if (['requests', 'bookings'].includes(n)) { clearTimeout(tm); tm = setTimeout(async () => { if (!el.isConnected) return; await still(paint); el.querySelectorAll('.st').forEach((x) => x.classList.remove('st')); }, 200); } });
  return () => { clearTimeout(tm); off(); };
}
