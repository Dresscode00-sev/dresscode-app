// صفحة التحكم: كل حاجة جديدة بتشتغل أو تقف من هنا. اللي بيغيّر حاجة في المحل كله محتاج صلاحية الإعدادات،
// واللي بيخص الجهاز ده (الإشعارات والنسخة اليومية) ليه كارت لوحده.
import { icon, $, toast } from './ui.js';
import { settings, saveSettings } from './store.js';
import { AUTO_KINDS } from './plan.js';
import { setAuto, isSender } from './auto.js';
import { waSupported, onWa, canQueue } from './wa.js';
import { connected } from './cloud.js';
import { mountBackup } from './autobackup.js';
import { mountPush } from './push.js';
import { onPub, pubLine, pubKick } from './autopub.js';

const FEATS = [
  ['fit', 'البروفات والتعديلات', 'ميعاد البروفة، والمطلوب في الفستان ومين مسؤولة عنه', '#/tasks'],
  ['acc', 'الإكسسوارات مع الحجز', 'طرحة وتاج وجيبونة بعددهم، وبيتراجعوا في الرجوع', '#/accessories'],
  ['plan', 'تقسيط الباقي', 'مواعيد ومبالغ، وتذكير قبل كل قسط', '#/bookings'],
  ['wait', 'قايمة الانتظار', 'عميلة عايزة فستان محجوز، والبرنامج يقولك لو فضي', '#/bookings?v=wait'],
  ['qr', 'كود QR للفساتين', 'ليبل يتطبع، والموبايل يصوّره للتسليم والاستلام', '#/scan'],
];
export const hr = (h) => `${h % 12 || 12} ${h < 12 ? 'الصبح' : h < 16 ? 'الضهر' : h < 18 ? 'العصر' : 'بالليل'}`;
const sel = (attr, list, cur) => `<select class="in in--sm" ${attr}>${(list.some(([v]) => v === cur) ? list : [...list, [cur, cur]]).map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
const tg = (attr, on, b, small, dis = false) => `<label class="toggle"><span><b>${b}</b>${small ? `<small>${small}</small>` : ''}</span><span class="sw"><input type="checkbox" ${attr}${on ? ' checked' : ''}${dis ? ' disabled' : ''}><i></i></span></label>`;

export function ctlView(s, full) {
  const a = s.auto;
  return `${full ? `
  <section class="card st stack" style="gap:12px" id="c-auto">
    <h2 class="sec" style="margin:0">${icon('wa')}رسايل واتساب لوحدها</h2>
    <div id="c-wa"></div>
    ${tg('data-auto="on"', a.on, 'ابعتي الرسايل لوحدها', a.on ? (isSender(a) ? 'شغالة من الكمبيوتر ده' : 'شغالة من كمبيوتر تاني في المحل') : 'من برنامج الكمبيوتر المربوط بالواتساب', !a.on && !canQueue())}
    ${a.on && !isSender(a) && canQueue() ? `<button type="button" class="btn btn--ghost btn--sm" data-here style="align-self:start">${icon('desktop')}خلّيها من الكمبيوتر ده</button>` : ''}
    <div class="ctl-k${a.on ? '' : ' is-off'}">${AUTO_KINDS.map(({ k, label, hint, opt, opt2 }) => `<div class="ctl-r"><label class="toggle toggle--sm"><span><b>${label}</b><small>${hint}</small></span><span class="sw"><input type="checkbox" data-kind="${k}"${a.kinds[k].on ? ' checked' : ''}><i></i></span></label>
      ${a.kinds[k].on && opt ? `<div class="ctl-o">${sel(`data-kopt="${k}.${opt[0]}" aria-label="${label}: الميعاد"`, opt[1], a.kinds[k][opt[0]])}${opt2 ? sel(`data-kopt="${k}.${opt2[0]}" aria-label="${label}: العدد"`, opt2[1], a.kinds[k][opt2[0]]) : ''}</div>` : ''}</div>`).join('')}</div>
    <div class="fgrid fgrid--3"><div class="f"><label for="c-from">من الساعة</label>${sel('id="c-from" data-an="from"', Array.from({ length: 9 }, (_, i) => [i + 8, hr(i + 8)]), a.from)}</div><div class="f"><label for="c-to">لحد الساعة</label>${sel('id="c-to" data-an="to"', Array.from({ length: 7 }, (_, i) => [i + 17, hr(i + 17)]), a.to)}</div>
      <div class="f"><label for="c-cap">أقصى عدد في اليوم</label>${sel('id="c-cap" data-an="cap"', [[10, '10 رسايل'], [20, '20 رسالة'], [30, '30 رسالة'], [50, '50 رسالة'], [80, '80 رسالة']], a.cap)}</div></div>
    <div class="wa-acts"><a class="btn btn--ghost btn--sm" href="#/msgs">${icon('clock')}الجاية واللي اتبعت</a><a class="btn btn--ghost btn--sm" href="#/settings?t=msgs" data-go="msgs">${icon('pen')}كلام الرسايل</a></div>
    <p class="hint" style="margin:0">تقدري توقّفي رسالة واحدة من صفحة الحجز، أو توقّفي الكل لعميلة من صفحتها. مبلغ التلف عمره ما بيتبعت لوحده.</p>
  </section>
  <div class="stack"><section class="card st stack" style="gap:12px">
    <h2 class="sec" style="margin:0">${icon('upload')}الموقع بيتحدّث لوحده</h2>
    ${tg('data-pub="days"', s.pub.days, 'الأيام المحجوزة', 'أي حجز أو إلغاء بينزل بعد دقيقتين تقريباً، والفستان اللي اتباع أو اتلف بيختفي')}
    ${tg('data-pub="all"', s.pub.all, 'الصور والأسعار والكلام كمان', 'مقفول: بيستنوا لما تراجعيهم وتدوسي "انشري"')}
    <div id="c-pub"></div>
  </section>
  <section class="card st stack" style="gap:12px">
    <h2 class="sec" style="margin:0">${icon('sliders')}شغل المحل</h2>
    ${FEATS.map(([k, b, h]) => tg(`data-feat="${k}"`, s.feat[k], b, h)).join('')}
    <div class="f"><span class="lbl">توقيع العميلة على الشاشة</span><div class="pick" role="radiogroup" aria-label="توقيع العميلة">${[['off', 'مقفول'], ['ask', 'اختياري'], ['must', 'إجباري قبل التسليم']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${s.feat.sign === v}" data-sign-m="${v}">${l}</button>`).join('')}</div></div>
    ${tg('data-feat="req"', s.feat.req, 'طلبات الحجز من الموقع', connected() ? 'العميلة تختار الفستان واليوم وتبعت رقمها. انشري الموقع بعد التغيير' : 'محتاجة المحل يبقى مربوط بالسحابة', !connected() && !s.feat.req)}
    <p class="hint" style="margin:0">اللي تقفليه بيختفي من البرنامج، وبياناته بتفضل محفوظة.</p>
  </section>` : '<div class="stack">'}
  <section class="card st stack" style="gap:12px"><h2 class="sec" style="margin:0">${icon('bell')}الإشعارات <small>على الجهاز ده بس</small></h2><div class="stack" style="gap:8px" id="pu-b"></div></section>
  <section class="card st stack" style="gap:12px"><h2 class="sec" style="margin:0">${icon('archive')}النسخة اليومية <small>على الكمبيوتر ده</small></h2><div class="stack" style="gap:12px" id="ab-b"></div></section></div>`;
}

