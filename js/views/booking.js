// حجز واحد: عمل حجز جديد، تعديله، وكل اللي بيحصل بعد كده (تسليم، رجوع وفحص، فلوس، واتساب).
import { sound } from '../sound.js';
import { waOn, sendDirect } from '../wa.js';
import { esc, icon, $, $$, toast, modal, confirmBox, stagger } from '../ui.js';
import { db, uid } from '../db.js';
import { settings, money, normalizePhone, validPhone, STATUSES } from '../store.js';
import {
  BSTATUS, PAY, isActive, isLate, pickupMissed, blockEnd, summary, paymentsOf, addPayment, saveBooking,
  findOrCreateCustomer, searchCustomers, deliver, receive, cancel, fillTemplate, waLink, templatesFor, TEMPLATE_LABELS, allBookings, syncDress, conflicts,
} from '../bookings.js';
import { printReceipt } from '../receipt.js';
import { loadCtx, dressThumb, statusPill } from '../bookui.js';
import { today, addDays, fmt, rel, diffDays, overlaps, validDate, days } from '../dates.js';
import { can } from '../auth.js';
import { trashed } from '../store.js';
import { shake, celebrate } from '../motion.js';

export let title = 'حجز';
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; };

export async function render(el, params, { navigate }) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const isNew = params[1] === 'new';
  const b = isNew ? null : await db.get('bookings', params[1]);
  if (!isNew && !b) { el.innerHTML = `<div class="empty">${icon('calendar')}<p>الحجز ده مش موجود.</p><a class="btn btn--dark" href="#/bookings">ارجعي للحجوزات</a></div>`; return; }
  if (q.get('edit') && !can('booking.edit')) { el.innerHTML = `<div class="empty deny">${icon('lock')}<h2>تعديل الحجز مش ليكي</h2><p>اطلبي من صاحبة المحل تعدّله، أو تديكي الصلاحية.</p><a class="btn btn--dark" href="#/booking/${b.id}">ارجعي للحجز</a></div>`; return; }
  if (isNew || q.get('edit')) return form(el, b, q, navigate);
  return detail(el, b, q, navigate);
}

