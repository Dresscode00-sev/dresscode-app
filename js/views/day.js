// تقفيل اليوم: دخل النهارده، اللي دخل واللي خرج، عدّ الدرج، اللي لسه معلّق، وحجوزات بكرة. كله في شاشة واحدة قبل ما المحل يقفل.
import { sound } from '../sound.js';
import { esc, icon, $, toast, stagger, countUp, still } from '../ui.js';
import { db, onChange } from '../db.js';
import { settings, money, num } from '../store.js';
import { today, addDays, fmt, short, workDay } from '../dates.js';
import { can, seesPeople } from '../auth.js';
import { allBookings, isActive, syncAll } from '../bookings.js';
import { loadCtx, rowHTML, openWA } from '../bookui.js';
import { ledger, periodTotals, dayMoves, balances, saveCount, tellCounts, addManual, drawerCounts, KIND } from '../money.js';
import { openTasks } from '../tasks.js';
import { taskHTML, taskClick } from '../taskui.js';

export const title = 'تقفيل اليوم';
const clock = (t) => new Date(t).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' });

export async function render(el) {
  const s = await settings(), m = (n) => money(Math.round(n * 100) / 100, s.currency), full = can('money.view');
  let day = workDay(), L, counts, books, tasks, ctx, again = new Set(), typed = {}, note = '';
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

  // كل محفظة: المفروض فيها كام، واتعدّت كام
  const today1 = () => day === workDay();
  const lastOf = (mt) => counts.find((c) => c.method === mt && workDay(c.at) === day);
  const wallets = () => { const B = balances(L.pays, s.methods); return Object.entries(B.by).filter(([k, v]) => s.methods.includes(k) || Math.abs(v) >= 0.01).map(([k, v]) => ({ k, exp: v, last: lastOf(k) })); };
  // حركة اتسجلت على المحفظة بعد العدّ: الرقم ده بقى قديم
  const after = (w) => (full && w.last ? L.pays.filter((p) => p.method === w.k && KIND[p.kind]?.cash && (p.createdAt || p.at) > w.last.at).length : 0);
  // أول عدّ للمحفظة وطلع زيادة: غالباً فلوس كانت موجودة قبل البرنامج
  const opening = (w) => full && can('money.withdraw') && w.last?.diff > 0 && !after(w) && counts.filter((c) => c.method === w.k).length === 1;

  function drawer() {
    const W = wallets(), now = today1(), canCount = now && can('money.count');
    if (!now) {
      const l = W.filter((w) => w.last);
      return `<section class="card st dcl"><h2 class="sec">${icon('cash')}الدرج</h2>${l.length ? `<div class="dwl">${l.map((w) => `<div class="dwl__r"><div class="dwl__k"><b>${esc(w.k)}</b>${state(w)}</div></div>`).join('')}</div>` : `<p class="hint" style="margin:0">الدرج ماتعدّش يوم ${fmt(day)}.</p>`}</section>`;
    }
    const ins = balances(L.pays, s.methods).ins, all = W.reduce((x, w) => x + w.exp, 0), left = W.filter((w) => !w.last || again.has(w.k));
    return `<section class="card st dcl"><h2 class="sec">${icon('cash')}${full ? 'المفروض معاكي دلوقتي' : 'عدّي الدرج'}</h2>
      ${full ? `<div class="wallet wallet--cash"><span>كل الفلوس</span><b id="d-all">${m(all)}</b>${ins > 0 ? `<small>منهم ${m(ins)} تأمينات بترجع للعملاء، يعني بتاعتك ${m(all - ins)}</small>` : '<small>مفيش تأمينات عليكي لحد دلوقتي</small>'}</div>` : '<p class="hint" style="margin:0">عدّي الفلوس اللي معاكي واكتبيها. صاحبة المحل هي اللي بتراجع الفرق.</p>'}
      <div class="dwl">${W.map((w, n) => `<div class="dwl__r" data-w="${esc(w.k)}">
        <div class="dwl__k"><b>${esc(w.k)}</b>${full ? `<strong class="${w.exp < 0 ? 'neg' : ''}">${m(w.exp)}</strong>` : ''}</div>
        ${w.last && !again.has(w.k) ? `<div class="dwl__s">${state(w)}${canCount ? `<button type="button" class="lnk" data-again="${esc(w.k)}">عدّي تاني</button>` : ''}</div>${opening(w) ? `<div class="cl-need"><span>أول مرة تعدّي ${esc(w.k)}. لو الزيادة دي كانت معاكي قبل البرنامج، سجّليها رصيد أول المدة.</span><button type="button" class="btn btn--dark btn--sm" data-open="${esc(w.k)}">سجّليها</button></div>` : ''}`
          : canCount ? `<div class="dwl__i"><label for="d-c${n || ''}">اتعدّ فعلاً</label><span class="money"><input class="in" id="d-c${n || ''}" data-c="${esc(w.k)}" inputmode="decimal" autocomplete="off" value="${esc(typed[w.k] || '')}"><em>${esc(s.currency)}</em></span></div><p class="dwl__d" data-diff="${esc(w.k)}" hidden></p>` : '<small class="hint">لسه ماتعدّش</small>'}
      </div>`).join('')}</div>
      ${canCount && left.length ? `<div class="f" style="margin-top:14px"><label for="d-n">ملاحظة <span class="hint">اختياري</span></label><input class="in" id="d-n" maxlength="200" value="${esc(note)}"></div>
      <button type="button" class="btn btn--gold" id="d-save" style="margin-top:14px;width:100%">${icon('check')}سجّلي العدّ وقفّلي اليوم</button><p class="hint" style="margin:8px 0 0">سيبي اللي مش هتعدّيه فاضي.</p>` : ''}</section>`;
  }
  function state(w) {
    const l = w.last, n = after(w), ok = !full || !l.diff;
    return `<span class="dwl__m ${n ? 'is-old' : ok ? 'is-ok' : 'is-bad'}">${icon(n || !ok ? 'alert' : 'check')}<span><b>${n ? `${n === 1 ? 'حركة اتسجلت' : `${n} حركات اتسجلوا`} بعد العدّ` : !full ? `اتعدّ ${m(l.counted)}` : l.diff ? `${l.diff < 0 ? 'ناقص' : 'زيادة'} ${m(Math.abs(l.diff))}` : 'مظبوط'}</b><small>${full ? `اتعدّ ${m(l.counted)} · ` : ''}${clock(l.at)}${l.by ? ` · ${esc(l.by)}` : ''}${l.note ? ` · ${esc(l.note)}` : ''}</small></span></span>`;
  }
  function diff() {
    if (!full) return;
    const W = wallets();
    el.querySelectorAll('[data-diff]').forEach((x) => {
      const w = W.find((y) => y.k === x.dataset.diff), got = num(typed[w?.k] || ''); x.hidden = got == null || !w; if (x.hidden) return;
      const d = Math.round((got - w.exp) * 100) / 100;
      x.className = `dwl__d ${d ? 'is-bad' : 'is-ok'}`;
      x.textContent = !d ? 'مظبوط بالظبط' : d > 0 ? `زيادة ${m(d)}. يمكن في دفعة ماتسجلتش.` : `ناقص ${m(-d)}. يمكن في مصروف ماتسجلش.`;
    });
  }

  function paint() {
    const now = day === workDay(), tm = addDays(day, 1), word = (d) => (d === workDay() ? 'النهارده' : d === addDays(workDay(), -1) ? 'امبارح' : `يوم ${short(d)}`);
    $('#d-sub', el).textContent = fmt(day) + (now && day !== today() ? ' · اليوم بيقفل الساعة 5 الصبح' : '');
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
        <a class="btn btn--ghost btn--sm" style="margin-top:12px" href="#/money?t=moves&p=${now ? 'today' : day.slice(0, 7) === workDay().slice(0, 7) ? 'month' : 'last'}">كل الحركات</a></section>`;
    }
    let rest = '';
    if (now) {
      const left = [
        ...books.filter((b) => b.status === 'out' && b.kind !== 'sale' && b.ret < day).map((b) => row(b, `متأخر، كان يرجع ${word(b.ret)}`, 'late')),
        ...books.filter((b) => b.status === 'out' && b.kind !== 'sale' && b.ret === day).map((b) => row(b, `كان المفروض يرجع ${word(day)}`, 'return')),
        ...books.filter((b) => b.status === 'reserved' && b.pickup <= day).map((b) => row(b, b.pickup === day ? 'لسه ماستلمتش' : `ميعاد استلامه فات (${word(b.pickup)})`, 'pickup')),
      ];
      const lt = tasks.filter((x) => x.t.date && x.t.date <= day), nx = tasks.filter((x) => x.t.date === tm);
      const out = books.filter((b) => b.status === 'reserved' && b.pickup === tm), back = books.filter((b) => b.status === 'out' && b.kind !== 'sale' && b.ret === tm);
      const n = left.length + lt.length, next = 'بكرة';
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
  el.addEventListener('input', (e) => { if (e.target.dataset.c) { typed[e.target.dataset.c] = e.target.value; diff(); } if (e.target.id === 'd-n') note = e.target.value; });
  el.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || !(e.target.dataset.c || e.target.id === 'd-n')) return;
    e.preventDefault(); const f = [...el.querySelectorAll('[data-c], #d-n')], nx = f[f.indexOf(e.target) + 1]; if (nx) nx.focus(); else $('#d-save', el)?.click(); });
  el.addEventListener('click', async (e) => {
    const d = e.target.closest('[data-day]'); if (d) { day = addDays(workDay(), +d.dataset.day); again.clear(); still(paint); return; }
    const ag = e.target.closest('[data-again]'); if (ag) { again.add(ag.dataset.again); still(paint); [...el.querySelectorAll('[data-c]')].find((x) => x.dataset.c === ag.dataset.again)?.focus(); return; }
    const w = e.target.closest('[data-wa]'); if (w) { openWA(w.dataset.wa, w.dataset.b, ctx); return; }
    const op = e.target.closest('[data-open]');
    if (op && !busy) {
      busy = true;
      try {
        await load(); const w = wallets().find((x) => x.k === op.dataset.open); if (!w || !opening(w)) { still(paint); return; }
        await addManual({ kind: 'deposit', amount: w.last.diff, method: w.k, note: 'رصيد أول المدة' });
        await load(); const exp = wallets().find((x) => x.k === w.k).exp;
        await saveCount({ method: w.k, expected: exp, counted: w.last.counted, note: 'بعد رصيد أول المدة' });
        await load(); still(paint); toast(`اتسجل رصيد أول المدة لـ${w.k}`);
      } catch (err) { toast(err.message, 'bad'); } finally { busy = false; }
      return;
    }
    if (e.target.closest('#d-save')) {
      const got = [...el.querySelectorAll('[data-c]')].map((x) => [x.dataset.c, num(x.value)]).filter((x) => x[1] != null);
      if (!got.length) { $('[data-c]', el)?.focus(); toast('اكتبي اللي اتعدّ الأول', 'bad'); return; }
      if (busy) return; busy = true;
      try {
        // العدّ بياخد وقت: لو دفعة اتسجلت في النص، المفروض يتحسب من جديد
        await load();
        const W = wallets(), done = [];
        for (const [k, v] of got) { done.push(await saveCount({ method: k, expected: W.find((x) => x.k === k)?.exp || 0, counted: v, note: note.trim(), tell: false })); again.delete(k); delete typed[k]; }
        tellCounts(done);
        counts = await drawerCounts(); note = ''; still(paint);
        const h = new Date().getHours(), bye = h >= 18 || h < 5 ? '. تصبحي على خير' : '', bad = full ? done.filter((r) => r.diff) : [];
        toast(!full ? 'اتسجل العدّ' + bye : bad.length ? `اتسجل: ${bad.map((r) => `${r.method} ${r.diff < 0 ? 'ناقص' : 'زيادة'} ${m(Math.abs(r.diff))}`).join('، ')}` : 'كله مظبوط' + bye, bad.length ? 'info' : 'ok', 3500);
        if (full && !bad.length) sound('coin');
      } catch (err) { toast(err.message, 'bad'); } finally { busy = false; }
      return;
    }
    if (await taskClick(e)) return;
    const r = e.target.closest('.brow'); if (r && !e.target.closest('a,button')) r.querySelector('.brow__a')?.click();
  });
  await syncAll(); await load(); paint();
  let t;
  const off = onChange((name) => { if (['payments', 'bookings', 'dresses', 'customers', 'tasks', 'meta'].includes(name)) { clearTimeout(t); t = setTimeout(async () => { const x0 = document.activeElement, id = x0?.dataset?.c || x0?.id === 'd-n' ? x0.id : ''; await load(); if (!el.isConnected) return; still(paint); if (id) { const x = $('#' + id, el); x?.focus(); x?.setSelectionRange?.(x.value.length, x.value.length); } }, 300); } });
  return () => { clearTimeout(t); off(); };
}
