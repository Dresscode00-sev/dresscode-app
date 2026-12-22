// شاشة الدخول لما الجهاز لسه ملوش حد: يا إما يدخل بحساب المحل (والبيانات تنزل من السحابة)،
// يا إما أول مرة خالص وصاحبة المحل تكتب اسمها والبرنامج يفتح (الرقم السري بعدين، لما يبقى فيه موظفين أو سحابة).
// إيميل الأدمن في نفس الخانة بيفتح لوحة المحلات.
import { $, esc, icon, confirmBox, toast } from './ui.js';
import { db } from './db.js';
import { startSolo } from './auth.js';
import { linkDevice, adminLogin, msg, PROJECT } from './cloud.js';
import { dressArt, brandRow, cloudWindow, opened } from './shell.js';

let open = null, closeCurrent = null;
export const closeEntry = () => closeCurrent?.();

const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const STEPS = ['بدخل بحسابك', 'بفضّي الجهاز من البيانات التجريبية', 'بجيب البيانات من السحابة', 'خلصت'];
const STEP_TXT = ['التأكد من الحساب', 'تجهيز الجهاز', 'الفساتين والحجوزات والفلوس', 'جاهز'];

// على الجهاز ده بيانات حقيقية؟ (مش الفساتين التجريبية بس)
async function hasRealData() {
  const [c, b, p, d] = await Promise.all(['customers', 'bookings', 'payments', 'dresses'].map((s) => db.all(s)));
  return c.length + b.length + p.length + d.filter((x) => !x.sample).length;
}

