import { esc, icon, $, $$, toast, modal, confirmBox, stagger } from '../ui.js';
import { STATUSES, settings, saveSettings, nextCode, saveDress, patchDress, dresses, sortSizes, num, latin } from '../store.js';
import { db, uid } from '../db.js';
import { sameVal } from '../merge.js';
import { setLeave } from '../leave.js';
import { processPhoto, photosOf, thumb, checkQuality, GUIDE, kb } from '../images.js';
import { openOriginal } from '../viewer.js';
import { can } from '../auth.js';
import { removeDress } from '../remove.js';
import { shake, celebrate } from '../motion.js';
import { loadCtx, dressThumb } from '../bookui.js';
import { statusOf, trashed, money, feat } from '../store.js';
import { labelsModal } from '../qr.js';
import { sortTasks } from '../tasks.js';
import { taskHTML, taskModal, taskClick } from '../taskui.js';
import { canTask } from '../tasks.js';
import { onChange } from '../db.js';
import { openWaits, canWait } from '../waits.js';
import { waitCard, waitClick, waitModal } from '../waitui.js';

export let title = 'فستان';

const TONE = { ok: '#2E9E64', gold: '#D2AE67', info: '#4C7DD0', cyan: '#1A9BBA', violet: '#8B5FD3', bad: '#D9473E', mute: '#B9B0A4' };

