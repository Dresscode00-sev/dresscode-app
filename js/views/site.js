import { esc, icon, $, $$, toast, confirmBox, stagger, tabs, tabBar, askedTab } from '../ui.js';
import { dateIn } from '../datefield.js';
import { site, saveSite, siteUrl, normalizePhone, validPhone } from '../store.js';
import { db } from '../db.js';
import { publish, testConnection, downloadData, tiktokUrl } from '../publish.js';
import { processPhoto, urlFor } from '../images.js';
import { getGithub, saveGithub, enabled } from '../auth.js';
import { settings } from '../store.js';
import { onPub, pubLine, pubKick } from '../autopub.js';
import { askPin } from '../lock.js';

export const title = 'الموقع';

const LABELS = {
  'hero.kicker': 'الجملة الصغيرة فوق العنوان', 'hero.title': 'العنوان الكبير', 'hero.text': 'الكلام تحت العنوان', 'hero.search': 'زرار البحث',
  'dresses.kicker': 'فوق عنوان الفساتين', 'dresses.title': 'عنوان الفساتين', 'dresses.ask': 'زرار "اسألي على الفستان"', 'dresses.askOther': 'زرار "تاريخ تاني"', 'dresses.empty': 'لما مفيش فساتين',
  'how.kicker': 'فوق "إزاي تحجزي"', 'how.title': 'عنوان "إزاي تحجزي"', 'how.1.title': 'الخطوة 1', 'how.1.text': 'شرح الخطوة 1', 'how.2.title': 'الخطوة 2', 'how.2.text': 'شرح الخطوة 2', 'how.3.title': 'الخطوة 3', 'how.3.text': 'شرح الخطوة 3',
  'reviews.kicker': 'فوق الآراء', 'reviews.title': 'عنوان الآراء', 'visit.title': 'عنوان "زورينا"', 'visit.address': 'كلمة "العنوان"', 'visit.hours': 'كلمة "المواعيد"', 'visit.whatsapp': 'كلمة "واتساب"',
  'nav.dresses': 'القايمة: الفساتين', 'nav.how': 'القايمة: إزاي تحجزي', 'nav.visit': 'القايمة: زورينا', 'nav.whatsapp': 'زرار الواتساب', 'nav.tiktok': 'زرار تيك توك', 'footer.rights': 'آخر الصفحة',
  'viewer.availTitle': 'عنوان الأيام المتاحة (في صفحة الفستان)', 'viewer.availHint': 'شرح الأيام المتاحة',
};
const GROUPS = [['الواجهة', 'hero.'], ['الفساتين', /^(dresses|viewer)\./],['إزاي تحجزي', 'how.'], ['الآراء وزورينا', /^(reviews|visit)\./], ['القايمة وآخر الصفحة', /^(nav|footer)\./]];
const SECTIONS = { hero: 'الواجهة (أول الصفحة)', dresses: 'الفساتين', how: 'إزاي تحجزي', reviews: 'آراء العرايس', visit: 'زورينا' };
const DAYS = ['السبت', 'الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة'];

