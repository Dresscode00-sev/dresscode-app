// الفلوس: دخل الفترة، المصاريف، فين الفلوس دلوقتي، التأمينات لوحدها، واللي جاي.
import { sound } from '../sound.js';
import { esc, icon, $, $$, toast, modal, confirmBox, stagger, countUp, still, tabs, tabBar, askedTab } from '../ui.js';
import { dateIn } from '../datefield.js';
import { onChange } from '../db.js';
import { settings, money, num } from '../store.js';
import { rel, today, iso } from '../dates.js';
import { can, canAny, enabled, isOwner, user } from '../auth.js';
import { dressEarnings } from '../bookings.js';
import { db } from '../db.js';
import { nextInst } from '../payplan.js';
import { KIND, MANUAL, EXPENSE_CATS, periods, ledger, periodTotals, balances, receivables, addManual, deleteManual, saveCount, drawerCounts, stockValue } from '../money.js';

export const title = 'الفلوس';

export async function render(el) {
  const s = await settings();
  const m = (n) => money(Math.round(n), s.currency);
  const P = periods();
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const state = { p: P.find((x) => x.id === q.get('p'))?.id || 'month', g: '', t: askedTab() || 'sum', n: 60 };
  let L, counts, stock;
  const me = user();

  el.innerHTML = `
  <div class="head">
    <div><h1>الفلوس</h1><p>${can('money.view') ? 'الدخل لوحده، والتأمينات لوحدها، وكل حركة ليها أصل.' : 'سجّلي المصاريف والسحب وعدّ الدرج.'}</p></div>
    <div class="head__acts">
      ${canAny(['money.view', 'money.count']) ? `<a class="btn btn--dark" href="#/day">${icon('lock')}تقفيل اليوم</a>` : ''}
      ${can('money.view') ? `<a class="btn btn--ghost" href="#/report">${icon('chart')}تقرير الفساتين</a>` : ''}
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
    tops = null;
    if (can('money.view')) {
      const e = await dressEarnings(), ds = await db.all('dresses');
      tops = ds.map((d) => ({ d, ...(e.get(d.id) || { income: 0, rentals: 0, last: null, spent: 0 }) })).filter((x) => x.d.status !== 'sold' || x.income);
    }
  }
  let tops = null, topSort = 'income';

  const who = (p) => {
    const b = p.bookingId && L.bookings.get(p.bookingId);
    const c = L.customers.get(b?.customerId || p.customerId);
    if (b) return `<a href="#/booking/${b.id}">حجز ${b.no} · ${esc(b.dressCode)}</a>${c ? ` · <a href="#/customer/${c.id}">${esc(c.name)}</a>` : ''}`;
    if (p.dressId) return `<a href="#/dress/${esc(p.dressId)}">${esc(p.dressCode)}</a>${p.note ? ` · ${esc(p.note)}` : ''}`;
    return esc([p.category, p.note].filter(Boolean).join(' · ') || '');
  };

  // من غير "تشوف الفلوس": الموظفة تسجّل مصروف أو سحب أو تعدّ الدرج بس، وتشوف حركاتها هي النهارده.
  // العدّ بيبقى "أعمى": متعرفش المفروض يبقى كام، فميبقاش سهل تغطّي على فرق.
  const full = can('money.view');
  function paintMine() {
    $('#per', el).innerHTML = '';
    const mine = L.pays.filter((p) => p.manual && p.byId === me?.id && new Date(p.createdAt || p.at).toDateString() === new Date().toDateString()).sort((a, b) => (b.createdAt || b.at) - (a.createdAt || a.at));
    const myCounts = counts.filter((c) => c.byId === me?.id && new Date(c.at).toDateString() === new Date().toDateString());
    $('#body', el).innerHTML = `
    <section class="card st">
      <h2 class="sec">${icon('clock')}اللي سجلتيه النهارده <small>${mine.length + myCounts.length}</small></h2>
      ${mine.length || myCounts.length ? `<div class="ledger">${mine.map((p) => { const k = KIND[p.kind];
        return `<div class="lrow st lrow--${k.group}"><span class="lrow__ic">${icon(k.group === 'exp' ? 'download' : 'cash')}</span>
          <div class="lrow__b"><b>${esc(k.label)}${p.category ? ` · ${esc(p.category)}` : ''}</b><small>${esc([p.dressCode, p.note].filter(Boolean).join(' · '))}</small></div>
          <div class="lrow__e"><b class="${k.cash < 0 ? 'neg' : 'pos'}">${k.cash < 0 ? '−' : '+'}${m(p.amount)}</b><small>${iso(new Date(p.at)) === today() ? '' : `ليوم ${new Date(p.at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })} · `}${new Date(p.createdAt || p.at).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })} · ${esc(p.method || '')}</small></div>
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
    const lateInst = s.feat.plan ? R.due.reduce((x, { b, amount }) => { const n = nextInst(b, amount, today()); return x + (n?.late ? n.amount : 0); }, 0) : 0;
    const lastCash = counts.find((x) => x.method === s.methods[0]);
    const rows = T.list.filter((p) => !state.g || KIND[p.kind]?.group === state.g);
    const dayName = (t) => new Date(t).toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
    const nets = new Map();
    for (const p of rows) { const d = iso(new Date(p.at)); nets.set(d, (nets.get(d) || 0) + (KIND[p.kind]?.cash || 0) * p.amount); }
    const dayNet = (d) => { const n = nets.get(d); return n ? `${n < 0 ? '−' : '+'}${m(Math.abs(n))}` : ''; };
    const groups = [['', 'الكل'], ['in', 'دخل'], ['ins', 'تأمينات'], ['exp', 'مصاريف'], ['box', 'سحب وإيداع']];
    const brk = [['rent', 'إيجار'], ['sale', 'بيع'], ['damage', 'تعويض تلف'], ['deduct', 'خصم من التأمين'], ['refund', 'مرتجعات (−)']].filter(([k]) => T.by[k]);
    const expBy = {};
    T.list.filter((p) => p.kind === 'expense').forEach((p) => { expBy[p.category || 'حاجات تانية'] = (expBy[p.category || 'حاجات تانية'] || 0) + p.amount; });

    $('#per', el).innerHTML = P.map((x) => `<button type="button" class="chip${x.id === state.p ? ' is-on' : ''}" data-p="${x.id}">${x.label}</button>`).join('');
    $('#body', el).innerHTML = `
    <section class="eq st" aria-label="حساب الفترة">
      <div><span>الدخل</span><b data-n="${T.rev}">0</b><small>إيجار وبيع وتعويضات</small></div><i aria-hidden="true">−</i>
      <div><span>المصاريف</span><b data-n="${T.exp}">0</b><small>${Object.keys(expBy).length ? 'أكترها ' + esc(Object.entries(expBy).sort((a, b) => b[1] - a[1])[0][0]) : 'مفيش مصاريف'}</small></div><i aria-hidden="true">=</i>
      <div class="eq__net${T.net < 0 ? ' is-neg' : ''}"><span>الصافي ${per.label}</span><b data-n="${T.net}">0</b>${T.rev ? `<em class="eq__bar"><u style="width:${Math.max(0, Math.min(100, T.net / T.rev * 100))}%"></u></em>` : '<small>التأمينات مش محسوبة هنا</small>'}</div>
    </section>
    ${tabBar([['sum', 'الملخص', 'cash'], ['moves', 'الحركات', 'clock', T.list.length], ...((tops && tops.some((x) => x.rentals)) || can('dress.cost') ? [['dress', 'كسب الفساتين', 'dress']] : [])])}

    <div class="mgrid" data-pane="sum">
      <section class="card st">
        <h2 class="sec">${icon('cash')}الفلوس فين دلوقتي <small>من أول ما بدأنا</small></h2>
        <div class="wallets">${Object.entries(B.by).map(([k, v], i) => `<div class="wallet${i ? '' : ' wallet--cash'}"><span>${esc(k)}</span><b class="${v < 0 ? 'neg' : ''}">${m(v)}</b>${i ? '' : `<small>${lastCash ? `آخر عدّ ${new Date(lastCash.at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })}${lastCash.diff ? ` · كان ${lastCash.diff < 0 ? 'ناقص' : 'زيادة'} ${m(Math.abs(lastCash.diff))}` : ' · مظبوط ✓'}` : 'لسه متعدّش'}</small>`}</div>`).join('')}</div>
        <div class="held-row">${icon('target')}<span><b>منهم تأمينات ${m(B.ins)}</b><small>أمانة بترجع للعملاء، مش دخل</small></span></div>
        <p class="hint" style="margin:12px 0 0">لو صرفتي حاجة من الدرج سجّليها مصروف، ولو خدتي فلوس للبنك أو للبيت سجّليها سحب.</p>
      </section>

      <section class="card st">
        <h2 class="sec">${icon('calendar')}فلوس جاية</h2>
        <div class="wallets">
          <div class="wallet"><span>باقي على الحجوزات</span><b>${m(R.dueTotal)}</b><small>${R.due.length} حجز</small></div>
          ${lateInst ? `<div class="wallet"><span>أقساط فات ميعادها</span><b class="neg">${m(lateInst)}</b><small>من الباقي اللي فوق</small></div>` : ''}
          <div class="wallet"><span>تعويضات على العملاء</span><b class="${R.debtTotal ? 'neg' : ''}">${m(R.debtTotal)}</b><small>${R.debts.length ? `<a href="#/customers?s=owe">${R.debts.length} عميلة</a>` : 'مفيش'}</small></div>
        </div>
        ${R.due.length ? `<div class="plist" style="margin-top:12px">${R.due.slice(0, 6).map(({ b, amount }) => `<div class="prow"><span class="prow__k"><a href="#/booking/${b.id}">حجز ${b.no} · ${esc(b.dressCode)}</a></span><span class="hint">${esc(L.customers.get(b.customerId)?.name || '')} · استلام ${rel(b.pickup)}</span><b class="pos">${m(amount)}</b></div>`).join('')}</div>` : ''}
      </section>

      <section class="card st">
        <h2 class="sec">${icon('star')}الدخل جه منين <small>${per.label}</small></h2>
        ${brk.length ? `<div class="brk">${brk.map(([k, l]) => `<div class="brk__r"><span>${l}</span><b class="${k === 'refund' ? 'neg' : ''}">${k === 'refund' ? '−' : ''}${m(T.by[k])}</b></div>`).join('')}<div class="brk__r brk__t"><span>الدخل</span><b>${m(T.rev)}</b></div></div>` : '<p class="hint">مفيش دخل في الفترة دي.</p>'}
        ${Object.keys(expBy).length ? `<h3 class="sec" style="font-size:15px;margin-top:16px">المصاريف</h3><div class="brk">${Object.entries(expBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="brk__r"><span>${esc(k)}</span><b class="neg">${m(v)}</b></div>`).join('')}</div>` : ''}
      </section>
    </div>
    <div class="mgrid" data-pane="dress">
      ${tops && tops.some((x) => x.rentals) ? (() => {
        const showCost = can('dress.cost');
        const key = { income: (x) => x.income, net: (x) => x.income - x.spent - (Number(x.d.cost) || 0), rentals: (x) => x.rentals, idle: (x) => -(x.last ? Date.parse(x.last) : 0) }[topSort] || ((x) => x.income);
        const list = [...tops].sort((a, b) => key(b) - key(a)).slice(0, 8);
        const max = Math.max(1, ...tops.map((x) => x.income));
        return `<section class="card st tops">
        <h2 class="sec">${icon('chart')}الفساتين وكسبها <small>من أول ما اتسجلت</small></h2>
        <div class="chips tops__s">${[['income', 'الأكتر دخل'], ...(showCost ? [['net', 'الأكتر ربح']] : []), ['rentals', 'الأكتر إيجار'], ['idle', 'الواقفة']].map(([k, l]) => `<button class="chip${k === topSort ? ' is-on' : ''}" data-top="${k}">${l}</button>`).join('')}</div>
        <div class="tops__l">${list.map((x) => { const cost = Number(x.d.cost) || 0, net = x.income - x.spent - cost; return `<a class="tops__r" href="#/dress/${x.d.id}">
          <span class="code">${esc(x.d.code)}</span>
          <span class="tops__b"><i style="width:${(x.income / max) * 100}%"></i></span>
          <b>${m(x.income)}</b>
          <small>${x.rentals ? `${x.rentals} مرة` : 'لسه ماتأجرش'}${showCost && cost ? ` · ${net >= 0 ? `<span class="pos">ربح ${m(net)}</span>` : `<span class="held">فاضل يجيب تمنه ${m(-net)}</span>`}` : ''}${topSort === 'idle' ? ` · ${x.last ? `آخر مرة ${rel(x.last)}` : ''}` : ''}</small></a>`; }).join('')}</div>
      </section>`; })() : ''}

      ${can('dress.cost') ? `<section class="card st card--admin">
        <h2 class="sec">${icon('eyeOff')}قيمة المخزن <small>للأدمن</small></h2>
        <div class="wallets">
          <div class="wallet"><span>تمن شرا الفساتين</span><b>${m(stock.cost)}</b><small>${stock.count} فستان${stock.missing ? ` · ${stock.missing} من غير تمن شرا` : ''}</small></div>
          <div class="wallet"><span>أسعار البيع المعروضة</span><b>${m(stock.sale)}</b><small>الفساتين اللي للبيع بس</small></div>
        </div>
        <p class="hint" style="margin:12px 0 0">${enabled() ? 'الكارت ده بيظهر لصاحبة المحل واللي معاها صلاحية تمن الشرا بس.' : 'لما تفعّلي الرقم السري والصلاحيات، الكارت ده هيبان ليكي إنتي بس.'}</p>
      </section>` : ''}
    </div>

    <section class="card st" data-pane="moves">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <h2 class="sec" style="margin:0">${icon('clock')}الحركات <small>${per.label} · ${rows.length}</small></h2>
        <div class="seg seg--scroll" id="grp">${groups.map(([g, l]) => `<button data-g="${g}" class="${g === state.g ? 'is-on' : ''}">${l}</button>`).join('')}</div>
      </div>
      ${rows.length ? `<div class="ledger">${rows.slice(0, state.n).map((p, i) => { const k = KIND[p.kind] || { cash: 0, label: p.kind }; const sign = k.cash > 0 ? '+' : k.cash < 0 ? '−' : '';
        const dk = iso(new Date(p.at)), head = i && iso(new Date(rows[i - 1].at)) === dk ? '' : `<h3 class="lday">${dk === today() ? 'النهارده' : dayName(p.at)}<span>${dayNet(dk)}</span></h3>`;
        return `${head}<div class="lrow st lrow--${k.group}">
          <span class="lrow__ic">${icon(k.group === 'exp' ? 'download' : k.group === 'box' ? 'cash' : k.group === 'ins' ? 'target' : 'cash')}</span>
          <div class="lrow__b"><b>${esc(k.label)}${p.kind === 'expense' && p.category ? ` · ${esc(p.category)}` : ''}</b><small>${who(p)}</small></div>
          <div class="lrow__e"><b class="${k.cash < 0 ? 'neg' : k.group === 'ins' ? 'held' : k.cash > 0 ? 'pos' : ''}">${sign}${m(p.amount)}</b><small>${new Date(p.at).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit' })} · ${esc(p.method || '')}${enabled() && p.by ? ` · ${esc(p.by)}` : ''}</small></div>
          ${p.manual && (isOwner() || p.byId === me?.id) ? `<button class="btn btn--ghost btn--sm btn--icon" data-del="${p.id}" aria-label="امسحي">${icon('trash')}</button>` : ''}
        </div>`; }).join('')}</div>${rows.length > state.n ? `<button type="button" class="btn btn--ghost" id="more-l" style="width:100%;margin-top:12px">وريني أكتر (${rows.length - state.n} لسه)</button>` : ''}` : `<div class="empty">${icon('cash')}<p>مفيش حركات في ${per.label}.</p></div>`}
    </section>`;
    stagger(el);
    tabs(el, 'money', state.t, (k) => { state.t = k; history.replaceState(null, '', `#/money?p=${state.p}&t=${k}`); });
    $$('.eq [data-n]', el).forEach((b) => countUp(b, +b.dataset.n, { fmt: (n) => m(n) }));
  }

  await load(); paint();

  el.addEventListener('click', async (e) => {
    const p = e.target.closest('[data-p]');
    if (p) { state.p = p.dataset.p; state.n = 60; history.replaceState(null, '', `#/money?p=${state.p}&t=${state.t}`); still(paint); return; }
    const tp = e.target.closest('[data-top]');
    if (tp) { topSort = tp.dataset.top; still(paint); return; }
    if (e.target.closest('#more-l')) { state.n += 100; still(paint); return; }
    const g = e.target.closest('#grp [data-g]');
    if (g) { state.g = g.dataset.g; state.n = 60; still(paint); return; }
    const d = e.target.closest('[data-del]');
    if (d) {
      const pay = L.pays.find((x) => x.id === d.dataset.del);
      if (await confirmBox(`تمسحي ${KIND[pay.kind].label} ${m(pay.amount)}؟`, 'الحركة هتتشال من الحسابات، والمسح بيتسجل.', { ok: 'امسحي' })) {
        try { await deleteManual(pay); toast('اتمسحت'); } catch (err) { toast(err.message, 'bad'); }
      }
    }
  });

  // ---------- مصروف / سحب / إيداع ----------
  const allD = (await db.all('dresses')).sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
  const entry = (kind, code = '') => modal(`
    <h3 class="modal__t">${kind === 'expense' ? 'مصروف جديد' : 'سحب أو إيداع'}</h3>
    <div class="stack" style="gap:12px">
      ${kind === 'expense' ? `<div class="chips" id="cats">${EXPENSE_CATS.map((c, i) => `<button type="button" class="chip${i ? '' : ' is-on'}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
      : `<div class="seg" id="dir"><button type="button" data-k="withdraw" class="is-on">${icon('upload')}سحب من الفلوس</button><button type="button" data-k="deposit">${icon('download')}إيداع</button></div>
         <p class="hint" style="margin:0" id="dir-h">فلوس خرجت من الدرج للبنك أو للبيت. مش مصروف، ومش بتقلل الصافي.</p>`}
      <div class="fgrid">
        <div class="f"><label for="ma">المبلغ</label><div class="money"><input class="in" id="ma" inputmode="numeric" autocomplete="off"><em>${s.currency}</em></div></div>
        <div class="f"><label for="mm">من</label><select class="in" id="mm">${s.methods.map((x) => `<option>${esc(x)}</option>`).join('')}</select></div>
        <div class="f"><label for="md-b">اليوم</label>${dateIn('md', today(), { q: 'past', max: today() })}</div>
        ${kind === 'expense' && allD.length ? `<div class="f"><label for="mx">على فستان معين؟ <span class="hint">اختياري</span></label><input class="in in--ltr" id="mx" list="mx-l" autocomplete="off" placeholder="الكود" value="${esc(code)}"><datalist id="mx-l">${allD.filter((d) => d.status !== 'sold').map((d) => `<option value="${esc(d.code)}">${esc(d.name || d.type)}</option>`).join('')}</datalist></div>` : ''}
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
    let busy = false;
    $('[data-ok]', box).onclick = async () => {
      if (busy) return; busy = true;
      try {
        const x = ($('#mx', box)?.value || '').trim().toUpperCase(), dress = x ? allD.find((d) => d.code.toUpperCase() === x) : null;
        if (x && !dress) throw new Error(`مفيش فستان بكود ${x}`);
        const p = await addManual({ dress, kind: k, amount: num($('#ma', box).value), method: $('#mm', box).value, category: k === 'expense' ? cat : '', note: $('#mn', box).value.trim(), day: $('#md', box).value });
        done(p);
      } catch (err) { busy = false; $('#me', box).textContent = err.message; }
    };
  });
  const expense = async (code) => { const p = await entry('expense', code); if (p) { toast(`اتسجل مصروف ${m(p.amount)}${p.dressCode ? ` على ${p.dressCode}` : ''}`); sound('coin'); } };
  $('#exp', el)?.addEventListener('click', () => expense(''));
  // جاية من صفحة الفستان: المصروف مفتوح وكوده مكتوب
  if (q.get('exp') && can('money.expense')) { const d = await db.get('dresses', q.get('exp')); history.replaceState(null, '', '#/money'); if (d) setTimeout(() => { if (el.isConnected) expense(d.code); }, 350); }
  $('#wd', el)?.addEventListener('click', async () => { const p = await entry('withdraw'); if (p) { toast(`اتسجل ${KIND[p.kind].label} ${m(p.amount)}`); sound('coin'); } });

  // ---------- عدّ الدرج ----------
  $('#box', el)?.addEventListener('click', async () => {
    await load(); // آخر حركات، حتى لو لسه نازلة من جهاز تاني
    let B = balances(L.pays, s.methods);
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
      let busy = false;
      upd();
      box.addEventListener('input', upd); box.addEventListener('change', upd);
      $('[data-no]', box).onclick = () => done(null);
      $('[data-ok]', box).onclick = async () => {
        if (upd().counted == null) { $('#cc', box).focus(); return; } if (busy) return; busy = true;
        // العدّ بياخد وقت: لو دفعة اتسجلت في النص، المفروض يتحسب من جديد
        await load(); B = balances(L.pays, s.methods); const v = upd();
        try { done(await saveCount({ ...v, note: $('#cn', box).value.trim() })); } catch (err) { busy = false; toast(err.message, 'bad'); } };
    });
    if (r) { counts = await drawerCounts(); still(paint); toast(!full ? 'اتسجل العدّ' : r.diff ? `اتسجل العدّ: ${r.diff < 0 ? 'ناقص' : 'زيادة'} ${m(Math.abs(r.diff))}` : 'الدرج مظبوط ✓', r.diff && full ? 'info' : 'ok', 3500); }
  });

  let t;
  return onChange((name) => { if (['payments', 'bookings', 'dresses', 'customers'].includes(name)) { clearTimeout(t); t = setTimeout(async () => { await load(); still(paint); }, 250); } });
}