// =====================================================================
// فورم الحجز (جديد أو تعديل)
// =====================================================================
async function form(el, b, q, navigate) {
  const isNew = !b;
  const s = await settings();
  const ctx = await loadCtx();
  const list = await allBookings();
  // حجز جديد من صفحة العميلة: الاسم والرقم بيتملوا لوحدهم
  const cust = await db.get('customers', b ? b.customerId : q.get('customer') || '-');
  title = isNew ? 'حجز جديد' : `تعديل حجز ${b.no}`;
  const custPhone = cust?.phone ? (cust.phone.startsWith('20') ? '0' + cust.phone.slice(2) : cust.phone) : '';

  const f = isNew ? {
    kind: 'rent', event: validDate(q.get('event')) ? q.get('event') : '', pickup: '', ret: '', cleanDays: s.cleanDays,
    dressId: ctx.dresses.has(q.get('dress')) ? q.get('dress') : '', name: cust?.name || '', phone: custPhone, price: null, insurance: null,
    paidNow: null, method: s.methods[0], alter: '', notes: '',
  } : { ...b, name: cust?.name || '', phone: custPhone };
  const touched = { pickup: !isNew, ret: !isNew, price: !isNew, insurance: !isNew };
  if (isNew && f.event) { f.pickup = addDays(f.event, -s.pickupBefore); f.ret = addDays(f.event, s.returnAfter); }
  const applyDressDefaults = () => {
    const d = ctx.dresses.get(f.dressId); if (!d) return;
    if (!touched.price) f.price = f.kind === 'sale' ? d.salePrice ?? null : d.rentPrice ?? null;
    if (!touched.insurance) f.insurance = d.deposit ?? null;
  };
  applyDressDefaults();
  let dirty = false, saving = false;

  el.innerHTML = `
  <a class="crumb" href="${isNew ? '#/bookings' : '#/booking/' + b.id}">${icon('back')}${isNew ? 'الحجوزات' : 'الحجز'}</a>
  <div class="head"><div><h1>${isNew ? 'حجز جديد' : `تعديل حجز <span class="num">#${b.no}</span>`}</h1><p>اختاري المواعيد الأول، والبرنامج هيوريكي الفساتين الفاضية فيها.</p></div></div>

  <nav class="rail" id="rail" aria-label="خطوات الحجز">${[['dates', 'المواعيد'], ['dress', 'الفستان'], ['cust', 'العميلة'], ['money', 'الفلوس']].map(([k, l], i) => `<button type="button" data-step="${k}"><i>${i + 1}</i><span>${l}</span></button>`).join('')}</nav>

  <div class="form">
    <div class="stack">
      <section class="card st" id="s-dates">
        <h2 class="sec">${icon('calendar')}المواعيد</h2>
        <div class="seg" id="kind" style="margin-bottom:14px"><button type="button" data-k="rent">إيجار</button><button type="button" data-k="sale">بيع</button></div>
        <div class="fgrid">
          <div class="f f--full"><label for="event">يوم المناسبة <span class="hint">الفرح أو الخطوبة</span></label><input class="in" type="date" id="event" value="${f.event}"></div>
          <div class="f"><label for="pickup">الاستلام</label><input class="in" type="date" id="pickup" value="${f.pickup}"></div>
          <div class="f rent-only"><label for="ret">الرجوع</label><input class="in" type="date" id="ret" value="${f.ret || ''}"></div>
          <div class="f rent-only"><label for="clean">أيام التنظيف بعد الرجوع</label><input class="in" type="number" min="0" max="14" id="clean" value="${f.cleanDays ?? s.cleanDays}" inputmode="numeric"></div>
        </div>
        <div class="range-msg" id="range-msg"></div>
      </section>

      <section class="card st" id="s-dress">
        <h2 class="sec">${icon('dress')}الفستان <small id="d-count"></small></h2>
        <div id="sel"></div>
        <label class="search" style="margin:12px 0">${icon('search')}<input id="dq" type="search" placeholder="دوّري بالكود أو الاسم أو اللون أو المقاس" aria-label="دوّري على فستان"></label>
        <div class="dpick" id="dpick"></div>
      </section>
    </div>

    <div class="stack">
      <section class="card st" id="s-cust">
        <h2 class="sec">${icon('users')}العميلة</h2>
        <div class="fgrid">
          <div class="f f--full"><label for="phone">رقم الموبايل <span class="hint" id="ph-ok"></span></label><input class="in in--ltr" id="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="01xxxxxxxxx" value="${esc(f.phone)}"></div>
          <div class="f f--full"><label for="cname">الاسم</label><input class="in" id="cname" autocomplete="off" placeholder="اسم العروسة أو العميلة" value="${esc(f.name)}"></div>
        </div>
        <div class="sugg" id="sugg"></div>
      </section>

      <section class="card st" id="s-money">
        <h2 class="sec">${icon('cash')}الفلوس</h2>
        <div class="fgrid">
          <div class="f"><label for="price" id="price-l">سعر الإيجار</label><div class="money"><input class="in" id="price" inputmode="numeric" value="${f.price ?? ''}"><em>${s.currency}</em></div></div>
          <div class="f rent-only"><label for="ins">التأمين <span class="hint">بيترد</span></label><div class="money"><input class="in" id="ins" inputmode="numeric" value="${f.insurance ?? ''}"><em>${s.currency}</em></div></div>
          ${isNew ? `
          <div class="f"><label for="paid">العربون المدفوع دلوقتي</label><div class="money"><input class="in" id="paid" inputmode="numeric" placeholder="0"><em>${s.currency}</em></div></div>
          <div class="f"><label for="method">اتدفع إزاي</label><select class="in" id="method">${s.methods.map((m) => `<option>${esc(m)}</option>`).join('')}</select></div>` : ''}
        </div>
        <div class="msum" id="msum"></div>
      </section>

      <details class="card st fold"${f.alter || f.notes ? ' open' : ''}>
        <summary class="sec">ملاحظات وتعديلات <small>اختياري</small></summary>
        <div class="fgrid">
          <div class="f f--full"><label for="alter">تعديلات مطلوبة على الفستان <span class="hint">اختياري</span></label><input class="in" id="alter" placeholder="مثلاً: تضييق الوسط 2 سم، تقصير" value="${esc(f.alter || '')}"></div>
          <div class="f f--full"><label for="notes">ملاحظات تانية</label><textarea class="in" id="notes" placeholder="أي حاجة عايزة تفتكريها">${esc(f.notes || '')}</textarea></div>
        </div>
      </details>
    </div>
  </div>

  <div class="savebar">
    <span class="savebar__msg" id="msg">${isNew ? 'حجز جديد لسه متحفظش' : 'مفيش تعديلات'}</span>
    <button class="btn btn--gold" id="save">${icon('check')}${isNew ? 'احفظي الحجز' : 'احفظي التعديل'}</button>
  </div>`;
  stagger(el);

  const setDirty = () => { dirty = true; };
  const end = () => (f.kind === 'sale' ? '9999-12-31' : addDays(f.ret || f.pickup, Number(f.cleanDays) || 0));
  const datesOk = () => validDate(f.pickup) && (f.kind === 'sale' || validDate(f.ret));
  const clash = (dressId) => datesOk() ? list.filter((x) => x.dressId === dressId && x.id !== b?.id && isActive(x) && overlaps(f.pickup, end(), x.pickup, blockEnd(x))) : [];

  // ---------- المواعيد ----------
  function paintKind() {
    $$('#kind button', el).forEach((x) => x.classList.toggle('is-on', x.dataset.k === f.kind));
    $$('.rent-only', el).forEach((x) => { x.hidden = f.kind === 'sale'; });
    $('#price-l', el).textContent = f.kind === 'sale' ? 'سعر البيع' : 'سعر الإيجار';
  }
  function paintRange() {
    const m = $('#range-msg', el);
    const errs = [];
    if (f.event && f.pickup && f.pickup > f.event) errs.push('الاستلام بعد يوم المناسبة؟ راجعي التاريخ.');
    if (f.kind === 'rent' && f.ret && f.pickup && f.ret < f.pickup) errs.push('الرجوع قبل الاستلام؟ راجعي التاريخ.');
    if (f.kind === 'rent' && f.event && f.ret && f.ret < f.event) errs.push('الرجوع قبل يوم المناسبة؟ راجعي التاريخ.');
    if (isNew && f.pickup && f.pickup < today()) errs.push(`الاستلام ${rel(f.pickup)}، يعني تاريخ فات.`);
    if (errs.length) { m.className = 'range-msg is-bad'; m.innerHTML = `${icon('alert')}<span>${errs.join('<br>')}</span>`; return; }
    if (!datesOk()) { m.className = 'range-msg'; m.innerHTML = `${icon('info')}<span>حددي يوم المناسبة، والبرنامج هيحط الاستلام قبلها بـ${days(s.pickupBefore)} والرجوع بعدها بـ${days(s.returnAfter)}. تقدري تغيريهم.</span>`; return; }
    m.className = 'range-msg is-ok';
    m.innerHTML = f.kind === 'sale'
      ? `${icon('check')}<span>العميلة هتستلم الفستان ${fmt(f.pickup)}، وبعدها هيتشال من المخزن ومن الموقع.</span>`
      : `${icon('check')}<span>الفستان هيبقى مع العميلة <b>${days(diffDays(f.pickup, f.ret) + 1)}</b>، ومقفول لحد ${fmt(end())}${Number(f.cleanDays) ? ` (ومعاه ${days(Number(f.cleanDays))} تنظيف)` : ''}.</span>`;
  }

  // ---------- اختيار الفستان ----------
  let dq = '';
  const gone = trashed();
  function paintDresses() {
    const t = dq.trim().toLowerCase();
    const all = [...ctx.dresses.values()].filter((d) => (d.status !== 'sold' && !gone.has(d.id)) || d.id === f.dressId).sort((a, b2) => a.code.localeCompare(b2.code));
    const rows = all.filter((d) => !t || [d.code, d.name, d.color, ...(d.sizes || [])].some((v) => String(v || '').toLowerCase().includes(t)));
    const free = all.filter((d) => !clash(d.id).length && d.status !== 'damaged').length;
    $('#d-count', el).textContent = datesOk() ? `${free} فاضي في المواعيد دي` : '';
    $('#dpick', el).innerHTML = rows.map((d) => {
      const c = clash(d.id);
      const bad = d.status === 'damaged';
      const st = STATUSES.find((x) => x.id === d.status);
      // فستان متأخر مع عميلة: مش بنقفله، بس بننبّه إنه لسه مرجعش
      const late = list.some((x) => x.dressId === d.id && isLate(x));
      const warn = !c.length && !bad && (late || ['cleaning', 'alteration'].includes(d.status));
      const why = c.length ? `محجوز ${fmt(c[0].pickup, { day: 'numeric', month: 'short' })} ← ${c[0].kind === 'sale' ? 'اتباع' : fmt(blockEnd(c[0]), { day: 'numeric', month: 'short' })}` : bad ? 'تالف' : late ? 'متأخر ولسه مرجعش' : ['cleaning', 'alteration'].includes(d.status) ? `${st.label} دلوقتي` : datesOk() ? 'فاضي' : '';
      return `<button type="button" class="dopt${d.id === f.dressId ? ' is-on' : ''}${c.length || bad ? ' is-busy' : ''}" data-d="${d.id}"${c.length || bad ? ' aria-disabled="true"' : ''}>
        <span class="dopt__img">${dressThumb(d, ctx)}</span>
        <span class="dopt__b"><b class="code">${esc(d.code)}</b><small>${esc(d.type)}${d.sizes?.length ? ' · ' + d.sizes.join('، ') : ''}</small>${why ? `<em class="${c.length || bad ? 'no' : warn ? 'warn' : datesOk() ? 'yes' : ''}">${why}</em>` : ''}</span>
      </button>`;
    }).join('') || `<p class="hint">مفيش فستان بالبحث ده.</p>`;
    const d = ctx.dresses.get(f.dressId);
    const c = d ? clash(d.id) : [];
    $('#sel', el).innerHTML = d ? `<div class="dsel${c.length ? ' is-bad' : ''}">
        <span class="dsel__img">${dressThumb(d, ctx)}</span>
        <div><b class="code">${esc(d.code)}</b>${d.name ? ` <span>${esc(d.name)}</span>` : ''}<small>${esc(d.type)} · ${d.sizes?.length ? 'مقاس ' + d.sizes.join('، ') : 'من غير مقاس'}${d.color ? ' · ' + esc(d.color) : ''}</small>
        ${c.length ? `<em>${icon('alert')}الفستان ده محجوز في المواعيد دي (حجز #${c[0].no}). اختاري فستان تاني أو غيّري التاريخ.</em>` : ''}</div>
        <button type="button" class="btn btn--ghost btn--sm" id="unsel">غيّري</button></div>`
      : `<p class="hint" style="margin:0">اختاري فستان من تحت.</p>`;
  }

  // ---------- العميلة ----------
  let suggT;
  function paintPhone() {
    const p = normalizePhone(f.phone);
    $('#ph-ok', el).textContent = !f.phone ? '' : validPhone(p) && (!p.startsWith('20') || /^201\d{9}$/.test(p)) ? 'تمام ✓' : 'الرقم ناقص أو غلط';
    $('#ph-ok', el).className = 'hint' + (f.phone && !validPhone(p) ? ' bad' : '');
  }
  async function suggest(term) {
    const hits = await searchCustomers(term);
    $('#sugg', el).innerHTML = hits.filter((c) => !(c.name === f.name && c.phone === normalizePhone(f.phone))).map((c) => {
      const n = list.filter((x) => x.customerId === c.id).length;
      return `<button type="button" class="sugg__i" data-c="${c.id}">${icon('users')}<span><b>${esc(c.name)}</b><small class="in--ltr">0${esc(c.phone.replace(/^20/, ''))}</small></span><em>${n ? `${n} حجز قبل كده` : 'عميلة قديمة'}</em></button>`;
    }).join('');
  }

  // ---------- الفلوس ----------
  function paintMoney() {
    const due = Math.max(0, (f.price || 0) - (f.paidNow || 0));
    $('#msum', el).innerHTML = f.price ? `<div><span>${f.kind === 'sale' ? 'السعر' : 'الإيجار'}</span><b>${money(f.price, s.currency)}</b></div>
      ${isNew ? `<div><span>العربون</span><b>${money(f.paidNow || 0, s.currency)}</b></div><div class="is-big"><span>الباقي وقت الاستلام</span><b>${money(due, s.currency)}</b></div>` : ''}
      ${f.kind === 'rent' && f.insurance ? `<div><span>+ تأمين بيترد</span><b>${money(f.insurance, s.currency)}</b></div>` : ''}` : '<p class="hint" style="margin:0">اكتبي السعر. لو كاتباه في صفحة الفستان بيتحط لوحده.</p>';
  }

  // ---------- الخطوات: اللي خلص بيتعلّم، واللي ناقص مكتوب تحت جنب زرار الحفظ ----------
  function missing() {
    const p = normalizePhone(f.phone), out = [];
    const add = (step, field, text) => out.push({ step, field, text });
    if (!validDate(f.pickup)) add('dates', f.event ? 'pickup' : 'event', 'المواعيد');
    else if (f.kind === 'rent' && !validDate(f.ret)) add('dates', 'ret', 'يوم الرجوع');
    else if (f.kind === 'rent' && f.ret < f.pickup) add('dates', 'ret', 'الرجوع لازم يبقى بعد الاستلام');
    if (!f.dressId) add('dress', 'dq', 'الفستان');
    else if (clash(f.dressId).length) add('dress', 'dq', 'الفستان ده محجوز في المواعيد دي');
    if (!validPhone(p)) add('cust', 'phone', f.phone ? 'رقم الموبايل مش مظبوط' : 'رقم الموبايل');
    if (!f.name.trim()) add('cust', 'cname', 'اسم العميلة');
    if (f.price == null) add('money', 'price', 'السعر');
    else if (isNew && (f.paidNow || 0) > (f.price || 0)) add('money', 'paid', 'العربون أكبر من السعر');
    return out;
  }
  function rail() {
    const miss = missing(), left = new Set(miss.map((x) => x.step));
    const now = miss[0]?.step;
    $$('#rail button', el).forEach((x) => {
      const k = x.dataset.step, done = !left.has(k);
      if (done !== x.classList.contains('is-done')) x.querySelector('i').innerHTML = done ? icon('check') : { dates: 1, dress: 2, cust: 3, money: 4 }[k];
      x.classList.toggle('is-done', done); x.classList.toggle('is-now', k === now);
    });
    const d = ctx.dresses.get(f.dressId), save = $('#save', el);
    save.classList.toggle('is-ready', !miss.length && (dirty || isNew));
    $('#msg', el).innerHTML = !isNew && !dirty ? 'مفيش تعديلات'
      : miss.length ? `<span class="dirty-dot"></span>ناقص: ${miss.map((x) => x.text).join('، ')}`
      : `<b class="code">${esc(d.code)}</b> · ${fmt(f.pickup, { day: 'numeric', month: 'short' })}${f.kind === 'rent' ? ` ← ${fmt(f.ret, { day: 'numeric', month: 'short' })}` : ''} · ${money(f.price, s.currency)}`;
  }

  const paintAll = () => { paintKind(); paintRange(); paintDresses(); paintPhone(); paintMoney(); };
  paintAll(); rail();
  for (const ev of ['click', 'input', 'change']) el.addEventListener(ev, () => setTimeout(rail));

  el.addEventListener('click', async (e) => {
    const stp = e.target.closest('[data-step]');
    if (stp) { const n = $('#s-' + stp.dataset.step, el); n.scrollIntoView({ behavior: 'smooth', block: 'center' }); n.querySelector('input:not([hidden])')?.focus({ preventScroll: true }); return; }
    const k = e.target.closest('#kind button');
    if (k) { f.kind = k.dataset.k; touched.price = false; applyDressDefaults(); $('#price', el).value = f.price ?? ''; setDirty(); paintAll(); return; }
    const d = e.target.closest('.dopt');
    if (d) {
      if (d.classList.contains('is-busy')) { toast('الفستان ده مش فاضي في المواعيد دي', 'bad'); return; }
      f.dressId = d.dataset.d; applyDressDefaults();
      $('#price', el).value = f.price ?? ''; if ($('#ins', el)) $('#ins', el).value = f.insurance ?? '';
      setDirty(); paintDresses(); paintMoney();
      $('#sel', el).scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (e.target.closest('#unsel')) { f.dressId = ''; paintDresses(); $('#dq', el).focus(); return; }
    const c = e.target.closest('.sugg__i');
    if (c) {
      const cu = await db.get('customers', c.dataset.c);
      f.name = cu.name; f.phone = '0' + cu.phone.replace(/^20/, '');
      $('#cname', el).value = f.name; $('#phone', el).value = f.phone;
      $('#sugg', el).innerHTML = ''; paintPhone(); setDirty();
      return;
    }
    if (e.target.closest('#save')) save();
  });

  el.addEventListener('input', (e) => {
    const t = e.target, v = t.value;
    if (t.id === 'event') {
      f.event = v;
      if (validDate(v)) {
        if (!touched.pickup) { f.pickup = addDays(v, -s.pickupBefore); $('#pickup', el).value = f.pickup; }
        if (!touched.ret) { f.ret = addDays(v, s.returnAfter); $('#ret', el).value = f.ret; }
      }
    }
    if (t.id === 'pickup') { f.pickup = v; touched.pickup = true; }
    if (t.id === 'ret') { f.ret = v; touched.ret = true; }
    if (t.id === 'clean') f.cleanDays = Math.max(0, Math.min(30, parseInt(v, 10) || 0));
    if (['event', 'pickup', 'ret', 'clean'].includes(t.id)) { paintRange(); paintDresses(); }
    if (t.id === 'dq') { dq = v; paintDresses(); return; }
    if (t.id === 'phone' || t.id === 'cname') {
      if (t.id === 'phone') { f.phone = v; paintPhone(); } else f.name = v;
      clearTimeout(suggT); suggT = setTimeout(() => suggest(v), 200);
    }
    if (t.id === 'price') { f.price = num(v); touched.price = true; paintMoney(); }
    if (t.id === 'ins') { f.insurance = num(v); touched.insurance = true; paintMoney(); }
    if (t.id === 'paid') { f.paidNow = num(v); paintMoney(); }
    if (t.id === 'method') f.method = v;
    if (t.id === 'alter') f.alter = v;
    if (t.id === 'notes') f.notes = v;
    if (t.id !== 'dq') setDirty();
  });
  el.addEventListener('change', (e) => { if (e.target.id === 'method') f.method = e.target.value; });

  async function save() {
    if (saving) return;
    const miss = missing()[0];
    if (miss) {
      const n = $('#' + miss.field, el);
      toast(`ناقص: ${miss.text}`, 'bad'); shake(n.closest('.f, .search') || n); n.focus({ preventScroll: true });
      return;
    }
    saving = true; $('#save', el).disabled = true;
    try {
      const c = await findOrCreateCustomer({ name: f.name.trim(), phone: f.phone });
      const d = ctx.dresses.get(f.dressId);
      const rec = {
        ...(b || {}), kind: f.kind, event: validDate(f.event) ? f.event : f.pickup, pickup: f.pickup,
        ret: f.kind === 'sale' ? null : f.ret, cleanDays: f.kind === 'sale' ? 0 : Number(f.cleanDays) || 0,
        dressId: d.id, dressCode: d.code, customerId: c.id,
        price: f.price, insurance: f.kind === 'sale' ? 0 : f.insurance || 0,
        alter: f.alter.trim(), notes: f.notes.trim(), status: b?.status || 'reserved',
      };
      if (isNew) rec.id = uid();
      const oldDress = b?.dressId;
      const saved = await saveBooking(rec, { isNew });
      // الفستان اتغير في التعديل: الفستان القديم يرجع متاح لو مبقاش عليه حجز قريب
      if (oldDress && oldDress !== saved.dressId) await syncDress(oldDress);
      if (isNew && f.paidNow) await addPayment(saved, f.kind === 'sale' ? 'sale' : 'rent', f.paidNow, f.method, 'عربون');
      dirty = false;
      toast(isNew ? `اتسجل حجز #${saved.no}` : 'اتحفظ التعديل');
      if (isNew) celebrate('اتسجل الحجز');
      navigate(`booking/${saved.id}${isNew ? '?new=1' : ''}`);
    } catch (x) {
      console.error(x); toast('حصلت مشكلة في الحفظ، جربي تاني', 'bad');
      saving = false; $('#save', el).disabled = false;
    }
  }

  const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', warn);
  return () => removeEventListener('beforeunload', warn);
}

