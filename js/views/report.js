// تقرير الفساتين الشهري: كل فستان كسب كام مقابل تمنه، ومين واقف وتعملي فيه إيه.
import { esc, icon, $, stagger, still, toast } from '../ui.js';
import { db, onChange } from '../db.js';
import { settings, saveSettings, money } from '../store.js';
import { can } from '../auth.js';
import { today, monthName, rel } from '../dates.js';
import { dressReport, byType, monthRange, shiftMonth } from '../report.js';
import { loadCtx, dressThumb } from '../bookui.js';
import { printSheet } from '../receipt.js';

export const title = 'تقرير الفساتين';
const SORT = { period: ['دخل الشهر', (r) => r.period], total: ['الدخل كله', (r) => r.total], back: ['جاب كام من تمنه', (r) => r.back ?? -1], times: ['الأكتر إيجار', (r) => r.times], idle: ['الواقفة', (r) => r.idle] };
const TIPS = { sell: 'للبيع', down: 'سعره ينزل', photo: 'يتصور تاني', up: 'مطلوب', fix: 'تالف' };
const times = (n) => (n === 1 ? 'مرة' : n === 2 ? 'مرتين' : n > 2 && n <= 10 ? `${n} مرات` : `${n} مرة`);

export async function render(el) {
  const s = await settings(), now = today().slice(0, 7), cost = can('dress.cost');
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const st = { m: /^\d{4}-\d{2}$/.test(q.get('m') || '') && q.get('m') <= now ? q.get('m') : now, sort: 'period', tip: '', all: false };
  const $m = (n) => `${n < 0 ? '−' : ''}${money(Math.abs(Math.round(n)), s.currency)}`;
  const name = (ym) => monthName(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1);
  let D, ctx;
  const load = async () => { const [dresses, bookings, payments, waits] = await Promise.all(['dresses', 'bookings', 'payments', 'waits'].map((x) => db.all(x))); D = { dresses: cost ? dresses : dresses.map((d) => ({ ...d, cost: null })), bookings, payments, waits }; ctx = await loadCtx(); };
  const calc = (ym) => { const [from, to] = monthRange(ym); return dressReport({ ...D, from, to, today: today(), idle: s.idleDays }); };

  function paint() {
    const R = calc(st.m), prev = calc(shiftMonth(st.m, -1)), live = R.rows.filter((r) => r.d.status !== 'sold');
    const worked = live.filter((r) => r.periodTimes).length, best = [...R.rows].sort((a, b) => b.period - a.period)[0], diff = R.period - prev.period;
    const tips = live.filter((r) => r.tip), kinds = Object.keys(TIPS).filter((k) => tips.some((r) => r.tip.k === k)); if (st.tip && !kinds.includes(st.tip)) st.tip = '';
    const shown = tips.filter((r) => !st.tip || r.tip.k === st.tip).sort((a, b) => Object.keys(TIPS).indexOf(a.tip.k) - Object.keys(TIPS).indexOf(b.tip.k) || b.idle - a.idle);
    const keys = Object.keys(SORT).filter((k) => k !== 'back' || cost), list = [...R.rows].sort((a, b) => SORT[st.sort][1](b) - SORT[st.sort][1](a) || b.total - a.total);
    const max = Math.max(1, ...R.rows.map((r) => (st.sort === 'period' ? r.period : r.total))), noCost = live.filter((r) => !r.cost).length;
    const types = byType(R.rows.filter((r) => r.d.status !== 'damaged')).filter((x) => x.times), tMax = Math.max(1, ...types.map((x) => x.each));
    el.innerHTML = `<a class="crumb" href="#/money">${icon('back')}الفلوس</a>
    <div class="head"><div><h1>تقرير الفساتين</h1><p>مين بيكسب، ومين واقف وتعملي فيه إيه.</p></div>
      <div class="head__acts"><div class="mnav"><button type="button" class="btn btn--ghost btn--icon" data-mv="-1" aria-label="الشهر اللي قبله">‹</button><b>${name(st.m)}</b><button type="button" class="btn btn--ghost btn--icon" data-mv="1" aria-label="الشهر اللي بعده"${st.m >= now ? ' disabled' : ''}>›</button></div>
      <button type="button" class="btn btn--ghost" id="rp-p">${icon('print')}اطبعي</button></div></div>
    <section class="hero st rp-h"><div class="hero__t"><small>الفساتين دخّلت في ${name(st.m)}</small><h1>${$m(R.period)}</h1>
        <p>${prev.period || R.period ? (diff ? `${diff > 0 ? 'أكتر' : 'أقل'} من ${name(shiftMonth(st.m, -1))} بـ ${$m(Math.abs(diff))}` : 'زي الشهر اللي قبله بالظبط') : 'لسه مفيش دخل.'}${best?.period > 0 ? ` · أكتر واحد كسب <a class="code" href="#/dress/${best.d.id}">${esc(best.d.code)}</a>` : ''}</p></div>
      <div class="hero__n"><span><b>${worked}</b><span>فستان خرج</span></span><span><b>${live.length - worked}</b><span>ماخرجش</span></span><span class="${tips.filter((r) => r.tip.k !== 'up').length ? 'is-bad' : ''}"><b>${tips.length}</b><span>محتاج قرار</span></span></div></section>
    ${live.length ? '' : `<div class="card empty st">${icon('dress')}<p>لسه مفيش فساتين.</p></div>`}
    ${live.length ? `<section class="card st" style="margin-bottom:16px"><div class="rp-t"><h2 class="sec">${icon('star')}محتاجة قرار <small>${tips.length}</small></h2>
        <label class="rp-i">الفستان واقف بعد <select class="in in--sm" id="rp-i"${can('settings') ? '' : ' disabled'}>${[30, 60, 90, 120, 180].map((n) => `<option value="${n}"${n === s.idleDays ? ' selected' : ''}>${n} يوم</option>`).join('')}</select></label></div>
      ${kinds.length > 1 ? `<div class="chips" style="margin-bottom:12px"><button type="button" class="chip${st.tip ? '' : ' is-on'}" data-tip="">الكل <b>${tips.length}</b></button>${kinds.map((k) => `<button type="button" class="chip${st.tip === k ? ' is-on' : ''}" data-tip="${k}">${TIPS[k]} <b>${tips.filter((r) => r.tip.k === k).length}</b></button>`).join('')}</div>` : ''}
      ${shown.length ? `<div class="rp-d">${shown.slice(0, st.all ? 999 : 9).map((r) => `<a class="rp-c" href="#/dress/${r.d.id}"><span class="rp-c__i">${dressThumb(r.d, ctx)}</span><span class="rp-c__b"><b class="code">${esc(r.d.code)}</b><b class="t-${r.tip.tone}">${r.tip.t}</b><small>${r.tip.why}</small></span></a>`).join('')}</div>${shown.length > 9 && !st.all ? `<button type="button" class="btn btn--ghost btn--sm" id="rp-a" style="margin-top:12px">وريني كلهم (${shown.length})</button>` : ''}` : '<p class="hint" style="margin:0">كله ماشي، مفيش فستان واقف.</p>'}</section>
    <section class="card st" style="margin-bottom:16px"><h2 class="sec">${icon('chart')}كل الفساتين <small>${R.rows.length}</small></h2>
      <div class="chips" style="margin-bottom:12px">${keys.map((k) => `<button type="button" class="chip${st.sort === k ? ' is-on' : ''}" data-sort="${k}">${SORT[k][0]}</button>`).join('')}</div>
      <div class="rp-l">${list.map((r) => { const v = st.sort === 'period' ? r.period : r.total, pc = r.back == null ? null : Math.round(r.back * 100), w = st.sort === 'back' ? Math.min(100, pc || 0) : (Math.max(0, v) / max) * 100;
        return `<a class="rp-r" href="#/dress/${r.d.id}"><b class="code">${esc(r.d.code)}</b><span class="rp-r__v"><i style="width:${w}%"${st.sort === 'back' && pc >= 100 ? ' class="is-ok"' : ''}></i></span><b>${st.sort === 'back' ? (pc == null ? '—' : pc + '%') : st.sort === 'times' ? times(r.times) : st.sort === 'idle' ? (r.idle ? `${r.idle} يوم` : '—') : $m(v)}</b>
          <small>${[r.d.status === 'sold' ? 'اتباع' : r.times ? `اتأجر ${times(r.times)}` : 'لسه ماتأجرش', st.sort !== 'total' && r.total ? `دخّل ${$m(r.total)}` : '', r.spent ? `مصاريفه ${$m(r.spent)}` : '', cost && r.cost ? (r.net >= 0 ? `<span class="pos">جاب تمنه وكسب ${$m(r.net)}</span>` : `<span class="held">فاضل ${$m(-r.net)} ويجيب تمنه</span>`) : '', r.next && r.next >= today() ? `محجوز ${rel(r.next)}` : ''].filter(Boolean).join(' · ')}</small></a>`; }).join('')}</div>
      ${cost && noCost ? `<p class="hint" style="margin:12px 0 0">${noCost} فستان من غير تمن شرا، فمش معروف جابوا تمنهم ولا لأ.</p>` : ''}${R.other ? `<p class="hint" style="margin:8px 0 0">${$m(R.other)} من دخل الشهر لفساتين اتمسحت.</p>` : ''}</section>
    ${types.length > 1 ? `<section class="card st"><h2 class="sec">${icon('dress')}أنهي نوع بيكسب أكتر <small>متوسط الفستان الواحد بعد مصاريفه</small></h2><div class="rp-l">${types.map((x) => `<div class="rp-r"><b>${esc(x.k)}</b><span class="rp-r__v"><i style="width:${(Math.max(0, x.each) / tMax) * 100}%"></i></span><b>${$m(x.each)}</b><small>${x.n} فستان · كل واحد اتأجر ${times(Math.round(x.perDress * 10) / 10)} في المتوسط</small></div>`).join('')}</div></section>` : ''}` : ''}`;
    stagger(el);
  }
  const print = () => {
    const R = calc(st.m), l = [...R.rows].sort((a, b) => b.period - a.period || b.total - a.total);
    return printSheet(`<div class="rc rp"><header class="rc__head"><div><h1>تقرير الفساتين</h1><p>${name(st.m)}</p></div><div class="rc__no"><span>دخل الشهر</span><b>${$m(R.period)}</b></div></header>
      <table class="rc__t"><thead><tr><th>الكود</th><th>الشهر ده</th><th>من الأول</th><th>مصاريفه</th>${cost ? '<th>تمن الشرا</th><th>الفرق</th>' : ''}<th>اتأجر</th><th>اقتراح</th></tr></thead><tbody>
      ${l.map((r) => `<tr><td dir="ltr">${esc(r.d.code)}</td><td>${$m(r.period)}</td><td>${$m(r.total)}</td><td>${r.spent ? $m(r.spent) : '—'}</td>${cost ? `<td>${r.cost ? $m(r.cost) : '—'}</td><td dir="rtl">${r.cost ? $m(r.net) : '—'}</td>` : ''}<td>${r.times}</td><td>${r.tip ? r.tip.t : ''}</td></tr>`).join('')}</tbody></table></div>`);
  };
  await load(); paint();
  el.addEventListener('click', (e) => {
    const m = e.target.closest('[data-mv]'), t = e.target.closest('[data-tip]'), o = e.target.closest('[data-sort]');
    if (m) { st.m = shiftMonth(st.m, Number(m.dataset.mv)); history.replaceState(null, '', `#/report?m=${st.m}`); still(paint); }
    if (t) { st.tip = t.dataset.tip; st.all = false; still(paint); }
    if (o) { st.sort = o.dataset.sort; still(paint); }
    if (e.target.closest('#rp-a')) { st.all = true; still(paint); }
    if (e.target.closest('#rp-p')) print().catch((x) => toast(x.message, 'bad'));
  });
  el.addEventListener('change', async (e) => { if (e.target.id !== 'rp-i') return; const c = await settings(); c.idleDays = s.idleDays = Number(e.target.value); await saveSettings(c); still(paint); });
  let tm; const off = onChange((n) => { if (['dresses', 'bookings', 'payments', 'waits'].includes(n)) { clearTimeout(tm); tm = setTimeout(async () => { await load(); if (el.isConnected) still(paint); }, 300); } });
  return () => { clearTimeout(tm); off(); };
}
