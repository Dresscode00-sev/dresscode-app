// شاشة الرسايل: إيه اللي هيتبعت، وإيه اللي اتبعت أو ماوصلش، وزرار يوقّف أو يعيد أي رسالة.
import { esc, icon, $, stagger, still, tabBar, tabs, askedTab, toast } from '../ui.js';
import { db, onChange } from '../db.js';
import { upcoming, autoClick, MST, kindLabel, unskipMsg, isSender } from '../auto.js';
import { settings } from '../store.js';
import { openWA, loadCtx } from '../bookui.js';
import { can } from '../auth.js';
import { hr } from '../control.js';
import { rel } from '../dates.js';

export const title = 'الرسايل';
export async function render(el) {
  let tab = askedTab() || 'next', s;
  async function paint() {
    s = await settings();
    const next = await upcoming(7), all = (await db.all('msgs')).filter((m) => MST[m.st]).sort((a, b) => b.at - a.at);
    const bs = new Map((await db.all('bookings')).map((b) => [b.id, b]));
    const bad = all.filter((m) => m.st === 'failed' && Date.now() - m.at < 14 * 864e5), done = all.filter((m) => ['sent', 'manual', 'skipped'].includes(m.st)).slice(0, 80);
    const link = (b) => (b ? `<a href="#/booking/${b.id}">حجز #${b.no}</a>` : 'طلب من الموقع');
    const when = (m) => new Date(m.at).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    const empty = (t) => `<p class="hint" style="margin:0">${t}</p>`;
    el.innerHTML = `<div class="head"><div><h1>الرسايل</h1><p>${s.auto.on ? `شغالة ${isSender(s.auto) ? 'من الكمبيوتر ده' : 'من كمبيوتر المحل'} · من ${hr(s.auto.from)} لـ ${hr(s.auto.to)}` : 'الإرسال لوحده مقفول'}</p></div>${can('settings') ? `<div class="head__acts"><a class="btn btn--ghost" href="#/settings?t=ctl">${icon('sliders')}التحكم</a></div>` : ''}</div>
    ${tabBar([['next', 'الجاية', 'clock', next.length], ['bad', 'ماوصلتش', 'alert', bad.length], ['done', 'اللي فات', 'check', 0]])}
    <section class="card st" data-pane="next"><div class="tks">${next.length ? next.map(({ o, b, c, m, day }) => `<div class="tk tk--msg"><span class="tk__ic">${icon('wa')}</span><div class="tk__b"><b>${kindLabel(o.key)} · ${esc(c.name)}</b><small>${link(b)}<i>·</i>${esc(b.dressCode)}</small></div><span class="tk__w">${m?.st === 'skipped' ? 'موقوفة' : o.key === 'confirm' ? 'دلوقتي' : rel(day)}</span>${m?.st === 'skipped' ? `<button class="btn btn--ghost btn--sm" data-munskip="${esc(o.id)}">رجّعيها</button>` : `<button class="btn btn--ghost btn--sm" data-mskip="${esc(o.id)}" data-mk="${o.key}" data-mb="${b.id}" data-mn="${esc(c.name)}">وقّفيها</button>`}</div>`).join('') : empty(s.auto.on ? 'مفيش رسايل في الأسبوع الجاي.' : 'شغّلي الإرسال من الإعدادات ← التحكم.')}</div></section>
    <section class="card st" data-pane="bad"><div class="tks">${bad.length ? bad.map((m) => `<div class="tk tk--late"><span class="tk__ic">${icon('alert')}</span><div class="tk__b"><b>${kindLabel(m.key)} · ${esc(m.name)}</b><small>${link(bs.get(m.b))}<i>·</i>${esc(m.err || '')}</small></div><span class="tk__acts"><button class="btn btn--ghost btn--sm" data-again="${esc(m.id)}">جربي تاني</button>${bs.get(m.b) && m.key !== 'fitting' ? `<button class="btn btn--wa btn--sm" data-man="${esc(m.id)}">${icon('wa')}بإيدك</button>` : ''}</span></div>`).join('') : empty('كله وصل.')}</div></section>
    <section class="card st" data-pane="done"><div class="tks">${done.length ? done.map((m) => `<div class="tk"><span class="tk__ic">${icon('wa')}</span><div class="tk__b"><b>${kindLabel(m.key)} · ${esc(m.name)}</b><small>${link(bs.get(m.b))}<i>·</i>${when(m)}</small></div><span class="pill t-${MST[m.st][1]}">${MST[m.st][0]}</span></div>`).join('') : empty('لسه مفيش رسايل.')}</div></section>`;
    tabs(el, 'msgs', tab, (k) => { tab = k; }); stagger(el);
  }
  const calm = async () => { await paint(); el.querySelectorAll('.st').forEach((n) => n.classList.remove('st')); };
  await paint();
  el.addEventListener('click', async (e) => {
    if (await autoClick(e)) return;
    const a = e.target.closest('[data-again]'); if (a) { await unskipMsg(a.dataset.again); toast('هتتبعت تاني لو ميعادها لسه ماعداش', 'info'); return; }
    const m = e.target.closest('[data-man]'); if (m) { const r = await db.get('msgs', m.dataset.man); await openWA(r.key, r.b, await loadCtx()); }
  });
  let tm;
  const off = onChange((n) => { if (['msgs', 'bookings', 'tasks', 'meta'].includes(n)) { clearTimeout(tm); tm = setTimeout(() => el.isConnected && still(calm), 300); } });
  return () => { clearTimeout(tm); off(); };
}
