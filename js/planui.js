// تقسيط الباقي: الكارت اللي في الحجز ونافذة المواعيد. الحساب نفسه في payplan.js
import { esc, icon, $, $$, modal, toast } from './ui.js';
import { money } from './store.js';
import { savePlan } from './bookings.js';
import { canAny } from './auth.js';
import { db } from './db.js';
import { signed, signStale } from './sign.js';
import { planRows, splitPlan, planError, mergePlan, EVERY } from './payplan.js';
import { today, addDays, fmt, short, rel } from './dates.js';

export const canPlan = () => canAny(['booking.pay', 'booking.edit']);
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };

// جوه كارت الفلوس في الحجز
export function planHTML(b, m, s) {
  if (b.status === 'cancelled') return '';
  const $m = (n) => money(n, s.currency), { rows, extra } = planRows(b, m.due), t = today();
  if (!rows.length) return m.due && s.feat.plan && canPlan() ? `<button class="btn btn--ghost btn--sm" id="plan">${icon('calendar')}قسّطي الباقي</button>` : '';
  const n = rows.filter((r) => r.paid).length;
  return `<div class="ipl" id="b-plan"><h3 class="ipl__h">${icon('calendar')}الأقساط <small>${n === rows.length ? 'خلصت ✓' : `${n} من ${rows.length}`}</small></h3>
    <ol>${rows.map((r) => `<li class="${r.paid ? 'is-paid' : r.date < t ? 'is-late' : ''}"><i>${r.paid ? icon('check') : ''}</i><span><b>${fmt(r.date, { weekday: 'long', day: 'numeric', month: 'long' })}</b><small>${r.paid ? 'اتدفع' : `${rel(r.date)}${r.left < r.amount ? ` · اتدفع منه ${$m(r.amount - r.left)}` : ''}`}</small></span><b>${$m(r.paid ? r.amount : r.left)}</b></li>`).join('')}</ol>
    ${extra ? `<div class="range-msg is-bad" style="margin:8px 0 0">${icon('alert')}<span>${$m(extra)} من الباقي مش على أي ميعاد. عدّلي الأقساط.</span></div>` : ''}
    ${m.due && canPlan() ? `<button class="btn btn--ghost btn--sm" id="plan">${icon('pen')}عدّلي الأقساط</button>` : ''}</div>`;
}

