import { esc, icon, countUp, stagger, $ } from '../ui.js';
import { dresses, STATUSES, money, settings } from '../store.js';
import { db, onChange } from '../db.js';
import { allBookings, isActive, isLate, pickupMissed, syncAll } from '../bookings.js';
import { loadCtx, rowHTML, openWA } from '../bookui.js';
import { today, addDays, rel } from '../dates.js';
import { can, enabled, user } from '../auth.js';

export const title = 'الرئيسية';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'صباح الخير' : h < 18 ? 'مساء الخير' : 'مساء النور'; };

export async function render(el) {
  const paint = async () => {
    const all = await dresses();
    const s = await settings();
    const by = Object.fromEntries(STATUSES.map((x) => [x.id, all.filter((d) => d.status === x.id).length]));
    const live = all.filter((d) => d.status !== 'sold');
    const value = live.reduce((t, d) => t + (Number(d.cost) || 0), 0);
    const priced = live.filter((d) => d.cost).length;
    const attention = by.cleaning + by.alteration + by.damaged;
    const noPhotos = all.filter((d) => !d.photos?.length && d.status !== 'sold').length;
    const dirty = await db.meta('siteDirty', false);
    const published = await db.meta('publishedAt', null);
    // الموظفة من غير صلاحية الفلوس بتشوف اللي عملته هي بس
    const me = user();
    const log = (await db.all('log')).filter((l) => !enabled() || can('money.view') || l.byId === me?.id).sort((a, b) => b.at - a.at).slice(0, 6);
    // مواعيد النهارده وبكرة
    const t = today(), t1 = addDays(t, 1);
    const books = (await allBookings()).filter(isActive);
    const agenda = [
      ...books.filter(isLate).map((b) => [b, `متأخر، كان يرجع ${rel(b.ret)}`, 'late']),
      ...books.filter(pickupMissed).map((b) => [b, `ميعاد استلامه فات (${rel(b.pickup)})`, 'pickup']),
      ...books.filter((b) => b.status === 'reserved' && (b.pickup === t || b.pickup === t1)).map((b) => [b, `استلام ${rel(b.pickup)}`, 'pickup']),
      ...books.filter((b) => b.status === 'out' && (b.ret === t || b.ret === t1)).map((b) => [b, `رجوع ${rel(b.ret)}`, 'return']),
    ];
    const bctx = agenda.length ? await loadCtx() : null;

    el.innerHTML = `
    <div class="head">
      <div><h1>${greet()} 👋</h1><p>ده ملخص المحل النهارده، ${new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
      <div class="head__acts">${can('booking.create') ? `<a class="btn btn--gold" href="#/booking/new">${icon('calendar')}حجز جديد</a>` : ''}${can('dress.edit') ? `<a class="btn btn--ghost" href="#/dress/new">${icon('plus')}فستان جديد</a>` : ''}</div>
    </div>
    ${enabled() ? '' : `<a class="callout callout--dark st protect" href="#/staff"><span>${icon('shield')}</span><div><b>البرنامج مفتوح لأي حد ماسك الجهاز.</b><br>اعملي رقم سري ليكي وللموظفين، وحددي كل واحدة تشوف إيه. صور البطايق كمان هتتشفر.</div><span class="btn btn--gold btn--sm">احمي البرنامج</span></a>`}

    <section class="card st agenda agenda--gold" style="margin-bottom:22px">
      <h2 class="sec">${icon('clock')}مواعيد النهارده وبكرة <small>${books.length} حجز شغال</small></h2>
      ${agenda.length ? `<div class="agenda-grid" style="gap:10px">${agenda.map(([b, note, wa]) => rowHTML(b, bctx, { note, wa })).join('')}</div>`
        : `<p class="hint" style="margin:0">مفيش استلام ولا رجوع النهارده أو بكرة.${books.length ? '' : ' أول ما تعملي حجز هيظهر هنا.'}</p>`}
      <a class="btn btn--ghost btn--sm" style="margin-top:12px" href="#/bookings">${icon('calendar')}كل الحجوزات والتقويم</a>
    </section>

    <div class="kpis">
      <a class="kpi kpi--dark st" href="#/dresses"><span>${icon('dress')}كل الفساتين</span><b data-n="${all.length}">0</b><small>${by.sold ? `منهم ${by.sold} اتباعوا` : 'في المخزن'}</small></a>
      <a class="kpi st" href="#/dresses?s=available"><span>${icon('check')}متاح دلوقتي</span><b data-n="${by.available}" style="color:var(--ok)">0</b><small>جاهز للإيجار</small></a>
      <a class="kpi st" href="#/dresses?s=booked"><span>${icon('calendar')}محجوز / مع عميلة</span><b data-n="${by.booked + by.out}" style="color:#8A6320">0</b><small>${by.out} مع عملاء دلوقتي</small></a>
      <a class="kpi st" href="#/dresses?s=attention"><span>${icon('alert')}محتاج متابعة</span><b data-n="${attention}" style="color:${attention ? 'var(--bad)' : 'var(--ink)'}">0</b><small>تنظيف · تعديل · تالف</small></a>
    </div>

    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))">
      <section class="card st">
        <h2 class="sec">حالة الفساتين <small>${all.length} فستان</small></h2>
        <div class="bar">${STATUSES.filter((x) => by[x.id]).map((x, i) => `<i class="bg-${x.tone}" style="width:${(by[x.id] / Math.max(1, all.length)) * 100}%;animation-delay:${i * 80}ms"></i>`).join('')}</div>
        <div class="legend">${STATUSES.map((x) => `<span><i class="bg-${x.tone}"></i>${x.label} <b>${by[x.id]}</b></span>`).join('')}</div>
      </section>

      ${can('dress.cost') ? `<section class="card st">
        <h2 class="sec">قيمة المخزون <small>للأدمن بس</small></h2>
        <b style="font-family:var(--f-d);font-size:30px" data-money="${value}">${money(0, s.currency)}</b>
        <p class="hint" style="margin:6px 0 0">${priced < live.length ? `محسوبة من ${priced} فستان بس من ${live.length}. حطي تمن الشرا في باقي الفساتين عشان الرقم يبقى مظبوط.` : 'محسوبة بتمن الشرا لكل الفساتين اللي في المخزن.'}</p>
      </section>` : ''}

      ${can('site.edit') ? `<section class="card st">
        <h2 class="sec">الموقع</h2>
        ${dirty
          ? `<div class="callout"><span>${icon('upload')}</span><div><b>في تعديلات لسه منزلتش على الموقع.</b><br>اتفضلي انشريها من شاشة الموقع عشان الزباين يشوفوها.</div></div>
             <a class="btn btn--dark" style="margin-top:12px" href="#/site">${icon('globe')}روحي لشاشة الموقع</a>`
          : `<p style="margin:0">${published ? `الموقع محدّث، آخر نشر ${new Date(published).toLocaleString('ar-EG-u-nu-latn')}.` : 'لسه منشرتيش من البرنامج. أول ما تحطي صور الفساتين الحقيقية انشريها من شاشة الموقع.'}</p>`}
        ${noPhotos ? `<p class="hint" style="margin-top:12px">${icon('camera')} ${noPhotos} فستان من غير صور حقيقية لسه.</p>` : ''}
      </section>` : ''}

      <section class="card st">
        <h2 class="sec">${enabled() && !can('money.view') ? 'آخر حاجات عملتيها' : 'آخر حاجات حصلت'}</h2>
        <div class="log">${log.length ? log.map((l) => `<div><span>${enabled() && l.by ? `<b>${esc(l.by)}</b> · ` : ''}${esc(l.text)}</span><time>${new Date(l.at).toLocaleString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}</time></div>`).join('') : '<p class="hint">لسه مفيش حاجة.</p>'}</div>
      </section>
    </div>`;
    stagger(el);
    el.querySelectorAll('[data-n]').forEach((n) => countUp(n, +n.dataset.n));
    const m = $('[data-money]', el); if (m) countUp(m, +m.dataset.money, { dur: 1200, fmt: (n) => money(Math.round(n), s.currency) });
  };
  el.addEventListener('click', (e) => {
    const w = e.target.closest('[data-wa]'); if (w) { loadCtx().then((c) => openWA(w.dataset.wa, w.dataset.b, c)); return; }
    const r = e.target.closest('.brow'); if (r && !e.target.closest('a,button')) r.querySelector('.brow__a')?.click();
  });
  await syncAll();
  await paint();
  let tm;
  const off = onChange((name) => { if (['dresses', 'meta', 'bookings', 'payments'].includes(name)) { clearTimeout(tm); tm = setTimeout(paint, 250); } });
  return () => { clearTimeout(tm); off(); };
}
