// قايمة الانتظار: الكروت، نافذة التسجيل، وتنبيه "الفستان فضي وفي حد مستنيه"
import { esc, icon, $, modal, toast, confirmBox } from './ui.js';
import { dateIn, markDates } from './datefield.js';
import { db } from './db.js';
import { settings } from './store.js';
import { fillRequest, searchCustomers } from './bookings.js';
import { sendWA } from './wa.js';
import { can } from './auth.js';
import { addWait, setWait, openWaits, isFree } from './waits.js';
import { today, fmt, rel, validDate } from './dates.js';

const local = (p) => (String(p || '').startsWith('20') ? '0' + p.slice(2) : p || '');
export function waitCard({ w, free, pos }, { img = '', gone = false } = {}) {
  return `<section class="card st rq wt${free ? ' is-free' : ''}">${img ? `<span class="rq__i">${img}</span>` : ''}<div class="rq__b"><div class="rq__h"><b>${esc(w.name)}</b><small>${w.st === 'told' ? 'اتبلّغت' : pos > 1 ? `رقم ${pos} في الدور` : 'أول واحدة'}</small></div>
    <p><b class="code">${esc(w.code)}</b> ليوم ${fmt(w.event)} <span class="rel">${rel(w.event)}</span></p>
    <p dir="ltr" class="rq__p">${esc(local(w.phone))}</p>${w.note ? `<p class="rq__n">"${esc(w.note)}"</p>` : ''}
    <p class="hint${gone ? ' bad' : ''}"${free ? ' style="color:var(--ok)"' : ''}>${gone ? 'الفستان مبقاش موجود' : free ? `الفستان فاضي في الأيام دي${pos > 1 ? '، بس في حد قبلها في الدور' : ''}` : 'لسه محجوز'}</p>
    <div class="wa-acts">${free && can('booking.create') ? `<a class="btn btn--gold btn--sm" href="#/booking/new?wait=${w.id}">${icon('calendar')}احجزيه</a>` : ''}${free ? `<button class="btn btn--wa btn--sm" data-wtell="${w.id}">${icon('wa')}قوليلها إنه فضي</button>` : ''}<button class="btn btn--ghost btn--sm" data-wdel="${w.id}">شيليها</button></div></div></section>`;
}
// أي شاشة فيها كروت انتظار. بترجع true لو الدوسة تخصها
export async function waitClick(e) {
  const a = e.target.closest('[data-wtell]'), x = e.target.closest('[data-wdel]'); if (!a && !x) return false;
  const w = await db.get('waits', (a || x).dataset[a ? 'wtell' : 'wdel']); if (!w) return true;
  if (a) { if (await sendWA(w.phone, await fillRequest('free', w), w.name)) await setWait(w.id, 'told'); return true; }
  if (await confirmBox(`تشيلي ${esc(w.name)} من الانتظار؟`, `فستان ${esc(w.code)} يوم ${fmt(w.event)}.`, { ok: 'شيليها' })) { await setWait(w.id, 'off'); toast('اتشالت'); }
  return true;
}