// =====================================================================
// تفاصيل الحجز
// =====================================================================
async function detail(el, b0, q, navigate) {
  const s = await settings();
  const ctx = await loadCtx();
  let b = b0;
  title = `حجز ${b.no}`;
  // رسالة "الحجز اتسجل" بتظهر مرة واحدة بس
  let fresh = !!q.get('new');
  if (fresh) history.replaceState(null, '', `#/booking/${b.id}`);

  async function paint() {
    b = await db.get('bookings', b.id);
    const d = ctx.dresses.get(b.dressId) || await db.get('dresses', b.dressId);
    const c = await db.get('customers', b.customerId);
    const pays = await paymentsOf(b.id);
    const m = summary(b, pays);
    const cur = s.currency, $m = (n) => money(n, cur);
    const late = isLate(b);
    const sale = b.kind === 'sale';
    const clash = isActive(b) && b.dressId ? await conflicts(b.dressId, b.pickup, blockEnd(b), b.id) : [];
    const steps = sale
      ? [['اتحجز', b.createdAt], ['اتسلّم', b.outAt]]
      : [['اتحجز', b.createdAt], ['اتسلّم', b.outAt], ['رجع', b.returnedAt]];
    const stamp = (t) => (t ? new Date(t).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }) : '');

    el.innerHTML = `
    <a class="crumb" href="#/bookings">${icon('back')}الحجوزات</a>
    <section class="dhero bhero st">
      <a class="dhero__img" href="#/dress/${d?.id || ''}" aria-label="فستان ${esc(b.dressCode)}">${dressThumb(d, ctx)}</a>
      <div class="dhero__b"><span class="bhero__no">حجز #${b.no} · ${sale ? 'بيع' : 'إيجار'} ${statusPill(b)}</span>
        <h1>${c && can('customer.view') ? `<a href="#/customer/${c.id}">${esc(c.name || 'من غير اسم')}</a>` : esc(c?.name || 'من غير اسم')}</h1>
        <p><a class="code" href="#/dress/${d?.id || ''}">${esc(b.dressCode)}</a>${esc([d?.name, d?.type, d?.sizes?.length ? 'مقاس ' + d.sizes.join('، ') : '', d?.color].filter(Boolean).map((v) => ' · ' + v).join(''))}</p>
        ${c?.phone ? `<p dir="ltr" class="bhero__ph">0${esc(c.phone.replace(/^20/, ''))}</p>` : ''}
          <small class="hint">اتسجل ${new Date(b.createdAt).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}</small></div>
      <div class="dhero__a bhero__a">
        ${c?.phone ? `<a class="btn btn--wa" href="${waLink(c.phone, '')}" target="_blank" rel="noopener">${icon('wa')}واتساب</a><a class="btn btn--ghost" href="tel:+${esc(c.phone)}">${icon('phone')}اتصلي</a>` : ''}
        ${b.status !== 'cancelled' ? `<button class="btn btn--ghost" id="print">${icon('print')}${sale ? 'اطبعي الإيصال' : 'اطبعي العقد'}</button>` : ''}</div>
    </section>
    ${clash.length ? `<div class="callout callout--bad st" style="margin-bottom:16px" role="alert"><span>${icon('alert')}</span><div><b>الفستان ده محجوز في نفس الأيام لحجز تاني${clash.length > 1 ? ` (${clash.length})` : ''}: ${clash.map((x) => `<a href="#/booking/${x.id}">#${x.no}</a>`).join('، ')}</b><br>غالباً جهازين حجزوه وهما من غير نت. عدّلي واحد منهم وغيّري الفستان أو المعاد.</div></div>` : ''}

    ${fresh && b.status === 'reserved' ? `<div class="callout callout--dark st hello"><span>${icon('check')}</span><div><b>الحجز اتسجل والفستان اتقفل في المواعيد دي.</b><br>ابعتي للعميلة تأكيد بالتفاصيل على الواتساب.</div><button class="btn btn--wa btn--sm" data-msg="confirm">${icon('wa')}ابعتي التأكيد</button></div>` : ''}
    ${b.status === 'cancelled' ? `<div class="callout st" style="margin-bottom:16px"><span>${icon('info')}</span><div><b>الحجز ده اتلغى</b>${b.cancelReason ? ` · ${esc(b.cancelReason)}` : ''}${m.refunded ? `<br>اترد للعميلة ${$m(m.refunded)}.` : ''}</div></div>` : ''}
    ${late ? `<div class="callout callout--bad st" style="margin-bottom:16px"><span>${icon('alert')}</span><div><b>الفستان متأخر ${days(diffDays(b.ret, today()))}.</b><br>كان المفروض يرجع ${fmt(b.ret)}، وده ممكن يأثر على الحجز اللي بعده.</div><button class="btn btn--wa btn--sm" data-msg="late">${icon('wa')}كلّميها</button></div>` : ''}

    ${b.status !== 'cancelled' ? `<ol class="track st">${steps.map(([l, t], i) => `<li class="${t ? 'is-done' : steps.findIndex(([, x]) => !x) === i ? 'is-now' : ''}" style="--i:${i}"><i>${t ? icon('check') : i + 1}</i><b>${l}</b><small>${stamp(t)}</small></li>`).join('')}</ol>` : ''}

    <div class="form">
      <div class="stack">
        ${b.alter ? `<div class="callout st"><span>${icon('dress')}</span><div><b>تعديلات مطلوبة على الفستان</b><br>${esc(b.alter)}</div></div>` : ''}
        <section class="card st">
          <h2 class="sec">${icon('calendar')}المواعيد</h2>
          <div class="dl">
            <div><span>يوم المناسبة</span><b>${fmt(b.event)}</b><small>${rel(b.event)}</small></div>
            <div class="${pickupMissed(b) ? 'is-bad' : ''}"><span>الاستلام</span><b>${fmt(b.pickup)}</b><small>${b.outAt ? 'اتسلّم ✓' : rel(b.pickup)}</small></div>
            ${sale ? '' : `<div class="${late ? 'is-bad' : ''}"><span>الرجوع</span><b>${fmt(b.ret)}</b><small>${b.returnedAt ? 'رجع ✓' : rel(b.ret)}</small></div>
            <div><span>الفستان مقفول لحد</span><b>${fmt(blockEnd(b))}</b><small>${b.cleanDays ? days(b.cleanDays) + ' تنظيف' : 'من غير تنظيف'}</small></div>`}
          </div>
        </section>

        ${b.inspection ? `<section class="card st">
          <h2 class="sec">${icon('zoom')}فحص الفستان لما رجع</h2>
          <p style="margin:0 0 8px"><b>${{ ready: 'سليم وجاهز', clean: 'سليم ومحتاج تنظيف', damaged: 'فيه تلف' }[b.inspection.result] || ''}</b>${b.inspection.lateDays ? ` · رجع متأخر ${days(b.inspection.lateDays)}` : ''}</p>
          ${b.inspection.note ? `<p class="hint" style="margin:0 0 8px">${esc(b.inspection.note)}</p>` : ''}
          ${m.damage ? `<div class="dl"><div><span>الخصم</span><b>${$m(m.damage)}</b></div><div><span>من التأمين</span><b>${$m(m.deducted)}</b></div>${m.debt ? `<div class="is-bad"><span>لسه عليها</span><b>${$m(m.debt)}</b></div>` : ''}</div>` : ''}
        </section>` : ''}

        ${b.notes ? `<section class="card st"><h2 class="sec">ملاحظات</h2><p style="margin:0;white-space:pre-line">${esc(b.notes)}</p></section>` : ''}
      </div>

      <div class="stack">
        <section class="card st">
          <h2 class="sec">${icon('cash')}الفلوس</h2>
          <div class="msum">
            <div><span>${sale ? 'سعر البيع' : 'الإيجار'}</span><b>${$m(m.total)}</b></div>
            <div><span>اتدفع</span><b style="color:var(--ok)">${$m(m.paid)}</b></div>
            <div class="is-big${m.due ? ' is-due' : ''}"><span>الباقي</span><b>${m.due ? $m(m.due) : 'خالص ✓'}</b></div>
            ${sale ? '' : `<div class="msum__sep"></div>
            <div><span>التأمين المطلوب</span><b>${$m(m.insReq)}</b></div>
            <div><span>التأمين اللي معانا</span><b>${$m(m.insHeld)}</b></div>
            ${m.insOut ? `<div><span>اترد للعميلة</span><b>${$m(m.insOut)}</b></div>` : ''}
            ${m.debt ? `<div class="is-big is-due"><span>تعويض تلف لسه عليها</span><b>${$m(m.debt)}</b></div>` : ''}`}
          </div>
          ${pays.length ? `<details class="pays"><summary>كل الحركات (${pays.length})</summary><div class="pays__l">${pays.map((p) => `<div><span class="pays__k pays__k--${p.kind}">${PAY[p.kind]}</span><span>${esc(p.method || '')}${p.note ? ' · ' + esc(p.note) : ''}</span><b>${['ins_out', 'refund'].includes(p.kind) ? '−' : ''}${$m(p.amount)}</b><time>${new Date(p.at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })}</time></div>`).join('')}</div></details>` : ''}
          ${b.status !== 'cancelled' && can('booking.pay') ? `<button class="btn btn--ghost btn--sm" id="pay" style="margin-top:12px">${icon('plus')}سجّلي دفعة</button>` : ''}
        </section>

        ${c?.phone && templatesFor(b, m).length ? `<section class="card st">
          <h2 class="sec">${icon('wa')}رسايل واتساب</h2>
          <div class="wa-acts">${templatesFor(b, m).map((k) => `<button class="btn btn--ghost btn--sm" data-msg="${k}">${icon('wa')}${TEMPLATE_LABELS[k]}</button>`).join('')}</div>
          <p class="hint" style="margin:10px 0 0">بتشوفي الرسالة وتعدّليها قبل ما تتبعت. الكلام نفسه بيتغير من الإعدادات.</p>
        </section>` : ''}
      </div>
    </div>

    <div class="savebar">
      <span class="savebar__msg">${b.status === 'reserved' ? (m.due ? `الباقي ${$m(m.due)}` : 'الإيجار خالص') : b.status === 'out' ? `يرجع ${rel(b.ret)}` : ''}</span>
      ${b.status === 'reserved' ? `
        ${can('booking.cancel') ? `<button class="btn btn--ghost btn--sm" id="cancel" style="color:var(--bad)">الغي الحجز</button>` : ''}
        ${can('booking.edit') ? `<a class="btn btn--ghost btn--sm" href="#/booking/${b.id}?edit=1">عدّلي</a>` : ''}
        ${can('booking.handover') ? `<button class="btn btn--gold" id="deliver">${icon('upload')}سلّمي الفستان</button>` : ''}` : ''}
      ${b.status === 'out' && can('booking.handover') ? `<button class="btn btn--gold" id="receive">${icon('download')}استلمي الفستان</button>` : ''}
      ${b.status === 'returned' && m.debt && can('booking.pay') ? `<button class="btn btn--gold" id="pay-debt">${icon('cash')}سجّلي دفعة التعويض</button>` : ''}
    </div>`;
    stagger(el);
    return { d, c, pays, m };
  }

  let cur = await paint();

  // ---------- الرسايل ----------
  async function message(key) {
    const text = await fillTemplate(key, b, cur.c, cur.d, cur.m);
    await modal(`<h3 class="modal__t">${icon('wa')} ${TEMPLATE_LABELS[key]}</h3>
      <p class="modal__p">لـ ${esc(cur.c.name)} · <span class="in--ltr">0${esc(cur.c.phone.replace(/^20/, ''))}</span></p>
      <textarea class="in wa-text wa-box" id="wa-t" rows="9">${esc(text)}</textarea>
      <div class="modal__acts" style="margin-top:14px"><a class="btn btn--wa" id="wa-go" target="_blank" rel="noopener">${icon('wa')}${waOn() ? 'ابعتي' : 'افتحي الواتساب'}</a><button class="btn btn--ghost" data-no>اقفلي</button></div>`,
    (box, done) => {
      const go = $('#wa-go', box), t = $('#wa-t', box);
      const upd = () => { go.href = waLink(cur.c.phone, t.value); };
      upd(); t.addEventListener('input', upd);
      go.addEventListener('click', (e) => {
        if (!waOn()) { setTimeout(() => done(true), 300); return; }
        e.preventDefault(); sendDirect(cur.c.phone, t.value, cur.c.name).then((ok) => ok && done(true));
      });
      $('[data-no]', box).onclick = () => done(false);
    });
  }

  const methodSel = (id = 'mm') => `<select class="in" id="${id}">${s.methods.map((x) => `<option>${esc(x)}</option>`).join('')}</select>`;
  const moneyIn = (id, v, label, hint = '') => `<div class="f"><label for="${id}">${label}${hint ? ` <span class="hint">${hint}</span>` : ''}</label><div class="money"><input class="in" id="${id}" inputmode="numeric" value="${v ?? ''}"><em>${s.currency}</em></div></div>`;

  // ---------- التسليم ----------
  async function doDeliver() {
    const { m } = cur, sale = b.kind === 'sale';
    const early = b.pickup > today();
    const r = await modal(`<h3 class="modal__t">تسليم ${esc(b.dressCode)} لـ ${esc(cur.c?.name || '')}</h3>
      <p class="modal__p">${early ? `ميعاد الاستلام ${rel(b.pickup)}، بس تقدري تسلّمي بدري. ` : ''}${sale ? 'بعد التسليم الفستان هيتشال من المخزن ومن الموقع.' : 'خدي الباقي والتأمين قبل ما الفستان يخرج.'}</p>
      <div class="fgrid">
        ${moneyIn('dr', m.due || '', sale ? 'باقي التمن' : 'باقي الإيجار', m.due ? `الباقي ${money(m.due, s.currency)}` : 'خالص')}
        ${sale ? '' : moneyIn('di', m.insMissing || '', 'التأمين', m.insReq ? `المطلوب ${money(m.insReq, s.currency)}` : '')}
        <div class="f f--full"><label for="mm">اتدفع إزاي</label>${methodSel()}</div>
      </div>
      <div class="range-msg" id="dmsg" style="margin-top:12px"></div>
      <div class="modal__acts" style="margin-top:16px"><button class="btn btn--gold" data-ok>${icon('upload')}اتسلّم الفستان</button><button class="btn btn--ghost" data-no>لسه</button></div>`,
    (box, done) => {
      const chk = () => {
        const left = Math.max(0, m.due - (num($('#dr', box).value) || 0));
        const insLeft = sale ? 0 : Math.max(0, m.insMissing - (num($('#di', box).value) || 0));
        const msg = $('#dmsg', box);
        msg.className = 'range-msg ' + (left || insLeft ? 'is-bad' : 'is-ok');
        msg.innerHTML = left || insLeft ? `${icon('alert')}<span>${left ? `هيفضل عليها ${money(left, s.currency)} من ${sale ? 'التمن' : 'الإيجار'}. ` : ''}${insLeft ? `التأمين ناقص ${money(insLeft, s.currency)}.` : ''}</span>` : `${icon('check')}<span>كله تمام.</span>`;
      };
      box.addEventListener('input', chk); chk();
      $('[data-ok]', box).onclick = () => done({ rent: num($('#dr', box).value) || 0, insurance: sale ? 0 : num($('#di', box).value) || 0, method: $('#mm', box).value });
      $('[data-no]', box).onclick = () => done(null);
    });
    if (!r) return;
    await deliver(b, r);
    celebrate('اتسلّم');
    toast(sale ? 'الفستان اتباع واتسلّم' : 'الفستان اتسلّم. هيظهر في "مع العملاء"');
    cur = await paint();
  }

  // ---------- الاستلام والفحص ----------
  async function doReceive() {
    const { m } = cur;
    const lateDays = b.ret < today() ? diffDays(b.ret, today()) : 0;
    const r = await modal(`<h3 class="modal__t">استلام ${esc(b.dressCode)} من ${esc(cur.c?.name || '')}</h3>
      <p class="modal__p">افحصي الفستان كويس قدام العميلة: القماش، التطريز، الذيل، السوستة، والبقع.</p>
      ${lateDays ? `<div class="range-msg is-bad" style="margin-bottom:12px">${icon('clock')}<span>الفستان راجع متأخر ${days(lateDays)}.</span></div>` : ''}
      <div class="insp" id="insp">
        <label class="sopt"><input type="radio" name="res" value="clean" checked><span>${icon('check')}سليم ومحتاج تنظيف</span></label>
        <label class="sopt"><input type="radio" name="res" value="ready"><span>${icon('star')}سليم وجاهز على طول</span></label>
        <label class="sopt is-bad"><input type="radio" name="res" value="damaged"><span>${icon('alert')}فيه تلف أو حاجة ناقصة</span></label>
      </div>
      <div id="dmg" hidden>
        <div class="fgrid" style="margin-top:12px">
          <div class="f f--full"><label for="dn">إيه اللي حصل؟</label><input class="in" id="dn" placeholder="مثلاً: قطع في الذيل، بقعة على الصدر، ناقص حزام"></div>
          ${moneyIn('dc', '', 'تمن التصليح أو التعويض', 'ممكن يبقى أكتر من الإيجار')}
          <div class="f"><label for="ds">الفستان هيروح فين</label><select class="in" id="ds"><option value="damaged">تالف (مش هيتأجر)</option><option value="alteration">تعديل وتصليح</option><option value="cleaning">تنظيف بس</option></select></div>
        </div>
      </div>
      ${lateDays ? `<div class="fgrid" style="margin-top:12px">${moneyIn('lf', '', 'غرامة تأخير', 'اختياري')}</div>` : ''}
      <div class="calc" id="calc"></div>
      <label class="toggle" style="margin-top:12px"><span><b>رجّعت التأمين للعميلة دلوقتي</b><small id="rf-h"></small></span><span class="sw"><input type="checkbox" id="rf" checked><i></i></span></label>
      <div class="f" style="margin-top:10px"><label for="mm">اترد إزاي</label>${methodSel()}</div>
      <div class="modal__acts" style="margin-top:16px"><button class="btn btn--gold" data-ok>${icon('download')}الفستان رجع</button><button class="btn btn--ghost" data-no>لسه</button></div>`,
    (box, done) => {
      const vals = () => {
        const res = $('input[name=res]:checked', box).value;
        const dmg = res === 'damaged' ? num($('#dc', box).value) || 0 : 0;
        const lf = lateDays ? num($('#lf', box)?.value) || 0 : 0;
        return { res, dmg, lf, total: dmg + lf };
      };
      const calc = () => {
        const v = vals();
        $('#dmg', box).hidden = v.res !== 'damaged';
        const fromIns = Math.min(v.total, Math.max(0, m.insHeld));
        const back = Math.max(0, m.insHeld - fromIns), debt = Math.max(0, v.total - fromIns);
        $('#calc', box).innerHTML = `<div><span>التأمين اللي معانا</span><b>${money(m.insHeld, s.currency)}</b></div>
          ${v.total ? `<div><span>الخصم${v.lf && v.dmg ? ' (تصليح + تأخير)' : v.lf ? ' (تأخير)' : ''}</span><b style="color:var(--bad)">− ${money(v.total, s.currency)}</b></div>` : ''}
          <div class="is-big"><span>يترد للعميلة</span><b>${money(back, s.currency)}</b></div>
          ${debt ? `<div class="is-big is-due"><span>لسه عليها (أكتر من التأمين)</span><b>${money(debt, s.currency)}</b></div>` : ''}
          ${m.due ? `<div class="is-due"><span>وكمان باقي إيجار</span><b>${money(m.due, s.currency)}</b></div>` : ''}`;
        $('#rf-h', box).textContent = back ? `${money(back, s.currency)} هترجع لها` : 'مفيش حاجة هترجع';
      };
      box.addEventListener('input', calc); box.addEventListener('change', calc); calc();
      $('[data-ok]', box).onclick = () => {
        const v = vals();
        if (v.res === 'damaged' && !$('#dn', box).value.trim()) { toast('اكتبي إيه اللي حصل للفستان', 'bad'); $('#dn', box).focus(); return; }
        const notes = [v.res === 'damaged' ? $('#dn', box).value.trim() : '', v.lf ? `غرامة تأخير ${days(lateDays)}` : ''].filter(Boolean).join(' + ');
        done({ result: v.res, deduction: v.total, note: notes, dressStatus: v.res === 'damaged' ? $('#ds', box).value : null, refund: $('#rf', box).checked, method: $('#mm', box).value });
      };
      $('[data-no]', box).onclick = () => done(null);
    });
    if (!r) return;
    await receive(b, r);
    celebrate('رجع');
    toast(r.deduction > cur.m.insHeld ? 'الفستان رجع، واتسجلت مديونية على العميلة'
      : r.result === 'damaged' ? `الفستان رجع وفيه تلف${r.deduction ? ` · اتخصم ${money(r.deduction)} من التأمين` : ''}`
      : r.deduction ? `الفستان رجع · اتخصم ${money(r.deduction)} من التأمين` : 'الفستان رجع بالسلامة', r.result === 'damaged' ? 'info' : 'ok', 3500);
    cur = await paint();
  }

  // ---------- دفعة ----------
  async function doPay(kindDefault) {
    const { m } = cur, sale = b.kind === 'sale';
    // الفلوس الخارجة: رد التأمين لصلاحية التسليم والاستلام، ورد الفلوس لصلاحية الإلغاء
    const kinds = (sale ? ['sale', 'refund'] : ['rent', 'ins_in', 'damage', 'ins_out', 'refund'])
      .filter((k) => (k === 'refund' ? can('booking.cancel') : k === 'ins_out' ? can('booking.handover') : true));
    const def = kindDefault || (m.due ? (sale ? 'sale' : 'rent') : m.debt ? 'damage' : m.insMissing && b.status !== 'returned' ? 'ins_in' : kinds[0]);
    const guess = (k) => ({ rent: m.due, sale: m.due, ins_in: m.insMissing, damage: m.debt, ins_out: Math.max(0, m.insHeld) }[k] || '');
    const r = await modal(`<h3 class="modal__t">سجّلي دفعة</h3>
      <div class="fgrid">
        <div class="f f--full"><label for="pk">النوع</label><select class="in" id="pk">${kinds.map((k) => `<option value="${k}"${k === def ? ' selected' : ''}>${PAY[k]}${['ins_out', 'refund'].includes(k) ? ' (فلوس خارجة)' : ''}</option>`).join('')}</select></div>
        ${moneyIn('pa', guess(def), 'المبلغ')}
        <div class="f"><label for="mm">إزاي</label>${methodSel()}</div>
        <div class="f f--full"><label for="pn">ملاحظة</label><input class="in" id="pn" placeholder="اختياري"></div>
      </div>
      <div class="modal__acts" style="margin-top:16px"><button class="btn btn--gold" data-ok>${icon('check')}سجّلي</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
    (box, done) => {
      $('#pk', box).onchange = (e) => { $('#pa', box).value = guess(e.target.value); };
      $('[data-ok]', box).onclick = () => {
        const a = num($('#pa', box).value), k = $('#pk', box).value;
        if (!a) { toast('اكتبي المبلغ', 'bad'); return; }
        if (k === 'ins_out' && a > Math.max(0, m.insHeld)) { toast(`التأمين اللي معانا ${money(Math.max(0, m.insHeld), s.currency)} بس`, 'bad'); return; }
        if (k === 'refund' && a > m.paid) { toast(`العميلة دافعة ${money(m.paid, s.currency)} بس`, 'bad'); return; }
        if ((k === 'rent' || k === 'sale') && a > m.due) { toast(`الباقي ${money(m.due, s.currency)} بس. لو السعر اتغير عدّلي الحجز الأول`, 'bad'); return; }
        done({ kind: $('#pk', box).value, amount: a, method: $('#mm', box).value, note: $('#pn', box).value.trim() }); };
      $('[data-no]', box).onclick = () => done(null);
    });
    if (!r) return;
    await addPayment(b, r.kind, r.amount, r.method, r.note);
    toast('اتسجلت'); sound('coin');
    cur = await paint();
  }

  // ---------- الإلغاء ----------
  async function doCancel() {
    const { m } = cur;
    const r = await modal(`<h3 class="modal__t">إلغاء حجز #${b.no}</h3>
      <p class="modal__p">الفستان هيرجع فاضي في المواعيد دي، وعلى الموقع كمان بعد النشر.${m.paid ? ` العميلة دافعة ${money(m.paid, s.currency)}.` : ''}</p>
      <div class="fgrid">
        ${m.paid ? moneyIn('cr', '', 'هيترد لها كام؟', 'سيبيه فاضي لو مفيش') + `<div class="f"><label for="mm">إزاي</label>${methodSel()}</div>` : ''}
        <div class="f f--full"><label for="cn">السبب</label><input class="in" id="cn" placeholder="مثلاً: الفرح اتأجل"></div>
      </div>
      <div class="modal__acts" style="margin-top:16px"><button class="btn btn--danger" data-ok>الغي الحجز</button><button class="btn btn--ghost" data-no>لأ، سيبيه</button></div>`,
    (box, done) => {
      $('[data-ok]', box).onclick = () => {
        const rf = m.paid ? num($('#cr', box).value) || 0 : 0;
        if (rf > m.paid) { toast('المبلغ أكبر من اللي اتدفع', 'bad'); return; }
        done({ refund: rf, method: $('#mm', box)?.value, reason: $('#cn', box).value.trim() });
      };
      $('[data-no]', box).onclick = () => done(null);
    });
    if (!r) return;
    await cancel(b, r);
    toast('الحجز اتلغى');
    cur = await paint();
  }

  el.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (!t.dataset.msg) fresh = false;
    if (t.dataset.msg) message(t.dataset.msg);
    else if (t.id === 'deliver') doDeliver();
    else if (t.id === 'receive') doReceive();
    else if (t.id === 'pay') doPay();
    else if (t.id === 'pay-debt') doPay('damage');
    else if (t.id === 'cancel') doCancel();
    else if (t.id === 'print') printReceipt(b).catch((err) => toast(err.message, 'bad'));
  });
  // جاية من زرار "سلّمي" أو "استلمي" في القايمة: نفتح النافذة على طول
  const go = q.get('do');
  if (go) {
    history.replaceState(null, '', `#/booking/${b.id}`);
    if (can('booking.handover')) setTimeout(() => { if (!el.isConnected) return; if (go === 'deliver' && b.status === 'reserved') doDeliver(); if (go === 'receive' && b.status === 'out') doReceive(); }, 350);
  }
}