export async function render(el) {
  const s = await site();
  s.devices ||= { mobile: { texts: {}, sections: {}, style: {} }, desktop: { texts: {}, sections: {}, style: {} } };
  let was = structuredClone(s), dev = 'mobile';
  const SITE_URL = await siteUrl();
  // اللي اتغير هنا بس بيتكتب، واللي اتغير من جهاز تاني والصفحة مفتوحة بيفضل
  const keep = async () => {
    const mine = structuredClone(s), now = await saveSite(mine, was);
    for (const k of new Set([...Object.keys(now), ...Object.keys(s)])) if (JSON.stringify(s[k]) === JSON.stringify(mine[k])) { if (k in now) fill(s, k, now[k]); else delete s[k]; }
    was = structuredClone(now);
  };
  // نفس الكائن بيفضل (الصفحة ماسكة فيه)، ومحتواه هو اللي بيتبدل
  const fill = (o, k, v) => { if (o[k] && v && typeof o[k] === 'object' && typeof v === 'object' && !Array.isArray(v) && !Array.isArray(o[k])) { for (const x of Object.keys(o[k])) if (!(x in v)) delete o[k][x]; for (const x of Object.keys(v)) fill(o[k], x, v[x]); } else o[k] = structuredClone(v); };
  // مفتاح GitHub بيتحفظ متشفر لو الحماية متفعّلة
  let gh = await getGithub();
  let timer, offPub = null;
  const autosave = () => {
    clearTimeout(timer);
    $('#saved', el).innerHTML = '<span class="dirty-dot"></span>بحفظ…';
    timer = setTimeout(async () => { await keep(); if (el.isConnected) $('#saved', el).innerHTML = `${icon('check')}اتحفظ على الجهاز، ${(await settings()).pub.all ? 'وهينزل لوحده' : 'لسه متنشرش'}`; if (el.isConnected) paintPublish(); }, 500);
  };

  el.innerHTML = `
  <div class="head">
    <div><h1>الموقع</h1><p>أي حاجة تعدّليها هنا بتتحفظ على طول، ${(await settings()).pub.all ? 'وبتنزل للزباين لوحدها بعد دقيقتين تقريباً' : `وبتظهر للزباين لما تدوسي "انشري".${(await settings()).pub.days ? ' الأيام المحجوزة بتنزل لوحدها' : ''}`}.</p></div>
    <div class="head__acts">${SITE_URL ? `<a class="btn btn--ghost" href="${SITE_URL}" target="_blank" rel="noopener">${icon('eye')}شوفي الموقع</a>` : ''}</div>
  </div>
  ${tabBar([['info', 'بيانات المحل', 'wa'], ['look', 'الشكل والكلام', 'phone'], ['offer', 'العروض', 'star'], ['pub', 'النشر', 'upload']])}

  <div class="site-p">
    <section class="card st stack" style="gap:14px" data-pane="info">
      <h2 class="sec" style="margin:0">${icon('wa')}التواصل وبيانات المحل</h2>
      <div class="f"><label for="wa">رقم الواتساب <span class="hint" id="wa-ok"></span></label>
        <div style="display:flex;gap:8px"><input class="in in--ltr" id="wa" inputmode="tel" placeholder="01xxxxxxxxx" value="${esc(s.brand.whatsapp)}"><a class="btn btn--wa btn--icon" id="wa-test" target="_blank" rel="noopener" title="جربي الرقم">${icon('wa')}</a></div>
        <span class="hint">كل زراير "اسألي على الفستان" في الموقع بتفتح محادثة على الرقم ده ومعاها كود الفستان.</span></div>
      <div class="f"><label for="phone">رقم التليفون <span class="hint">اختياري</span></label><input class="in in--ltr" id="phone" inputmode="tel" value="${esc(s.brand.phone)}"></div>
      <div class="f"><label for="address">العنوان</label><textarea class="in" id="address" rows="2" placeholder="مثلاً: 12 شارع … ، المعادي، القاهرة">${esc(s.brand.address.startsWith('[') ? '' : s.brand.address)}</textarea></div>
      <div class="f"><label for="map">لينك الخريطة <span class="hint">من جوجل ماب: شارك ← انسخي اللينك</span></label><input class="in in--ltr" id="map" value="${esc(s.brand.mapUrl)}" placeholder="https://maps.app.goo.gl/…"></div>
      <div class="f"><span class="lbl">مواعيد الشغل</span>
        <div class="fgrid" style="grid-template-columns:1fr 1fr">
          <select class="in" id="h-from">${DAYS.map((d) => `<option>${d}</option>`).join('')}</select>
          <select class="in" id="h-to">${DAYS.map((d, i) => `<option${i === 5 ? ' selected' : ''}>${d}</option>`).join('')}</select>
          <input class="in" type="time" id="h-open" value="12:00"><input class="in" type="time" id="h-close" value="22:00">
        </div>
        <button type="button" class="btn btn--ghost btn--sm" id="h-make" style="justify-self:start;margin-top:4px">${icon('clock')}اكتبيلي المواعيد</button>
        <textarea class="in" id="hours" rows="2" placeholder="من السبت للخميس، من 12 الضهر لـ 10 بالليل">${esc(s.brand.hours.startsWith('[') ? '' : s.brand.hours)}</textarea></div>
      <div class="fgrid">
        <div class="f"><label for="fb">فيسبوك</label><input class="in in--ltr" id="fb" value="${esc(s.brand.social?.facebook)}" placeholder="لينك الصفحة"></div>
        <div class="f"><label for="ig">إنستجرام</label><input class="in in--ltr" id="ig" value="${esc(s.brand.social?.instagram)}" placeholder="لينك الحساب"></div>
      </div>
      <div class="f"><label for="tt">تيك توك <span class="hint" id="tt-ok"></span></label>
        <div style="display:flex;gap:8px"><input class="in in--ltr" id="tt" value="${esc(s.brand.social?.tiktok)}" placeholder="@dresscode أو لينك الحساب"><a class="btn btn--tt btn--icon" id="tt-test" target="_blank" rel="noopener" title="افتحي الحساب">${icon('tiktok')}</a></div>
        <span class="hint">لما تحطيه بيظهر زرار تيك توك عريض جنب الواتساب في الموقع، وزرار صغير فوق وفي الشريط اللي تحت على الموبايل.</span></div>
    </section>

    <div class="set-g" data-pane="look">
    <section class="card st stack" style="gap:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <h2 class="sec" style="margin:0">الشكل والكلام</h2>
        <div class="seg" id="dev"><button type="button" data-d="mobile" class="is-on">${icon('phone')}الموبايل</button><button type="button" data-d="desktop">${icon('desktop')}الكمبيوتر</button></div>
      </div>
      <div class="callout"><span>${icon('info')}</span><span id="dev-note"></span></div>
      <div id="devbox" class="stack" style="gap:14px"></div>
    </section>

    <section class="card st stack" style="gap:12px" id="frame"></section>
    </div>

    <section class="card st stack" style="gap:12px" data-pane="offer">
      <h2 class="sec" style="margin:0">شريط العروض</h2>
      <label class="toggle"><span><b>اعرضي شريط العروض</b><small>بيظهر فوق خالص في الموقع، ويختفي لوحده بعد آخر يوم</small></span><span class="sw"><input type="checkbox" id="promo-on"${s.promo.visible ? ' checked' : ''}><i></i></span></label>
      <div class="f"><label for="promo-text">كلام العرض</label><input class="in" id="promo-text" value="${esc(s.promo.text)}"></div>
      <div class="fgrid"><div class="f"><label for="promo-from-b">من</label>${dateIn('promo-from', s.promo.from, { q: 'promo', opt: true, label: 'العرض يبدأ' })}</div><div class="f"><label for="promo-to-b">لحد</label>${dateIn('promo-to', s.promo.to, { q: 'promo', opt: true, label: 'العرض يخلص' })}</div></div>
      <label class="toggle"><span><b>اعرضي الأسعار على الموقع</b><small>سعر الإيجار جنب كل فستان</small></span><span class="sw"><input type="checkbox" id="prices"${s.settings.showPrices ? ' checked' : ''}><i></i></span></label>
      <label class="toggle"><span><b>ستارة الافتتاح</b><small>أنيميشن الستارة أول ما الموقع يفتح</small></span><span class="sw"><input type="checkbox" id="curtain"${s.settings.introCurtain ? ' checked' : ''}><i></i></span></label>
      <label class="toggle"><span><b>اللمعة الدهبي</b><small>النجوم الصغيرة اللي بتتحرك في أول الصفحة</small></span><span class="sw"><input type="checkbox" id="sparkles"${s.settings.sparkles ? ' checked' : ''}><i></i></span></label>
    </section>

    <section class="card st stack" style="gap:12px" id="publish" data-pane="pub"></section>
  </div>
  <div class="savebar" id="pubbar"><span class="savebar__msg" id="saved"></span><button type="button" class="btn btn--gold" id="go-pub">${icon('upload')}انشري للزباين</button></div>`;
  stagger(el);
  // في تبويب النشر نفسه مفيش داعي للشريط اللي تحت
  const bar = (k) => { $('#pubbar', el).hidden = k === 'pub'; };
  const goTab = tabs(el, 'site', askedTab(), bar);
  bar(askedTab());
  $('#go-pub', el).addEventListener('click', () => { goTab('pub'); bar('pub'); scrollTo({ top: 0, behavior: 'smooth' }); });

  // ---------- التواصل ----------
  const waCheck = () => {
    const p = normalizePhone($('#wa', el).value);
    const ok = !p || validPhone(p);
    $('#wa', el).classList.toggle('is-bad', !ok);
    $('#wa-ok', el).textContent = !p ? 'لسه متحطش' : ok ? 'تمام ✓' : 'الرقم ناقص أو غلط';
    $('#wa-test', el).href = ok && p ? `https://wa.me/${p}?text=${encodeURIComponent('تجربة من برنامج Dress Code')}` : '#';
    return ok ? p : null;
  };
  waCheck();
  $('#wa', el).addEventListener('input', () => { const p = waCheck(); if (p !== null) { s.brand.whatsapp = p; autosave(); } });
  const field = (id, fn) => $('#' + id, el).addEventListener('input', (e) => { fn(e.target.value.trim()); autosave(); });
  field('phone', (v) => (s.brand.phone = v));
  field('address', (v) => (s.brand.address = v));
  field('map', (v) => (s.brand.mapUrl = v));
  field('hours', (v) => (s.brand.hours = v));
  s.brand.social ||= {};
  field('fb', (v) => (s.brand.social.facebook = v)); field('ig', (v) => (s.brand.social.instagram = v));
  const ttCheck = () => {
    const v = $('#tt', el).value.trim(), u = tiktokUrl(v);
    $('#tt', el).classList.toggle('is-bad', !!v && !u);
    $('#tt-ok', el).textContent = !v ? 'لسه متحطش' : u ? 'تمام ✓' : 'اكتبي اسم الحساب أو لينكه';
    const a = $('#tt-test', el); a.href = u || '#'; a.classList.toggle('is-off', !u);
    return u;
  };
  ttCheck();
  $('#tt', el).addEventListener('input', () => { const v = $('#tt', el).value.trim(); if (!v || ttCheck()) { s.brand.social.tiktok = v; autosave(); } ttCheck(); });
  const t12 = (v) => { let [h, m] = v.split(':').map(Number); const part = h < 12 ? (h < 5 ? 'بالليل' : 'الصبح') : h < 16 ? 'الضهر' : h < 19 ? 'العصر' : 'بالليل'; h = h % 12 || 12; return `${h}${m ? ':' + String(m).padStart(2, '0') : ''} ${part}`; };
  $('#h-make', el).addEventListener('click', () => {
    const f = $('#h-from', el).value, t = $('#h-to', el).value;
    const text = `${f === t ? `يوم ${f}` : `من ${f} لـ ${t}`}، من ${t12($('#h-open', el).value)} لـ ${t12($('#h-close', el).value)}`;
    $('#hours', el).value = text; s.brand.hours = text; autosave();
  });

  // ---------- الموبايل والكمبيوتر ----------
  function paintDev() {
    const D = s.devices[dev];
    D.texts ||= {}; D.sections ||= {}; D.style ||= {};
    const other = dev === 'mobile' ? 'الكمبيوتر' : 'الموبايل';
    $('#dev-note', el).textContent = `إنتي بتعدّلي شكل الموقع على ${dev === 'mobile' ? 'الموبايل' : 'الكمبيوتر'}. الكلام المشترك بيتغير على الجهازين، ولو عايزة جملة مختلفة على ${dev === 'mobile' ? 'الموبايل' : 'الكمبيوتر'} بس دوسي "خليها مختلفة هنا" ومش هتأثر على ${other}.`;
    const st = D.style;
    const order = s.sections.map((x) => x.id);
    $('#devbox', el).innerHTML = `
      <div class="fgrid">
        <div class="f"><label for="st-title">حجم العنوان الكبير <span class="hint" id="st-title-v">${st.heroTitle || (dev === 'mobile' ? 44 : 86)}</span></label><input type="range" id="st-title" min="${dev === 'mobile' ? 30 : 50}" max="${dev === 'mobile' ? 60 : 110}" value="${st.heroTitle || (dev === 'mobile' ? 44 : 86)}"></div>
        <div class="f"><label for="st-text">حجم الكلام تحت العنوان <span class="hint" id="st-text-v">${st.heroText || (dev === 'mobile' ? 17 : 19)}</span></label><input type="range" id="st-text" min="14" max="24" value="${st.heroText || (dev === 'mobile' ? 17 : 19)}"></div>
        <div class="f f--full"><span class="lbl">الفساتين جنب بعض</span><div class="sopts" id="st-cards">${(dev === 'mobile' ? [1, 2] : [3, 4, 5]).map((n) => `<label class="sopt"><input type="radio" name="cards" value="${n}"${(st.cardsPerRow || (dev === 'mobile' ? 2 : 4)) === n ? ' checked' : ''}><span>${n}</span></label>`).join('')}</div></div>
      </div>
      <label class="toggle"><span><b>صورة الفستان في أول الصفحة</b><small>الفستان اللي جوه القوس</small></span><span class="sw"><input type="checkbox" id="st-art"${st.heroArt !== false ? ' checked' : ''}><i></i></span></label>
      ${dev === 'mobile' ? `<label class="toggle"><span><b>شريط الزراير تحت</b><small>"اختاري تاريخك" و"واتساب" ثابتين تحت الشاشة</small></span><span class="sw"><input type="checkbox" id="st-bar"${st.bottomBar !== false ? ' checked' : ''}><i></i></span></label>
      <label class="toggle"><span><b>زرار تيك توك في الشريط اللي تحت</b><small>بيظهر لو حطيتي حساب تيك توك</small></span><span class="sw"><input type="checkbox" id="st-tt"${st.tiktokBar !== false ? ' checked' : ''}><i></i></span></label>` : ''}
      <div><h3 class="sec" style="font-size:16px">الأقسام على ${dev === 'mobile' ? 'الموبايل' : 'الكمبيوتر'}</h3>
        <div class="sec-list">${order.map((id) => { const base = s.sections.find((x) => x.id === id); const on = D.sections[id] ?? base.visible;
          return `<div class="sec-item"><b>${SECTIONS[id] || id}</b><span class="pill ${on ? 't-ok' : 't-mute'}">${on ? 'ظاهر' : 'مخفي'}</span><span class="sw"><input type="checkbox" data-sec="${id}"${on ? ' checked' : ''} aria-label="${SECTIONS[id]}"><i></i></span></div>`; }).join('')}</div></div>
      <div><h3 class="sec" style="font-size:16px">الكلام</h3>
        ${GROUPS.map(([name, m]) => { const keys = Object.keys(s.texts).filter((k) => (typeof m === 'string' ? k.startsWith(m) : m.test(k)));
          return `<details class="card" style="padding:12px 14px;margin-bottom:8px;box-shadow:none"><summary style="cursor:pointer;font-weight:700">${name} <span class="hint">(${keys.length})</span></summary><div class="rows" style="margin-top:12px">${keys.map((k) => {
            const own = k in D.texts, v = own ? D.texts[k] : s.texts[k], long = v.length > 40;
            return `<div class="trow"><div><div class="trow__k">${LABELS[k] || k}${own ? `<span class="ovr">مختلف على ${dev === 'mobile' ? 'الموبايل' : 'الكمبيوتر'}</span>` : ''}</div>
              ${long ? `<textarea class="in" data-k="${k}" rows="2">${esc(v)}</textarea>` : `<input class="in" data-k="${k}" value="${esc(v)}">`}</div>
              <button type="button" class="btn btn--ghost btn--sm" data-own="${k}" title="">${own ? 'رجّعيها مشتركة' : 'خليها مختلفة هنا'}</button></div>`; }).join('')}</div></details>`; }).join('')}
      </div>`;
  }
  paintDev();
  $('#dev', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    dev = b.dataset.d; $$('#dev button', el).forEach((x) => x.classList.toggle('is-on', x === b));
    const box = $('#devbox', el); box.style.animation = 'none'; void box.offsetWidth; box.style.animation = 'viewIn .4s var(--ease) both';
    paintDev();
  });
  $('#devbox', el).addEventListener('input', (e) => {
    const D = s.devices[dev], t = e.target;
    if (t.dataset.k) { if (t.dataset.k in D.texts) D.texts[t.dataset.k] = t.value; else s.texts[t.dataset.k] = t.value; }
    if (t.id === 'st-title') { D.style.heroTitle = +t.value; $('#st-title-v', el).textContent = t.value; }
    if (t.id === 'st-text') { D.style.heroText = +t.value; $('#st-text-v', el).textContent = t.value; }
    autosave();
  });
  $('#devbox', el).addEventListener('change', (e) => {
    const D = s.devices[dev], t = e.target;
    if (t.name === 'cards') D.style.cardsPerRow = +t.value;
    if (t.id === 'st-art') D.style.heroArt = t.checked;
    if (t.id === 'st-bar') D.style.bottomBar = t.checked;
    if (t.id === 'st-tt') D.style.tiktokBar = t.checked;
    if (t.dataset.sec) { D.sections[t.dataset.sec] = t.checked; const pill = t.closest('.sec-item').querySelector('.pill'); pill.className = `pill ${t.checked ? 't-ok' : 't-mute'}`; pill.textContent = t.checked ? 'ظاهر' : 'مخفي'; }
    autosave();
  });
  $('#devbox', el).addEventListener('click', (e) => {
    const k = e.target.closest('[data-own]')?.dataset.own; if (!k) return;
    const D = s.devices[dev];
    if (k in D.texts) delete D.texts[k]; else D.texts[k] = s.texts[k];
    const open = [...$$('details', el)].map((d) => d.open);
    paintDev(); $$('details', el).forEach((d, i) => (d.open = open[i]));
    autosave();
  });

  // ---------- الإطار اللي في آخر الموقع ----------
  // لو في صورة (لوجو أو صورة المحل) بتاخد مكان الاسم، والاسم والجملة بينزلوا تحتها أصغر
  async function paintFrame() {
    const ph = s.brand.visitImage ? await db.meta('visitPhoto', null) : null;
    const box = $('#frame', el);
    const small = ph ? ph.versions[Object.keys(ph.versions).map(Number).sort((a, b) => a - b)[0]] : null;
    box.innerHTML = `
      <h2 class="sec" style="margin:0">${icon('image')}الإطار اللي في آخر الموقع</h2>
      <p class="hint" style="margin:0">الإطار الدهبي اللي جنب "زورينا". تقدري تحطي فيه صورة (اللوجو أو صورة المحل) بدل الاسم، والاسم والجملة بينزلوا تحتها أصغر.</p>
      <div class="vframe${ph ? ' has-img' : ''}"><div class="vframe__in">
        ${ph ? `<img src="${urlFor(small)}" alt="">` : ''}
        <b>${esc(s.brand.name)}</b><small>${esc(s.brand.tagline)}</small>
      </div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <label class="btn btn--dark btn--sm">${icon('image')}${ph ? 'غيّري الصورة' : 'حطي صورة'}<input type="file" accept="image/*" id="vf-pick" hidden></label>
        ${ph ? `<button type="button" class="btn btn--ghost btn--sm" id="vf-del" style="color:var(--bad)">${icon('trash')}شيلي الصورة</button>` : ''}
      </div>
      <p class="hint" id="vf-step" style="margin:0">اللوجو PNG بخلفية شفافة بيطلع أحلى حاجة. أي صورة من الموبايل تنفع، والبرنامج بيظبط حجمها.</p>
      <div class="fgrid">
        <div class="f"><label for="b-name">اسم المحل</label><input class="in" id="b-name" value="${esc(s.brand.name)}"></div>
        <div class="f"><label for="b-tag">الجملة اللي تحته</label><input class="in" id="b-tag" value="${esc(s.brand.tagline)}"></div>
      </div>`;
    $('#vf-pick', box).addEventListener('change', async (e) => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const rec = await processPhoto(file, 'site:visit', 0, (x) => { $('#vf-step', box).textContent = x + '…'; });
        await db.setMeta('visitPhoto', rec);
        s.brand.visitImage = { id: rec.id };
        await keep(); paintPublish(); paintFrame();
        toast('الصورة اتحطت في الإطار');
      } catch { toast('مقدرتش أقرا الصورة دي، جربي صورة تانية', 'bad'); $('#vf-step', box).textContent = ''; }
    });
    $('#vf-del', box)?.addEventListener('click', async () => {
      s.brand.visitImage = null; await db.setMeta('visitPhoto', null);
      await keep(); paintPublish(); paintFrame(); toast('رجع الاسم مكان الصورة');
    });
    const live = () => { $('.vframe b', box).textContent = s.brand.name; $('.vframe small', box).textContent = s.brand.tagline; };
    $('#b-name', box).addEventListener('input', (e) => { s.brand.name = e.target.value.trim() || 'Dress Code'; live(); autosave(); });
    $('#b-tag', box).addEventListener('input', (e) => { s.brand.tagline = e.target.value.trim(); live(); autosave(); });
  }
  paintFrame();

  // ---------- العروض والإعدادات ----------
  $('#promo-on', el).addEventListener('change', (e) => { s.promo.visible = e.target.checked; autosave(); });
  field('promo-text', (v) => (s.promo.text = v));
  $('#promo-from', el).addEventListener('change', (e) => { s.promo.from = e.target.value; autosave(); });
  $('#promo-to', el).addEventListener('change', (e) => { s.promo.to = e.target.value; autosave(); });
  [['prices', 'showPrices'], ['curtain', 'introCurtain'], ['sparkles', 'sparkles']].forEach(([id, k]) => $('#' + id, el).addEventListener('change', (e) => { s.settings[k] = e.target.checked; autosave(); }));

  // ---------- النشر ----------
  async function paintPublish() {
    const S = await settings(), dirty = await db.meta('siteDirty', false), at = await db.meta('publishedAt', null);
    const box = $('#publish', el);
    box.innerHTML = `
      <h2 class="sec" style="margin:0">${icon('upload')}النشر على الموقع</h2>
      ${dirty ? `<div class="callout"><span>${icon('info')}</span><span>في تعديلات محفوظة على الجهاز ولسه الزباين مش شايفينها.</span></div>` : `<p style="margin:0">${at ? `آخر نشر: ${new Date(at).toLocaleString('ar-EG-u-nu-latn')}` : 'لسه منشرتيش من البرنامج.'}</p>`}
      <p class="hint" id="pub-auto" style="margin:0" role="status"></p>
      ${gh.locked ? `<div class="callout callout--dark"><span>${icon('lock')}</span><div><b>مفتاح GitHub متشفر.</b><br>اكتبي رقمك السري عشان تفتحيه وتنشري.</div><button class="btn btn--gold btn--sm" id="gh-un">${icon('key')}افتحي</button></div>`
      : gh.token ? `
        <button class="btn btn--gold" id="pub"${dirty ? '' : ''}>${icon('upload')}انشري دلوقتي</button>
        <p class="hint" id="pub-step" style="margin:0"></p>
        <details><summary class="hint" style="cursor:pointer">إعدادات الربط</summary><div class="stack" style="gap:10px;margin-top:10px">${ghForm()}</div></details>`
      : `<div class="callout callout--dark"><span>${icon('info')}</span><div><b>محتاجين نربط البرنامج بالموقع مرة واحدة بس.</b>
          <ol class="steps">
            <li>افتحي <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener" style="color:var(--gold2)">صفحة المفاتيح في GitHub</a> وإنتي داخلة بحساب ${esc(gh.owner || 'GitHub بتاع المحل')}.</li>
            <li>اكتبي أي اسم، واختاري مدة سنة.</li>
            <li>في Repository access اختاري "Only select repositories" وبعدين ${esc(gh.repo || 'مستودع موقع المحل')}.</li>
            <li>في Permissions، افتحي Contents وخليها <b>Read and write</b>.</li>
            <li>دوسي Generate token وانسخي المفتاح وحطيه هنا.</li>
          </ol></div></div>${ghForm()}`}
      <button class="btn btn--ghost btn--sm" id="dl" style="justify-self:start">${icon('download')}نزّلي ملفات البيانات بس</button>`;
    offPub?.(); offPub = onPub((x) => { const p = $('#pub-auto', box); if (!p) return; const [k, t] = pubLine(S, x); p.textContent = `${S.pub.all ? 'كل التعديلات' : 'الأيام المحجوزة'} لوحدها: ${t}`; p.classList.toggle('bad', k === 'bad'); });
    $('#gh-save', box)?.addEventListener('click', async () => {
      gh.token = $('#gh-token', box).value.trim(); gh.owner = $('#gh-owner', box).value.trim(); gh.repo = $('#gh-repo', box).value.trim();
      const b = $('#gh-save', box); b.disabled = true; b.textContent = 'بجرّب المفتاح…';
      try { await testConnection(gh); await saveGithub(gh); pubKick(20e3); toast(enabled() ? 'تمام، البرنامج اتربط بالموقع والمفتاح اتحفظ متشفر' : 'تمام، البرنامج اتربط بالموقع'); paintPublish(); }
      catch (err) { toast(err.message, 'bad', 5000); b.disabled = false; b.textContent = 'اربطي'; }
    });
    $('#pub', box)?.addEventListener('click', async () => {
      const b = $('#pub', box); b.disabled = true;
      try {
        const step = (x) => { $('#pub-step', box).textContent = x + '…'; };
        const r = await publish(gh, step).catch(async (e) => {
          if (e.other && await confirmBox('المستودع ده عليه موقع محل تاني', `${gh.owner}/${gh.repo} منشور عليه فساتين محل تاني. لو كمّلتي هتتشال وتتبدل بفساتينك.`, { ok: 'أيوه، بدّليها' })) return publish({ ...gh, force: true }, step);
          throw e;
        });
        toast(`اتنشر ${r.count} فستان${r.images ? ` و${r.images} صورة` : ''}. الموقع بيتحدّث خلال دقيقة.`, 'ok', 5000);
        paintPublish();
      } catch (err) { toast(err.message || 'النشر موقف، جربي تاني', 'bad', 5000); b.disabled = false; $('#pub-step', box).textContent = ''; }
    });
    $('#dl', box).addEventListener('click', () => downloadData());
    $('#gh-un', box)?.addEventListener('click', async () => { if (await askPin('عشان تفتحي مفتاح GitHub وتنشري')) { gh = await getGithub(); paintPublish(); } });
  }
  const ghForm = () => `
    <div class="f"><label for="gh-token">المفتاح (Token)</label><input class="in in--ltr" id="gh-token" type="password" autocomplete="off" value="${esc(gh.token)}" placeholder="github_pat_…"><span class="hint">${enabled() ? 'المفتاح بيتحفظ متشفر على الجهاز ده بس.' : 'المفتاح بيتحفظ على الجهاز ده بس.'}</span></div>
    <div class="fgrid"><div class="f"><label for="gh-owner">الحساب</label><input class="in in--ltr" id="gh-owner" value="${esc(gh.owner)}"></div><div class="f"><label for="gh-repo">المستودع</label><input class="in in--ltr" id="gh-repo" value="${esc(gh.repo)}"></div></div>
    <button class="btn btn--dark" id="gh-save" style="justify-self:start">اربطي</button>`;
  paintPublish();
  $('#saved', el).innerHTML = (await db.meta('siteDirty', false)) ? '<span class="dirty-dot"></span>في تعديلات لسه متنشرتش' : 'الموقع محدّث';
  return () => offPub?.();
}