export async function planModal(b, m, s) {
  const $m = (n) => money(n, s.currency), t = today();
  const open = planRows(b, m.due).rows.filter((r) => r.left > 0), had = open.length > 0;
  // أول مرة: قسطين، وآخرهم قبل الاستلام لو في وقت
  const far = b.pickup > addDays(t, 14);
  const set = { n: 2, first: far ? addDays(t, 7) : b.pickup > t ? b.pickup : addDays(t, 7), every: 'w' };
  let rows = had ? open.map((r) => ({ date: r.date, amount: r.left })) : splitPlan(m.due, set.n, set.first, set.every);
  const r = await modal(`<h3 class="modal__t">${icon('calendar')} تقسيط الباقي</h3>
    <p class="modal__p">الباقي <b>${$m(m.due)}</b>، والاستلام ${fmt(b.pickup)}.</p>
    <div class="fgrid plg">
      <div class="f"><label for="pl-n">كام قسط</label><select class="in" id="pl-n">${[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => `<option value="${n}"${n === (had ? rows.length : set.n) ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="f"><label for="pl-f">أول قسط</label><input class="in" type="date" id="pl-f" min="${t}" value="${had ? rows[0].date : set.first}"></div>
      <div class="f"><label for="pl-e">كل قد إيه</label><select class="in" id="pl-e">${EVERY.map(([k, l]) => `<option value="${k}"${k === set.every ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>
    <div class="plr" id="pl-r"></div>
    <button type="button" class="btn btn--ghost btn--sm" id="pl-a">${icon('plus')}ميعاد زيادة</button>
    <div class="range-msg" id="pl-m" style="margin-top:12px"></div>
    <div class="modal__acts" style="margin-top:14px"><button class="btn btn--gold" data-ok>${icon('check')}احفظي الأقساط</button>${b.plan?.length ? '<button class="btn btn--ghost" data-del style="color:var(--bad)">شيلي التقسيط</button>' : ''}<button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    const paint = () => { $('#pl-r', box).innerHTML = rows.map((r, i) => `<div class="plr__i" data-i="${i}"><b>${i + 1}</b><input class="in" type="date" aria-label="ميعاد القسط ${i + 1}" value="${esc(r.date)}"><span class="money"><input class="in" inputmode="numeric" aria-label="مبلغ القسط ${i + 1}" value="${r.amount || ''}"><em>${esc(s.currency)}</em></span><button type="button" class="btn btn--ghost btn--sm btn--icon" data-x aria-label="شيلي القسط ${i + 1}"${rows.length > 1 ? '' : ' disabled'}>${icon('close')}</button></div>`).join(''); check(); };
    const check = () => {
      const e = planError(rows, m.due), o = $('#pl-m', box), last = rows.map((r) => r.date).sort().at(-1), past = rows.some((r) => r.date && r.date < t);
      $('[data-ok]', box).disabled = !!e;
      o.className = 'range-msg ' + (e ? 'is-bad' : last > b.pickup || past ? '' : 'is-ok');
      o.innerHTML = e ? `${icon('alert')}<span>${e.diff ? `${e.diff > 0 ? `ناقص ${$m(e.diff)}` : `زيادة ${$m(-e.diff)}`} عن الباقي. <button type="button" class="lnk" data-fix>ظبّطيها على آخر قسط</button>` : e}</span>`
        : past ? `${icon('info')}<span>في ميعاد فات.</span>` : last > b.pickup ? `${icon('info')}<span>آخر قسط بعد الاستلام، ${short(last)}. العميلة هتاخد الفستان ولسه عليها فلوس.</span>` : `${icon('check')}<span>المجموع مظبوط، وكله قبل الاستلام.</span>`;
    };
    const auto = () => { const f = $('#pl-f', box).value; if (!f) return; rows = splitPlan(m.due, Number($('#pl-n', box).value), f, $('#pl-e', box).value); paint(); };
    paint();
    box.addEventListener('change', (e) => { if (['pl-n', 'pl-f', 'pl-e'].includes(e.target.id)) auto(); });
    $('#pl-r', box).addEventListener('input', (e) => { const i = e.target.closest('[data-i]')?.dataset.i; if (i == null) return; if (e.target.type === 'date') rows[i].date = e.target.value; else rows[i].amount = num(e.target.value); check(); });
    box.addEventListener('click', (e) => {
      const x = e.target.closest('[data-x]'); if (x) { rows.splice(Number(x.closest('[data-i]').dataset.i), 1); paint(); return; }
      if (e.target.closest('#pl-a')) { const l = rows.map((r) => r.date).filter(Boolean).sort().at(-1) || t; const d = planError(rows, m.due)?.diff; rows.push({ date: addDays(l, 7), amount: d > 0 ? d : 0 }); paint(); return; }
      if (e.target.closest('[data-fix]')) {
        let d = planError(rows, m.due).diff;
        // ناقص: يزيد على الأخير. زيادة: بيتشال من الآخر للأول، واللي يفضى يتشال
        if (d > 0) rows.at(-1).amount = Math.round((rows.at(-1).amount + d) * 100) / 100;
        else for (let i = rows.length - 1; i >= 0 && d < 0; i--) { const c = Math.min(rows[i].amount, -d); rows[i].amount = Math.round((rows[i].amount - c) * 100) / 100; d += c; }
        rows = rows.filter((r) => r.amount > 0); paint();
      }
    });
    $('[data-ok]', box).onclick = () => { if (!planError(rows, m.due)) done(rows); };
    if ($('[data-del]', box)) $('[data-del]', box).onclick = () => done('del');
    $('[data-no]', box).onclick = () => done(null);
  });
  if (!r) return false;
  const was = signed(b);
  await savePlan(b.id, r === 'del' ? null : mergePlan(b, m.due, r));
  if (was && signStale(await db.get('bookings', b.id))) toast('العميلة وقّعت على المواعيد القديمة. خلّيها توقّع تاني', 'info', 5000);
  else toast(r === 'del' ? 'اتشال التقسيط' : r.length === 1 ? 'اتحفظ الميعاد' : `اتقسّط على ${r.length}`);
  return true;
}

