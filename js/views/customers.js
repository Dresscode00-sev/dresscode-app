// العملاء: البحث، التصنيفات، وحملات العروض على الواتساب.
import { esc, icon, $, $$, toast, modal, stagger, countUp, still } from '../ui.js';
import { flip } from '../motion.js';
import { onChange } from '../db.js';
import { settings, siteUrl, money, normalizePhone, validPhone, norm } from '../store.js';
import { waLink } from '../bookings.js';
import { waOn, sendDirect } from '../wa.js';
import { short } from '../dates.js';
import { customerStats, segments, showPhone, initials, createCustomer, CAMPAIGN_IDEAS, fillCampaign, saveCampaign, campaigns, exportCSV } from '../customers.js';
import { uid } from '../db.js';
import { can } from '../auth.js';

export const title = 'العملاء';

export async function render(el, _p, { navigate }) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const s = await settings(), SITE_URL = await siteUrl();
  const SEG = segments(s.types);
  const state = { text: '', seg: q.get('s') || '', sort: 'recent' };
  let stats, all, camp = () => {};

  el.innerHTML = `
  <div class="head">
    <div><h1>العملاء</h1><p id="sub">&nbsp;</p></div>
    <div class="head__acts">
      ${can('customer.campaign') ? `<button class="btn btn--ghost" id="camp-all" aria-label="حملة واتساب">${icon('wa')}<span>حملة واتساب</span></button>` : ''}
      ${can('customer.export') ? `<button class="btn btn--ghost" id="csv" aria-label="نزّلي القايمة">${icon('download')}<span>نزّلي القايمة</span></button>` : ''}
      ${can('customer.edit') ? `<button class="btn btn--gold" id="add">${icon('plus')}عميلة جديدة</button>` : ''}
    </div>
  </div>
  <div class="kpis kpis--row" id="kpis"></div>
  <div class="tools">
    <label class="search">${icon('search')}<input id="q" type="search" placeholder="دوّري بالاسم أو الرقم" aria-label="بحث"></label>
    <div class="seg" id="sort"><button data-s="recent" class="is-on">الأحدث</button>${can('money.view') ? '<button data-s="spent">الأكتر تعامل</button>' : ''}<button data-s="name">الاسم</button></div>
  </div>
  <div class="tools"><div class="chips" id="segs"></div></div>
  <div class="camp st" id="camp"></div>
  <div class="clist" id="list"></div>`;

  async function load() {
    stats = await customerStats();
    all = [...stats.values()];
  }

  const visible = () => {
    const seg = SEG.find((x) => x.id === state.seg) || SEG[0];
    const t = norm(state.text), digits = normalizePhone(t).replace(/^20/, '');
    let list = all.filter((x) => seg.test(x) && (!t || norm(x.c.name).includes(t) || (digits.length >= 3 && x.c.phone?.includes(digits)) || x.c.tags?.some((g) => norm(g).includes(t))));
    const by = { recent: (a, b) => (b.last || '').localeCompare(a.last || '') || (b.c.createdAt || 0) - (a.c.createdAt || 0), spent: (a, b) => b.spent - a.spent, name: (a, b) => (a.c.name || '').localeCompare(b.c.name || '', 'ar') };
    return list.sort(by[state.sort]);
  };

  function paintKpis() {
    const by = (id) => all.filter(SEG.find((x) => x.id === id).test);
    const owe = by('owe'), rep = by('repeat').length;
    const card = (id, ic, l, n, sub, x = '') => `<button type="button" class="kpi st${state.seg === id ? ' is-on' : ''}" data-seg="${id}" aria-pressed="${state.seg === id}"><span>${icon(ic)}${l}</span><b data-n="${n}"${x}>0</b><small>${sub}</small></button>`;
    $('#kpis', el).innerHTML = card('', 'users', 'كل العملاء', all.length, `${by('new').length} جديدة آخر شهر`)
      + card('active', 'calendar', 'عندهم حجز', by('active').length, 'حجز شغال دلوقتي')
      + card('repeat', 'star', 'رجعوا تاني', rep, `${all.length ? Math.round(rep / all.length * 100) : 0}% من العملاء`)
      + (can('money.view') ? card('owe', 'alert', 'عليهم فلوس', owe.reduce((t, x) => t + x.debt + (x.due || 0), 0), owe.length ? `${owe.length} عميلة` : 'مفيش', ' data-money') : card('owe', 'alert', 'عليهم فلوس', owe.length, owe.length ? 'عميلة' : 'مفيش'));
    $$('#kpis [data-n]', el).forEach((b) => countUp(b, +b.dataset.n, b.hasAttribute('data-money') ? { fmt: (n) => money(Math.round(n), s.currency) } : undefined));
  }

  function paintSegs() {
    // الأربعة اللي فوق كروت، فمش بنكررهم هنا
    $('#segs', el).innerHTML = SEG.filter((x) => !['', 'active', 'repeat', 'owe'].includes(x.id)).map((x) => {
      const n = all.filter(x.test).length;
      return (x.id && !n && x.id !== state.seg) ? '' : `<button type="button" class="chip${x.id === state.seg ? ' is-on' : ''}" data-seg="${esc(x.id)}">${esc(x.label)} <b>${n}</b></button>`;
    }).join('');
  }

  function paintCamp(list) {
    const reach = list.filter((x) => !x.c.noOffers && validPhone(x.c.phone || ''));
    const seg = SEG.find((x) => x.id === state.seg) || SEG[0];
    camp = () => (reach.length ? campaign(reach, seg) : toast('مفيش حد في القايمة دي ينفع يتبعتله', 'bad'));
    $('#camp', el).innerHTML = state.seg && list.length && can('customer.campaign') ? `
      <div class="camp__ic">${icon('wa')}</div>
      <div class="camp__b"><b>ابعتي عرض لـ "${esc(seg.label)}"</b><small>${reach.length} عميلة هيوصلهم${list.length > reach.length ? ` · ${list.length - reach.length} مش عايزين عروض أو رقمهم ناقص` : ''}</small></div>
      <button class="btn btn--wa" id="go-camp"${reach.length ? '' : ' disabled'}>${icon('wa')}ابدئي الحملة</button>` : '';
    $('#go-camp', el)?.addEventListener('click', () => camp());
  }

  function paintList() {
    const list = visible();
    $('#sub', el).textContent = `${all.length} عميلة${state.seg || state.text ? ` · ظاهر ${list.length}` : ''}`;
    paintCamp(list);
    $('#list', el).innerHTML = list.length ? list.map((x) => {
      const c = x.c;
      return `<article class="crow st" data-k="${c.id}">
        <a class="crow__a" href="#/customer/${c.id}" aria-label="${esc(c.name)}"></a>
        <span class="ava" style="--h:${hue(c.id)}">${esc(initials(c.name))}</span>
        <div class="crow__b">
          <b>${esc(c.name || 'من غير اسم')}${c.tags?.includes('VIP') ? ` <span class="pill t-gold">VIP</span>` : ''}${c.noOffers ? ` <span class="pill t-mute" title="مش عايزة عروض">من غير عروض</span>` : ''}</b>
          <small><span class="in--ltr">${esc(showPhone(c.phone))}</span>${x.count ? ` · ${x.count} حجز` : ' · لسه محجزتش'}${x.last ? ` · آخر مناسبة ${short(x.last)}` : ''}</small>
        </div>
        <div class="crow__e">
          ${x.debt || x.due ? `<span class="pill ${x.debt ? 't-bad' : 't-gold'}">عليها ${money(x.debt + (x.due || 0), s.currency)}</span>` : x.active ? '<span class="pill t-gold">عندها حجز</span>' : ''}
          ${x.spent && can('money.view') ? `<span class="crow__m">${money(x.spent, s.currency)}</span>` : ''}
          ${can('booking.create') ? `<a class="btn btn--ghost btn--sm btn--icon crow__bk" href="#/booking/new?customer=${c.id}" aria-label="حجز جديد لـ ${esc(c.name)}" title="حجز جديد">${icon('calendar')}</a>` : ''}
          ${c.phone ? `<a class="btn btn--wa btn--sm btn--icon" href="${waLink(c.phone, '')}" target="_blank" rel="noopener" aria-label="واتساب ${esc(c.name)}">${icon('wa')}</a>` : ''}
        </div>
      </article>`;
    }).join('') : `<div class="card empty st">${icon('users')}<p>${all.length ? 'مفيش عملاء بالمواصفات دي.' : 'لسه مفيش عملاء. كل حجز بيضيف العميلة هنا لوحدها، أو ضيفي واحدة بإيدك.'}</p></div>`;
    stagger(el);
  }

  const soft = () => flip($('#list', el), () => still(paintList));
  const paint = () => { paintKpis(); paintSegs(); paintList(); };
  await load(); paint();

  $('#q', el).addEventListener('input', (e) => { state.text = e.target.value; soft(); });
  $('#camp-all', el)?.addEventListener('click', () => camp());
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-seg]'); if (!b) return;
    // دوسة تانية على نفس الفلتر بتشيله
    state.seg = state.seg === b.dataset.seg ? '' : b.dataset.seg; still(() => { paintKpis(); paintSegs(); }); soft();
    history.replaceState(null, '', '#/customers' + (state.seg ? '?s=' + encodeURIComponent(state.seg) : ''));
  });
  $('#sort', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    state.sort = b.dataset.s; $$('#sort button', el).forEach((x) => x.classList.toggle('is-on', x === b)); soft();
  });
  $('#csv', el)?.addEventListener('click', () => { const l = visible(); if (!l.length) { toast('مفيش حد في القايمة', 'bad'); return; } exportCSV(l); toast(`اتنزل ملف فيه ${l.length} عميلة`); });

  $('#add', el)?.addEventListener('click', async () => {
    const r = await modal(`<h3 class="modal__t">عميلة جديدة</h3>
      <div class="stack" style="gap:12px">
        <div class="f"><label for="nc-n">الاسم</label><input class="in" id="nc-n" autocomplete="off"></div>
        <div class="f"><label for="nc-p">الموبايل</label><input class="in in--ltr" id="nc-p" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="off"><span class="hint bad" id="nc-e"></span></div>
      </div>
      <div class="modal__acts"><button class="btn btn--gold" data-ok>${icon('check')}ضيفي</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
    (box, done) => {
      let busy = false;
      $('#nc-n', box).focus();
      $('[data-no]', box).onclick = () => done(null);
      $('[data-ok]', box).onclick = async () => {
        const name = $('#nc-n', box).value.trim(), phone = $('#nc-p', box).value;
        if (!name) { $('#nc-e', box).textContent = 'اكتبي الاسم'; return; }
        if (busy) return; busy = true;
        try { done(await createCustomer({ name, phone })); } catch (err) { busy = false; $('#nc-e', box).textContent = err.message; }
      };
    });
    if (!r) return;
    if (r.existed) toast(`الرقم ده متسجل قبل كده باسم ${r.c.name}`, 'info', 3500);
    navigate('customer/' + r.c.id);
  });

  // ---------- الحملة: رسالة واحدة، وكل عميلة بتتفتح لها محادثة باسمها ----------
  async function campaign(reach, seg) {
    const cmp = { id: uid(), at: Date.now(), segment: seg.label, text: CAMPAIGN_IDEAS[0].text, sent: [] };
    const past = await campaigns();
    await modal(`<h3 class="modal__t">${icon('wa')}حملة لـ "${esc(seg.label)}"</h3>
      <div id="cs1" class="stack" style="gap:12px">
        <p class="modal__p" style="margin:0">اكتبي الرسالة مرة واحدة، و{الاسم} هيتحط مكانه اسم كل عميلة. {الموقع} بيبقى لينك الموقع.</p>
        <div class="chips">${CAMPAIGN_IDEAS.map((x, i) => `<button type="button" class="chip${i ? '' : ' is-on'}" data-idea="${i}">${esc(x.label)}</button>`).join('')}</div>
        <textarea class="in wa-box" id="ct" rows="6">${esc(cmp.text)}</textarea>
        <div class="bubble"><small>شكلها عند ${esc(reach[0].c.name)}:</small><p id="cprev"></p></div>
        ${past.length ? `<p class="hint" style="margin:0">آخر حملة: ${esc(past[0].segment)} · ${new Date(past[0].at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' })} · اتبعتت لـ ${past[0].sent.length}</p>` : ''}
        <div class="modal__acts"><button class="btn btn--wa" id="cgo">${icon('wa')}يلا نبعت لـ ${reach.length}</button><button class="btn btn--ghost" data-no>بعدين</button></div>
      </div>
      <div id="cs2" class="stack" style="gap:12px" hidden>
        <div class="cprog"><i id="cbar"></i></div>
        <p class="modal__p" id="cnow" style="margin:0"></p>
        <button class="btn btn--wa btn--lg" id="cnext">${icon('wa')}<span></span></button>
        <div class="rows csend" id="crows"></div>
        <div class="modal__acts"><button class="btn btn--ghost" data-no>خلصت</button></div>
      </div>`,
    (box, done) => {
      const t = $('#ct', box);
      const prev = () => { $('#cprev', box).textContent = fillCampaign(t.value, reach[0].c, SITE_URL); };
      prev();
      t.addEventListener('input', () => { cmp.text = t.value; prev(); });
      $$('[data-no]', box).forEach((b) => (b.onclick = () => done(null)));
      box.addEventListener('click', (e) => {
        const i = e.target.closest('[data-idea]'); if (!i) return;
        t.value = cmp.text = CAMPAIGN_IDEAS[i.dataset.idea].text; prev();
        $$('[data-idea]', box).forEach((x) => x.classList.toggle('is-on', x === i));
      });
      const send = async (x) => {
        const text = fillCampaign(cmp.text, x.c, SITE_URL);
        if (waOn()) { if (!(await sendDirect(x.c.phone, text, x.c.name))) return; } else window.open(waLink(x.c.phone, text), '_blank', 'noopener');
        if (!cmp.sent.includes(x.c.id)) cmp.sent.push(x.c.id);
        await saveCampaign(cmp);
        step2();
      };
      const step2 = () => {
        const next = reach.find((x) => !cmp.sent.includes(x.c.id));
        $('#cbar', box).style.width = `${cmp.sent.length / reach.length * 100}%`;
        $('#cnow', box).textContent = next ? `اتبعت ${cmp.sent.length} من ${reach.length}. ${waOn() ? 'كل دوسة بتبعت رسالة من رقم المحل.' : 'الواتساب بيفتح المحادثة جاهزة، دوسي إرسال وارجعي هنا.'}` : `خلصتي! اتبعتت لـ ${reach.length} عميلة 🤍`;
        const nb = $('#cnext', box);
        nb.hidden = !next;
        if (next) { nb.querySelector('span').textContent = `ابعتي لـ ${next.c.name || showPhone(next.c.phone)}`; nb.onclick = () => send(next); }
        $('#crows', box).innerHTML = reach.map((x) => `<div class="csend__r${cmp.sent.includes(x.c.id) ? ' is-done' : ''}"><span class="ava ava--sm" style="--h:${hue(x.c.id)}">${esc(initials(x.c.name))}</span><b>${esc(x.c.name)}</b><span class="in--ltr">${esc(showPhone(x.c.phone))}</span>${cmp.sent.includes(x.c.id) ? `<em>${icon('check')}اتبعت</em>` : `<button type="button" class="btn btn--ghost btn--sm" data-one="${x.c.id}">ابعتي</button>`}</div>`).join('');
      };
      $('#crows', box).addEventListener('click', (e) => { const b = e.target.closest('[data-one]'); if (b) send(reach.find((x) => x.c.id === b.dataset.one)); });
      $('#cgo', box).onclick = () => {
        if (!cmp.text.trim()) { toast('اكتبي الرسالة الأول', 'bad'); return; }
        $('#cs1', box).hidden = true; $('#cs2', box).hidden = false; step2();
      };
    });
    if (cmp.sent.length) toast(`الحملة اتسجلت: اتبعتت لـ ${cmp.sent.length}`);
  }

  let t;
  return onChange((name) => { if (['customers', 'bookings', 'payments'].includes(name)) { clearTimeout(t); t = setTimeout(async () => { await load(); still(paint); }, 250); } });
}

// لون ثابت لكل عميلة على حسب رقمها
export function hue(id) { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
