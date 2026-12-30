// عميلة واحدة: بياناتها، صورة البطاقة (محمية)، حجوزاتها وفلوسها.
import { esc, icon, $, $$, toast, modal, confirmBox, stagger, countUp, still, tabs, tabBar, askedTab } from '../ui.js';
import { db, onChange } from '../db.js';
import { settings, money, normalizePhone, validPhone, latin } from '../store.js';
import { PAY, waLink } from '../bookings.js';
import { loadCtx, rowHTML, openWA } from '../bookui.js';
import { customerStats, showPhone, initials, patchCustomer, phoneTaken, deleteCustomer, saveIdCard, idCards, idCardBlob, deleteIdCard, logIdView, TAG_SUGGEST } from '../customers.js';
import { urlFor } from '../images.js';
import { hue } from './customers.js';
import { can, enabled, canOpenIds } from '../auth.js';
import { askPin } from '../lock.js';

export let title = 'عميلة';

export async function render(el, params, { navigate }) {
  const s = await settings();
  let c = await db.get('customers', params[1]);
  if (!c) { el.innerHTML = `<div class="empty">${icon('users')}<p>العميلة دي مش موجودة.</p><a class="btn btn--dark" href="#/customers">ارجعي للعملاء</a></div>`; return; }
  title = c.name || 'عميلة';
  c.tags ||= [];
  const m = (n) => money(n, s.currency);
  let tab = askedTab() || 'books';
  let x, ctx, cards, pays, shown = new Set();
  // صور البطاقة المتشفرة بتتفك في الذاكرة بس، والروابط بتتمسح أول ما الشاشة تتقفل
  let urls = {};
  const freeUrls = () => { Object.values(urls).forEach((u) => u.startsWith('blob:') && URL.revokeObjectURL(u)); urls = {}; };
  const edit = can('customer.edit'), idAdd = can('id.add'), idView = can('id.view');

  let pend = {}; // خانات اتكتبت ولسه بتتحفظ
  async function load() {
    c = { ...(await db.get('customers', c.id) || c), ...pend }; c.tags ||= [];
    x = (await customerStats()).get(c.id);
    ctx = await loadCtx();
    cards = await idCards(c.id);
    freeUrls();
    for (const k of cards) {
      if (k.blob) { if (idView) urls[k.side] = urlFor(k.blob); continue; }
      if (idView && canOpenIds()) { try { urls[k.side] = URL.createObjectURL(await idCardBlob(k)); } catch { /* مفتاح قديم */ } }
    }
    // عن طريق الحجوزات: لو حجز اتنقل من عميلة لتانية، دفعاته بتروح معاه
    const mine = await db.byIndex('bookings', 'customerId', c.id), loose = (await db.byIndex('payments', 'customerId', c.id)).filter((p) => !p.bookingId);
    pays = [...loose, ...(await Promise.all(mine.map((b) => db.byIndex('payments', 'bookingId', b.id)))).flat()].sort((a, b) => b.at - a.at);
  }

  function paint() {
    el.innerHTML = `
    <a class="crumb" href="#/customers">${icon('back')}العملاء</a>
    <div class="chead st">
      <span class="ava ava--lg" style="--h:${hue(c.id)}">${esc(initials(c.name))}</span>
      <div class="chead__b">
        <h1>${esc(c.name || 'من غير اسم')}</h1>
        <p><a class="in--ltr" href="tel:${esc(showPhone(c.phone))}">${esc(showPhone(c.phone))}</a>${c.phone2 ? ` · <a class="in--ltr" href="tel:${esc(latin(c.phone2).replace(/[^\d+]/g, ''))}">${esc(c.phone2)}</a>` : ''} · معانا من ${new Date(c.createdAt || Date.now()).toLocaleDateString('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' })}</p>
        <div class="chips">${c.tags.map((t) => `<span class="pill ${t === 'VIP' ? 't-gold' : 't-mute'}">${esc(t)}</span>`).join('')}${c.noOffers ? '<span class="pill t-mute">مش عايزة عروض</span>' : ''}</div>
      </div>
      <div class="chead__acts">
        <a class="btn btn--ghost btn--icon" href="tel:${esc(showPhone(c.phone))}" aria-label="اتصلي">${icon('phone')}</a>
        <a class="btn btn--wa btn--icon" href="${waLink(c.phone, '')}" target="_blank" rel="noopener" aria-label="واتساب">${icon('wa')}</a>
        ${can('booking.create') ? `<a class="btn btn--gold" href="#/booking/new?customer=${c.id}">${icon('plus')}حجز جديد ليها</a>` : ''}
      </div>
    </div>

    <div class="kpis">
      <div class="kpi st"><span>${icon('calendar')}الحجوزات</span><b data-n="${x.count}">0</b><small>${x.active ? `${x.active} شغال دلوقتي` : x.last ? `آخر مناسبة ${new Date(x.last + 'T12:00').toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'لسه محجزتش'}</small></div>
      <div class="kpi st"><span>${icon('cash')}اتعاملت بـ</span><b data-n="${x.spent}" data-money>0</b><small>إيجار وبيع وتعويضات</small></div>
      <div class="kpi st"><span>${icon('target')}تأمين معانا</span><b data-n="${x.insHeld}" data-money>0</b><small>أمانة بترجع لها</small></div>
      <div class="kpi ${x.debt || x.due ? 'kpi--bad' : 'kpi--dark'} st"><span>${icon('alert')}عليها</span><b data-n="${x.debt + x.due}" data-money>0</b><small>${x.debt ? `تعويض ${m(x.debt)}` : ''}${x.debt && x.due ? ' + ' : ''}${x.due ? `باقي حجز ${m(x.due)}` : ''}${!x.debt && !x.due ? 'مفيش' : ''}</small></div>
    </div>

    ${tabBar([['books', 'الحجوزات', 'calendar', x.bookings.length], ['money', 'الفلوس', 'cash', pays.length], ...(idAdd || idView ? [['id', 'البطاقة', 'eyeOff', cards.length]] : []), ['info', 'البيانات', 'user']])}
        <section class="card st" data-pane="books">
          <h2 class="sec">${icon('calendar')}الحجوزات <small>${x.bookings.length}</small></h2>
          <div class="rows">${x.bookings.length ? x.bookings.map((b) => rowHTML(b, ctx, { wa: b.status === 'reserved' ? 'pickup' : b.status === 'out' ? 'return' : '' })).join('') : '<p class="hint">لسه مفيش حجوزات.</p>'}</div>
        </section>
        <section class="card st" data-pane="money">
          <h2 class="sec">${icon('cash')}الفلوس <small>${pays.length} حركة</small></h2>
          ${pays.length ? `<div class="plist">${pays.map((p) => { const b = x.bookings.find((y) => y.id === p.bookingId); const out = ['ins_out', 'refund'].includes(p.kind);
            return `<div class="prow"><span class="prow__k">${PAY[p.kind] || p.kind}${b ? ` · <a href="#/booking/${b.id}">حجز ${b.no}</a>` : ''}</span><span class="hint">${new Date(p.at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })} · ${esc(p.method || '')}</span><b class="${out ? 'neg' : ['ins_in', 'deduct'].includes(p.kind) ? 'held' : 'pos'}">${out ? '−' : p.kind === 'deduct' ? '' : '+'}${m(p.amount)}</b></div>`; }).join('')}</div>` : '<p class="hint">مفيش فلوس اتسجلت لسه.</p>'}
        </section>
        ${idAdd || idView ? `<section class="card st idcard" data-pane="id">
          <h2 class="sec">${icon('eyeOff')}صورة البطاقة <small>${enabled() ? 'متشفرة' : 'محمية'}</small></h2>
          <p class="hint" style="margin:0 0 12px">${enabled()
            ? `متشفرة على الجهاز ده، ومبتطلعش على الموقع أبداً. ${idView ? 'بتبان مطموسة، ودوسي عليها عشان تتفتح، وكل مرة بتتفتح بتتسجل باسمك.' : 'تقدري تصوّريها، بس فتحها محتاج صلاحية من صاحبة المحل.'}`
            : 'على الجهاز ده بس، ومبتطلعش على الموقع أبداً. بتبان مطموسة، ودوسي عليها عشان تتفتح، وكل مرة بتتفتح بتتسجل.'}</p>
          <div class="idg">${['front', 'back'].map((side) => { const k = cards.find((y) => y.side === side); const label = side === 'front' ? 'وش البطاقة' : 'ضهر البطاقة';
            const up = idAdd ? `<input type="file" accept="image/*" capture="environment" data-up="${side}" hidden>` : '';
            let body;
            if (k && urls[side]) body = `<button type="button" class="idc__img" data-show="${side}" aria-label="افتحي صورة ${side === 'front' ? 'الوش' : 'الضهر'}"><img src="${urls[side]}" alt=""><span>${icon('eye')}دوسي عشان تشوفي</span></button>
                <div class="idc__acts">${idAdd ? `<label class="btn btn--ghost btn--sm">${icon('camera')}غيّري${up}</label>` : ''}<button type="button" class="btn btn--ghost btn--sm btn--icon" data-del="${k.id}" aria-label="امسحي">${icon('trash')}</button></div>`;
            else if (k && idView) body = `<button type="button" class="idc__lock" data-unlock>${icon('lock')}<b>${label}</b><small>متشفرة · اكتبي رقمك السري عشان تفتحيها</small></button>`;
            else if (k) body = `<div class="idc__lock is-sealed">${icon('lock')}<b>${label}</b><small>اتحفظت ومتشفرة ✓</small>${idAdd ? `<label class="btn btn--ghost btn--sm" style="margin-top:6px">${icon('camera')}غيّري${up}</label>` : ''}</div>`;
            else body = idAdd ? `<label class="idc__add">${icon('camera')}<b>${label}</b><small>صوّري أو اختاري صورة</small>${up}</label>` : `<div class="idc__lock is-empty">${icon('image')}<b>${label}</b><small>لسه متصوّرتش</small></div>`;
            return `<div class="idc${k ? ' has' : ''}${shown.has(side) ? ' is-shown' : ''}" data-side="${side}">${body}</div>`; }).join('')}</div>
        </section>` : ''}

        <div class="stack" data-pane="info">
        <section class="card st">
          <h2 class="sec">${icon('users')}البيانات</h2>
          <div class="fgrid">
            <div class="f"><label for="c-name">الاسم</label><input class="in" id="c-name" data-f="name" value="${esc(c.name)}"></div>
            <div class="f"><label for="c-phone">الموبايل <span class="hint" id="c-ph"></span></label><input class="in in--ltr" id="c-phone" data-f="phone" type="tel" inputmode="tel" value="${esc(showPhone(c.phone))}"></div>
            <div class="f"><label for="c-phone2">رقم تاني <span class="hint">اختياري</span></label><input class="in in--ltr" id="c-phone2" data-f="phone2" type="tel" inputmode="tel" value="${esc(c.phone2 || '')}"></div>
            <div class="f"><label for="c-area">المنطقة</label><input class="in" id="c-area" data-f="area" value="${esc(c.area || '')}" placeholder="المعادي، مدينة نصر…"></div>
            <div class="f f--full"><label for="c-notes">ملاحظات</label><textarea class="in" id="c-notes" data-f="notes" rows="2" placeholder="مقاسها، ذوقها، أي حاجة تفتكريها">${esc(c.notes || '')}</textarea></div>
          </div>
          <span class="lbl hint" style="display:block;margin:12px 0 6px">تاجات</span>
          <div class="chips" id="tags">${[...new Set([...TAG_SUGGEST, ...c.tags])].map((t) => `<button type="button" class="chip${c.tags.includes(t) ? ' is-on' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}<button type="button" class="chip" id="tag-new">+ تاج</button></div>
          <label class="toggle" style="margin-top:14px"><span><b>مش عايزة عروض</b><small>مش هتظهر في حملات الواتساب</small></span><span class="sw"><input type="checkbox" id="c-no"${c.noOffers ? ' checked' : ''}><i></i></span></label>
          <label class="toggle" style="margin-top:8px"><span><b>من غير رسايل لوحدها</b><small>لا تأكيد ولا تذكير غير اللي تبعتيه بإيدك</small></span><span class="sw"><input type="checkbox" id="c-na"${c.noAuto ? ' checked' : ''}><i></i></span></label>
          <p class="hint" id="c-saved" style="margin:10px 0 0;min-height:1.4em"></p>
        </section>

        ${x.bookings.length || !can('customer.delete') ? '' : `<button class="btn btn--ghost st" id="c-del" style="color:var(--bad);justify-self:start">${icon('trash')}امسحي العميلة</button>`}
        </div>`;
    tabs(el, 'customer/' + c.id, tab, (k) => { tab = k; });
    stagger(el);
    if (!edit) {
      $$('[data-f], #c-no, #tags button', el).forEach((i) => { i.disabled = true; });
      $('#c-saved', el).textContent = 'تعديل بيانات العملاء محتاج صلاحية من صاحبة المحل.';
    }
    $$('.kpi [data-n]', el).forEach((b) => countUp(b, +b.dataset.n, b.hasAttribute('data-money') ? { fmt: (n) => m(Math.round(n)) } : undefined));
  }

  await load(); paint();

  // ---------- حفظ البيانات أول بأول ----------
  let timer, why = '';
  const flush = async () => {
    clearTimeout(timer); const ch = pend, w = why; if (!Object.keys(ch).length) return;
    pend = {};
    try { const r = await patchCustomer(c.id, ch, w); if (r) title = r.name || title; saved(r ? `${icon('check')}اتحفظ` : 'العميلة دي اتمسحت من جهاز تاني'); }
    catch (err) { pend = { ...ch, ...pend }; saved(`<span class="bad">${esc(err.message)}</span>`); }
  };
  const saved = (t) => { const p = $('#c-saved', el); if (p) p.innerHTML = t; };
  const save = (ch, what) => { Object.assign(c, ch); Object.assign(pend, ch); why = what; clearTimeout(timer); saved('<span class="dirty-dot"></span>بحفظ…'); timer = setTimeout(flush, 600); };
  let phN = 0;
  el.addEventListener('input', async (e) => {
    const f = e.target.dataset.f; if (!f) return;
    const v = e.target.value.trim();
    if (f === 'phone') {
      const p = normalizePhone(v), hint = $('#c-ph', el), my = ++phN; delete pend.phone;
      if (!validPhone(p)) { hint.textContent = 'الرقم ناقص أو غلط'; hint.className = 'hint bad'; return; }
      const other = await phoneTaken(p, c.id); if (my !== phN) return;
      if (other) { hint.innerHTML = `متسجل باسم <a href="#/customer/${other.id}">${esc(other.name)}</a>`; hint.className = 'hint bad'; return; }
      hint.textContent = 'تمام ✓'; hint.className = 'hint'; save({ phone: p }, 'تعديل بيانات');
    } else save({ [f]: v }, 'تعديل بيانات');
  });
  el.addEventListener('change', async (e) => {
    if (e.target.id === 'c-no') { save({ noOffers: e.target.checked }, e.target.checked ? 'وقف العروض' : 'رجوع العروض'); }
    if (e.target.id === 'c-na') { save({ noAuto: e.target.checked }, e.target.checked ? 'وقف الرسايل التلقائية' : 'رجوع الرسايل التلقائية'); }
    const side = e.target.dataset.up;
    if (side && e.target.files[0]) {
      try { await saveIdCard(c, side, e.target.files[0]); shown.add(side); toast(enabled() ? 'صورة البطاقة اتحفظت متشفرة' : 'صورة البطاقة اتحفظت على الجهاز'); }
      catch (err) { toast(err.message?.startsWith('مش مسموح') ? err.message : 'مقدرتش أقرا الصورة دي', 'bad'); }
    }
  });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tag]');
    if (t) { const g = t.dataset.tag; save({ tags: c.tags.includes(g) ? c.tags.filter((y) => y !== g) : [...c.tags, g] }, 'تاجات'); t.classList.toggle('is-on'); return; }
    if (e.target.closest('#tag-new')) {
      const v = await modal(`<h3 class="modal__t">تاج جديد</h3><input class="in" id="tn" placeholder="مثلاً: بتحب الدانتيل"><div class="modal__acts"><button class="btn btn--gold" data-ok>ضيفي</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
        (box, done) => { $('#tn', box).focus(); $('[data-ok]', box).onclick = () => done($('#tn', box).value.trim()); $('[data-no]', box).onclick = () => done(null); $('#tn', box).onkeydown = (k) => k.key === 'Enter' && done($('#tn', box).value.trim()); });
      if (v && !c.tags.includes(v)) { save({ tags: [...c.tags, v] }, 'تاجات'); await flush(); still(paint); }
      return;
    }
    const sh = e.target.closest('[data-show]');
    if (sh) {
      const side = sh.dataset.show;
      if (shown.has(side)) { // فتح بالحجم الكامل
        const k = cards.find((y) => y.side === side);
        modal(`<img src="${urls[side]}" alt="صورة البطاقة" style="width:100%;border-radius:14px;display:block"><div class="modal__acts"><button class="btn btn--ghost" data-no>اقفلي</button></div>`, (box, done) => { $('[data-no]', box).onclick = () => done(); });
      } else { shown.add(side); sh.closest('.idc').classList.add('is-shown'); await logIdView(c); }
      return;
    }
    if (e.target.closest('[data-unlock]')) { if (await askPin('عشان تفتحي صور البطايق المتشفرة')) { await load(); still(paint); } return; }
    const del = e.target.closest('[data-del]');
    if (del && await confirmBox('تمسحي صورة البطاقة؟', 'الصورة هتتمسح من الجهاز ومش هترجع.', { ok: 'امسحي' })) { await deleteIdCard(cards.find((y) => y.id === del.dataset.del), c); return; }
    const w = e.target.closest('[data-wa]');
    if (w) { openWA(w.dataset.wa, w.dataset.b, ctx); return; }
    if (e.target.closest('#c-del') && await confirmBox(`تمسحي ${c.name}؟`, 'هتتمسح هي وصور البطاقة بتاعتها، ومن قايمة الانتظار وطلبات الموقع كمان.', { ok: 'امسحي' })) {
      try { await deleteCustomer(c); toast('العميلة اتمسحت'); navigate('customers'); } catch (err) { toast(err.message, 'bad', 4000); }
    }
  });

  let rt;
  const off = onChange((name) => {
    if (!['idcards', 'bookings', 'payments'].includes(name)) return;
    clearTimeout(rt); rt = setTimeout(redraw, 200);
  });
  // وهي بتكتب مابنرسمش الشاشة من تحت إيدها: بنستنى لما تخلص
  async function redraw() {
    if (!el.isConnected) return;
    if (el.contains(document.activeElement) && document.activeElement.matches('[data-f]')) { rt = setTimeout(redraw, 1000); return; }
    await load(); still(paint);
  }
  const hide = () => { if (document.hidden) flush(); };
  document.addEventListener('visibilitychange', hide);
  return () => { off(); clearTimeout(rt); flush(); document.removeEventListener('visibilitychange', hide); freeUrls(); };
}