export function showEntry() {
  if (open) return open;
  const el = document.createElement('div');
  el.className = 'lock entry';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'الدخول للبرنامج');
  el.innerHTML = `
    ${cloudWindow()}
    ${dressArt()}
    <div class="lock__side"><div class="lock__in">
      ${brandRow()}

      <section class="lock__step" id="en-link">
        <h2 class="lock__h">أهلاً <em>بيكي</em></h2>
        <p class="lock__p">عندك حساب محل؟ ادخلي بيه والبيانات تنزل على الجهاز ده</p>
        <form class="glass" id="en-lf" novalidate>
          <div class="fl"><input id="en-em" type="email" placeholder=" " autocomplete="username" spellcheck="false" dir="ltr"><label for="en-em">إيميل المحل</label></div>
          <div class="fl"><input id="en-pw" type="password" placeholder=" " autocomplete="current-password" dir="ltr"><label for="en-pw">الباسورد</label>
            <button type="button" class="gin__eye" id="en-eye" aria-label="إظهار الباسورد">${EYE}</button></div>
          <p class="glass__err" id="en-le" aria-live="assertive"></p>
          <button class="btn glass__go" type="submit">ادخلي <span class="glass__arr">←</span></button>
          <p class="glass__note">${icon('shield')}<span>الحساب ده بتاع صاحبة المحل بس. بعد ما الجهاز يدخل مرة، كل واحدة بتدخل برقمها السري.</span></p>
        </form>
        <p class="lock__alt">أول مرة خالص؟ <button type="button" class="lock__link" data-go="new">اعملي محل جديد</button></p>
      </section>

      <section class="lock__step" id="en-new" hidden>
        <button type="button" class="lock__back" data-go="link"><span aria-hidden="true">→</span> رجوع</button>
        <h2 class="lock__h">محل <em>جديد</em></h2>
        <p class="lock__p">اكتبي اسمك والبرنامج يفتح على طول</p>
        <form class="glass" id="en-nf" novalidate>
          <div class="fl"><input id="en-nm" placeholder=" " autocomplete="name" maxlength="40"><label for="en-nm">اسمك</label></div>
          <p class="glass__err" id="en-ne" aria-live="assertive"></p>
          <button class="btn glass__go" type="submit">يلا نبدأ <span class="glass__arr">←</span></button>
          <p class="glass__note">${icon('shield')}<span>مفيش رقم سري دلوقتي. لما تضيفي موظفين أو تربطي السحابة، هتعملي رقم سري من 6 أرقام، وكل واحدة تشوف اللي إنتي تسمحيلها بيه بس.</span></p>
        </form>
        <p class="lock__alt">عندك حساب محل قبل كده؟ <button type="button" class="lock__link" data-go="link">ادخلي بيه</button></p>
      </section>

      <section class="lock__step" id="en-sync" hidden>
        <h2 class="lock__h">بنجهز <em>الجهاز</em></h2>
        <p class="lock__p">ثواني وكل حاجة تنزل من السحابة</p>
        <div class="glass">
          <ul class="ensteps">${STEP_TXT.map((t) => `<li><span class="ensteps__st"></span>${esc(t)}</li>`).join('')}</ul>
          <div class="enbar"><i id="en-bar"></i></div>
        </div>
      </section>
    </div></div>
    </div>`;
  document.body.appendChild(el);
  const app = $('#app'); app.inert = true; app.classList.add('is-locked');
  document.documentElement.classList.add('locked');

  const go = (v) => {
    for (const s of ['link', 'new', 'sync']) $('#en-' + s, el).hidden = s !== v;
    setTimeout(() => $(v === 'link' ? '#en-em' : '#en-nm', el)?.focus(), 60);
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go);
    const eye = e.target.closest('#en-eye');
    if (eye) {
      const p = $('#en-pw', el), show = p.type === 'password';
      p.type = show ? 'text' : 'password';
      eye.classList.toggle('is-on', show); eye.setAttribute('aria-label', show ? 'اخفي الباسورد' : 'إظهار الباسورد');
    }
  });
  el.addEventListener('input', (e) => { const f = e.target.closest('form'); if (f) $('.glass__err', f).textContent = ''; });

  // ---------- جهاز جديد: الدخول بحساب المحل ----------
  $('#en-lf', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#en-le', el), email = $('#en-em', el).value.trim(), pw = $('#en-pw', el).value;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'اكتبي إيميل المحل صح'; $('#en-em', el).focus(); return; }
    if (!pw) { err.textContent = 'اكتبي الباسورد'; $('#en-pw', el).focus(); return; }
    if (!navigator.onLine) { err.textContent = 'مفيش نت. الجهاز الجديد محتاج نت أول مرة بس'; return; }
    const n = await hasRealData();
    if (n && !(await confirmBox('الجهاز ده عليه بيانات', `في ${n} حاجة متسجلة على الجهاز ده ومش على السحابة. لو دخلتي بحساب المحل هتتمسح وبيانات السحابة هتنزل مكانها.`, { ok: 'امسحيها وادخلي' }))) return;
    go('sync');
    const li = [...el.querySelectorAll('.ensteps li')];
    const step = (s) => {
      const i = Math.max(0, STEPS.indexOf(s));
      li.forEach((x, k) => { x.className = k < i || s === 'خلصت' ? 'is-ok' : k === i ? 'is-now' : ''; });
      $('#en-bar', el).style.width = (s === 'خلصت' ? 100 : (i / (li.length - 1)) * 100) + '%';
    };
    step(STEPS[0]);
    try {
      await linkDevice({ ...PROJECT, email, password: pw }, step);
      step('خلصت');
      setTimeout(() => location.reload(), 700);
    } catch (ex) {
      // مش حساب محل: يمكن حساب الأدمن، فتتفتح لوحة المحلات
      if (ex?.noShop && await adminLogin(email, pw).catch(() => false)) {
        step('خلصت');
        opened();
        location.href = 'admin.html';
        return;
      }
      go('link');
      err.textContent = /Invalid login|invalid_credentials/i.test(ex?.message || '') ? 'الإيميل أو الباسورد غلط' : msg(ex);
    }
  });

  // ---------- أول مرة خالص: حساب صاحبة المحل ----------
  $('#en-nf', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#en-ne', el), name = $('#en-nm', el).value.trim();
    if (!name) { err.textContent = 'اكتبي اسمك'; $('#en-nm', el).focus(); return; }
    const b = $('.glass__go', e.target); b.disabled = true;
    try {
      await startSolo(name); // البرنامج بيفتح لوحده بعدها
      toast(`أهلاً ${name}. البرنامج جاهز`, 'ok', 3500);
    } catch (ex) { err.textContent = ex.message; b.disabled = false; }
  });

  let resolve;
  const close = () => {
    const app2 = $('#app'); app2.inert = false; app2.classList.remove('is-locked');
    document.documentElement.classList.remove('locked');
    el.classList.add('is-open');
    setTimeout(() => el.remove(), 400);
    open = null; closeCurrent = null; resolve();
  };
  closeCurrent = close;
  open = new Promise((r) => { resolve = r; });
  go('link');
  return open;
}
