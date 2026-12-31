// خانة التاريخ: بتكتب "الجمعة 8 يناير" بدل 01/08/2027، وبتفتح تقويم عربي (السبت الأول) فيه اختيارات سريعة.
// جواها <input type="date"> عادي مخفي هو اللي شايل القيمة، فأي شاشة بتقراه وبتسمع input وchange زي ما كانت.
import { $, esc, icon } from './ui.js';
import { today, addDays, diffDays, parse, iso, fmt, short, rel, validDate, monthGrid, monthName, workDay, WEEK } from './dates.js';

const FULL = { weekday: 'long', day: 'numeric', month: 'long' };
// السنة بتتكتب لو الميعاد بعيد
const text = (v) => (!validDate(v) ? '' : fmt(v, Math.abs(diffDays(today(), v)) < 200 ? FULL : { ...FULL, month: 'short', year: 'numeric' }));

/* q: نوع الاختيارات السريعة · ref: رقم الخانة اللي بتتحسب منها (الاستلام من يوم المناسبة)
   x: اختيارات زيادة [['الكلام', 'التاريخ']] · opt: ينفع تتساب فاضية */
export const dateIn = (id, value, { min = '', max = '', q = 'day', ref = '', x = [], opt = false, label = '' } = {}) => {
  const v = validDate(value) ? value : '';
  return `<span class="dt" data-dq="${q}"${ref ? ` data-dref="${ref}"` : ''}${opt ? ' data-dopt' : ''}${label ? ` data-dlabel="${esc(label)}"` : ''} data-dx="${esc(JSON.stringify(x))}">`
    + `<input class="dt__v" type="date" tabindex="-1" aria-hidden="true"${id ? ` id="${id}"` : ''} value="${v}"${min ? ` min="${min}"` : ''}${max ? ` max="${max}"` : ''}>`
    + `<button type="button" class="in dt__b" aria-haspopup="dialog"${id ? ` id="${id}-b" aria-describedby="${id}-t"` : ''}${label ? ` aria-label="${esc(label)}"` : ''}>${icon('calendar')}<span class="dt__t"${id ? ` id="${id}-t"` : ''}>${inner(v)}</span></button></span>`;
};
const inner = (v) => (v ? `<b>${text(v)}</b><small>${rel(v)}</small>` : '<i>اختاري اليوم</i>');
const paint = (inp) => { const t = inp.nextElementSibling?.querySelector('.dt__t'); if (t) t.innerHTML = inner(validDate(inp.value) ? inp.value : ''); };
// تغيير من الكود، من غير ما الشاشة تفتكر إن حد اختاره بإيده
export const setDate = (inp, v) => { inp.value = v || ''; paint(inp); };

// ---------- الاختيارات السريعة ----------
// أول خميس أو جمعة بعد النهارده (0 = الأحد)
const nextDay = (dow, from = today()) => addDays(from, ((dow - parse(from).getDay() + 7) % 7) || 7);
const plusMonth = (s, n) => { const d = parse(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return iso(d); };
const monthStart = (s, n) => { const d = parse(s); return iso(new Date(d.getFullYear(), d.getMonth() + n, 1)); };
export function quickDates(q, ref = '') {
  const t = today(), fri = nextDay(5);
  switch (q) {
    case 'event': return [['الخميس الجاي', nextDay(4)], ['الجمعة الجاية', fri], ['الجمعة اللي بعدها', addDays(fri, 7)], ['بعد شهر', plusMonth(t, 1)]];
    case 'pickup': return validDate(ref) ? [['قبلها بيومين', addDays(ref, -2)], ['قبلها بيوم', addDays(ref, -1)], ['يوم المناسبة نفسه', ref]] : [['النهارده', t], ['بكرة', addDays(t, 1)], ['الخميس الجاي', nextDay(4)]];
    case 'ret': return validDate(ref) ? [['تاني يوم المناسبة', addDays(ref, 1)], ['بعدها بيومين', addDays(ref, 2)], ['بعدها بـ3 أيام', addDays(ref, 3)]] : [['بكرة', addDays(t, 1)], ['السبت الجاي', nextDay(6)]];
    case 'past': { const w = workDay(); return [['النهارده', w], ['امبارح', addDays(w, -1)], ['أول امبارح', addDays(w, -2)]]; } // الفلوس بيوم الشغل
    case 'pay': return [['بعد أسبوع', addDays(t, 7)], ['بعد أسبوعين', addDays(t, 14)], ['أول الشهر الجاي', monthStart(t, 1)]];
    case 'promo': return [['النهارده', t], ['الجمعة الجاية', fri], ['آخر الشهر', addDays(monthStart(t, 1), -1)]];
    default: return [['النهارده', t], ['بكرة', addDays(t, 1)], ['السبت الجاي', nextDay(6)], ['بعد أسبوع', addDays(t, 7)]];
  }
}
// "15/1" أو "15-1-2027" أو "١٥/١": اليوم الأول وبعده الشهر. من غير سنة: أقرب ميعاد جاي (أو فات، لو الخانة للي فات)
export function typed(s, past = false) {
  const m = String(s || '').replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x660).trim().match(/^(\d{1,2})\s*[/\-.\s]\s*(\d{1,2})(?:\s*[/\-.\s]\s*(\d{4}|\d{2}))?$/);
  if (!m) return '';
  const mk = (y) => { const d = new Date(y, m[2] - 1, m[1]); return d.getMonth() === m[2] - 1 && d.getDate() === +m[1] ? iso(d) : ''; };
  if (m[3]) return mk(m[3].length === 2 ? 2000 + +m[3] : +m[3]);
  const y = +today().slice(0, 4), v = mk(y);
  if (past) return v && v <= today() ? v : mk(y - 1);
  return v && v >= today() ? v : mk(y + 1);
}

