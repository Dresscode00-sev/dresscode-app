import { esc, icon, $, $$, stagger, countUp, still, reduced } from '../ui.js';
import { onChange } from '../db.js';
import { allBookings, isActive, isLate, pickupMissed, blockStart, blockEnd, effectiveReturn, BSTATUS, syncAll } from '../bookings.js';
import { loadCtx, rowHTML, openWA } from '../bookui.js';
import { today, addDays, monthGrid, monthName, WEEK, fmt, rel, parse, iso } from '../dates.js';
import { normalizePhone, feat, norm } from '../store.js';
import { openWaits, canWait } from '../waits.js';
import { waitCard, waitClick } from '../waitui.js';
import { dressThumb } from '../bookui.js';
import { can } from '../auth.js';

export const title = 'الحجوزات';

export async function render(el, _p, { navigate }) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const now = new Date();
  const state = {
    v: q.get('v') || 'today',
    y: now.getFullYear(), m: now.getMonth(), day: today(),
    dress: '', text: '', status: 'active',
  };
  const wOn = feat().wait && canWait();
  if (state.v === 'wait' && !wOn) state.v = 'today';
  let list = [], ctx, waits = [];

  el.innerHTML = `
  <div class="head">
    <div><h1>الحجوزات</h1><p id="sub">&nbsp;</p></div>
    ${can('booking.create') ? `<div class="head__acts"><a class="btn btn--gold" href="#/booking/new">${icon('plus')}حجز جديد</a></div>` : ''}
  </div>
  <div class="tools"><div class="seg" id="views" role="tablist">
    <button data-v="today" role="tab">${icon('clock')}النهارده</button>
    <button data-v="cal" role="tab">${icon('calendar')}التقويم</button>
    <button data-v="all" role="tab">${icon('search')}الكل</button>
    ${wOn ? `<button data-v="wait" role="tab">${icon('bell')}الانتظار<b class="nb nb--in" id="wt-n" hidden></b></button>` : ''}
  </div></div>
  <div id="body"></div>`;

  const paintSeg = () => $$('#views button', el).forEach((b) => b.classList.toggle('is-on', b.dataset.v === state.v));

  // ---------- النهارده ----------
  function todayView() {
    const t = today(), t1 = addDays(t, 1), wk = addDays(t, 7);
    const act = list.filter(isActive);
    const late = act.filter(isLate);
    const missed = act.filter(pickupMissed);
    const pick = act.filter((b) => b.status === 'reserved' && (b.pickup === t || b.pickup === t1));
    const ret = act.filter((b) => b.status === 'out' && b.kind !== 'sale' && (b.ret === t || b.ret === t1));
    const soon = act.filter((b) => b.status === 'reserved' && b.pickup > t1 && b.pickup <= addDays(t, 14));
    const out = act.filter((b) => b.status === 'out' && !late.includes(b) && !ret.includes(b));
    const week = act.filter((b) => b.status === 'reserved' && b.pickup >= t && b.pickup <= wk).length;

    const sec = (ttl, items, opt, tone = '') => items.length ? `<section class="card st agenda${tone ? ' agenda--' + tone : ''}"><h2 class="sec">${ttl} <small>${items.length}</small></h2><div class="rows">${items.map((b) => rowHTML(b, ctx, opt(b))).join('')}</div></section>` : '';
    const empty = !late.length && !missed.length && !pick.length && !ret.length && !soon.length && !out.length;
    return `
    <div class="kpis">
      <div class="kpi st"><span>${icon('upload')}استلام النهارده</span><b data-n="${act.filter((b) => b.status === 'reserved' && b.pickup === t).length}">0</b><small>وبكرة ${act.filter((b) => b.status === 'reserved' && b.pickup === t1).length}</small></div>
      <div class="kpi st"><span>${icon('download')}رجوع النهارده</span><b data-n="${act.filter((b) => b.status === 'out' && b.ret === t).length}">0</b><small>وبكرة ${act.filter((b) => b.status === 'out' && b.ret === t1).length}</small></div>
      <div class="kpi st"><span>${icon('alert')}متأخرين</span><b data-n="${late.length}" style="color:${late.length ? 'var(--bad)' : 'var(--ink)'}">0</b><small>فستان مرجعش في ميعاده</small></div>
      <div class="kpi kpi--dark st"><span>${icon('calendar')}الأسبوع ده</span><b data-n="${week}">0</b><small>استلام في 7 أيام</small></div>
    </div>
    ${empty ? `<div class="card empty st">${icon('calendar')}<p>مفيش مواعيد قريبة. أول ما تعملي حجز هيظهر هنا.</p>${can('booking.create') ? `<a class="btn btn--dark" href="#/booking/new">${icon('plus')}اعملي أول حجز</a>` : ''}</div>` : ''}
    <div class="agenda-grid">
      ${sec('متأخرين في الرجوع', late, (b) => ({ note: `كان المفروض يرجع ${rel(b.ret)}`, wa: 'late' }), 'bad')}
      ${sec('ميعاد استلامهم فات', missed, (b) => ({ note: `كان ميعاد الاستلام ${rel(b.pickup)}. سلّميه أو الغي الحجز.`, wa: 'pickup' }), 'bad')}
      ${sec('استلام النهارده وبكرة', pick, (b) => ({ note: `استلام ${rel(b.pickup)}`, wa: 'pickup' }), 'gold')}
      ${sec('رجوع النهارده وبكرة', ret, (b) => ({ note: `رجوع ${rel(b.ret)}`, wa: 'return' }), 'info')}
      ${sec('مع العملاء دلوقتي', out, (b) => ({ note: `يرجع ${rel(b.ret)}`, wa: 'return' }))}
      ${sec('الجاي في أسبوعين', soon, (b) => ({ note: `استلام ${rel(b.pickup)}`, wa: 'pickup' }))}
    </div>`;
  }

  // ---------- الانتظار ----------
  const waitView = () => (waits.length ? `<div class="rqs">${waits.map((x) => { const d = ctx.dresses.get(x.w.dressId); return waitCard(x, { img: d ? dressThumb(d, ctx) : '', gone: !d }); }).join('')}</div>`
    : `<div class="card empty st">${icon('clock')}<p>مفيش حد مستني. وإنتي بتعملي حجز، لو الفستان محجوز في اليوم ده دوسي عليه وسجّلي العميلة هنا.</p></div>`);

  // ---------- التقويم ----------
  function calView() {
    const cells = monthGrid(state.y, state.m);
    const act = list.filter((b) => b.status !== 'cancelled' && (!state.dress || b.dressId === state.dress));
    const phase = (b, day) => {
      const from = blockStart(b); // سلّمتيه بدري: من يوم ما خرج
      if (day < from) return null;
      if (b.kind === 'sale') return day === from ? 'p' : null;
      const end = blockEnd(b);
      if (day > end) return null;
      if (b.status === 'returned' && b.returnedAt && day > iso(new Date(b.returnedAt))) return null;
      if (day === from) return 'p';
      if (day === b.event) return 'e';
      if (isLate(b) && day > b.ret && day <= today()) return 'm';
      if (day === b.ret) return 'r';
      if (day > effectiveReturn(b)) return 'c';
      return 'm';
    };
    const t = today();
    const dressOpts = [...ctx.dresses.values()].sort((a, b) => a.code.localeCompare(b.code));
    const dayList = act.map((b) => [b, phase(b, state.day)]).filter(([, p]) => p);
    const PH = { p: 'استلام', e: 'المناسبة', r: 'رجوع', c: 'تنظيف', m: 'مع العميلة' };
    return `
    <div class="cal-wrap">
      <section class="card st cal">
        <div class="cal__head">
          <button class="btn btn--ghost btn--sm btn--icon" data-cal="-1" aria-label="الشهر اللي فات">${icon('back')}</button>
          <h2>${monthName(state.y, state.m)}</h2>
          <button class="btn btn--ghost btn--sm btn--icon" data-cal="1" aria-label="الشهر الجاي" style="transform:scaleX(-1)">${icon('back')}</button>
          <button class="btn btn--ghost btn--sm" data-cal="0">النهارده</button>
          <select class="in cal__dress" id="cal-dress" aria-label="فستان معيّن"><option value="">كل الفساتين</option>${dressOpts.map((d) => `<option value="${d.id}"${d.id === state.dress ? ' selected' : ''}>${esc(d.code)}${d.name ? ' · ' + esc(d.name) : ''}</option>`).join('')}</select>
        </div>
        <div class="cal__week">${WEEK.map((w) => `<span>${w}</span>`).join('')}</div>
        <div class="cal__grid">${cells.map((c, i) => {
          const items = act.map((b) => [b, phase(b, c.iso)]).filter(([, p]) => p);
          const shown = items.slice(0, 3);
          return `<button class="cal__d${c.inMonth ? '' : ' is-off'}${c.iso === t ? ' is-today' : ''}${c.iso === state.day ? ' is-sel' : ''}${c.iso < t ? ' is-past' : ''}" data-day="${c.iso}" style="--i:${i}">
            <span class="cal__n">${c.day}</span>
            <span class="cal__items">${shown.map(([b, p]) => `<i class="cb cb--${p} cb--${b.status}${isLate(b) ? ' cb--late' : ''}">${esc(b.dressCode)}</i>`).join('')}${items.length > 3 ? `<i class="cb cb--more">+${items.length - 3}</i>` : ''}</span>
            ${items.length ? `<span class="cal__dots">${items.slice(0, 4).map(([b, p]) => `<i class="cb--${p}${isLate(b) ? ' cb--late' : ''}"></i>`).join('')}</span>` : ''}
          </button>`;
        }).join('')}</div>
        <div class="legend cal__legend">${Object.entries(PH).map(([k, v]) => `<span><i class="cb--${k}"></i>${v}</span>`).join('')}</div>
      </section>
      <section class="card st cal-day">
        <h2 class="sec">${fmt(state.day)} <small>${rel(state.day)}</small></h2>
        ${dayList.length ? `<div class="rows">${dayList.map(([b, p]) => rowHTML(b, ctx, { note: `<span class="cb-tag cb--${p}">${PH[p]}</span>` })).join('')}</div>` : '<p class="hint">مفيش فساتين محجوزة اليوم ده.</p>'}
        ${can('booking.create') ? `<a class="btn btn--dark" style="margin-top:14px;width:100%" href="#/booking/new?event=${state.day}${state.dress ? '&dress=' + state.dress : ''}">${icon('plus')}حجز مناسبته اليوم ده</a>` : ''}
      </section>
    </div>`;
  }

  // ---------- كل الحجوزات ----------
  const allRows = () => {
    const tx = norm(state.text).replace(/^#/, ''), digits = normalizePhone(tx).replace(/^20/, '');
    const rows = list.filter((b) => {
      if (state.status === 'active' && !isActive(b)) return false;
      if (state.status !== 'active' && state.status && b.status !== state.status) return false;
      if (!tx) return true;
      const c = ctx.customers.get(b.customerId);
      return norm(b.dressCode).includes(tx) || String(b.no).includes(tx) || norm(c?.name).includes(tx) || (digits.length >= 3 && c?.phone?.includes(digits));
    }).sort((a, b) => (state.status === 'active' ? (a.pickup < b.pickup ? -1 : 1) : b.createdAt - a.createdAt));
    return rows.length ? rows.map((b) => rowHTML(b, ctx, {})).join('') : `<div class="empty">${icon('calendar')}<p>مفيش حجوزات بالمواصفات دي.</p></div>`;
  };
  function allView() {
    const chip = (v, l) => `<button class="chip${state.status === v ? ' is-on' : ''}" data-st="${v}">${l} <b>${v === 'active' ? list.filter(isActive).length : v ? list.filter((b) => b.status === v).length : list.length}</b></button>`;
    return `
    <div class="tools"><label class="search">${icon('search')}<input id="bq" type="search" value="${esc(state.text)}" placeholder="دوّري برقم الحجز أو الكود أو اسم العميلة أو رقمها" aria-label="بحث"></label></div>
    <div class="tools"><div class="chips">${chip('active', 'الشغالة')}${Object.entries(BSTATUS).map(([k, v]) => chip(k, v.label)).join('')}${chip('', 'الكل')}</div></div>
    <div class="rows" id="all-rows">${allRows()}</div>`;
  }

  async function paint({ load = true, calm = false } = {}) {
    if (load) { await syncAll(); [list, ctx] = await Promise.all([allBookings(), loadCtx()]); waits = wOn ? await openWaits() : []; }
    const wn = $('#wt-n', el), wf = waits.filter((x) => x.free && x.w.st === 'wait').length; if (wn) { wn.hidden = !wf; wn.textContent = wf; }
    const act = list.filter(isActive).length;
    // تحديث جاي من جهاز تاني وهي بتدوّر: القايمة بس اللي بتتغير، والكتابة متتقطعش
    if (calm && state.v === 'all' && document.activeElement?.id === 'bq' && $('#all-rows', el)) { const r = $('#all-rows', el); r.innerHTML = allRows(); still(() => stagger(r)); return; }
    $('#sub', el).textContent = act ? `${act} حجز شغال · ${list.filter(isLate).length ? list.filter(isLate).length + ' متأخر' : 'مفيش متأخرين'}` : 'لسه مفيش حجوزات شغالة';
    paintSeg();
    const body = $('#body', el);
    body.innerHTML = state.v === 'cal' ? calView() : state.v === 'all' ? allView() : state.v === 'wait' ? waitView() : todayView();
    const enter = () => { stagger(body); body.querySelectorAll('[data-n]').forEach((n) => countUp(n, +n.dataset.n)); };
    if (calm) still(enter); else enter();
  }

  el.addEventListener('click', async (e) => {
    const v = e.target.closest('#views button');
    if (v) { state.v = v.dataset.v; history.replaceState(null, '', `#/bookings?v=${state.v}`); paint({ load: false }); return; }
    const w = e.target.closest('[data-wa]');
    if (await waitClick(e)) return;
    if (w) { openWA(w.dataset.wa, w.dataset.b, ctx); return; }
    const c = e.target.closest('[data-cal]');
    if (c) {
      const k = +c.dataset.cal;
      if (k === 0) { state.y = now.getFullYear(); state.m = now.getMonth(); state.day = today(); }
      else { const d = new Date(state.y, state.m + k, 1); state.y = d.getFullYear(); state.m = d.getMonth(); }
      month(k); return;
    }
    const d = e.target.closest('[data-day]');
    if (d) {
      state.day = d.dataset.day;
      const pd = parse(state.day);
      if (pd.getMonth() !== state.m) { state.y = pd.getFullYear(); state.m = pd.getMonth(); }
      paint({ load: false, calm: true });
      if (matchMedia('(max-width:900px)').matches) $('.cal-day', el)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const st = e.target.closest('[data-st]');
    if (st) { state.status = st.dataset.st; paint({ load: false, calm: true }); return; }
    // الصف كله بيفتح الحجز
    const row = e.target.closest('.brow');
    if (row && !e.target.closest('a,button')) row.querySelector('.brow__a')?.click();
  });
  // الشهر الجديد بيدخل من ناحيته: الجاي من الشمال، واللي فات من اليمين
  function month(k) {
    paint({ load: false, calm: true });
    if (k && !reduced()) $('.cal__grid', el)?.animate([{ opacity: 0, transform: `translateX(${k > 0 ? -46 : 46}px)` }, { opacity: 1, transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.22,.9,.3,1)' });
  }
  // على الموبايل: سحبة يمين أو شمال على التقويم بتقلب الشهر
  let tx = 0, ty = 0;
  el.addEventListener('touchstart', (e) => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (!e.target.closest('.cal__grid')) return;
    const x = e.changedTouches[0].clientX - tx, y = e.changedTouches[0].clientY - ty;
    if (Math.abs(x) > 60 && Math.abs(x) > Math.abs(y) * 1.6) $(`[data-cal="${x > 0 ? 1 : -1}"]`, el)?.click();
  }, { passive: true });
  el.addEventListener('change', (e) => { if (e.target.id === 'cal-dress') { state.dress = e.target.value; paint({ load: false, calm: true }); } });
  el.addEventListener('input', (e) => {
    if (e.target.id === 'bq') {
      state.text = e.target.value;
      const r = $('#all-rows', el); r.innerHTML = allRows(); still(() => stagger(r));
    }
  });

  await paint();
  // لو حاجة اتغيرت (من تاب تاني مثلاً) نعيد الرسم مرة واحدة بعد ما التغييرات تخلص
  let tm;
  const off = onChange((name) => { if (['bookings', 'payments', 'customers', 'waits'].includes(name)) { clearTimeout(tm); tm = setTimeout(() => paint({ calm: true }), 250); } });
  return () => { clearTimeout(tm); off(); };
}
