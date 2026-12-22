// الفلوس: دخل الفترة، المصاريف، فين الفلوس دلوقتي، التأمينات لوحدها، واللي جاي.
import { esc, icon, $, $$, toast, modal, confirmBox, stagger, countUp } from '../ui.js';
import { onChange } from '../db.js';
import { settings, money } from '../store.js';
import { rel, today } from '../dates.js';
import { can, enabled, isOwner, user } from '../auth.js';
import { KIND, MANUAL, EXPENSE_CATS, periods, ledger, periodTotals, balances, receivables, addManual, deleteManual, saveCount, drawerCounts, stockValue } from '../money.js';

export const title = 'الفلوس';
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : null; };

export async function render(el) {
  const s = await settings();
  const m = (n) => money(Math.round(n), s.currency);
  const P = periods();
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const state = { p: P.find((x) => x.id === q.get('p'))?.id || 'month', g: '' };
  let L, counts, stock;
  const me = user();

  el.innerHTML = `
  <div class="head">
    <div><h1>الفلوس</h1><p>${can('money.view') ? 'الدخل لوحده، والتأمينات لوحدها، وكل حركة ليها أصل.' : 'سجّلي المصاريف والسحب وعدّ الدرج.'}</p></div>
    <div class="head__acts">
      ${can('money.count') ? `<button class="btn btn--ghost" id="box">${icon('cash')}عدّي الدرج</button>` : ''}
      ${can('money.withdraw') ? `<button class="btn btn--ghost" id="wd">${icon('upload')}سحب أو إيداع</button>` : ''}
      ${can('money.expense') ? `<button class="btn btn--gold" id="exp">${icon('plus')}مصروف</button>` : ''}
    </div>
  </div>
  <div class="tools"><div class="chips" id="per"></div></div>
  <div id="body"></div>`;

  async function load() {
    L = await ledger();
    counts = await drawerCounts();
    stock = await stockValue();
  }

  const who = (p) => {
    const b = p.bookingId && L.bookings.get(p.bookingId);
    const c = L.customers.get(p.customerId || b?.customerId);
    if (b) return `<a href="#/booking/${b.id}">حجز ${b.no} · ${esc(b.dressCode)}</a>${c ? ` · <a href="#/customer/${c.id}">${esc(c.name)}</a>` : ''}`;
    return esc([p.category, p.note].filter(Boolean).join(' · ') || '');
  };

  // من غير "تشوف الفلوس": الموظفة تسجّل مصروف أو سحب أو تعدّ الدرج بس، وتشوف حركاتها هي النهارده.
  // العدّ بيبقى "أعمى": متعرفش المفروض يبقى كام، فميبقاش سهل تغطّي على فرق.
  const full = can('money.view');
  function paintMine() {
    $('#per', el).innerHTML = '';
    const mine = L.pays.filter((p) => p.manual && p.byId === me?.id && new Date(p.at).toDateString() === new Date().toDateString()).sort((a, b) => b.at - a.at);
    const myCounts = counts.filter((c) => c.byId === me?.id && new Date(c.at).toDateString() === new Date().toDateString());
    $('#body', el).innerHTML = `
    <section class="card st">
      <h2 class="sec">${icon('clock')}اللي سجلتيه النهارده <small>${mine.length + myCounts.length}</small></h2>
      ${mine.length || myCounts.length ? `<div class="ledger">${mine.map((p) => { const k = KIND[p.kind];
        return `<div class="lrow st lrow--${k.group}"><span class="lrow__ic">${icon(k.group === 'exp' ? 'download' : 'cash')}</span>
          <div class="lrow__b"><b>${esc(k.label)}${p.category ? ` · ${esc(p.category)}` : ''}</b><small>${esc(p.note || '')}</small></div>
          <div class="lrow__e"><b class="${k.cash < 0 ? 'neg' : 'pos'}">${k.cash < 0 ? '−' : '+'}${m(p.amount)}</b><small>${new Date(p.at).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })} · ${esc(p.method || '')}</small></div>
          <button class="btn btn--ghost btn--sm btn--icon" data-del="${p.id}" aria-label="امسحي">${icon('trash')}</button></div>`; }).join('')}
        ${myCounts.map((c) => `<div class="lrow st"><span class="lrow__ic">${icon('check')}</span><div class="lrow__b"><b>عدّ ${esc(c.method)}</b><small>${esc(c.note || '')}</small></div><div class="lrow__e"><b>${m(c.counted)}</b><small>${new Date(c.at).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}</small></div></div>`).join('')}</div>`
        : `<div class="empty">${icon('cash')}<p>لسه مسجلتيش حاجة النهارده.</p></div>`}
      <p class="hint" style="margin:12px 0 0">الحسابات والدخل بتظهر لصاحبة المحل واللي معاها صلاحية "تشوف الفلوس" بس.</p>
    </section>`;
    stagger(el);
  }
  function paint() {
    if (!full) return paintMine();
    const per = P.find((x) => x.id === state.p);
    const T = periodTotals(L.pays, per.from, per.to);
    const B = balances(L.pays, s.methods);
    const R = receivables(L.bs, L.pays);
    const lastCash = counts.find((x) => x.method === s.methods[0]);
    const rows = T.list.filter((p) => !state.g || KIND[p.kind]?.group === state.g);
    const groups = [['', 'الكل'], ['in', 'دخل'], ['ins', 'تأمينات'], ['exp', 'مصاريف'], ['box', 'سحب وإيداع']];
    const brk = [['rent', 'إيجار'], ['sale', 'بيع'], ['damage', 'تعويض تلف'], ['deduct', 'خصم من التأمين'], ['refund', 'مرتجعات (−)']].filter(([k]) => T.by[k]);
    const expBy = {};
    T.list.filter((p) => p.kind === 'expense').forEach((p) => { expBy[p.category || 'حاجات تانية'] = (expBy[p.category || 'حاجات تانية'] || 0) + p.amount; });

    $('#per', el).innerHTML = P.map((x) => `<button type="button" class="chip${x.id === state.p ? ' is-on' : ''}" data-p="${x.id}">${x.label}</button>`).join('');
    $('#body', el).innerHTML = `
    <div class="kpis">
      <div class="kpi st"><span>${icon('cash')}الدخل</span><b data-n="${T.rev}">0</b><small>${per.label} · إيجار وبيع وتعويضات</small></div>
      <div class="kpi st"><span>${icon('download')}المصاريف</span><b data-n="${T.exp}">0</b><small>${Object.keys(expBy).length ? Object.entries(expBy).sort((a, b) => b[1] - a[1])[0][0] + ' الأكتر' : 'مفيش مصاريف'}</small></div>
      <div class="kpi ${T.net < 0 ? 'kpi--bad' : ''} st"><span>${icon('star')}الصافي</span><b data-n="${T.net}">0</b><small>الدخل ناقص المصاريف</small></div>
      <div class="kpi kpi--dark st"><span>${icon('target')}تأمينات معانا</span><b data-n="${B.ins}">0</b><small>أمانة للعملاء، مش من الدخل</small></div>
    </div>

    <div class="mgrid">
      <section class="card st">
        <h2 class="sec">${icon('cash')}الفلوس فين دلوقتي <small>من أول ما بدأنا</small></h2>
        <div class="wallets">${Object.entries(B.by).map(([k, v], i) => `<div class="wallet${i ? '' : ' wallet--cash'}"><span>${esc(k)}</span><b class="${v < 0 ? 'neg' : ''}">${m(v)}</b>${i ? '' : `<small>${lastCash ? `آخر عدّ ${new Date(lastCash.at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })}${lastCash.diff ? ` · كان ${lastCash.diff < 0 ? 'ناقص' : 'زيادة'} ${m(Math.abs(lastCash.diff))}` : ' · مظبوط ✓'}` : 'لسه متعدّش'}</small>`}</div>`).join('')}</div>
        <p class="hint" style="margin:12px 0 0">دي كل الفلوس اللي اتسجلت (ومعاها التأمينات اللي معانا ${m(B.ins)}). لو صرفتي حاجة من الدرج سجّليها مصروف، ولو خدتي فلوس للبنك أو للبيت سجّليها سحب.</p>
      </section>

      <section class="card st">
        <h2 class="sec">${icon('calendar')}فلوس جاية</h2>
        <div class="wallets">
          <div class="wallet"><span>باقي حجوزات شغالة</span><b>${m(R.dueTotal)}</b><small>${R.due.length} حجز</small></div>
          <div class="wallet"><span>تعويضات على العملاء</span><b class="${R.debtTotal ? 'neg' : ''}">${m(R.debtTotal)}</b><small>${R.debts.length ? `<a href="#/customers?s=owe">${R.debts.length} عميلة</a>` : 'مفيش'}</small></div>
        </div>
        ${R.due.length ? `<div class="plist" style="margin-top:12px">${R.due.slice(0, 6).map(({ b, amount }) => `<div class="prow"><span class="prow__k"><a href="#/booking/${b.id}">حجز ${b.no} · ${esc(b.dressCode)}</a></span><span class="hint">${esc(L.customers.get(b.customerId)?.name || '')} · استلام ${rel(b.pickup)}</span><b class="pos">${m(amount)}</b></div>`).join('')}</div>` : ''}
      </section>

      <section class="card st">
        <h2 class="sec">${icon('star')}الدخل جه منين <small>${per.label}</small></h2>
        ${brk.length ? `<div class="brk">${brk.map(([k, l]) => `<div class="brk__r"><span>${l}</span><b class="${k === 'refund' ? 'neg' : ''}">${k === 'refund' ? '−' : ''}${m(T.by[k])}</b></div>`).join('')}<div class="brk__r brk__t"><span>الدخل</span><b>${m(T.rev)}</b></div></div>` : '<p class="hint">مفيش دخل في الفترة دي.</p>'}
        ${Object.keys(expBy).length ? `<h3 class="sec" style="font-size:15px;margin-top:16px">المصاريف</h3><div class="brk">${Object.entries(expBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="brk__r"><span>${esc(k)}</span><b class="neg">${m(v)}</b></div>`).join('')}</div>` : ''}
      </section>

      ${can('dress.cost') ? `<section class="card st card--admin">
        <h2 class="sec">${icon('eyeOff')}قيمة المخزن <small>للأدمن</small></h2>
        <div class="wallets">
          <div class="wallet"><span>تمن شرا الفساتين</span><b>${m(stock.cost)}</b><small>${stock.count} فستان${stock.missing ? ` · ${stock.missing} من غير تمن شرا` : ''}</small></div>
          <div class="wallet"><span>أسعار البيع المعروضة</span><b>${m(stock.sale)}</b><small>الفساتين اللي للبيع بس</small></div>
        </div>
        <p class="hint" style="margin:12px 0 0">${enabled() ? 'الكارت ده بيظهر لصاحبة المحل واللي معاها صلاحية تمن الشرا بس.' : 'لما تفعّلي الرقم السري والصلاحيات، الكارت ده هيبان ليكي إنتي بس.'}</p>
      </section>` : ''}
    </div>

    <section class="card st">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <h2 class="sec" style="margin:0">${icon('clock')}الحركات <small>${per.label} · ${rows.length}</small></h2>
        <div class="seg seg--scroll" id="grp">${groups.map(([g, l]) => `<button data-g="${g}" class="${g === state.g ? 'is-on' : ''}">${l}</button>`).join('')}</div>
      </div>
      ${rows.length ? `<div class="ledger">${rows.map((p) => { const k = KIND[p.kind] || { cash: 0, label: p.kind }; const sign = k.cash > 0 ? '+' : k.cash < 0 ? '−' : '';
        return `<div class="lrow st lrow--${k.group}">
          <span class="lrow__ic">${icon(k.group === 'exp' ? 'download' : k.group === 'box' ? 'cash' : k.group === 'ins' ? 'target' : 'cash')}</span>
          <div class="lrow__b"><b>${esc(k.label)}${p.kind === 'expense' && p.category ? ` · ${esc(p.category)}` : ''}</b><small>${who(p)}</small></div>
          <div class="lrow__e"><b class="${k.cash < 0 ? 'neg' : k.group === 'ins' ? 'held' : k.cash > 0 ? 'pos' : ''}">${sign}${m(p.amount)}</b><small>${new Date(p.at).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · ${esc(p.method || '')}${enabled() && p.by ? ` · ${esc(p.by)}` : ''}</small></div>
          ${p.manual && (isOwner() || p.byId === me?.id) ? `<button class="btn btn--ghost btn--sm btn--icon" data-del="${p.id}" aria-label="امسحي">${icon('trash')}</button>` : ''}
        </div>`; }).join('')}</div>` : `<div class="empty">${icon('cash')}<p>مفيش حركات في ${per.label}.</p></div>`}
    </section>`;
    stagger(el);
    $$('.kpi [data-n]', el).forEach((b) => countUp(b, +b.dataset.n, { fmt: (n) => m(n) }));
  }

  await load(); paint();

  el.addEventListener('click', async (e) => {
    const p = e.target.closest('[data-p]');
    if (p) { state.p = p.dataset.p; history.replaceState(null, '', '#/money?p=' + state.p); paint(); return; }
    const g = e.target.closest('#grp [data-g]');
    if (g) { state.g = g.dataset.g; paint(); return; }
    const d = e.target.closest('[data-del]');
    if (d) {
      const pay = L.pays.find((x) => x.id === d.dataset.del);
      if (await confirmBox(`تمسحي ${KIND[pay.kind].label} ${m(pay.amount)}؟`, 'الحركة هتتشال من الحسابات، والمسح بيتسجل.', { ok: 'امسحي' })) {
        try { await deleteManual(pay); toast('اتمسحت'); } catch (err) { toast(err.message, 'bad'); }
      }
    }
  });

  // ---------- مصروف / سحب / إيداع ----------
  const entry = (kind) => modal(`
    <h3 class="modal__t">${kind === 'expense' ? 'مصروف جديد' : 'سحب أو إيداع'}</h3>
    <div class="stack" style="gap:12px">
      ${kind === 'expense' ? `<div class="chips" id="cats">${EXPENSE_CATS.map((c, i) => `<button type="button" class="chip${i ? '' : ' is-on'}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
      : `<div class="seg" id="dir"><button type="button" data-k="withdraw" class="is-on">${icon('upload')}سحب من الفلوس</button><button type="button" data-k="deposit">${icon('download')}إيداع</button></div>
         <p class="hint" style="margin:0" id="dir-h">فلوس خرجت من الدرج للبنك أو للبيت. مش مصروف، ومش بتقلل الصافي.</p>`}
      <div class="fgrid">
        <div class="f"><label for="ma">المبلغ</label><div class="money"><input class="in" id="ma" inputmode="numeric" autocomplete="off"><em>${s.currency}</em></div></div>
        <div class="f"><label for="mm">من</label><select class="in" id="mm">${s.methods.map((x) => `<option>${esc(x)}</option>`).join('')}</select></div>
        <div class="f"><label for="md">اليوم</label><input class="in" type="date" id="md" value="${today()}" max="${today()}"></div>
        <div class="f"><label for="mn">ملاحظة <span class="hint">اختياري</span></label><input class="in" id="mn" placeholder="${kind === 'expense' ? 'مثلاً: دراي كلين 3 فساتين' : ''}"></div>
      </div>
      <p class="hint bad" id="me" style="margin:0"></p>
    </div>
    <div class="modal__acts"><button class="btn btn--gold" data-ok>${icon('check')}سجّلي</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    let cat = EXPENSE_CATS[0], k = kind;
    $('#ma', box).focus();
    box.addEventListener('click', (e) => {
      const c = e.target.closest('[data-c]'); if (c) { cat = c.dataset.c; $$('[data-c]', box).forEach((x) => x.classList.toggle('is-on', x === c)); }
      const dk = e.target.closest('[data-k]');
      if (dk) { k = dk.dataset.k; $$('[data-k]', box).forEach((x) => x.classList.toggle('is-on', x === dk)); $('#dir-h', box).textContent = k === 'withdraw' ? 'فلوس خرجت من الدرج للبنك أو للبيت. مش مصروف، ومش بتقلل الصافي.' : 'فلوس دخلت الدرج من برة (فكة، رصيد أول يوم). مش دخل.'; $('label[for="mm"]', box).textContent = k === 'withdraw' ? 'من' : 'في'; }
    });
    $('[data-no]', box).onclick = () => done(null);
    $('[data-ok]', box).onclick = async () => {
      try {
        const p = await addManual({ kind: k, amount: num($('#ma', box).value), method: $('#mm', box).value, category: k === 'expense' ? cat : '', note: $('#mn', box).value.trim(), day: $('#md', box).value });
        done(p);
      } catch (err) { $('#me', box).textContent = err.message; }
    };
  });
  $('#exp', el)?.addEventListener('click', async () => { const p = await entry('expense'); if (p) toast(`اتسجل مصروف ${m(p.amount)}`); });
  $('#wd', el)?.addEventListener('click', async () => { const p = await entry('withdraw'); if (p) toast(`اتسجل ${KIND[p.kind].label} ${m(p.amount)}`); });

  // ---------- عدّ الدرج ----------
  $('#box', el)?.addEventListener('click', async () => {
    const B = balances(L.pays, s.methods);
    const r = await modal(`
      <h3 class="modal__t">${icon('cash')}عدّي الدرج</h3>
      <p class="modal__p">${full ? 'عدّي الفلوس اللي في إيدك واكتبيها، والبرنامج هيقولك لو في فرق عن المتسجل.' : 'عدّي الفلوس اللي في إيدك واكتبيها. صاحبة المحل هي اللي بتراجع الفرق.'}</p>
      <div class="stack" style="gap:12px">
        <div class="f"><label for="cm">بتعدّي إيه</label><select class="in" id="cm">${s.methods.map((x) => `<option>${esc(x)}</option>`).join('')}</select></div>
        ${full ? '<div class="wallet"><span>المفروض يبقى موجود</span><b id="cx"></b></div>' : ''}
        <div class="f"><label for="cc">اتعدّ فعلاً</label><div class="money"><input class="in" id="cc" inputmode="numeric" autocomplete="off"><em>${s.currency}</em></div></div>
        <div class="calc" id="cd" hidden></div>
        <div class="f"><label for="cn">ملاحظة <span class="hint">اختياري</span></label><input class="in" id="cn"></div>
      </div>
      <div class="modal__acts"><button class="btn btn--gold" data-ok>${icon('check')}سجّلي العدّ</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
    (box, done) => {
      const upd = () => {
        const mth = $('#cm', box).value, exp = B.by[mth] || 0, got = num($('#cc', box).value);
        if (full) $('#cx', box).textContent = m(exp);
        const d = $('#cd', box); d.hidden = !full || got == null;
        if (full && got != null) { const diff = got - exp; d.className = 'calc' + (diff ? ' calc--bad' : ' calc--ok'); d.innerHTML = diff === 0 ? `${icon('check')}مظبوط بالظبط` : diff > 0 ? `${icon('info')}في زيادة ${m(diff)} عن المتسجل. يمكن في فلوس دخلت ومتسجلتش.` : `${icon('alert')}ناقص ${m(-diff)}. راجعي المصاريف والسحب اللي متسجلش.`; }
        return { method: mth, expected: exp, counted: got };
      };
      upd();
      box.addEventListener('input', upd); box.addEventListener('change', upd);
      $('[data-no]', box).onclick = () => done(null);
      $('[data-ok]', box).onclick = async () => { const v = upd(); if (v.counted == null) { $('#cc', box).focus(); return; } done(await saveCount({ ...v, note: $('#cn', box).value.trim() })); };
    });
    if (r) { counts = await drawerCounts(); paint(); toast(!full ? 'اتسجل العدّ' : r.diff ? `اتسجل العدّ: ${r.diff < 0 ? 'ناقص' : 'زيادة'} ${m(Math.abs(r.diff))}` : 'الدرج مظبوط ✓', r.diff && full ? 'info' : 'ok', 3500); }
  });

  let t;
  return onChange((name) => { if (['payments', 'bookings', 'dresses', 'customers'].includes(name)) { clearTimeout(t); t = setTimeout(async () => { await load(); paint(); }, 250); } });
}