export async function waitModal(dress, { event = '', name = '', phone = '', why = '' } = {}) {
  const s = await settings(), bs = await db.all('bookings');
  const r = await modal(`<h3 class="modal__t">${icon('clock')} قايمة الانتظار <span class="code">${esc(dress.code)}</span></h3>
    <p class="modal__p">${why ? `${esc(why)}. ` : ''}سجّلي العميلة، ولو الفستان فضي البرنامج هيقولك.</p>
    <div class="fgrid">
      <div class="f f--full"><label for="wt-e-b">يوم المناسبة</label>${dateIn('wt-e', event, { q: 'event', min: today() })}</div>
      <div class="f"><label for="wt-p">رقم الموبايل</label><input class="in in--ltr" type="tel" id="wt-p" inputmode="tel" autocomplete="off" placeholder="01xxxxxxxxx" value="${esc(phone)}"></div>
      <div class="f"><label for="wt-n">الاسم</label><input class="in" id="wt-n" autocomplete="off" maxlength="80" value="${esc(name)}"></div>
      <div class="f f--full"><label for="wt-o">ملاحظة <span class="hint">اختياري</span></label><input class="in" id="wt-o" maxlength="200" placeholder="مثلاً: ممكن تاخد مقاس أكبر"></div>
    </div>
    <div class="sugg" id="wt-s"></div>
    <div class="range-msg" id="wt-m" style="margin-top:12px" hidden></div>
    <div class="modal__acts" style="margin-top:14px"><button class="btn btn--gold" data-ok>${icon('check')}سجّليها</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    markDates('wt-e', () => (bs.some((b) => b.dressId === dress.id) ? { text: `${dress.code} محجوز في الأيام دي`, on: (d) => d >= today() && !isFree({ dressId: dress.id, event: d }, bs, s) } : null));
    const msg = (t, ok) => { const m = $('#wt-m', box); m.hidden = !t; m.className = 'range-msg ' + (ok ? 'is-ok' : 'is-bad'); m.innerHTML = `${icon(ok ? 'check' : 'alert')}<span>${esc(t)}</span>`; };
    const chk = () => { const e = $('#wt-e', box).value; if (validDate(e) && e >= today() && isFree({ dressId: dress.id, event: e }, bs, s)) msg('الفستان فاضي في اليوم ده، تقدري تحجزيه على طول', true); else msg(''); };
    $('#wt-e', box).addEventListener('change', chk); chk();
    // عميلة قديمة: بتظهر من أول حرف في الاسم أو أول أرقام
    let hits = [];
    const sug = async (e) => { const v = e.target.value; hits = await searchCustomers(v); if (e.target.value !== v) return; $('#wt-s', box).innerHTML = hits.map((c, i) => `<button type="button" class="sugg__i" data-c="${i}">${icon('users')}<span><b>${esc(c.name)}</b><small class="in--ltr">${esc(local(c.phone))}</small></span></button>`).join(''); };
    $('#wt-p', box).addEventListener('input', sug); $('#wt-n', box).addEventListener('input', sug);
    $('#wt-s', box).addEventListener('click', (e) => { const c = hits[e.target.closest('[data-c]')?.dataset.c]; if (!c) return; $('#wt-n', box).value = c.name || ''; $('#wt-p', box).value = local(c.phone); $('#wt-s', box).innerHTML = ''; });
    $('[data-ok]', box).onclick = async (e) => {
      const btn = e.currentTarget; if (btn.disabled) return; btn.disabled = true;
      try { done(await addWait({ dress, event: $('#wt-e', box).value, name: $('#wt-n', box).value, phone: $('#wt-p', box).value, note: $('#wt-o', box).value })); } catch (x) { msg(x.message); btn.disabled = false; }
    };
    $('[data-no]', box).onclick = () => done(null);
  });
  if (r) toast(`${r.name} في الانتظار على ${r.code}`);
  return r;
}

// بعد إلغاء حجز أو تغيير ميعاده: مين كانت مستنية الفستان ده وبقى فاضي لها
export async function freedFor(dressId) { return (await settings()).feat.wait ? (await openWaits()).filter((x) => x.free && x.w.dressId === dressId && x.w.st === 'wait') : []; }
export async function freedModal(dressId, code) {
  const l = await freedFor(dressId); if (!l.length) return;
  await new Promise((r) => { setTimeout(r, 260); });
  const pick = await modal(`<h3 class="modal__t">${icon('bell')} في حد مستني ${esc(code)}</h3><p class="modal__p">${l.length === 1 ? 'الفستان فضي في اليوم اللي هي عايزاه.' : `${l.length} عميلات، بالدور.`}</p>
    <div class="tks">${l.slice(0, 6).map(({ w }) => `<div class="tk"><span class="tk__ic">${icon('user')}</span><div class="tk__b"><b>${esc(w.name)}</b><small>${fmt(w.event)} · <span dir="ltr">${esc(local(w.phone))}</span></small></div><button class="btn btn--wa btn--sm" data-p="${w.id}">${icon('wa')}قوليلها</button></div>`).join('')}</div>
    <div class="modal__acts" style="margin-top:14px"><button class="btn btn--dark" data-all>افتحي الانتظار</button><button class="btn btn--ghost" data-no>بعدين</button></div>`,
  (box, done) => { box.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => done(b.dataset.p); }); $('[data-all]', box).onclick = () => done('all'); $('[data-no]', box).onclick = () => done(null); });
  if (pick === 'all') location.hash = '#/bookings?v=wait';
  else if (pick) { await new Promise((r) => { setTimeout(r, 260); }); const w = await db.get('waits', pick); if (await sendWA(w.phone, await fillRequest('free', w), w.name)) await setWait(w.id, 'told'); }
}
