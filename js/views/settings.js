// الإعدادات: المظهر (على الجهاز ده لأي حد)، وإعدادات المحل (بصلاحية الإعدادات)، والجهاز والبيانات.
import { esc, icon, $, toast, confirmBox, stagger } from '../ui.js';
import { settings, saveSettings, dresses, patchDress, DEFAULT_TEMPLATES, sortSizes, site, saveSite, normalizePhone, validPhone, money } from '../store.js';
import { TEMPLATE_LABELS } from '../bookings.js';
import { DEFAULT_TERMS } from '../receipt.js';
import { VERSION } from '../main.js';
import { isOwner, enabled, people, can, canAny, autoLock, setAutoLock } from '../auth.js';
import { connected, cloudInfo } from '../cloud.js';
import { db } from '../db.js';
import { backupFlow, restoreFlow } from './me.js';
import { themeWave } from '../motion.js';
import { sound } from '../sound.js';
import { waCard, mountWa } from '../wa.js';
import { remembered, savedEmail, remember, toUser } from '../remember.js';
import { forgetMe } from '../auth.js';
import { ctlView, mountCtl } from '../control.js';

export const title = 'الإعدادات';

const TABS = [
  ['ctl', 'التحكم', 'sliders'], ['look', 'المظهر', 'eye'], ['shop', 'المحل والعملة', 'cash', 1], ['dresses', 'الفساتين', 'dress', 1],
  ['booking', 'الحجز والعقد', 'calendar', 1], ['msgs', 'رسايل الواتساب', 'wa', 1], ['device', 'الجهاز والبيانات', 'desktop'],
];
const CURRENCIES = [['ج.م', 'جنيه مصري'], ['ر.س', 'ريال سعودي'], ['د.إ', 'درهم إماراتي'], ['د.ك', 'دينار كويتي'], ['ر.ق', 'ريال قطري'], ['د.ب', 'دينار بحريني'], ['ر.ع', 'ريال عماني'], ['د.أ', 'دينار أردني'], ['د.ل', 'دينار ليبي'], ['د.ع', 'دينار عراقي'], ['$', 'دولار'], ['€', 'يورو']];
const LOCKS = [[2, 'دقيقتين'], [5, '5 دقايق'], [10, '10 دقايق'], [30, 'نص ساعة'], [60, 'ساعة'], [0, 'ميقفلش لوحده']];
const plain = (v) => (String(v || '').startsWith('[') ? '' : v || ''); // [عنوان المحل] = لسه ماتكتبش
const pick = (key, list, cur, label) => `<div class="pick" role="radiogroup" aria-label="${label}">${list.map(([v, l]) => `<button type="button" role="radio" aria-checked="${v === cur}" data-pref="${key}" data-v="${esc(v)}">${l}</button>`).join('')}</div>`;