export async function render(el, params, { navigate }) {
  const isNew = params[1] === 'new';
  const s = await settings();
  let d = isNew ? null : await db.get('dresses', params[1]);
  if (d && trashed().has(d.id)) d = null;
  if (!isNew && !d) { el.innerHTML = `<div class="empty">${icon('dress')}<p>الفستان ده مش موجود.</p><a class="btn btn--dark" href="#/dresses">ارجعي للفساتين</a></div>`; return; }
  if (isNew) {
    const type = s.types[0]?.name || '';
    d = { id: uid(), code: await nextCode(type), name: '', type, sizes: [], color: '', status: 'available', visible: true, forSale: false,
      rentPrice: null, salePrice: null, deposit: null, cost: null, description: '', photos: [] };
  }
  title = isNew ? 'فستان جديد' : d.code;
  const ctx0 = isNew ? null : await loadCtx();
  // من غير صلاحية التعديل: بتتفرج بس (ولو معاها صلاحية الحالة تقدر تغيّرها وتحفظ)
  const canEdit = can('dress.edit'), canStatus = canEdit || can('dress.status');
  const draft = structuredClone(d);
  let photos = isNew ? [] : await photosOf(d);
  const addedNow = new Set();
  let dirty = false, saved = false, focusMode = null, working = 0; // working: صور لسه بتتجهز

  el.innerHTML = `
  <a class="crumb" href="#/dresses">${icon('back')}الفساتين</a>
  ${isNew ? '<div class="head"><div><h1>فستان جديد</h1><p>املي البيانات وحطي الصور، وبعدين احفظي.</p></div></div>'
    : `<section class="dhero st"><span class="dhero__img" style="view-transition-name:dress">${dressThumb(d, ctx0)}</span>
      <div class="dhero__b"><span class="pill t-${statusOf(d.status).tone}">${statusOf(d.status).label}</span><h1 class="code">${esc(d.code)}</h1>
        <p>${esc([d.name, d.type, d.sizes?.length ? 'مقاس ' + d.sizes.join('، ') : '', d.color].filter(Boolean).join(' · '))}</p>
        ${d.rentPrice ? `<b class="dhero__p">${money(d.rentPrice, s.currency)}</b>` : ''}</div>
      <div class="dhero__a">${can('booking.create') && d.status !== 'sold' ? `<a class="btn btn--gold" href="#/booking/new?dress=${d.id}">${icon('calendar')}احجزي الفستان</a>` : ''}
        ${feat().qr ? `<button type="button" class="btn btn--ghost" id="qr">${icon('qr')}كود الفستان</button>` : ''}
        ${feat().fit && canTask() && d.status !== 'sold' ? `<button type="button" class="btn btn--ghost" id="fix">${icon('scissors')}محتاج تصليح</button>` : ''}
        ${can('money.expense') && d.status !== 'sold' ? `<a class="btn btn--ghost" href="#/money?exp=${d.id}">${icon('cash')}سجّلي مصروف عليه</a>` : ''}</div></section>`}

  <div id="dtk"></div>
  <div class="form">
    <div class="stack">
      <section class="card st">
        <h2 class="sec">${icon('camera')}الصور <small>أول صورة هي اللي بتظهر في الكارت</small></h2>
        <div class="ph-drop" id="drop">
          <b>حطي صور الفستان هنا</b>
          <span class="hint">من قدام، ومن ورا، وقريب على التفاصيل والذيل. تقدري تحطي كذا صورة مرة واحدة.</span>
          <div class="acts">
            <label class="btn btn--dark">${icon('camera')}صوّري دلوقتي<input type="file" accept="image/*" capture="environment" id="cam" hidden></label>
            <label class="btn btn--ghost">${icon('image')}اختاري من الصور<input type="file" accept="image/*" multiple id="pick" hidden></label>
          </div>
        </div>
        <div class="ph-list" id="phs"></div>
        <div class="qnotes" id="qnotes"></div>
      </section>

      <section class="card st">
        <h2 class="sec">${icon('dress')}بيانات الفستان</h2>
        <div class="fgrid">
          <div class="f"><label for="code">الكود <span class="hint">بيتعمل لوحده</span></label><input class="in in--ltr" id="code" value="${esc(draft.code)}" autocomplete="off"><span class="hint bad" id="code-err" hidden></span></div>
          <div class="f"><label for="type">النوع</label><select class="in" id="type">${s.types.map((t) => `<option${t.name === draft.type ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}${can('settings') ? '<option value="__new">+ نوع جديد…</option>' : ''}</select></div>
          <div class="f"><label for="name">الاسم <span class="hint">اختياري، بيظهر في الموقع</span></label><input class="in" id="name" value="${esc(draft.name)}" placeholder="مثلاً: زفاف دانتيل ملكي"></div>
          <div class="f"><label for="color">اللون</label><input class="in" id="color" value="${esc(draft.color)}" placeholder="أوف وايت، دهبي…" list="colors"><datalist id="colors">${['أبيض', 'أوف وايت', 'شامبين', 'دهبي', 'فضي', 'بينك', 'روز', 'موف', 'نبيتي', 'أحمر', 'أسود', 'كحلي', 'سماوي', 'أخضر'].map((c) => `<option>${c}</option>`).join('')}</datalist></div>
          <div class="f f--full"><span class="lbl">المقاسات <span class="hint">اختاري كل المقاسات اللي الفستان يلبسها</span></span><div class="sopts" id="sizes"></div></div>
          <div class="f f--full"><label for="desc">وصف <span class="hint">اختياري</span></label><textarea class="in" id="desc" placeholder="دانتيل فرنساوي، ذيل طويل، كم شفاف…">${esc(draft.description)}</textarea></div>
        </div>
      </section>
    </div>

    <div class="stack">
      <section class="card st">
        <h2 class="sec">الحالة</h2>
        <div class="status-pick" id="status">${STATUSES.map((x) => `<label class="sopt" style="--c:${TONE[x.tone]}"><input type="radio" name="st" value="${x.id}"${x.id === draft.status ? ' checked' : ''}><span>${x.label}</span></label>`).join('')}</div>
        <p class="hint" style="margin:10px 0 0">"محجوز" و"مع العميلة" بيتغيروا لوحدهم من الحجوزات. التنظيف والتعديل والتالف إنتي اللي بتحطيهم.</p>
      </section>

      ${isNew ? '' : `<section class="card st" id="dbk">
        <h2 class="sec">${icon('calendar')}الحجوزات</h2>
        <div class="earn" id="dbk-e" hidden></div>
        <div class="rows" id="dbk-l"><p class="hint">بحمّل…</p></div>
        <div id="dwt"></div>
      </section>`}

      <section class="card st">
        <h2 class="sec">${icon('cash')}الأسعار</h2>
        <div class="fgrid">
          <div class="f"><label for="rent">سعر الإيجار</label><div class="money"><input class="in" id="rent" inputmode="numeric" value="${draft.rentPrice ?? ''}"><em>${s.currency}</em></div></div>
          <div class="f"><label for="deposit">التأمين</label><div class="money"><input class="in" id="deposit" inputmode="numeric" value="${draft.deposit ?? ''}"><em>${s.currency}</em></div></div>
          <div class="f" id="sale-f"><label for="sale">سعر البيع</label><div class="money"><input class="in" id="sale" inputmode="numeric" value="${draft.salePrice ?? ''}"><em>${s.currency}</em></div></div>
          <div class="f"><label for="cost">تمن الشرا <span class="hint">للأدمن بس</span></label><div class="money"><input class="in" id="cost" inputmode="numeric" value="${draft.cost ?? ''}"><em>${s.currency}</em></div></div>
        </div>
      </section>

      <section class="card st stack" style="gap:10px">
        <h2 class="sec" style="margin:0">${icon('globe')}على الموقع</h2>
        <label class="toggle"><span><b>ظاهر على الموقع</b><small>لو قفلتيه الفستان يفضل في البرنامج بس</small></span><span class="sw"><input type="checkbox" id="visible"${draft.visible ? ' checked' : ''}><i></i></span></label>
        <label class="toggle"><span><b>متاح للبيع كمان</b><small>بيظهر عليه "إيجار أو بيع"</small></span><span class="sw"><input type="checkbox" id="forSale"${draft.forSale ? ' checked' : ''}><i></i></span></label>
      </section>

      <details class="guide st"${isNew ? ' open' : ''}>
        <summary>${icon('camera')}إزاي تصوّري الفستان صح</summary>
        <div class="guide__frame"><svg viewBox="0 0 46 70" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M18 6l-2 8 4 6-10 44h26L26 20l4-6-2-8M18 6q5 3 10 0"/></svg></div>
        <ul>
          <li>امسكي الموبايل <b>واقف</b> (طولي)، والفستان كله جوه الصورة من فوق لتحت.</li>
          <li>صوّري بالكاميرا العادية <b>من غير زوم</b>، وقرّبي إنتي بدل الزوم.</li>
          <li>نور النهار جنب الشباك أحسن من الفلاش، والخلفية سادة.</li>
          <li>اضغطي على الفستان في الشاشة قبل التصوير عشان يبقى واضح.</li>
          <li>صورة من قدام، ومن ورا، وقريب على التطريز والذيل.</li>
        </ul>
        <p class="hint" style="color:#A9A094;margin:10px 0 0">البرنامج بيحتفظ بالصورة الأصلية زي ما هي، وبيعمل نسخ الموقع لوحده (600 و1200 و2400 بكسل، وواحدة بحجم الأصل للزوم). الأحسن تبقى الصورة ${GUIDE.minLong} بكسل أو أكتر، وأي موبايل حديث بيصوّر أكبر من كده.</p>
      </details>
    </div>
  </div>

  ${!isNew && can('dress.delete') ? `<section class="delz st"><div><b>مش محتاجة الفستان ده خالص؟</b><small>لو اتباع أو بيتصلّح غيّري حالته بس، وحجوزاته وفلوسه تفضل باينة.</small></div><button type="button" class="btn btn--line-bad btn--sm" id="del">${icon('trash')}امسحي الفستان</button></section>` : ''}
  <div class="savebar">
    <span class="savebar__msg" id="msg">${isNew ? 'فستان جديد لسه متحفظش' : 'مفيش تعديلات'}</span>
    <button class="btn btn--gold" id="save">${icon('check')}احفظي</button>
  </div>`;
  stagger(el);
  if (!can('dress.cost')) $('#cost', el).closest('.f').hidden = true;
  if (!canEdit) {
    el.classList.add('is-readonly');
    $('#drop', el).hidden = true;
    $('.head, .dhero', el).insertAdjacentHTML('afterend', `<div class="callout st" style="margin-bottom:16px"><span>${icon('eye')}</span><div><b>بتتفرجي بس.</b> ${canStatus ? 'تقدري تغيّري حالة الفستان وتحفظي.' : 'تعديل الفستان محتاج صلاحية من صاحبة المحل.'}</div></div>`);
    if (!canStatus) $('#save', el).remove();
  }

  // تصليحات الفستان نفسه (من غير حجز)
  async function fixes() {
    const box = $('#dtk', el); if (!box || isNew) return;
    const l = sortTasks((await db.all('tasks')).filter((t) => t.dressId === d.id && !t.bookingId && !t.done));
    box.innerHTML = l.length ? `<section class="card" style="margin-bottom:16px"><h2 class="sec">${icon('scissors')}تصليحات مفتوحة</h2><div class="tks">${l.map((t) => taskHTML(t)).join('')}</div></section>` : '';
  }
  fixes(); const offT = onChange((n) => { if (n === 'tasks' && el.isConnected) fixes(); });
  // مين مستنية الفستان ده
  const waits = async () => {
    const box = $('#dwt', el); if (!box || !feat().wait || !canWait() || d.status === 'sold') return;
    const l = (await openWaits()).filter((x) => x.w.dressId === d.id);
    box.innerHTML = `${l.length ? `<h3 class="sec" style="font-size:15px;margin:16px 0 8px">${icon('clock')}في الانتظار <small>${l.length}</small></h3><div class="rqs">${l.map((x) => waitCard(x)).join('')}</div>` : ''}<button type="button" class="btn btn--ghost btn--sm" id="wt-add" style="margin-top:12px">${icon('plus')}ضيفي للانتظار</button>`;
  };
  waits(); const offW = onChange((n) => { if ((n === 'waits' || n === 'bookings') && el.isConnected) waits(); });
  $('#dwt', el)?.addEventListener('click', async (e) => { if (e.target.closest('#wt-add')) await waitModal(d); else await waitClick(e); });
  $('#dtk', el)?.addEventListener('click', taskClick);
  $('#qr', el)?.addEventListener('click', () => labelsModal([d.id]));
  $('#fix', el)?.addEventListener('click', () => taskModal('alt', { dress: d }));

  const setDirty = () => { dirty = true; $('#save', el)?.classList.add('is-ready'); $('#msg', el).innerHTML = '<span class="dirty-dot"></span>في تعديلات لسه متحفظتش'; };

  // ---------- المقاسات ----------
  function sizes() {
    const all = sortSizes(new Set([...s.sizes, ...draft.sizes]));
    $('#sizes', el).innerHTML = all.map((z) => `<label class="sopt"><input type="checkbox" value="${esc(z)}"${draft.sizes.includes(z) ? ' checked' : ''}><span>${esc(z)}</span></label>`).join('') +
      (can('settings') ? '<button type="button" class="chip" id="add-size">+ مقاس جديد</button>' : '');
  }
  sizes();
  if (!canEdit) {
    $('#add-size', el)?.remove();
    $$('.form input, .form select, .form textarea', el).forEach((i) => { if (!(canStatus && i.name === 'st')) i.disabled = true; });
  }
  $('#sizes', el).addEventListener('change', (e) => {
    const v = e.target.value;
    draft.sizes = e.target.checked ? sortSizes([...draft.sizes, v]) : draft.sizes.filter((z) => z !== v);
    setDirty();
  });
  $('#sizes', el).addEventListener('click', async (e) => {
    if (!e.target.closest('#add-size')) return;
    const v = await ask('مقاس جديد', 'اكتبي المقاس زي ما بتقوليه في المحل (مثلاً XXL أو 3XL أو فري سايز)');
    if (!v) return;
    const now = await settings();
    if (!now.sizes.includes(v)) { now.sizes = sortSizes([...now.sizes, v]); await saveSettings(now); }
    s.sizes = now.sizes;
    if (!draft.sizes.includes(v)) draft.sizes = sortSizes([...draft.sizes, v]);
    sizes(); setDirty();
    toast(`اتضاف مقاس ${v}، وهيظهر في فلاتر الموقع`);
  });

  // ---------- النوع ----------
  const typeSel = $('#type', el);
  typeSel.addEventListener('change', async () => {
    if (typeSel.value === '__new') {
      const v = await ask('نوع جديد', 'مثلاً: أطفال، محجبات، حنة');
      const now = v ? await settings() : s; s.types = now.types;
      if (v && !s.types.some((t) => t.name === v)) {
        const used = new Set(s.types.map((t) => t.prefix));
        const prefix = [...'KHAMNPRTVXYZ'].find((c) => !used.has(c)) || 'X';
        now.types.push({ name: v, prefix }); await saveSettings(now);
        typeSel.querySelector('option[value="__new"]').insertAdjacentHTML('beforebegin', `<option>${esc(v)}</option>`);
        toast(`اتضاف نوع ${v} بكود ${prefix}، وهيظهر في فلاتر الموقع`);
      }
      typeSel.value = v || draft.type;
    }
    if (typeSel.value === draft.type) return;
    const oldAuto = isNew && draft.code === (await nextCodeFor(draft.type));
    draft.type = typeSel.value;
    if (oldAuto) { draft.code = await nextCode(draft.type); $('#code', el).value = draft.code; }
    setDirty();
  });
  const nextCodeFor = (t) => nextCode(t);

  // ---------- باقي الحقول ----------
  const bind = (id, key, fn = (v) => v) => $('#' + id, el).addEventListener('input', (e) => { draft[key] = fn(e.target.value); setDirty(); });
  bind('code', 'code', (v) => latin(v).trim().toUpperCase()); bind('name', 'name'); bind('color', 'color'); bind('desc', 'description');
  bind('rent', 'rentPrice', num); bind('deposit', 'deposit', num); bind('sale', 'salePrice', num); bind('cost', 'cost', num);
  $('#status', el).addEventListener('change', (e) => { draft.status = e.target.value; draft.autoStatus = false; setDirty(); });

  // ---------- حجوزات الفستان ----------
  if (!isNew) {
    (async () => {
      const [{ rowHTML, loadCtx }, { isActive, dressEarnings }, { settings: st, money: mn }] = await Promise.all([import('../bookui.js'), import('../bookings.js'), import('../store.js')]);
      // الفستان ده كسب كام (لصاحبة صلاحية الفلوس)، والربح بعد تمن الشرا (لصاحبة صلاحية تمن الشرا)
      if (can('money.view')) {
        const e = (await dressEarnings()).get(d.id), cur = (await st()).currency, eb = $('#dbk-e', el);
        if (e && eb) {
          const cost = Number(d.cost) || 0, showCost = can('dress.cost') && cost > 0, gain = e.income - e.spent, net = gain - cost;
          eb.hidden = false;
          eb.innerHTML = `<div><span>اتأجر</span><b>${e.rentals} مرة</b></div><div><span>دخّل</span><b>${mn(e.income, cur)}</b></div>${e.spent ? `<div><span>مصاريفه</span><b>${mn(e.spent, cur)}</b></div>` : ''}${showCost ? `<div class="${net >= 0 ? 'is-ok' : 'is-bad'}"><span>${net >= 0 ? 'ربح بعد تمن الشرا' : 'لسه فاضل يجيب تمنه'}</span><b>${mn(Math.abs(net), cur)}</b></div>
          <i class="earn__bar" style="--p:${Math.max(0, Math.min(100, Math.round((gain / cost) * 100)))}%" title="جاب ${Math.max(0, Math.round((gain / cost) * 100))}% من تمنه"></i>` : ''}`;
        }
      }
      const ctx = await loadCtx();
      const mine = (await db.byIndex('bookings', 'dressId', d.id));
      const act = mine.filter(isActive).sort((a, b) => (a.pickup < b.pickup ? -1 : 1));
      const past = mine.filter((b) => !isActive(b)).sort((a, b) => b.createdAt - a.createdAt).slice(0, 3);
      const box = $('#dbk-l', el); if (!box) return;
      box.innerHTML = act.length || past.length
        ? act.map((b) => rowHTML(b, ctx)).join('') + (past.length ? `<p class="hint" style="margin:6px 0 0">قبل كده (${mine.length - act.length})</p>` + past.map((b) => rowHTML(b, ctx)).join('') : '')
        : '<p class="hint" style="margin:0">مفيش حجوزات للفستان ده لسه.</p>';
      box.addEventListener('click', (e) => { const r = e.target.closest('.brow'); if (r && !e.target.closest('a,button')) r.querySelector('.brow__a')?.click(); });
    })();
  }
  const saleF = () => { $('#sale-f', el).style.opacity = draft.forSale ? 1 : 0.45; };
  $('#visible', el).addEventListener('change', (e) => { draft.visible = e.target.checked; setDirty(); });
  $('#forSale', el).addEventListener('change', (e) => { draft.forSale = e.target.checked; saleF(); setDirty(); });
  saleF();

  // ---------- الصور ----------
  function paintPhotos() {
    $('#phs', el).innerHTML = photos.map((p, i) => {
      const notes = checkQuality(p), worst = notes.some((n) => n.tone === 'bad') ? 'bad' : notes.length ? 'warn' : 'ok';
      return `<div class="ph" draggable="${canEdit}" data-id="${p.id}">
        <img src="${thumb(p)}" alt="صورة ${i + 1}" style="object-position:${p.focus.x}% ${p.focus.y}%">
        ${i === 0 ? '<span class="ph__cover">الغلاف</span>' : ''}
        <span class="ph__q ${worst}" title="${worst === 'ok' ? 'جودة ممتازة' : 'دوسي عشان تشوفي الملاحظات'}" data-q="${p.id}">${icon(worst === 'ok' ? 'check' : 'alert')}</span>
        ${focusMode === p.id ? `<span class="ph__focus" style="left:${p.focus.x}%;top:${p.focus.y}%"></span>` : ''}
        <div class="ph__acts">
          <button type="button" data-a="view" title="شوفي الأصل بالجودة الكاملة">${icon('zoom')}</button>
          ${canEdit ? `<button type="button" data-a="focus" title="حددي نص الفستان">${icon('target')}</button>
          ${i ? `<button type="button" data-a="cover" title="خليها الغلاف">${icon('star')}</button>` : ''}
          <button type="button" data-a="del" title="امسحي الصورة">${icon('trash')}</button>` : ''}
        </div>
      </div>`;
    }).join('');
  }
  function showNotes(p) {
    const notes = checkQuality(p);
    $('#qnotes', el).innerHTML = (notes.length ? notes : [{ tone: 'ok', text: `صورة ممتازة (\u2066${p.w}×${p.h}\u2069، ${kb(p.originalSize)}). هتطلع حادة في الزوم.` }])
      .map((n) => `<div class="qnote ${n.tone}">${icon(n.tone === 'ok' ? 'check' : 'alert')}<span>${esc(n.text)}</span></div>`).join('');
  }
  paintPhotos();

  async function addFiles(files) {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    if (!list.length) return;
    working += list.length;
    for (const f of list) {
      const tmp = document.createElement('div'); tmp.className = 'ph';
      tmp.innerHTML = '<div class="ph__busy">بجهّز الصورة…</div>';
      $('#phs', el).appendChild(tmp);
      try {
        const p = await processPhoto(f, d.id, photos.length, (step) => { tmp.firstChild.textContent = step + '…'; });
        if (!el.isConnected) { working--; continue; } // خرجت والصورة بتتجهز
        await db.put('photos', p);
        addedNow.add(p.id);
        photos.push(p);
        draft.photos = photos.map((x) => x.id);
        setDirty();
        paintPhotos(); showNotes(p);
      } catch (err) {
        tmp.remove();
        toast('مقدرتش أفتح الصورة دي. جربي صورة تانية.', 'bad');
        console.error(err);
      }
      working--;
    }
  }
  $('#cam', el).addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  $('#pick', el).addEventListener('change', (e) => { addFiles(e.target.files); e.target.value = ''; });
  const drop = $('#drop', el);
  drop.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.classList.add('is-over'); } });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); addFiles(e.dataTransfer.files); });

  $('#phs', el).addEventListener('click', async (e) => {
    const card = e.target.closest('.ph[data-id]'); if (!card) return;
    const p = photos.find((x) => x.id === card.dataset.id);
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (e.target.closest('[data-q]')) { showNotes(p); return; }
    if (focusMode === p.id && !a) {
      const r = card.getBoundingClientRect();
      p.focus = { x: Math.round(((e.clientX - r.left) / r.width) * 100), y: Math.round(((e.clientY - r.top) / r.height) * 100) };
      await db.put('photos', p); focusMode = null; setDirty(); paintPhotos();
      toast('تمام، الفستان هيتوسّط على النقطة دي في الموقع');
      return;
    }
    if (a === 'view') openOriginal(p, draft.code);
    if (a === 'focus') { focusMode = p.id; paintPhotos(); toast('دوسي على نص الفستان في الصورة', 'info'); }
    if (a === 'cover') { photos = [p, ...photos.filter((x) => x !== p)]; draft.photos = photos.map((x) => x.id); setDirty(); paintPhotos(); }
    if (a === 'del' && await confirmBox('تمسحي الصورة؟', 'الصورة الأصلية هتتمسح من البرنامج.', { ok: 'امسحي' })) {
      photos = photos.filter((x) => x !== p); draft.photos = photos.map((x) => x.id);
      if (addedNow.has(p.id)) { await db.del('photos', p.id); addedNow.delete(p.id); } else p._remove = true, removed.push(p);
      setDirty(); paintPhotos(); $('#qnotes', el).innerHTML = '';
    }
  });
  const removed = [];

  // ترتيب الصور بالسحب
  let dragId = null;
  $('#phs', el).addEventListener('dragstart', (e) => { const c = e.target.closest('.ph'); if (!c) return; dragId = c.dataset.id; c.classList.add('is-drag'); e.dataTransfer.effectAllowed = 'move'; });
  $('#phs', el).addEventListener('dragover', (e) => { const c = e.target.closest('.ph'); if (!dragId || !c) return; e.preventDefault(); $$('.ph', el).forEach((x) => x.classList.toggle('is-target', x === c && x.dataset.id !== dragId)); });
  $('#phs', el).addEventListener('drop', (e) => {
    const c = e.target.closest('.ph'); if (!dragId || !c) return; e.preventDefault();
    const from = photos.findIndex((x) => x.id === dragId), to = photos.findIndex((x) => x.id === c.dataset.id);
    const [m] = photos.splice(from, 1); photos.splice(to, 0, m);
    draft.photos = photos.map((x) => x.id); setDirty(); paintPhotos();
  });
  $('#phs', el).addEventListener('dragend', () => { dragId = null; $$('.ph', el).forEach((x) => x.classList.remove('is-drag', 'is-target')); });

  // ---------- حفظ ومسح ----------
  let saving = false;
  $('#save', el)?.addEventListener('click', async () => {
    if (saving) return;
    if (working) { toast('الصور لسه بتتجهز. ثواني واحفظي', 'info'); return; }
    const err = $('#code-err', el);
    const clash = (await dresses()).find((x) => x.code === draft.code && x.id !== d.id);
    if (!draft.code) { err.hidden = false; err.textContent = 'لازم يبقى للفستان كود'; $('#code', el).classList.add('is-bad'); $('#code', el).focus(); return; }
    if (clash) { err.hidden = false; err.textContent = `الكود ده موجود قبل كده على فستان تاني`; $('#code', el).classList.add('is-bad'); $('#code', el).focus(); return; }
    err.hidden = true; $('#code', el).classList.remove('is-bad');
    saving = true;
    try {
      if (isNew) await saveDress(draft);
      else {
        // اللي اتغير في الصفحة دي بس
        const ch = {};
        for (const k of Object.keys(draft)) if (!sameVal(draft[k], d[k])) ch[k] = draft[k];
        if (d.sample) ch.sample = undefined;
        if (!(await patchDress(d.id, ch, d))) { dirty = false; toast('الفستان ده اتمسح من جهاز تاني', 'bad', 5000); navigate('dresses'); return; }
      }
      saved = true; dirty = false;
      for (const p of removed) await db.del('photos', p.id);
      for (const [i, p] of photos.entries()) if (p.order !== i) await db.edit('photos', p.id, (x) => (x ? { ...x, order: i } : undefined));
    } catch (x) { console.error(x); toast(/[؀-ۿ]/.test(x.message) ? x.message : 'حصلت مشكلة في الحفظ، جربي تاني', 'bad', 4500); return; } finally { saving = false; }
    toast(isNew ? `اتحفظ فستان ${draft.code}` : 'اتحفظت التعديلات');
    navigate(isNew ? `dress/${draft.id}` : 'dresses');
  });
  $('#del', el)?.addEventListener('click', async () => {
    if (await removeDress(d)) { saved = true; dirty = false; navigate('dresses'); }
  });

  const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', warn);
  setLeave(() => (working ? { title: 'الصور لسه بتتجهز', text: 'لو خرجتي دلوقتي الصور مش هتتحفظ.' } : dirty ? { title: isNew ? 'الفستان لسه متحفظش' : 'التعديل لسه متحفظش', text: 'لو خرجتي دلوقتي اللي عملتيه هيضيع.' } : null));
  return async () => {
    setLeave(null); removeEventListener('beforeunload', warn); offW(); offT();
    // صور اتضافت والصفحة اتقفلت من غير حفظ: متفضلش متعلقة
    if (!saved) for (const id of addedNow) await db.del('photos', id);
  };
}

function ask(title, hint) {
  return modal(`<h3 class="modal__t">${esc(title)}</h3><p class="modal__p">${esc(hint)}</p>
    <input class="in" id="ask-v" autocomplete="off"><div class="modal__acts" style="margin-top:16px"><button class="btn btn--gold" data-ok>ضيفي</button><button class="btn btn--ghost" data-no>إلغاء</button></div>`,
  (box, done) => {
    const i = $('#ask-v', box); setTimeout(() => i.focus(), 50);
    $('[data-ok]', box).onclick = () => done(i.value.trim() || null);
    $('[data-no]', box).onclick = () => done(null);
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(i.value.trim() || null); });
  });
}
