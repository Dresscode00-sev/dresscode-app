// شاشة البروفات والتعديلات: كل المفتوح مترتب باليوم، والمتأخر فوق.
import { esc, icon, $, $$, stagger, still } from '../ui.js';
import { db, onChange } from '../db.js';
import { openTasks, dayGroup, sortTasks } from '../tasks.js';
import { taskHTML, taskClick } from '../taskui.js';
import { user, enabled, seesPeople } from '../auth.js';

export const title = 'البروفات والتعديلات';
const GROUPS = [['late', 'متأخر'], ['today', 'النهارده'], ['tomorrow', 'بكرة'], ['week', 'الأسبوع ده'], ['later', 'بعد كده'], ['none', 'من غير ميعاد']];

export async function render(el) {
  let kind = '', mine = false, rows = [], cs = new Map(), done = [];
  async function load() {
    rows = await openTasks();
    cs = new Map(seesPeople() ? (await db.all('customers')).map((c) => [c.id, c]) : []);
    const bs = new Map((await db.all('bookings')).map((b) => [b.id, b]));
    done = sortTasks((await db.all('tasks')).filter((t) => t.done && Date.now() - t.done < 7 * 864e5)).sort((a, b) => b.done - a.done).slice(0, 15).map((t) => ({ t, b: bs.get(t.bookingId) || null }));
  }
  const me = () => user()?.id;
  el.innerHTML = `<div class="head"><div><h1>البروفات والتعديلات</h1><p id="tk-n">&nbsp;</p></div></div>
    <div class="tools"><div class="chips" id="tk-f"></div></div><div id="tk-l"></div>`;
  const row = ({ t, b }) => taskHTML(t, { b, c: cs.get(b?.customerId || t.customerId), book: true });
  function paint() {
    const n = (k) => rows.filter((r) => !k || r.t.kind === k).length, mineN = rows.filter((r) => r.t.who && r.t.who === me()).length;
    $('#tk-n', el).textContent = rows.length ? `${n('fit')} بروفة · ${n('alt')} تعديل لسه مفتوحين` : 'كله خلصان';
    $('#tk-f', el).innerHTML = [['', 'الكل', n('')], ['fit', 'بروفات', n('fit')], ['alt', 'تعديلات', n('alt')]].map(([k, l, c]) => `<button type="button" class="chip${kind === k ? ' is-on' : ''}" data-k="${k}">${l} <b>${c}</b></button>`).join('') + (enabled() && mineN ? `<button type="button" class="chip${mine ? ' is-on' : ''}" data-mine>${icon('user')}عليّا أنا <b>${mineN}</b></button>` : '');
    const l = rows.filter((r) => (!kind || r.t.kind === kind) && (!mine || r.t.who === me()));
    $('#tk-l', el).innerHTML = (l.length ? GROUPS.map(([g, h]) => [h, l.filter((r) => dayGroup(r.t.date) === g), g]).filter((x) => x[1].length)
      .map(([h, x, g]) => `<section class="card st tkg tkg--${g}"><h2 class="sec">${h} <small>${x.length}</small></h2><div class="tks">${x.map(row).join('')}</div></section>`).join('')
      : `<div class="empty st">${icon('scissors')}<p>${rows.length ? 'مفيش حاجة هنا.' : 'مفيش بروفات ولا تعديلات مفتوحة. بتتضاف من صفحة الحجز.'}</p>${rows.length ? '' : `<a class="btn btn--dark" href="#/bookings">${icon('calendar')}افتحي الحجوزات</a>`}</div>`)
      + (done.length ? `<details class="card st fold"><summary class="sec">خلصت الأسبوع ده <small>${done.length}</small></summary><div class="tks">${done.map(row).join('')}</div></details>` : '');
    stagger(el);
  }
  await load(); paint();
  el.addEventListener('click', async (e) => {
    const k = e.target.closest('[data-k]'); if (k) { kind = k.dataset.k; still(paint); return; }
    if (e.target.closest('[data-mine]')) { mine = !mine; still(paint); return; }
    await taskClick(e);
  });
  let tm;
  const off = onChange((s) => { if (['tasks', 'bookings'].includes(s)) { clearTimeout(tm); tm = setTimeout(async () => { await load(); if (el.isConnected) still(paint); }, 120); } });
  return () => { clearTimeout(tm); off(); };
}
