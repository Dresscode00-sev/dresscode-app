import { labelsModal } from '../qr.js';
import { feat } from '../store.js';
import { esc, icon, stagger, toast, modal, still, $, $$ } from '../ui.js';
import { dresses, STATUSES, statusOf, settings, patchDress, money, norm } from '../store.js';
import { db, onChange } from '../db.js';
import { thumb } from '../images.js';
import { can } from '../auth.js';
import { dressSVG } from '../art.js';
import { flip } from '../motion.js';
import { removeDress, removeSamples, samples } from '../remove.js';

export const title = 'الفساتين';

const SORTS = [['new', 'الأحدث'], ['code', 'بالكود'], ['high', 'الأغلى'], ['low', 'الأرخص']];
const ATTENTION = ['cleaning', 'alteration', 'damaged'];
// الحالات اللي بتتغير بالإيد. "محجوز" و"مع العميلة" بييجوا من الحجوزات
const MANUAL = ['available', 'cleaning', 'alteration', 'damaged'];

export async function render(el) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const state = { text: '', type: '', status: q.get('s') || '', sort: sessionStorage.getItem('dc.dsort') || 'new' };
  const s = await settings();
  let all = [];
  const covers = new Map();
  async function load() {
    all = await dresses();
    for (const d of all) if (d.photos?.length && !covers.has(d.id)) { const p = await db.get('photos', d.photos[0]); if (p) covers.set(d.id, { url: thumb(p), f: p.focus || { x: 50, y: 40 } }); }
  }
  await load();
  const canStatus = can('dress.edit') || can('dress.status'), canDel = can('dress.delete'), canBook = can('booking.create');

  el.innerHTML = `
  <div class="head">
    <div><h1>الفساتين</h1><p id="cnt">&nbsp;</p></div>
    <div class="head__acts">${feat().acc ? `<a class="btn btn--ghost" href="#/accessories">${icon('crown')}الإكسسوارات</a>` : ''}${feat().qr ? `<button type="button" class="btn btn--ghost" id="lbs">${icon('qr')}ليبلات</button>` : ''}${can('dress.edit') ? `<a class="btn btn--ghost" href="#/bulk">${icon('image')}صور كتير</a><a class="btn btn--gold" href="#/dress/new">${icon('plus')}فستان جديد</a>` : ''}</div>
  </div>
  <div id="smp"></div>
  <div class="tools">
    <label class="search">${icon('search')}<input id="q" type="search" placeholder="دوّري بالكود أو الاسم أو اللون أو المقاس" aria-label="بحث"></label>
    <select class="in sortby" id="sort" aria-label="الترتيب">${SORTS.map(([k, l]) => `<option value="${k}"${k === state.sort ? ' selected' : ''}>${l}</option>`).join('')}</select>
  </div>
  <div class="tools filt"><div class="chips" id="types"></div><div class="chips" id="statuses"></div></div>
  <div class="dgrid" id="grid"></div>`;

  const chip = (group, val, label, n) => `<button type="button" class="chip${state[group] === val ? ' is-on' : ''}" aria-pressed="${state[group] === val}" data-g="${group}" data-v="${esc(val)}">${esc(label)}${n != null ? ` <b>${n}</b>` : ''}</button>`;
  const inStatus = (d, st) => !st || (st === 'attention' ? ATTENTION.includes(d.status) : d.status === st);

  // الفلتر الفاضي مابيظهرش: بس اللي ينفع يتداس عليه ويجيب حاجة
  function chips() {
    const types = s.types.map((t) => [t.name, all.filter((d) => d.type === t.name).length]).filter(([t, n]) => n || t === state.type);
    const sts = STATUSES.map((x) => [x.id, x.label, all.filter((d) => d.status === x.id).length]).filter(([id, , n]) => n || id === state.status);
    const att = all.filter((d) => ATTENTION.includes(d.status)).length;
    $('#types', el).innerHTML = types.length > 1 || state.type ? chip('type', '', 'كل الأنواع') + types.map(([t, n]) => chip('type', t, t, n)).join('') : '';
    $('#statuses', el).innerHTML = sts.length > 1 || state.status ? chip('status', '', 'كل الحالات') + (att || state.status === 'attention' ? chip('status', 'attention', 'محتاج متابعة', att) : '') + sts.map(([id, l, n]) => chip('status', id, l, n)).join('') : '';
    const smp = all.filter((d) => d.sample);
    $('#cnt', el).textContent = all.length ? `${all.length} فستان` : 'لسه مفيش فساتين';
    $('#smp', el).innerHTML = smp.length && canDel ? `<div class="callout st smp"><span>${icon('info')}</span><div><b>${samples(smp.length)}</b> ${smp.length === 1 ? 'جه' : 'جم'} مع البرنامج عشان تجربي عليهم.</div><button type="button" class="btn btn--ghost btn--sm" id="smp-x">${icon('trash')}امسحيهم كلهم</button></div>` : '';
  }

  const list = () => {
    const t = norm(state.text), pr = (d) => Number(d.rentPrice) || 0;
    const r = all.filter((d) => (!state.type || d.type === state.type) && inStatus(d, state.status) &&
      (!t || [d.code, d.name, d.color, ...(d.sizes || [])].some((v) => norm(v).includes(t))));
    if (state.sort === 'code') r.sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
    if (state.sort === 'high') r.sort((a, b) => pr(b) - pr(a));
    if (state.sort === 'low') r.sort((a, b) => (pr(a) || 1e9) - (pr(b) || 1e9));
    return r;
  };
  function grid() {
    const l = list();
    $('#grid', el).innerHTML = l.length ? l.map((d) => {
      const st = statusOf(d.status), c = covers.get(d.id);
      return `<article class="dcard st" data-k="${d.id}">
        <a class="dcard__a" href="#/dress/${d.id}" aria-label="فستان ${esc(d.code)}"><div class="dcard__img">${c ? `<img src="${c.url}" alt="" style="object-position:${c.f.x}% ${c.f.y}%" loading="lazy">` : dressSVG(d.art || {})}
          <span class="pill t-${st.tone} dcard__st">${st.label}</span>
          ${d.photos?.length ? `<span class="dcard__n">${icon('image')}${d.photos.length}</span>` : d.sample ? '<span class="sample">تجريبي</span>' : ''}
          ${d.visible ? '' : `<span class="dcard__hid" title="مش ظاهر على الموقع">${icon('eyeOff')}</span>`}
        </div>
        <div class="dcard__b"><div class="dcard__top"><b class="dcard__code">${esc(d.code)}</b>${d.rentPrice ? `<b class="dcard__p">${money(d.rentPrice, s.currency)}</b>` : ''}</div>
          <div class="dcard__meta">${esc(d.type)} · ${d.sizes?.length ? 'مقاس ' + esc(d.sizes.join('، ')) : 'من غير مقاس'}</div></div></a>
        ${canStatus || canDel || canBook ? `<button type="button" class="dcard__m" data-m="${d.id}" aria-label="اختيارات فستان ${esc(d.code)}" title="اختيارات">⋯</button>` : ''}
      </article>`;
    }).join('') : `<div class="empty" style="grid-column:1/-1">${icon('dress')}<p>${all.length ? 'مفيش فساتين بالمواصفات دي.' : 'ضيفي أول فستان بصورته ومقاسه.'}</p>${all.length ? '<button type="button" class="btn btn--ghost" id="clr">شيلي الفلاتر</button>' : can('dress.edit') ? `<a class="btn btn--dark" href="#/dress/new">${icon('plus')}فستان جديد</a>` : ''}</div>`;
  }
  const refresh = () => { chips(); flip($('#grid', el), grid); };

  async function menu(id) {
    const d = await db.get('dresses', id); if (!d) return;
    const locked = ['booked', 'out', 'sold'].includes(d.status);
    const r = await modal(`<h3 class="modal__t"><span class="code">${esc(d.code)}</span> <span class="pill t-${statusOf(d.status).tone}">${statusOf(d.status).label}</span></h3>
      ${canStatus ? `<div class="pick" role="radiogroup" aria-label="حالة الفستان" style="margin:14px 0">${MANUAL.map((k) => `<button type="button" role="radio" aria-checked="${k === d.status}" data-r="st:${k}"${locked ? ' disabled' : ''}>${statusOf(k).label}</button>`).join('')}</div>
        ${locked ? '<p class="hint" style="margin:0 0 12px">الحالة بتتغير من الحجز نفسه.</p>' : ''}` : ''}
      <div class="acts-l">
        ${canBook && d.status !== 'sold' ? `<button type="button" data-r="book">${icon('calendar')}احجزي الفستان</button>` : ''}
        <button type="button" data-r="open">${icon('dress')}${can('dress.edit') ? 'افتحي وعدّلي' : 'افتحي الفستان'}</button>
        ${feat().qr ? `<button type="button" data-r="qr">${icon('qr')}كود QR</button>` : ''}
        ${canDel ? `<button type="button" class="is-bad" data-r="del">${icon('trash')}امسحي الفستان</button>` : ''}
      </div>`,
    (box, done) => box.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => done(b.dataset.r); }));
    if (!r) return;
    if (r === 'book') location.hash = `#/booking/new?dress=${d.id}`;
    if (r === 'open') location.hash = `#/dress/${d.id}`;
    if (r === 'qr') { setTimeout(() => labelsModal([d.id]), 220); return; }
    if (r === 'del') await removeDress(d);
    if (r.startsWith('st:') && r.slice(3) !== d.status) {
      const st = r.slice(3), now = await db.get('dresses', d.id); // القايمة ممكن تكون مفتوحة من بدري
      if (!now) toast('الفستان ده اتمسح من جهاز تاني', 'bad');
      else if (['booked', 'out', 'sold'].includes(now.status) && now.status !== d.status) toast(`${now.code} بقى "${statusOf(now.status).label}" من جهاز تاني`, 'bad', 4000);
      else { await patchDress(d.id, { status: st, autoStatus: false }); toast(`${d.code}: ${statusOf(st).label}`); }
    }
  }

  chips(); grid(); stagger(el);
  $('#q', el).addEventListener('input', (e) => { state.text = e.target.value; flip($('#grid', el), grid); });
  $('#sort', el).addEventListener('change', (e) => { state.sort = e.target.value; sessionStorage.setItem('dc.dsort', state.sort); flip($('#grid', el), grid); });
  el.addEventListener('click', (e) => {
    const m = e.target.closest('[data-m]'); if (m) { menu(m.dataset.m); return; }
    if (e.target.closest('#lbs')) { labelsModal(); return; }
    if (e.target.closest('#smp-x')) { removeSamples(all.filter((d) => d.sample)); return; }
    if (e.target.closest('#clr')) { Object.assign(state, { text: '', type: '', status: '' }); $('#q', el).value = ''; refresh(); return; }
    // الصورة نفسها بتكبر وتبقى صورة الفستان في صفحته
    const a = e.target.closest('.dcard__a'); if (a) { $$('.dcard__img', el).forEach((n) => { n.style.viewTransitionName = ''; }); $('.dcard__img', a).style.viewTransitionName = 'dress'; return; }
    const c = e.target.closest('.chip[data-g]'); if (!c) return;
    state[c.dataset.g] = c.dataset.v; refresh();
  });
  let tm;
  const off = onChange((name) => { if (name === 'dresses') { clearTimeout(tm); tm = setTimeout(async () => { await load(); if (el.isConnected) still(() => { chips(); grid(); stagger(el); }); }, 60); } });
  return () => { clearTimeout(tm); off(); };
}
