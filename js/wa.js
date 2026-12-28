// واتساب المحل: لو برنامج الكمبيوتر مربوط بالواتساب (الإعدادات ← رسايل الواتساب)، الرسالة بتتبعت من رقم المحل على طول.
// على الموبايل، أو لو مش مربوط: بتتفتح المحادثة في الواتساب والرسالة جاهزة زي الأول.
import { $, esc, icon, modal, toast } from './ui.js';
import { waLink } from './bookings.js';
import { normalizePhone } from './store.js';
import { db } from './db.js';

const sh = window.dcShell?.wa || null;
let st = { status: 'off', linked: false, me: '', qr: '', queued: 0 };
const subs = new Set();
const set = (s) => { if (s?.status) { st = s; subs.forEach((f) => f(st)); } };
export const waSupported = () => !!sh;
export const onWa = (fn) => { subs.add(fn); fn(st); return () => subs.delete(fn); };
export const waOn = () => !!sh && st.linked && ['open', 'connecting'].includes(st.status);
export const linkWa = async () => set(await sh.link());
export const unlinkWa = async () => set(await sh.unlink());
// "الغيها": الرسايل اللي بتتبعت لوحدها كمان بتتوقف، بدل ما ترجع للطابور بعد دقيقة
export const clearWa = async () => {
  const ids = (await sh.state()).ids || [];
  set(await sh.clear());
  for (const id of ids) await db.edit('msgs', id, (m) => (m?.st === 'queued' ? { ...m, st: 'skipped', at: Date.now() } : undefined));
};
// البيانات اتزامنت والطابور اتراجع: دلوقتي بس رسايل المواعيد تتبعت (نسخة الويندوز 1.4.1)
export const waReady = () => sh?.ready?.();

// ---------- الطابور بميعاد (للرسايل اللي بتتبعت لوحدها): محتاج نسخة الويندوز 1.4 ----------
export const canQueue = () => !!sh?.results;
export const queueMsg = (o) => sh.send(o);
export const dropMsgs = (ids) => sh.drop(ids);
export const waIds = async () => (await sh.state()).ids || [];
// النتايج بتفضل محفوظة في البرنامج لحد ما الصفحة تسجلها (ممكن تتبعت والصفحة لسه بتفتح)
export function onWaResult(fn) {
  let run = Promise.resolve();
  const pull = () => { run = run.then(async () => { const l = await sh.results(); for (const r of l) await fn(r); if (l.length) await sh.ack(l.map((r) => r.id)); }).catch(() => {}); };
  sh.onEvent((e) => { if (e.id) pull(); }); pull();
  return () => { pull(); return run; };
}

