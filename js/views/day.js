// تقفيل اليوم: دخل النهارده، اللي دخل واللي خرج، عدّ الدرج، اللي لسه معلّق، وحجوزات بكرة. كله في شاشة واحدة قبل ما المحل يقفل.
import { sound } from '../sound.js';
import { esc, icon, $, toast, stagger, countUp, still } from '../ui.js';
import { db, onChange } from '../db.js';
import { settings, money, num } from '../store.js';
import { today, addDays, fmt, rel, dayName, workDay } from '../dates.js';
import { can, seesPeople } from '../auth.js';
import { allBookings, isActive, syncAll } from '../bookings.js';
import { loadCtx, rowHTML, openWA } from '../bookui.js';
import { ledger, periodTotals, dayMoves, balances, saveCount, drawerCounts, KIND } from '../money.js';
import { openTasks } from '../tasks.js';
import { taskHTML, taskClick } from '../taskui.js';

export const title = 'تقفيل اليوم';
const clock = (t) => new Date(t).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' });

export async function render(el) {
  const s = await settings(), m = (n) => money(Math.round(n * 100) / 100, s.currency), full = can('money.view'), cash = s.methods[0];
  let day = workDay(), L, counts, books, tasks, ctx, again = false, typed = '', note = '';
  async function load() {
    [L, counts, books, ctx] = await Promise.all([ledger(), drawerCounts(), allBookings(), loadCtx()]);
    books = books.filter(isActive);
    tasks = s.feat.fit ? await openTasks() : [];
  }
  el.innerHTML = `<div class="head"><div><h1>تقفيل اليوم</h1><p id="d-sub">&nbsp;</p></div>
    <div class="seg" id="d-day" role="group" aria-label="اليوم"><button type="button" data-day="0"></button><button type="button" data-day="-1"></button></div></div>
    <div id="d-body"></div>`;

  const row = (b, note2, wa) => rowHTML(b, ctx, { note: note2, wa });
  const task = ({ t, b }) => taskHTML(t, { b, c: seesPeople() ? ctx.customers.get(b?.customerId || t.customerId) : null, book: true });

  function drawer() {
    const mine = counts.filter((c) => c.method === cash && workDay(c.at) === day), last = mine[0], now = day === workDay();
    if (!now && !last) return `<section class="card st dcl"><h2 class="sec">${icon('cash')}الدرج</h2><p class="hint" style="margin:0">الدرج ماتعدّش يوم ${fmt(day)}.</p></section>`;
    if (last && !again) {
      // حركة كاش اتسجلت بعد العدّ: الرقم ده بقى قديم
      const after = full && now ? L.pays.filter((p) => p.method === cash && KIND[p.kind]?.cash && (p.createdAt || p.at) > last.at).length : 0;
      const ok = !full || !last.diff;
      return `<section class="card st dcl dcl--${ok ? 'ok' : 'bad'}"><h2 class="sec">${icon('cash')}الدرج <small>${esc(cash)} · ${clock(last.at)}${last.by ? ` · ${esc(last.by)}` : ''}</small></h2>
        <div class="dcl__r"><span class="dcl__m">${icon(ok ? 'check' : 'alert')}</span><div><b>${!full ? m(last.counted) : last.diff ? `${last.diff < 0 ? 'ناقص' : 'زيادة'} ${m(Math.abs(last.diff))}` : 'الدرج مظبوط'}</b><small>${full ? `اتعدّ ${m(last.counted)}${last.diff ? `، والمتسجل ${m(last.expected)}` : ''}` : 'العدّ اتسجل'}${last.note ? ` · ${esc(last.note)}` : ''}</small></div></div>
        ${after ? `<p class="range-msg is-bad" style="margin:12px 0 0">${icon('info')}<span>في ${after === 1 ? 'حركة' : `${after} حركات`} كاش اتسجلت بعد العدّ. عدّي تاني.</span></p>` : ''}
        ${now && can('money.count') ? `<button type="button" class="btn btn--ghost btn--sm" id="d-again" style="margin-top:14px">${icon('refresh')}عدّي تاني</button>` : ''}</section>`;
    }
    if (!can('money.count')) return `<section class="card st dcl"><h2 class="sec">${icon('cash')}الدرج</h2><p class="hint" style="margin:0">لسه ماتعدّش النهارده.</p></section>`;
    const exp = balances(L.pays, s.methods).by[cash] || 0;
    return `<section class="card st dcl"><h2 class="sec">${icon('cash')}عدّي الدرج <small>${esc(cash)}</small></h2>
      ${full ? `<div class="wallet wallet--cash"><span>المفروض يبقى فيه</span><b>${m(exp)}</b>${balances(L.pays, s.methods).ins > 0 && L.pays.some((p) => p.kind === 'ins_in' && p.method === cash) ? '<small>شامل تأمينات العملاء اللي اتدفعت كاش</small>' : ''}</div>` : '<p class="hint" style="margin:0">عدّي الفلوس اللي في الدرج واكتبيها. صاحبة المحل هي اللي بتراجع الفرق.</p>'}
      <div class="f" style="margin-top:12px"><label for="d-c">اتعدّ فعلاً</label><div class="money"><input class="in" id="d-c" inputmode="numeric" autocomplete="off" value="${esc(typed)}"><em>${esc(s.currency)}</em></div></div>
      <div class="calc" id="d-diff" hidden></div>
      <div class="f" style="margin-top:12px" id="d-nf"><label for="d-n">ملاحظة <span class="hint">اختياري</span></label><input class="in" id="d-n" maxlength="200" value="${esc(note)}"></div>
      <button type="button" class="btn btn--gold" id="d-save" style="margin-top:14px;width:100%">${icon('check')}سجّلي العدّ وقفّلي اليوم</button></section>`;
  }
  function diff() {
    const box = $('#d-diff', el); if (!box) return;
    const got = num($('#d-c', el).value); box.hidden = !full || got == null; if (box.hidden) return;
    const d = Math.round((got - (balances(L.pays, s.methods).by[cash] || 0)) * 100) / 100;
    box.className = `calc ${d ? 'calc--bad' : 'calc--ok'}`;
    box.innerHTML = !d ? `${icon('check')}مظبوط بالظبط` : `${icon('info')}<span style="color:inherit">${d > 0 ? `زيادة ${m(d)}. يمكن في دفعة ماتسجلتش.` : `ناقص ${m(-d)}. يمكن في مصروف ماتسجلش.`}${can('money.expense') && d < 0 ? ' <a href="#/money">سجّلي مصروف</a>' : ''}</span>`;
  }

  function paint() {
    const now = day === workDay(), tm = addDays(day, 1), word = (d) => (d === today() ? 'النهارده' : d === addDays(today(), -1) ? 'امبارح' : dayName(d));
    $('#d-sub', el).textContent = fmt(day);
    el.querySelectorAll('[data-day]').forEach((b) => { const d = addDays(workDay(), +b.dataset.day), on = d === day; b.textContent = word(d); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on); });
    let money1 = '';
    if (full) {
      const T = periodTotals(L.pays, day, day), M = dayMoves(L.pays, day);
      money1 = `<section class="eq st" aria-label="حساب اليوم">
        <div><span>الدخل</span><b data-n="${T.rev}">0</b><small>إيجار وبيع وتعويضات</small></div><i aria-hidden="true">−</i>
        <div><span>المصاريف</span><b data-n="${T.exp}">0</b><small>${T.exp ? 'خرجت من المحل' : 'مفيش مصاريف'}</small></div><i aria-hidden="true">=</i>
        <div class="eq__net${T.net < 0 ? ' is-neg' : ''}"><span>صافي ${word(day)}</span><b data-n="${T.net}">0</b><small>التأمينات مش محسوبة هنا</small></div></section>`;
      const parts = [['تأمينات اتاخدت', T.by.ins_in], ['تأمينات رجعت', T.by.ins_out], ['سحب', T.by.withdraw], ['إيداع', T.by.deposit], ['مرتجعات', T.by.refund]].filter((x) => x[1]);
      money1 += `<section class="card st dmv" style="margin-bottom:16px"><h2 class="sec">${icon('refresh')}الفلوس اللي اتحركت <small>${T.list.length} حركة</small></h2>
        ${M.length ? `<div class="dmv__t" role="table"><div role="row"><span role="columnheader"></span><span role="columnheader">دخل</span><span role="columnheader">خرج</span></div>${M.map((x) => `<div role="row"><b role="rowheader">${esc(x.method)}</b><span role="cell" class="${x.in ? 'pos' : 'z'}">${x.in ? `+${m(x.in)}` : '—'}</span><span role="cell" class="${x.out ? 'neg' : 'z'}">${x.out ? `−${m(x.out)}` : '—'}</span></div>`).join('')}</div>` : `<p class="hint" style="margin:0">مفيش فلوس دخلت ولا خرجت ${word(day)}.</p>`}
        ${parts.length ? `<p class="hint" style="margin:12px 0 0">منهم: ${parts.map(([l, v]) => `${l} ${m(v)}`).join(' · ')}</p>` : ''}
        <a class="btn btn--ghost btn--sm" style="margin-top:12px" href="#/money?t=moves&p=${day === today() ? 'today' : day.slice(0, 7) === today().slice(0, 7) ? 'month' : 'last'}">كل الحركات</a></section>`;
    }
    let rest = '';
    if (now) {
      const left = [
        ...books.filter((b) => b.status === 'out' && b.kind !== 'sale' && b.ret < day).map((b) => row(b, `متأخر، كان يرجع ${rel(b.ret)}`, 'late')),
        ...books.filter((b) => b.status === 'out' && b.kind !== 'sale' && b.ret === day).map((b) => row(b, `كان المفروض يرجع ${word(day)}`, 'return')),
        ...books.filter((b) => b.status === 'reserved' && b.pickup <= day).map((b) => row(b, b.pickup === day ? 'لسه ماستلمتش' : `ميعاد استلامه فات (${rel(b.pickup)})`, 'pickup')),
      ];
      const lt = tasks.filter((x) => x.t.date && x.t.date <= day), nx = tasks.filter((x) => x.t.date === tm);
      const out = books.filter((b) => b.status === 'reserved' && b.pickup === tm), back = books.filter((b) => b.status === 'out' && b.kind !== 'sale' && b.ret === tm);
      const n = left.length + lt.length, next = tm === today() ? 'النهارده' : 'بكرة'; // بعد نص الليل "بكرة" بقى النهارده
      rest = `<section class="card st agenda ${n ? 'agenda--bad' : 'agenda--gold'}"><h2 class="sec">${icon(n ? 'alert' : 'check')}لسه معلّق ${n ? `<small>${n}</small>` : ''}</h2>
          ${n ? `<div class="agenda-grid" style="gap:10px">${left.join('')}</div>${lt.length ? `<div class="tks" style="margin-top:${left.length ? 10 : 0}px">${lt.map(task).join('')}</div>` : ''}` : '<p class="hint" style="margin:0">كله خلصان. مفيش حاجة متأخرة ولا ناقصة.</p>'}</section>
        <section class="card st agenda agenda--info" id="d-tm"><h2 class="sec">${icon('calendar')}${next} <small>${fmt(tm)}</small></h2>
          ${out.length + back.length + nx.length ? `<div class="dtm">${[['استلام', out.length], ['رجوع', back.length], ['بروفة أو تعديل', nx.length]].map(([l, c]) => `<span class="${c ? '' : 'z'}"><b>${c}</b>${l}</span>`).join('')}</div>
            <div class="agenda-grid" style="gap:10px">${out.map((b) => row(b, `هتستلم ${next}، جهّزي الفستان`, 'pickup')).join('')}${back.map((b) => row(b, `هيرجع ${next}`, 'return')).join('')}</div>
            ${nx.length ? `<div class="tks" style="margin-top:${out.length + back.length ? 10 : 0}px">${nx.map(task).join('')}</div>` : ''}` : '<p class="hint" style="margin:0">مفيش استلام ولا رجوع ولا بروفات.</p>'}</section>`;
    }
    $('#d-body', el).innerHTML = `${full ? money1.slice(0, money1.indexOf('</section>') + 10) : ''}<div class="dgr"><div>${full ? money1.slice(money1.indexOf('</section>') + 10) : ''}${drawer()}</div>${rest ? `<div>${rest}</div>` : ''}</div>`;
    diff(); stagger(el);
    el.querySelectorAll('[data-n]').forEach((x) => countUp(x, +x.dataset.n, { fmt: (v) => m(Math.round(v)) }));
  }

  let busy = false;
  el.addEventListener('input', (e) => { if (e.target.id === 'd-c') { typed = e.target.value; diff(); } if (e.target.id === 'd-n') note = e.target.value; });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && ['d-c', 'd-n'].includes(e.target.id)) { e.preventDefault(); $('#d-save', el).click(); } });
  el.addEventListener('click', async (e) => {
    const d = e.target.closest('[data-day]'); if (d) { day = addDays(workDay(), +d.dataset.day); again = false; still(paint); return; }
    if (e.target.closest('#d-again')) { again = true; typed = ''; note = ''; still(paint); $('#d-c', el)?.focus(); return; }
    const w = e.target.closest('[data-wa]'); if (w) { openWA(w.dataset.wa, w.dataset.b, ctx); return; }
    if (e.target.closest('#d-save')) {
      const got = num($('#d-c', el).value); if (got == null) { $('#d-c', el).focus(); toast('اكتبي اللي اتعدّ في الدرج', 'bad'); return; }
      if (busy) return; busy = true;
      try {
        // العدّ بياخد وقت: لو دفعة اتسجلت في النص، المفروض يتحسب من جديد
        await load();
        const r = await saveCount({ method: cash, expected: balances(L.pays, s.methods).by[cash] || 0, counted: got, note: note.trim() });
        counts = await drawerCounts(); again = false; typed = ''; note = ''; still(paint);
        const h = new Date().getHours(), bye = h >= 18 || h < 5 ? '. تصبحي على خير' : '';
        toast(!full ? 'اتسجل العدّ' + bye : r.diff ? `اتسجل: ${r.diff < 0 ? 'ناقص' : 'زيادة'} ${m(Math.abs(r.diff))}` : 'الدرج مظبوط' + bye, full && r.diff ? 'info' : 'ok', 3500);
        if (full && !r.diff) sound('coin');
      } catch (err) { toast(err.message, 'bad'); } finally { busy = false; }
      return;
    }
    if (await taskClick(e)) return;
    const r = e.target.closest('.brow'); if (r && !e.target.closest('a,button')) r.querySelector('.brow__a')?.click();
  });
  await syncAll(); await load(); paint();
  let t;
  const off = onChange((name) => { if (['payments', 'bookings', 'dresses', 'customers', 'tasks', 'meta'].includes(name)) { clearTimeout(t); t = setTimeout(async () => { const id = document.activeElement?.id; await load(); if (!el.isConnected) return; still(paint); if (id === 'd-c' || id === 'd-n') { const x = $('#' + id, el); x?.focus(); x?.setSelectionRange?.(x.value.length, x.value.length); } }, 300); } });
  return () => { clearTimeout(t); off(); };
}