export function mountCtl(body, s, full, shop) {
  mountBackup(body, shop); mountPush(body);
  if (!full) return () => {};
  const re = () => { const y = scrollY, d = document.createElement('div'); d.innerHTML = ctlView(s, full); const n = $('#c-auto', d), o = $('#c-auto', body); if (n && o) { n.classList.remove('st'); o.replaceWith(n); wa(last); } scrollTo(0, y); };
  let last = null;
  const wa = (st) => { last = st; const w = $('#c-wa', body); if (!w || !st) return;
    w.innerHTML = !waSupported() ? '' : !canQueue() ? `<div class="range-msg is-bad" style="margin:0">${icon('alert')}<span>محتاجة آخر نسخة من برنامج الكمبيوتر.</span></div>`
      : st.linked ? '' : `<div class="range-msg is-bad" style="margin:0">${icon('alert')}<span>الواتساب لسه مش مربوط، فمفيش حاجة هتتبعت. <a href="#/settings?t=msgs" data-go="msgs">اربطيه</a></span></div>`; };
  const paintPub = () => { const w = $('#c-pub', body); if (!w) return; const [k, t] = pubLine(s); w.innerHTML = `<div class="range-msg${k === 'bad' ? ' is-bad' : k === 'ok' ? ' is-ok' : ''}" style="margin:0" role="status">${icon(k === 'bad' ? 'alert' : k === 'ok' ? 'check' : 'info')}<span></span></div>`; $('span', w).textContent = t; };
  const offP = onPub(paintPub), offW = onWa(wa), off = () => { offP(); offW(); };
  const change = async (e) => {
    const t = e.target, D = t.dataset;
    if (!('auto' in D || 'kind' in D || 'kopt' in D || 'an' in D || 'feat' in D || 'pub' in D)) return;
    const cur = await settings();
    if (D.auto) { s.auto = await setAuto(t.checked ? { on: true } : { on: false }); toast(t.checked ? 'اشتغلت. الحجوزات الجديدة هيوصلها تأكيد' : 'وقفت، ومفيش رسالة هتتبعت لوحدها'); re(); return; }
    if (D.kind) { cur.auto.kinds[D.kind].on = t.checked; s.auto = await setAuto({ kinds: cur.auto.kinds }); toast('اتحفظ'); re(); return; }
    if (D.kopt) { const [k, o] = D.kopt.split('.'); cur.auto.kinds[k][o] = Number(t.value); s.auto = await setAuto({ kinds: cur.auto.kinds }); toast('اتحفظ'); return; }
    if (D.an) { s.auto = await setAuto({ [D.an]: Number(t.value) }); toast('اتحفظ'); return; }
    if (D.pub) { cur.pub[D.pub] = t.checked; s.pub = cur.pub; await saveSettings(cur); pubKick(5000); paintPub(); toast(D.pub === 'all' && t.checked ? 'اتحفظ. أي تعديل هيظهر للزباين لوحده' : 'اتحفظ'); return; }
    if (D.feat) { cur.feat[D.feat] = t.checked; s.feat = cur.feat; await saveSettings(cur); toast(D.feat === 'req' ? 'اتحفظ. انشري الموقع عشان التغيير يظهر' : t.checked ? 'اشتغلت' : 'اتقفلت'); }
  };
  const click = async (e) => {
    const g = e.target.closest('[data-sign-m]'); if (g) { const cur = await settings(); cur.feat.sign = g.dataset.signM; s.feat = cur.feat; await saveSettings(cur); g.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', x === g)); toast('اتحفظ'); return; }
    if (e.target.closest('[data-here]')) { s.auto = await setAuto({ dev: (await import('./dev.js')).DEV }); toast('الرسايل هتتبعت من الكمبيوتر ده'); re(); return; }
    const go = e.target.closest('[data-go]'); if (go) { e.preventDefault(); document.querySelector(`[data-tab="${go.dataset.go}"]`)?.click(); }
  };
  body.addEventListener('change', change); body.addEventListener('click', click);
  return () => { off(); body.removeEventListener('change', change); body.removeEventListener('click', click); };
}