export function initWa() {
  if (!sh) return;
  sh.onStatus(set);
  sh.onEvent((e) => (e.id && (e.ok || e.expired)) || toast(e.ok ? `الرسالة اتبعتت لـ ${e.label || 'العميلة'}` : `${e.label ? e.label + ': ' : ''}${e.error}`, e.ok ? 'ok' : 'bad', e.ok ? 2600 : 5000));
  sh.state().then(set).catch(() => {});
}
// بترجع true لو الرسالة دخلت الطابور
export async function sendDirect(phone, text, label) {
  const r = await sh.send({ to: normalizePhone(phone), text, label });
  if (r?.error) { toast(r.error, 'bad', 4500); return false; }
  if (st.status !== 'open') toast('هتتبعت أول ما الواتساب يتصل', 'info');
  return true;
}
// رسالة لعميلة واحدة: بتتراجع الأول وبعدها تتبعت
export async function sendWA(phone, text, name = '') {
  if (!waOn()) { window.open(waLink(phone, text), '_blank', 'noopener'); return true; }
  const t = await modal(`<h3 class="modal__t">${icon('wa')} رسالة لـ ${esc(name || 'العميلة')}</h3>
    <textarea class="in wa-text wa-box" id="wa-t" rows="9">${esc(text)}</textarea>
    <div class="modal__acts" style="margin-top:14px"><button class="btn btn--wa" data-ok>${icon('wa')}ابعتي</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => { $('[data-ok]', box).onclick = () => done($('#wa-t', box).value.trim()); $('[data-no]', box).onclick = () => done(null); });
  return t ? sendDirect(phone, t, name) : false;
}

// ---------- كارت الربط في الإعدادات ----------
export const waCard = () => `<section class="card st stack" style="gap:14px;grid-column:1/-1" id="wa-card">
  <h2 class="sec" style="margin:0">${icon('wa')}ربط الواتساب</h2><div id="wa-b"></div></section>`;
export function mountWa(el) {
  const b = $('#wa-b', el); if (!b) return () => {};
  if (!sh) {
    b.innerHTML = window.dcShell ? '<p style="margin:0">الربط محتاج آخر نسخة من برنامج الكمبيوتر. اقفليه وافتحيه وهيتحدث لوحده.</p>'
      : '<p style="margin:0">الربط بيتعمل من <b>برنامج الكمبيوتر</b>: الإعدادات، وبعدها رسايل الواتساب.</p><p class="hint" style="margin:6px 0 0">من هنا زرار الواتساب بيفتح المحادثة والرسالة جاهزة.</p>';
    return () => {};
  }
  const off = onWa((s) => {
    const wait = s.queued ? `<p class="hint" style="margin:0">${s.queued} رسالة مستنية تتبعت. <button type="button" class="btn btn--ghost btn--sm" data-wa-clear>الغيها</button></p>` : '';
    b.innerHTML = s.status === 'qr' && s.qr ? `<div class="waq"><img src="${esc(s.qr)}" width="240" height="240" alt="كود الربط">
        <ol class="en-how"><li>افتحي الواتساب على موبايل المحل</li><li>من القايمة اختاري <b>الأجهزة المرتبطة</b></li><li>دوسي <b>ربط جهاز</b> وصوّري الكود</li></ol></div>`
      : s.status === 'open' ? `<div class="dl-row" data-on="1">${icon('wa')}<span><b>مربوط</b><small>الرسايل بتتبعت من <span class="ltr-ok" dir="ltr">${esc(s.me ? '+' + s.me : 'رقم المحل')}</span></small></span><i></i></div>${wait}<div><button type="button" class="btn btn--ghost btn--sm" data-wa-off>افصلي الواتساب</button></div>`
        : s.status === 'connecting' ? `<p style="margin:0"><span class="spin"></span> ${s.linked ? 'بيتصل بالواتساب…' : 'بنجهز كود الربط…'}</p>${wait}${s.linked ? '<div><button type="button" class="btn btn--ghost btn--sm" data-wa-off>افصلي الواتساب</button></div>' : ''}`
          : `<p style="margin:0">اربطي رقم المحل مرة واحدة، والرسايل تتبعت من البرنامج على طول من غير ما الواتساب يفتح.</p>
        <p class="hint" style="margin:0">الربط زي واتساب ويب، بس مش رسمي من واتساب. ماتبعتيش رسايل كتير ورا بعض لناس مش مسجلين رقمك، عشان الرقم ممكن يتوقف.</p>
        <div><button type="button" class="btn btn--wa" data-wa-on>${icon('wa')}اربطي الواتساب</button></div>`;
  });
  b.addEventListener('click', async (e) => {
    const x = e.target.closest('button'); if (!x) return;
    try {
      if ('waOn' in x.dataset) { x.disabled = true; await linkWa(); }
      if ('waOff' in x.dataset) { x.disabled = true; await unlinkWa(); toast('الواتساب اتفصل'); }
      if ('waClear' in x.dataset) { await clearWa(); toast('الرسايل المستنية اتلغت'); }
    } catch { toast('مقدرتش أوصل للواتساب. جربي تاني', 'bad'); x.disabled = false; }
  });
  return off;
}