export async function render(el) {
  const P = window.dcPrefs;
  const full = can('settings');
  const s = await settings();
  const used = await dresses();
  const web = await site();
  const lastBk = await db.meta('lastBackup', null);
  const tabs = TABS.filter((t) => !t[3] || full);
  const ask = new URLSearchParams(location.hash.split('?')[1] || '').get('t');
  let tab = tabs.some(([k]) => k === ask) ? ask : 'look';
  if (ask === 'ctl') tab = 'ctl';

  const VIEW = {
    ctl: () => ctlView(s, full),
    look() {
      const p = P.get();
      return `
      <section class="card st stack set-w" style="gap:14px">
        <h2 class="sec" style="margin:0">لون البرنامج <small>على الجهاز ده بس</small></h2>
        <div class="themes" role="radiogroup" aria-label="لون البرنامج">${P.THEMES.map(([k, l, a, b, c]) => `<button type="button" class="theme" role="radio" aria-checked="${k === p.theme}" data-pref="theme" data-v="${k}"><i style="--t0:${a};--t1:${b};--t2:${c}"><span></span></i>${l}</button>`).join('')}</div>
        ${pick('mode', [['light', 'فاتح'], ['dark', 'غامق'], ['auto', 'زي الجهاز']], p.mode, 'فاتح أو غامق')}
      </section>
      <section class="card st stack" style="gap:14px">
        <h2 class="sec" style="margin:0">حجم الخط</h2>
        ${pick('fs', P.SIZES, p.fs, 'حجم الخط')}
        <div class="set-prev"><div><b>فستان زفاف W-001</b><span>الإيجار ${money(1500, s.currency)}</span></div><span class="pill t-ok">متاح</span></div>
      </section>
      <section class="card st stack" style="gap:14px">
        <h2 class="sec" style="margin:0">الأصوات <small>على الجهاز ده بس</small></h2>
        ${pick('vol', [[0, 'مقفولة'], [0.35, 'هادية'], [0.7, 'عادية'], [1, 'واضحة']], p.vol, 'درجة الصوت')}
        <p class="hint" style="margin:0">نغمات خفيفة مع الحجز والدفع والحفظ والدخول.</p>
      </section>
      <section class="card st stack" style="gap:14px">
        <h2 class="sec" style="margin:0">فتح البرنامج</h2>
        <div class="f"><label for="p-start">أول شاشة تظهر</label><select class="in" id="p-start">${[['', 'الرئيسية', 1], ['bookings', 'الحجوزات', 1], ['dresses', 'الفساتين', 1], ['customers', 'العملاء', can('customer.view')], ['money', 'الفلوس', canAny(['money.view', 'money.expense', 'money.withdraw', 'money.count'])]].filter((x) => x[2]).map(([v, l]) => `<option value="${v}"${v === p.start ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <label class="toggle"><span><b>الحركة والأنيميشن</b><small>اقفليها لو الجهاز بطيء</small></span><span class="sw"><input type="checkbox" id="p-motion"${p.motion ? ' checked' : ''}><i></i></span></label>
        <button type="button" class="btn btn--ghost btn--sm" id="p-reset" style="justify-self:start;align-self:start">${icon('refresh')}رجّعي الشكل الأصلي</button>
      </section>`;
    },
    shop() {
      const known = CURRENCIES.some(([c]) => c === s.currency);
      return `
      ${can('site.edit') ? `<section class="card st stack" style="gap:14px">
        <h2 class="sec" style="margin:0">بيانات المحل</h2>
        <div class="f"><label for="b-name">اسم المحل <span class="hint">بيتطبع على العقد</span></label><input class="in" id="b-name" data-brand="name" maxlength="80" value="${esc(web.brand.name)}"></div>
        <div class="fgrid">
          <div class="f"><label for="b-phone">التليفون</label><input class="in in--ltr" id="b-phone" data-brand="phone" inputmode="tel" value="${esc(web.brand.phone)}"></div>
          <div class="f"><label for="b-wa">الواتساب</label><input class="in in--ltr" id="b-wa" data-brand="whatsapp" inputmode="tel" value="${esc(web.brand.whatsapp)}"></div>
        </div>
        <div class="f"><label for="b-addr">العنوان <span class="hint">في العقد والرسايل</span></label><input class="in" id="b-addr" data-brand="address" value="${esc(plain(web.brand.address))}"></div>
        <p class="hint" style="margin:0">نفس البيانات بتظهر على موقع الفساتين بعد ما تنشري من <a href="#/site">شاشة الموقع</a>.</p>
      </section>` : ''}
      <section class="card st stack" style="gap:14px">
        <h2 class="sec" style="margin:0">${icon('cash')}العملة</h2>
        <div class="f"><label for="cur">عملة المحل</label><select class="in" id="cur">${CURRENCIES.map(([c, l]) => `<option value="${c}"${c === s.currency ? ' selected' : ''}>${l} (${c})</option>`).join('')}<option value="*"${known ? '' : ' selected'}>عملة تانية</option></select></div>
        <div class="f" id="cur-f"${known ? ' hidden' : ''}><label for="cur-x">اكتبي رمز العملة</label><input class="in" id="cur-x" maxlength="8" value="${known ? '' : esc(s.currency)}"></div>
        <div class="set-prev"><div><span class="hint">هتظهر كده</span><b id="cur-p">${money(1500, s.currency)}</b></div></div>
        <p class="hint" style="margin:0">بيتغير الرمز بس. الأرقام المتسجلة مابتتحوّلش.</p>
      </section>`;
    },
    dresses: () => `
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">${icon('dress')}أنواع الفساتين</h2>
        <p class="hint" style="margin:0">الحرف هو أول الكود: زفاف W يعني W-001، W-002…</p>
        <div class="sec-list">${s.types.map((t, i) => `<div class="sec-item"><input class="in" data-tn="${i}" value="${esc(t.name)}" style="flex:1"><input class="in in--ltr" data-tp="${i}" value="${esc(t.prefix)}" maxlength="2" style="width:64px;text-align:center"><span class="hint">${used.filter((d) => d.type === t.name).length}</span><button class="btn btn--ghost btn--sm btn--icon" data-tdel="${i}" aria-label="امسحي">${icon('trash')}</button></div>`).join('')}</div>
        <button class="btn btn--ghost btn--sm" id="t-add" style="justify-self:start">${icon('plus')}نوع جديد</button>
      </section>
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">المقاسات</h2>
        <p class="hint" style="margin:0">دي اللي بتظهر لما تضيفي فستان، وفي فلتر المقاس على الموقع. بتترتب لوحدها: S ثم M ثم L ثم XL.</p>
        <div class="chips">${s.sizes.map((z, i) => `<span class="chip">${esc(z)} <button type="button" data-zdel="${i}" aria-label="امسحي ${esc(z)}" style="border:0;background:none;cursor:pointer;color:var(--mute);padding:0 2px">✕</button></span>`).join('')}</div>
        <div style="display:flex;gap:8px"><input class="in" id="z-new" placeholder="مقاس جديد"><button class="btn btn--dark" id="z-add">ضيفي</button></div>
      </section>`,
    booking: () => `
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">${icon('calendar')}الحجوزات</h2>
        <div class="fgrid">
          <div class="f"><label for="s-pb">الاستلام قبل المناسبة بـ</label><input class="in" type="number" min="0" max="7" id="s-pb" data-num="pickupBefore" value="${s.pickupBefore}"></div>
          <div class="f"><label for="s-ra">الرجوع بعد المناسبة بـ</label><input class="in" type="number" min="0" max="7" id="s-ra" data-num="returnAfter" value="${s.returnAfter}"></div>
          <div class="f f--full"><label for="s-cd">أيام التنظيف بعد الرجوع <span class="hint">الفستان بيفضل مقفول فيها</span></label><input class="in" type="number" min="0" max="14" id="s-cd" data-num="cleanDays" value="${s.cleanDays}"></div>
        </div>
        <span class="lbl hint">طرق الدفع</span>
        <div class="chips">${s.methods.map((m, i) => `<span class="chip">${esc(m)} <button type="button" data-mdel="${i}" aria-label="امسحي ${esc(m)}" style="border:0;background:none;cursor:pointer;color:var(--mute);padding:0 2px">✕</button></span>`).join('')}</div>
        <div style="display:flex;gap:8px"><input class="in" id="m-new" placeholder="طريقة دفع جديدة"><button class="btn btn--dark" id="m-add">ضيفي</button></div>
      </section>
      <section class="card st stack" style="gap:12px;">
        <h2 class="sec" style="margin:0">${icon('print')}شروط العقد المطبوع</h2>
        <p class="hint" style="margin:0">بتتطبع في عقد الإيجار تحت تفاصيل الحجز، وكل سطر شرط لوحده. العميلة بتمضي تحتها. <button type="button" class="hint" id="terms-reset"${s.receiptTerms != null && s.receiptTerms !== DEFAULT_TERMS ? '' : ' hidden'} style="border:0;background:none;cursor:pointer;text-decoration:underline">رجّعي الأصلي</button></p>
        <textarea class="in" id="terms" rows="6">${esc(s.receiptTerms ?? DEFAULT_TERMS)}</textarea>
      </section>`,
    msgs: () => `
      ${waCard()}
      <section class="card st stack" style="gap:12px;grid-column:1/-1">
        <h2 class="sec" style="margin:0">${icon('wa')}رسايل الواتساب</h2>
        <p class="hint" style="margin:0">الكلام اللي بين القوسين البرنامج بيحط مكانه البيانات الحقيقية: {الاسم} {الكود} {المناسبة} {الاستلام} {الرجوع} {يوم_الاستلام} {يوم_الرجوع} {ميعاد_البروفة} {الإكسسوارات} {المدفوع} {الباقي} {التأمين} {الخصم} {المديونية} {سبب_الخصم} {رقم_الحجز} {العنوان}</p>
        <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))">${Object.entries(TEMPLATE_LABELS).map(([k, l]) => `<div class="f"><label for="tp-${k}">${l} <button type="button" class="hint" data-treset="${k}"${s.templates[k] !== DEFAULT_TEMPLATES[k] ? '' : ' hidden'} style="border:0;background:none;cursor:pointer;text-decoration:underline">رجّعي الأصلي</button></label><textarea class="in wa-box" id="tp-${k}" data-tpl="${k}" rows="7">${esc(s.templates[k])}</textarea></div>`).join('')}</div>
      </section>`,
    device: () => `
      ${isOwner() ? `<section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">${icon('archive')}نسخة احتياطي على الجهاز</h2>
        <p style="margin:0">ملف واحد متشفر فيه كل حاجة بالصور. ${lastBk ? `آخر نسخة: ${new Date(lastBk).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' })}.` : 'لسه منزلتيش أي نسخة.'}</p>
        <div class="me-acts"><button type="button" class="btn btn--gold" id="d-bk">${icon('download')}نزّلي نسخة</button>${connected() ? '' : `<button type="button" class="btn btn--ghost" id="d-rs">${icon('upload')}رجّعي نسخة</button>`}</div>
      </section>
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">${icon('lock')}القفل والموظفين</h2>
        ${enabled() ? `<div class="f"><label for="d-lock">البرنامج يقفل لوحده بعد</label><select class="in" id="d-lock">${LOCKS.map(([v, l]) => `<option value="${v}"${v === autoLock() ? ' selected' : ''}>${l}</option>`).join('')}</select></div>` : '<p style="margin:0">البرنامج مفتوح لأي حد ماسك الجهاز.</p>'}
        <a class="btn btn--ghost" href="#/staff" style="align-self:start">${icon('shield')}${enabled() ? `الموظفين والصلاحيات (${people().length})` : 'احمي البرنامج بحساب'}</a>
      </section>
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">${icon('cloud')}السحابة</h2>
        <p style="margin:0">${connected() ? `متربط بحساب <b dir="ltr">${esc(cloudInfo()?.email || '')}</b>` : 'البيانات محفوظة على الجهاز ده بس.'}</p>
        <a class="btn btn--ghost" href="#/cloud" style="align-self:start">${icon('cloud')}${connected() ? 'إعدادات السحابة' : 'اعملي حساب للمحل'}</a>
      </section>` : ''}
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">عن البرنامج</h2>
        <p style="margin:0">نسخة ${VERSION}. لما تنزل نسخة جديدة هيظهرلك زرار "حدّث دلوقتي".</p>
        <p class="hint" style="margin:0" id="d-size"></p>
        ${isOwner() && remembered() ? `<p style="margin:0">"افتكريني" شغال على الجهاز ده لليوزر <b dir="ltr">${esc(toUser(savedEmail()))}</b></p><button type="button" class="btn btn--ghost btn--sm" id="d-forget" style="align-self:start">الغي "افتكريني"</button>` : ''}
        <a class="btn btn--ghost btn--sm" href="#/me" style="align-self:start">${icon('user')}حسابي والخروج</a>
      </section>`,
  };

  el.innerHTML = `
  <div class="head"><div><h1>الإعدادات</h1></div></div>
  <div class="set-tabs" role="tablist">${tabs.map(([k, l, ic]) => `<button type="button" class="chip" role="tab" data-tab="${k}">${icon(ic)}${l}</button>`).join('')}</div>
  <div class="set-g" id="set-b" role="tabpanel"></div>`;
  const body = $('#set-b', el);
  let offWa = () => {};
  const paint = (anim = false) => {
    el.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on); });
    offWa(); offWa = () => {};
    body.innerHTML = VIEW[tab]();
    if (tab === 'msgs') offWa = mountWa(body);
    if (tab === 'ctl') offWa = mountCtl(body, s, full, cloudInfo()?.shopName || web.brand.name);
    if (anim) stagger(body); else body.querySelectorAll('.st').forEach((x) => x.classList.remove('st'));
    if (tab === 'device') navigator.storage?.estimate?.().then((q) => { const b = $('#d-size', body); if (b && q.usage) b.textContent = `المساحة المستعملة على الجهاز: ${(q.usage / 1048576).toFixed(1)} ميجا`; }).catch(() => {});
  };
  paint(true);
  // كل تغيير بيتكتب على آخر نسخة: إعداد اتغير من جهاز تاني والصفحة مفتوحة مابيرجعش زي الأول
  const save = async (fn) => { const now = await settings(); fn(now); await saveSettings(now); Object.assign(s, await settings()); };
  const saveWeb = async (fn) => { const now = await site(); fn(now); await saveSite(now); Object.assign(web, now); };
  const setCur = async (v) => { await save((x) => { x.currency = v; }); v = s.currency; $('#cur-p', el).textContent = money(1500, v); toast('العملة اتغيرت'); };
  // الكلام الطويل بيتحفظ وإنتي بتكتبي: لو الصفحة اتقفلت أو البرنامج اتقفل من غير ما تخرجي من الخانة مايضيعش
  let typing = null, typeT = null;
  const flush = async () => { clearTimeout(typeT); const f = typing; typing = null; if (f) await f(); };
  el.addEventListener('input', (e) => {
    const t = e.target, k = t.dataset.tpl; if (t.id !== 'terms' && !k) return;
    const v = t.value; typing = () => save((x) => { if (k) x.templates[k] = v; else x.receiptTerms = v; });
    clearTimeout(typeT); typeT = setTimeout(flush, 700);
  });
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'terms' || t.dataset.tpl) { clearTimeout(typeT); typing = null; }
    if (t.id === 'p-start') { P.set({ start: t.value }); toast('اتحفظ'); return; }
    if (t.id === 'p-motion') { P.set({ motion: t.checked }); return; }
    if (t.id === 'd-lock') { try { await setAutoLock(t.value); toast('اتحفظ'); } catch (ex) { toast(ex.message, 'bad'); } return; }
    if (t.id === 'cur') { const x = t.value === '*'; $('#cur-f', el).hidden = !x; if (x) $('#cur-x', el).focus(); else await setCur(t.value); return; }
    if (t.id === 'cur-x') { const v = t.value.trim(); if (v) await setCur(v); return; }
    if (t.dataset.brand) {
      const k = t.dataset.brand; let v = t.value.trim();
      if (k === 'name' && !v) { toast('اسم المحل مينفعش يبقى فاضي', 'bad'); t.value = web.brand.name; return; }
      if (k === 'whatsapp' && v) { v = normalizePhone(v); if (!validPhone(v)) { toast('رقم الواتساب مش مظبوط', 'bad'); t.value = web.brand.whatsapp; return; } t.value = v; }
      await saveWeb((x) => { x.brand[k] = v; }); toast('اتحفظ'); return;
    }
    if (t.dataset.num) { const n = Math.max(0, Math.min(14, parseInt(t.value, 10) || 0)); t.value = n; await save((x) => { x[t.dataset.num] = n; }); toast('اتحفظ'); return; }
    if (t.id === 'terms') { await save((x) => { x.receiptTerms = t.value; }); $('#terms-reset', el).hidden = t.value === DEFAULT_TERMS; toast('اتحفظت الشروط'); return; }
    if (t.dataset.tpl) { const k = t.dataset.tpl; await save((x) => { x.templates[k] = t.value; }); $(`[data-treset="${k}"]`, el).hidden = t.value === DEFAULT_TEMPLATES[k]; toast('اتحفظت الرسالة'); return; }
    if (t.dataset.tn) {
      const old = s.types[t.dataset.tn].name, v = t.value.trim();
      if (!v || s.types.some((x, i) => x.name === v && i != t.dataset.tn)) { toast('الاسم ده فاضي أو موجود قبل كده', 'bad'); t.value = old; return; }
      const mine = used.filter((x) => x.type === old);
      if (mine.length && !can('dress.edit')) { toast(`في ${mine.length} فستان من النوع ده، وتغيير اسمه محتاج صلاحية تعديل الفساتين كمان`, 'bad', 5000); t.value = old; return; }
      await save((x) => { const y = x.types.find((z) => z.name === old); if (y) y.name = v; });
      // الفساتين اللي من النوع ده بتاخد الاسم الجديد
      for (const d of mine) { d.type = v; await patchDress(d.id, { type: v }); }
      toast('اتحفظ');
    }
    if (t.dataset.tp) { const v = t.value.trim().toUpperCase(); if (s.types.some((x, i) => x.prefix === v && i != t.dataset.tp)) { toast('الحرف ده مستخدم لنوع تاني', 'bad'); t.value = s.types[t.dataset.tp].prefix; return; } if (!v) { t.value = s.types[t.dataset.tp].prefix; return; } const nm = s.types[t.dataset.tp].name; await save((x) => { const y = x.types.find((z) => z.name === nm); if (y) y.prefix = v; }); toast('اتحفظ'); }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; history.replaceState(null, '', '#/settings?t=' + tab); paint(true); b.scrollIntoView({ block: 'nearest', inline: 'center' }); return; }
    if (b.dataset.pref) { const k = b.dataset.pref; const go = () => P.set({ [k]: ['fs', 'vol'].includes(k) ? Number(b.dataset.v) : b.dataset.v }); if (k === 'vol') { go(); sound('joy'); } else if (k === 'fs') go(); else themeWave(e, go); b.parentElement.querySelectorAll('[data-pref]').forEach((x) => x.setAttribute('aria-checked', x === b)); return; }
    if (b.id === 'p-reset') { P.set(P.DEF); paint(); toast('رجع الشكل الأصلي'); return; }
    if (b.id === 'd-bk') { if (await backupFlow(cloudInfo()?.shopName || web.brand.name)) paint(); return; }
    if (b.id === 'd-rs') { restoreFlow(); return; }
    if (b.id === 'd-forget') { remember(false); forgetMe(); paint(); toast('اتنسى. الدخول الجاي بالباسورد'); return; }
    if (b.id === 't-add') { const used2 = new Set(s.types.map((t) => t.prefix)); let nm = 'نوع جديد'; for (let i = 2; s.types.some((x) => x.name === nm); i++) nm = `نوع جديد ${i}`; await save((x) => { x.types.push({ name: nm, prefix: [...'KHAMNPRTVXYZ'].find((c) => !used2.has(c)) || 'X' }); }); paint(); }
    if (b.dataset.tdel) { const t = s.types[b.dataset.tdel]; const n = used.filter((d) => d.type === t.name).length; if (n) { toast(`في ${n} فستان من النوع ده، غيّري نوعهم الأول`, 'bad'); return; } if (await confirmBox(`تمسحي نوع ${t.name}؟`, 'هيختفي من البرنامج ومن فلاتر الموقع.', { ok: 'امسحي' })) { await save((x) => { x.types = x.types.filter((z) => z.name !== t.name); }); paint(); } }
    if (b.id === 'terms-reset') { await save((x) => { x.receiptTerms = DEFAULT_TERMS; }); paint(); toast('رجعت الشروط الأصلية'); return; }
    if (b.dataset.treset) { await save((x) => { x.templates[b.dataset.treset] = DEFAULT_TEMPLATES[b.dataset.treset]; }); paint(); toast('رجعت الرسالة الأصلية'); }
    if (b.dataset.mdel) { if (s.methods.length < 2) { toast('لازم تفضل طريقة دفع واحدة على الأقل', 'bad'); return; } const mt = s.methods[b.dataset.mdel]; await save((x) => { x.methods = x.methods.filter((z) => z !== mt); }); paint(); }
    if (b.id === 'm-add') { const v = $('#m-new', el).value.trim(); if (v && !s.methods.includes(v)) { await save((x) => { x.methods = [...new Set([...x.methods, v])]; }); paint(); toast(`اتضافت ${v}`); } }
    if (b.dataset.zdel) { const z = s.sizes[b.dataset.zdel]; const n = used.filter((d) => d.sizes?.includes(z)).length; if (n && !(await confirmBox(`تمسحي مقاس ${z}؟`, `في ${n} فستان عليهم المقاس ده. هيفضل مكتوب عليهم، بس مش هيظهر في الاختيارات وانتي بتضيفي فستان جديد.`, { ok: 'امسحي' }))) return; await save((x) => { x.sizes = x.sizes.filter((y) => y !== z); }); paint(); }
    if (b.id === 'z-add') { const v = $('#z-new', el).value.trim(); if (v && !s.sizes.includes(v)) { await save((x) => { x.sizes = sortSizes([...new Set([...x.sizes, v])]); }); paint(); toast(`اتضاف مقاس ${v}`); } }
  });
  return () => { flush(); offWa(); };
}
