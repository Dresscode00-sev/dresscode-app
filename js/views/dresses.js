import { esc, icon, stagger, $, $$ } from '../ui.js';
import { dresses, STATUSES, statusOf, settings } from '../store.js';
import { db } from '../db.js';
import { thumb } from '../images.js';
import { can } from '../auth.js';
import { dressSVG } from '../art.js';

export const title = 'الفساتين';

export async function render(el) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const state = { text: '', type: '', status: q.get('s') || '' };
  const s = await settings();
  const all = await dresses();
  const covers = new Map();
  for (const d of all) if (d.photos?.length) { const p = await db.get('photos', d.photos[0]); if (p) covers.set(d.id, p); }

  el.innerHTML = `
  <div class="head">
    <div><h1>الفساتين</h1><p>${all.length} فستان في المخزن</p></div>
    ${can('dress.edit') ? `<div class="head__acts"><a class="btn btn--gold" href="#/dress/new">${icon('plus')}فستان جديد</a></div>` : ''}
  </div>
  <div class="tools">
    <label class="search">${icon('search')}<input id="q" type="search" placeholder="دوّري بالكود أو الاسم أو اللون" aria-label="بحث"></label>
  </div>
  <div class="tools">
    <div class="chips" id="types"></div>
  </div>
  <div class="tools"><div class="chips" id="statuses"></div></div>
  <div class="dgrid" id="grid"></div>`;

  const chip = (group, val, label, n) => `<button type="button" class="chip${state[group] === val ? ' is-on' : ''}" data-g="${group}" data-v="${esc(val)}">${esc(label)}${n != null ? ` <b>${n}</b>` : ''}</button>`;
  const attention = ['cleaning', 'alteration', 'damaged'];
  const matchStatus = (d) => !state.status || (state.status === 'attention' ? attention.includes(d.status) : d.status === state.status);

  function chips() {
    $('#types', el).innerHTML = chip('type', '', 'كل الأنواع') + s.types.map((t) => chip('type', t.name, t.name, all.filter((d) => d.type === t.name).length)).join('');
    $('#statuses', el).innerHTML = chip('status', '', 'كل الحالات') + chip('status', 'attention', 'محتاج متابعة', all.filter((d) => attention.includes(d.status)).length) + STATUSES.map((x) => chip('status', x.id, x.label, all.filter((d) => d.status === x.id).length)).join('');
  }

  function grid() {
    const t = state.text.trim().toLowerCase();
    const list = all.filter((d) => (!state.type || d.type === state.type) && matchStatus(d) &&
      (!t || [d.code, d.name, d.color].some((v) => String(v || '').toLowerCase().includes(t))));
    $('#grid', el).innerHTML = list.length ? list.map((d) => {
      const st = statusOf(d.status), p = covers.get(d.id);
      const f = p?.focus || { x: 50, y: 40 };
      return `<a class="dcard st" href="#/dress/${d.id}" style="view-transition-name:d-${d.id.slice(0, 8)}">
        <div class="dcard__img">${p ? `<img src="${thumb(p)}" alt="" style="object-position:${f.x}% ${f.y}%" loading="lazy">` : dressSVG(d.art || {})}
          <span class="pill t-${st.tone} dcard__st">${st.label}</span>
          ${d.visible ? '' : `<span class="dcard__hid" title="مش ظاهر على الموقع">${icon('eyeOff')}</span>`}
          ${d.photos?.length ? `<span class="dcard__n">${icon('image')}${d.photos.length}</span>` : d.sample ? '<span class="sample">تجريبي</span>' : ''}
        </div>
        <div class="dcard__b"><div class="dcard__code">${esc(d.code)}</div><div class="dcard__meta">${esc(d.type)} · ${d.sizes?.length ? 'مقاس ' + d.sizes.join('، ') : 'من غير مقاس'}</div></div>
      </a>`;
    }).join('') : `<div class="empty" style="grid-column:1/-1">${icon('dress')}<p>مفيش فساتين بالمواصفات دي.</p></div>`;
    stagger(el);
  }

  chips(); grid();
  $('#q', el).addEventListener('input', (e) => { state.text = e.target.value; grid(); });
  el.addEventListener('click', (e) => {
    const c = e.target.closest('.chip[data-g]'); if (!c) return;
    state[c.dataset.g] = c.dataset.v;
    $$(`.chip[data-g="${c.dataset.g}"]`, el).forEach((b) => b.classList.toggle('is-on', b === c));
    grid();
  });
}
