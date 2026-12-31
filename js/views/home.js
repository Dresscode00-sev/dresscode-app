import { esc, icon, countUp, stagger, still, $ } from '../ui.js';
import { callName } from '../names.js';
import { dresses, STATUSES, money, settings } from '../store.js';
import { db, onChange } from '../db.js';
import { pubState } from '../autopub.js';
import { allBookings, isActive, isLate, pickupMissed, syncAll, doubleBookings, moneyOut, summary } from '../bookings.js';
import { loadCtx, rowHTML, openWA } from '../bookui.js';
import { today, addDays, rel, workDay } from '../dates.js';
import { countLog, drawerCounts } from '../money.js';
import { can, canAny, enabled, user, isOwner, seesPeople } from '../auth.js';
import { nextInst } from '../payplan.js';
import { openWaits, canWait } from '../waits.js';
import { connected, partial } from '../cloud.js';
import { fmt } from '../dates.js';
import { openTasks, dayGroup } from '../tasks.js';
import { taskHTML, taskClick } from '../taskui.js';

export const title = 'الرئيسية';

const greet = () => { const h = new Date().getHours(); return h < 12 ? 'صباح الخير' : h < 18 ? 'مساء الخير' : 'مساء النور'; };

// الأقساط اللي فاتت أو ميعادها النهارده أو بكرة، والأقدم الأول
async function dueInst(until) {
  const by = new Map(); for (const p of await db.all('payments')) { if (!by.has(p.bookingId)) by.set(p.bookingId, []); by.get(p.bookingId).push(p); }
  return (await db.all('bookings')).filter((b) => b.plan?.length && b.status !== 'cancelled').map((b) => ({ b, n: nextInst(b, summary(b, by.get(b.id) || []).due, today()) })).filter((x) => x.n && x.n.date <= until).sort((x, y) => x.n.date.localeCompare(y.n.date));
}
const MORE = 'dc.homeMore';
export async function render(el) {
  let allAg = false; // كل المواعيد مفتوحة
  const paint = async (calm = false) => {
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
    const counts = can('money.view') ? await drawerCounts() : [];
    // آخر اليوم والدرج لسه ماتعدّش: زرار التقفيل بيطلع فوق
    const canDay = canAny(['money.view', 'money.count']), hr = new Date().getHours(), shut = canDay && (hr >= 18 || hr < 5) && !(await db.meta('drawerCounts', [])).some((c) => c.method === s.methods[0] && workDay(c.at) === workDay());
    // مواعيد النهارده وبكرة
    const t = today(), t1 = addDays(t, 1);
    const books = (await allBookings()).filter(isActive);
    const agenda = [
      ...books.filter(isLate).map((b) => [b, `متأخر، كان يرجع ${rel(b.ret)}`, 'late']),
      ...books.filter(pickupMissed).map((b) => [b, `ميعاد استلامه فات (${rel(b.pickup)})`, 'pickup']),
      ...books.filter((b) => b.status === 'reserved' && (b.pickup === t || b.pickup === t1)).map((b) => [b, `استلام ${rel(b.pickup)}`, 'pickup']),
      ...books.filter((b) => b.status === 'out' && (b.ret === t || b.ret === t1)).map((b) => [b, `رجوع ${rel(b.ret)}`, 'return']),
    ];
    // بروفات النهارده وبكرة، والتعديلات اللي لازم تخلص، والمتأخر
    const tk = s.feat.fit ? (await openTasks()).filter((x) => ['late', 'today', 'tomorrow'].includes(dayGroup(x.t.date))) : [];
    const cust = tk.length ? new Map(seesPeople() ? (await db.all('customers')).map((c) => [c.id, c]) : []) : null;
    const reqs = s.feat.req && (can('booking.create') || can('booking.edit')) ? (await db.all('requests')).filter((r) => r.status === 'new').length : 0;
    const msgBad = s.auto.on ? (await db.all('msgs')).filter((m) => m.st === 'failed' && Date.now() - m.at < 3 * 864e5).length : 0;
    const nPick = books.filter((b) => b.status === 'reserved' && b.pickup === t).length;
    const nRet = books.filter((b) => b.status === 'out' && b.ret === t).length;
    const nLate = books.filter(isLate).length;
    const line = nLate ? `ابدئي باللي اتأخر: ${nLate === 1 ? 'فستان لسه مرجعش' : `${nLate} فساتين لسه مرجعوش`}.` : nPick + nRet ? 'كل مواعيد النهارده تحت، بزرار لكل خطوة.' : books.length ? 'مفيش مواعيد النهارده.' : 'مفيش حجوزات شغالة دلوقتي.';
    const inst = s.feat.plan && canAny(['money.view', 'booking.pay']) ? await dueInst(t1) : [];
    const freeW = s.feat.wait && canWait() ? (await openWaits()).filter((x) => x.free && x.w.st === 'wait') : [];
    const bctx = agenda.length || inst.length ? await loadCtx() : null, ictx = bctx;
    // حجزين على نفس الفستان في نفس الأيام
    const dbl = await doubleBookings();
    // كود واحد على فستانين (جهازين ضافوا وهما من غير نت)
    const codes = new Map(); if (can('dress.edit')) for (const d of live) codes.set(d.code, [...(codes.get(d.code) || []), d]);
    const twins = [...codes.values()].filter((l) => l.length > 1);
    // النسخة اليومية على الكمبيوتر وقفت
    const ab = isOwner() && window.dcShell?.backup ? await db.meta('autoBackup', null) : null, abBad = ab?.on && (ab.err ? !ab.last || Date.now() - ab.last > 36 * 3600e3 : ab.last && Date.now() - ab.last > 4 * 864e5);
    // فلوس لسه ليها برة
    const out = can('money.view') ? await moneyOut() : null;
    // أول استعمال: لسه مفيش فساتين حقيقية ولا حجوزات
    const real = all.filter((d) => !d.sample).length, nb = (await db.all('bookings')).length;
    const lastBk = await db.meta('lastBackup', null);
    const owner = isOwner(), cloud = connected();
    const steps = [
      [real > 0, 'ضيفي أول فستان بصوره', '#/dress/new', can('dress.edit')],
      [nb > 0, 'اعملي أول حجز', '#/booking/new', can('booking.create')],
      [cloud, 'اربطي المحل بالسحابة عشان البيانات متضيعش', '#/cloud', owner],
      [cloud || !!lastBk, 'نزّلي نسخة احتياطي', '#/me', owner && !cloud],
    ].filter((x) => x[3]);
    const showSteps = owner && (real === 0 || nb === 0) && steps.some((x) => !x[0]);
    // محل لسه جديد: الخطوات فوق. أول ما يبقى فيه حجوزات، المواعيد هي اللي فوق
    // على الموبايل: أول 4 مواعيد والباقي بزرار، والأرقام اللي تحت مطوية
    const small = matchMedia('(max-width:900px)').matches, cut = small && !allAg ? 4 : 999;
    const stepsHTML = `<section class="card st start-steps"><h2 class="sec">${icon('star')}نبدأ؟ <small>${steps.filter((x) => x[0]).length} من ${steps.length}</small></h2>
      <ol>${steps.map(([done, t, href]) => `<li class="${done ? 'is-done' : ''}">${done ? `<span class="start-steps__ok">${icon('check')}</span><s>${t}</s>` : `<a href="${href}"><span class="start-steps__n"></span>${t}<b aria-hidden="true">←</b></a>`}</li>`).join('')}</ol></section>`;
    const bkOld = !showSteps && owner && !cloud && (real || nb) && (!lastBk || Date.now() - lastBk > 7 * 864e5);

    el.innerHTML = `
    <section class="hero st">
      <div class="hero__t"><small>${new Date().toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}</small>
        <h1>${greet()}${me?.name ? `، ${esc(callName(me.name))}` : ''}</h1><p>${line}</p></div>
      <div class="hero__n">${[['استلام النهارده', nPick, ''], ['رجوع النهارده', nRet, ''], ['متأخر', nLate, nLate ? 'is-bad' : '']].map(([l, n, c]) => `<a href="#/bookings?v=today" class="${c}"><b data-n="${n}">0</b><span>${l}</span></a>`).join('')}</div>
    </section>
    <nav class="quick quick--home" aria-label="حاجات سريعة">${[
      can('booking.create') && ['booking/new', 'calendar', 'حجز جديد', 'is-gold'],
      can('dress.edit') && ['dress/new', 'dress', 'فستان جديد', ''],
      s.feat.qr && matchMedia('(pointer: coarse)').matches ? ['scan', 'qr', 'صوّري الكود', ''] : ['bookings?v=cal', 'clock', 'التقويم', ''],
      can('customer.view') && ['customers', 'users', 'العملاء', ''],
    ].filter(Boolean).map(([to, ic, l, c]) => `<a class="st ${c}" href="#/${to}"><i>${icon(ic)}</i>${l}</a>`).join('')}</nav>
    ${enabled() ? '' : `<a class="callout callout--dark st protect" href="#/staff"><span>${icon('shield')}</span><div><b>البرنامج مفتوح لأي حد ماسك الجهاز.</b><br>اعملي حساب بيوزر وباسورد، وبيه تدخلي من أي جهاز وتضيفي موظفين. صور البطايق كمان هتتشفر.</div><span class="btn btn--gold btn--sm">اعملي حساب</span></a>`}

    ${can('site.edit') && pubState().st === 'bad' ? `<section class="callout callout--bad st" role="alert"><span>${icon('alert')}</span><div><b>الموقع مابيتحدّثش لوحده</b><br>${esc(pubState().err)} <a href="#/site">افتحي صفحة الموقع</a></div></section>` : ''}
    ${dbl.length ? `<section class="callout callout--bad st dbl" role="alert"><span>${icon('alert')}</span><div><b>${dbl.length === 1 ? 'فستان محجوز مرتين في نفس الأيام' : `${dbl.length} فساتين محجوزين مرتين في نفس الأيام`}</b>
      <p style="margin:4px 0 8px">ده بيحصل لو جهازين عملوا حجز وهما من غير نت. افتحي الحجز وغيّري الفستان أو المعاد.</p>
      <div class="dbl__list">${dbl.map(([a, b]) => `<span>${esc(a.dressCode || '')}: <a href="#/booking/${a.id}">حجز #${a.no}</a> (${fmt(a.pickup, { day: 'numeric', month: 'short' })}) و <a href="#/booking/${b.id}">حجز #${b.no}</a> (${fmt(b.pickup, { day: 'numeric', month: 'short' })})</span>`).join('')}</div></div></section>` : ''}
    ${twins.length ? `<section class="callout callout--bad st dbl" role="alert"><span>${icon('alert')}</span><div><b>كود واحد على كذا فستان</b><br>${twins.map((l) => `${esc(l[0].code)}: ${l.map((d, i) => `<a href="#/dress/${d.id}">${esc(d.name || `فستان ${i + 1}`)}</a>`).join(' و ')}`).join('<br>')}<br>غيّري كود واحد فيهم.</div></section>` : ''}
    ${abBad ? `<a class="callout callout--bad st bk-nag" href="#/settings?t=ctl"><span>${icon('archive')}</span><div><b>النسخة اليومية ${ab.last ? `واقفة من ${Math.max(1, Math.floor((Date.now() - ab.last) / 864e5))} يوم` : 'لسه ماتعملتش'}</b><br>${esc(ab.err || 'راجعي الفولدر بتاعها.')}</div><span class="btn btn--dark btn--sm">شوفيها</span></a>` : ''}
    ${partial() ? `<section class="callout callout--bad st dbl" role="alert"><span>${icon('cloud')}</span><div><b>البيانات اللي قدامك ناقصة</b><br>الجهاز ده كانت شغالة عليه موظفة، فعليه اللي يخصها بس. باقي بياناتك هتنزل لوحدها أول ما النت يرجع.</div></section>` : ''}
    ${reqs ? `<a class="callout callout--dark st bk-nag" href="#/requests"><span>${icon('bell')}</span><div><b>${reqs === 1 ? 'طلب حجز جديد من الموقع' : `${reqs} طلبات حجز جديدة من الموقع`}</b><br>راجعيها وأكدي مع العميلة قبل ما حد يسبقها.</div><span class="btn btn--gold btn--sm">افتحيها</span></a>` : ''}
    ${freeW.length ? `<a class="callout callout--dark st bk-nag" href="#/bookings?v=wait"><span>${icon('clock')}</span><div><b>${freeW.length === 1 ? `${esc(freeW[0].w.code)} فضي، و${esc(freeW[0].w.name)} مستنياه` : `${freeW.length} عميلات مستنيين فساتين فضيت`}</b><br>كلميهم قبل ما حد تاني يحجز.</div><span class="btn btn--gold btn--sm">شوفيهم</span></a>` : ''}
    ${msgBad ? `<a class="callout st bk-nag" href="#/msgs?t=bad"><span>${icon('wa')}</span><div><b>${msgBad === 1 ? 'رسالة ماوصلتش' : `${msgBad} رسايل ماوصلوش`}</b><br>غالباً الرقم غلط أو مش على واتساب.</div><span class="btn btn--dark btn--sm">شوفيها</span></a>` : ''}
    ${showSteps && !books.length ? stepsHTML : ''}

    <section class="card st agenda agenda--gold" style="margin-bottom:22px">
      <h2 class="sec">${icon('clock')}مواعيد النهارده وبكرة <small>${books.length} حجز شغال</small></h2>
      ${agenda.length ? `<div class="agenda-grid" style="gap:10px">${agenda.slice(0, cut).map(([b, note, wa]) => rowHTML(b, bctx, { note, wa })).join('')}</div>${agenda.length > cut ? `<button type="button" class="btn btn--dark btn--sm" id="ag-more" style="margin-top:12px">وريني الباقي (${agenda.length - cut})</button>` : ''}`
        : `<p class="hint" style="margin:0">مفيش استلام ولا رجوع النهارده أو بكرة.${books.length ? '' : ' أول ما تعملي حجز هيظهر هنا.'}</p>`}
      <a class="btn btn--ghost btn--sm" style="margin-top:12px" href="#/bookings">${icon('calendar')}كل الحجوزات والتقويم</a>${canDay && !shut ? ` <a class="btn btn--ghost btn--sm" style="margin-top:12px" href="#/day">${icon('lock')}تقفيل اليوم</a>` : ''}
    </section>

    ${shut && books.length ? `<a class="callout callout--dark st bk-nag" href="#/day"><span>${icon('lock')}</span><div><b>هتقفلي المحل؟</b><br>دخل النهارده وعدّ الدرج وحجوزات بكرة في شاشة واحدة.</div><span class="btn btn--gold btn--sm">تقفيل اليوم</span></a>` : ''}

    ${inst.length ? `<section class="card st agenda" style="margin-bottom:22px" id="h-inst"><h2 class="sec">${icon('cash')}أقساط ميعادها جه <small>${inst.length}</small></h2><div class="agenda-grid" style="gap:10px">${inst.slice(0, 6).map(({ b, n }) => rowHTML(b, ictx, { note: `<b class="${n.late ? 'neg' : ''}">${money(n.amount, s.currency)}</b> · ${n.late ? `فات ميعاده ${rel(n.date)}` : rel(n.date)}`, wa: 'inst' })).join('')}</div>${inst.length > 6 ? `<p class="hint" style="margin:10px 0 0">و${inst.length - 6} تانيين.</p>` : ''}</section>` : ''}

    ${tk.length ? `<section class="card st" style="margin-bottom:22px"><h2 class="sec">${icon('scissors')}البروفات والتعديلات <small>${tk.length}</small></h2><div class="tks">${tk.slice(0, 8).map(({ t: x, b }) => taskHTML(x, { b, c: cust.get(b?.customerId), book: true })).join('')}</div><a class="btn btn--ghost btn--sm" style="margin-top:12px" href="#/tasks">كل البروفات والتعديلات</a></section>` : ''}

    ${showSteps && books.length ? stepsHTML : ''}
    ${bkOld ? `<a class="callout st bk-nag" href="#/me"><span>${icon('archive')}</span><div><b>${lastBk ? `آخر نسخة احتياطي من ${Math.floor((Date.now() - lastBk) / 864e5)} يوم` : 'لسه معملتيش نسخة احتياطي'}</b><br>البيانات على الجهاز ده بس. نزّلي نسخة كل أسبوع، أو اربطي المحل بالسحابة.</div><span class="btn btn--dark btn--sm">نزّلي نسخة</span></a>` : ''}

    ${small ? `<details class="fold hmore st"${localStorage.getItem(MORE) ? ' open' : ''}><summary>أرقام المحل <small>${dirty && can('site.edit') ? 'في تعديلات مانزلتش على الموقع' : 'الفساتين، المخزون، آخر الحركات'}</small></summary>` : ''}
    <div class="kpis kpis--row">
      <a class="kpi kpi--dark st" href="#/dresses"><span>${icon('dress')}كل الفساتين</span><b data-n="${all.length}">0</b><small>${by.sold ? `منهم ${by.sold} اتباعوا` : 'في المخزن'}</small></a>
      <a class="kpi st" href="#/dresses?s=available"><span>${icon('check')}متاح دلوقتي</span><b data-n="${by.available}" style="color:var(--ok)">0</b><small>جاهز للإيجار</small></a>
      <a class="kpi st" href="#/dresses?s=booked"><span>${icon('calendar')}محجوز / مع عميلة</span><b data-n="${by.booked + by.out}" style="color:var(--goldT)">0</b><small>${by.out} مع عملاء دلوقتي</small></a>
      ${out ? `<a class="kpi st" href="#/bookings"><span>${icon('cash')}فلوس لسه برة</span><b style="color:${out.due + out.debt ? 'var(--goldT)' : 'var(--ink)'};font-size:calc(24px*var(--fs))">${money(out.due + out.debt, s.currency)}</b><small>${out.n ? `عند ${out.n} حجز${out.debt ? ` · منها ${money(out.debt, s.currency)} تلف` : ''}` : 'كله مدفوع'}</small></a>` : ''}
      <a class="kpi st" href="#/dresses?s=attention"><span>${icon('alert')}محتاج متابعة</span><b data-n="${attention}" style="color:${attention ? 'var(--bad)' : 'var(--ink)'}">0</b><small>تنظيف · تعديل · تالف</small></a>
    </div>

    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))">
      <section class="card st">
        <h2 class="sec">حالة الفساتين <small>${all.length} فستان</small></h2>
        <div class="bar">${STATUSES.filter((x) => by[x.id]).map((x, i) => `<i class="bg-${x.tone}" style="width:${(by[x.id] / Math.max(1, all.length)) * 100}%;animation-delay:${i * 80}ms"></i>`).join('')}</div>
        <div class="legend">${STATUSES.filter((x) => by[x.id]).map((x) => `<span><i class="bg-${x.tone}"></i>${x.label} <b>${by[x.id]}</b></span>`).join('')}</div>
      </section>

      ${can('dress.cost') ? `<section class="card st">
        <h2 class="sec">قيمة المخزون <small>للأدمن بس</small></h2>
        <b style="font-family:var(--f-d);font-size:calc(30px*var(--fs))" data-money="${value}">${money(0, s.currency)}</b>
        <p class="hint" style="margin:6px 0 0">${priced < live.length ? `محسوبة من ${priced} فستان بس من ${live.length}. حطي تمن الشرا في باقي الفساتين عشان الرقم يبقى مظبوط.` : 'محسوبة بتمن الشرا لكل الفساتين اللي في المخزن.'}</p>
      </section>` : ''}

      ${can('site.edit') && (dirty || !published) ? `<section class="card st">
        <h2 class="sec">الموقع</h2>
        ${dirty
          ? `<div class="callout"><span>${icon('upload')}</span><div><b>في تعديلات لسه منزلتش على الموقع.</b><br>اتفضلي انشريها من شاشة الموقع عشان الزباين يشوفوها.</div></div>
             <a class="btn btn--dark" style="margin-top:12px" href="#/site">${icon('globe')}روحي لشاشة الموقع</a>`
          : `<p style="margin:0">${published ? `الموقع محدّث، آخر نشر ${new Date(published).toLocaleString('ar-EG-u-nu-latn')}.` : 'لسه منشرتيش من البرنامج. أول ما تحطي صور الفساتين الحقيقية انشريها من شاشة الموقع.'}</p>`}
        ${noPhotos ? `<p class="hint" style="margin-top:12px">${icon('camera')} ${noPhotos} فستان من غير صور حقيقية لسه.</p>` : ''}
      </section>` : ''}

      <section class="card st">
        <h2 class="sec">${enabled() && !can('money.view') ? 'آخر حاجات عملتيها' : 'آخر حاجات حصلت'}</h2>
        <div class="log">${log.length ? log.map((l) => `<div><span>${enabled() && l.by ? `<b>${esc(l.by)}</b> · ` : ''}${esc(countLog(l, counts, can('money.view')))}</span><time>${new Date(l.at).toLocaleString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' })}</time></div>`).join('') : '<p class="hint">لسه مفيش حاجة.</p>'}</div>
      </section>
    </div>${small ? '</details>' : ''}`;
    $('.hmore', el)?.addEventListener('toggle', (e) => { if (e.target.open) localStorage.setItem(MORE, '1'); else localStorage.removeItem(MORE); });
    const enter = () => {
    stagger(el);
    el.querySelectorAll('[data-n]').forEach((n) => countUp(n, +n.dataset.n));
    const m = $('[data-money]', el); if (m) countUp(m, +m.dataset.money, { dur: 1200, fmt: (n) => money(Math.round(n), s.currency) });
    };
    if (calm) still(enter); else enter();
  };
  el.addEventListener('click', async (e) => {
    if (e.target.closest('#ag-more')) { allAg = true; paint(true); return; }
    if (await taskClick(e)) return;
    const w = e.target.closest('[data-wa]'); if (w) { loadCtx().then((c) => openWA(w.dataset.wa, w.dataset.b, c)); return; }
    const r = e.target.closest('.brow'); if (r && !e.target.closest('a,button')) r.querySelector('.brow__a')?.click();
  });
  await syncAll();
  await paint();
  let tm;
  const off = onChange((name) => { if (['dresses', 'meta', 'bookings', 'payments', 'tasks', 'requests', 'msgs', 'waits'].includes(name)) { clearTimeout(tm); tm = setTimeout(() => paint(true), 250); } });
  return () => { clearTimeout(tm); off(); };
}