// ---------- التقويم ----------
// أيام بتتعلّم على التقويم (الفستان محجوز فيها). fn بترجع null لو مفيش حاجة تتعلّم دلوقتي، أو { on: (اليوم) => true/false, text }
const marks = new Map();
export const markDates = (id, fn) => marks.set(id, fn);
let dlg = null;
function open(btn) {
  const wrap = btn.closest('.dt'), inp = $('.dt__v', wrap), t = today();
  const min = inp.min || '', max = inp.max || '', out = (d) => (min && d < min) || (max && d > max);
  const refV = wrap.dataset.dref ? document.getElementById(wrap.dataset.dref)?.value || '' : '', past = wrap.dataset.dq === 'past';
  const name = wrap.dataset.dlabel || [...document.querySelectorAll(`label[for="${btn.id}"]`)].map((l) => l.firstChild?.textContent.trim())[0] || 'التاريخ';
  let extra = []; try { extra = JSON.parse(wrap.dataset.dx) || []; } catch { /* */ }
  const quick = [...extra, ...quickDates(wrap.dataset.dq, refV)].filter(([, d], i, a) => validDate(d) && !out(d) && a.findIndex((z) => z[1] === d) === i).slice(0, 5);
  let at = validDate(inp.value) ? inp.value : validDate(refV) ? refV : t; if (out(at)) at = min && at < min ? min : max;
  const mark = inp.id && marks.get(inp.id)?.() || null;
  let y = +at.slice(0, 4), mo = +at.slice(5, 7) - 1, months = false;

  if (!dlg) { dlg = document.createElement('dialog'); dlg.className = 'dp'; dlg.id = 'dp'; document.body.append(dlg); }
  dlg.setAttribute('aria-label', name);
  dlg.innerHTML = `<div class="dp__in"><div class="dp__top"><b>${esc(name)}</b><button type="button" class="dp__x" aria-label="اقفلي">${icon('close')}</button></div>
    ${quick.length ? `<div class="dp__q">${quick.map(([l, d]) => `<button type="button" data-d="${d}" class="${d === inp.value ? 'is-on' : ''}${mark?.on(d) ? ' is-busy' : ''}"><b>${esc(l)}</b><small>${short(d)}${mark?.on(d) ? ' · محجوز' : ''}</small></button>`).join('')}</div>` : ''}
    <div class="dp__nav"><button type="button" data-m="-1" aria-label="اللي قبله">${icon('back')}</button><button type="button" class="dp__m" data-months aria-live="polite"></button><button type="button" class="dp__nx" data-m="1" aria-label="اللي بعده">${icon('back')}</button></div>
    <div class="dp__g"></div>
    ${mark ? `<p class="dp__lg"><i></i>${esc(mark.text)}</p>` : ''}
    <div class="dp__f"><label class="dp__ty">أو اكتبيه <input class="in" inputmode="numeric" autocomplete="off" placeholder="15/1" maxlength="10"></label>
      ${wrap.dataset.dopt != null && inp.value ? '<button type="button" class="btn btn--ghost btn--sm" data-clear>من غير تاريخ</button>' : ''}</div></div>`;
  const g = $('.dp__g', dlg), ty = $('.dp__ty input', dlg);
  const close = () => { if (dlg.open) dlg.close(); };
  const pick = (d) => {
    close(); if (!inp.isConnected) return;
    if (d !== inp.value) { setDate(inp, d); inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  // focus: التنقل بالأسهم بيحط المؤشر على اليوم
  function draw(focus) {
    $('.dp__m', dlg).textContent = months ? y : monthName(y, mo);
    if (months) {
      g.className = 'dp__g dp__g--m';
      g.innerHTML = Array.from({ length: 12 }, (_, i) => { const a = iso(new Date(y, i, 1)), z = iso(new Date(y, i + 1, 0)); return `<button type="button" data-mo="${i}" class="${i === mo ? 'is-on' : ''}"${(min && z < min) || (max && a > max) ? ' disabled' : ''}>${new Date(y, i, 1).toLocaleDateString('ar-EG', { month: 'long' })}</button>`; }).join('');
      return;
    }
    g.className = 'dp__g';
    g.innerHTML = WEEK.map((w) => `<span>${w}</span>`).join('') + monthGrid(y, mo).map((d) => {
      const busy = mark?.on(d.iso);
      const cl = [d.inMonth ? '' : 'is-off', busy ? 'is-busy' : '', d.iso === t ? 'is-today' : '', d.iso === inp.value ? 'is-on' : '', d.iso === refV ? 'is-ref' : ''].filter(Boolean).join(' ');
      return `<button type="button" data-d="${d.iso}" class="${cl}" tabindex="${d.iso === at ? 0 : -1}" aria-label="${fmt(d.iso)}${d.iso === refV ? '، يوم المناسبة' : ''}${busy ? '، الفستان محجوز' : ''}"${d.iso === inp.value ? ' aria-current="date"' : ''}${out(d.iso) ? ' disabled' : ''}>${d.day}</button>`;
    }).join('');
    if (focus) $(`[data-d="${at}"]`, g)?.focus();
  }
  const go = (d) => { if (out(d)) return; at = d; y = +d.slice(0, 4); mo = +d.slice(5, 7) - 1; draw(true); };
  dlg.onclick = (e) => {
    if (e.target === dlg || e.target.closest('.dp__x')) { close(); return; }
    const d = e.target.closest('[data-d]'); if (d) { pick(d.dataset.d); return; }
    const mv = e.target.closest('[data-m]');
    if (mv) { const n = +mv.dataset.m; if (months) y += n; else { const x = new Date(y, mo + n, 1); y = x.getFullYear(); mo = x.getMonth(); } at = iso(new Date(y, mo, 1)); draw(); return; }
    if (e.target.closest('[data-months]')) { months = !months; draw(); return; }
    const m2 = e.target.closest('[data-mo]'); if (m2) { mo = +m2.dataset.mo; months = false; at = iso(new Date(y, mo, 1)); draw(); return; }
    if (e.target.closest('[data-clear]')) pick('');
  };
  dlg.onkeydown = (e) => {
    if (e.target === ty) { if (e.key === 'Enter') { e.preventDefault(); const v = typed(ty.value, past); if (v && !out(v)) pick(v); else { ty.classList.add('is-bad'); ty.select(); } } return; }
    if (months || !e.target.closest('.dp__g')) return;
    const n = { ArrowRight: -1, ArrowLeft: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (n) { e.preventDefault(); go(addDays(at, n)); }
    if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); go(plusMonth(at, e.key === 'PageUp' ? -1 : 1)); }
  };
  ty.oninput = () => { ty.classList.remove('is-bad'); const v = typed(ty.value, past); if (v && !out(v)) { at = v; y = +v.slice(0, 4); mo = +v.slice(5, 7) - 1; months = false; draw(); $(`[data-d="${v}"]`, g)?.classList.add('is-typed'); } };
  dlg.onclose = () => { removeEventListener('hashchange', close); removeEventListener('resize', place); dlg.innerHTML = ''; if (btn.isConnected) btn.focus({ preventScroll: true }); };
  // الكمبيوتر: تحت الخانة (أو فوقها لو مفيش مكان). الموبايل: من تحت الشاشة
  function place() {
    dlg.style.cssText = ''; if (innerWidth <= 560) return;
    const r = btn.getBoundingClientRect(), h = dlg.offsetHeight, w = dlg.offsetWidth;
    const top = r.bottom + 6 + h <= innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - 6 - h >= 8 ? r.top - 6 - h : innerHeight - 8 - h);
    dlg.style.margin = '0'; dlg.style.right = 'auto'; dlg.style.bottom = 'auto'; dlg.style.top = `${top}px`; dlg.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w))}px`;
  }
  draw(); dlg.showModal(); place(); $(`[data-d="${at}"]`, g)?.focus({ preventScroll: true });
  addEventListener('hashchange', close); addEventListener('resize', place);
}

export function initDates() {
  document.addEventListener('click', (e) => { const b = e.target.closest?.('.dt__b'); if (b) open(b); });
  for (const ev of ['input', 'change']) document.addEventListener(ev, (e) => { if (e.target.classList?.contains('dt__v')) paint(e.target); }, true);
}
