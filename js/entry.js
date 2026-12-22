// شاشة الدخول الوحيدة في البرنامج: يوزر وباسورد لصاحبة المحل وللأدمن.
// نفس الشاشة فيها: حساب جديد، نسيتي الباسورد، و"افتكريني".
// الموظفين بيختاروا اسمهم ويكتبوا رقمهم من lock.js، وصاحبة المحل بترجع لهنا.
import { $, esc, icon, confirmBox, toast } from './ui.js';
import { db } from './db.js';
import * as A from './auth.js';
import { remember, remembered, savedEmail, forgetAdmin, toEmail, toUser, validId, hasAdmin, adminOnce } from './remember.js';
import { linkDevice, adminLogin, adminResume, createShop, refreshOwner, changeCloudPassword, connected, cloudInfo, shopBlocked, msg, PROJECT } from './cloud.js';
import { dressArt, brandRow, cloudWindow, opened } from './shell.js';
import { busyHTML, setBusy } from './update.js';

let open = null, closeCurrent = null;
export const closeEntry = () => closeCurrent?.();
export const entryOpen = () => !!open;

const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
// خطوات أول دخول على جهاز جديد (الأسامي جاية من linkDevice)
const STEPS = {
  'بدخل بحسابك': { title: 'بنتأكد من <em>حسابك</em>', text: 'ثواني', pct: null },
  'بفضّي الجهاز من البيانات التجريبية': { title: 'بنجهز <em>الجهاز</em>', text: 'الحساب تمام', pct: 35 },
  'بجيب البيانات من السحابة': { title: 'بننزّل <em>بياناتك</em>', text: 'الفساتين والحجوزات والفلوس', pct: 70 },
  'خلصت': { title: 'كله <em>جاهز</em>', text: 'أهلاً بيكي', pct: 100 },
};
const DOTS = '••••••••••';
const MIN = 10;

// على الجهاز ده بيانات حقيقية؟ (مش الفساتين التجريبية بس)
async function hasRealData() {
  const [c, b, p, d] = await Promise.all(['customers', 'bookings', 'payments', 'dresses'].map((s) => db.all(s)));
  return c.length + b.length + p.length + d.filter((x) => !x.sample).length;
}

const field = (id, label, attrs = '') => `<div class="fl"><input id="${id}" placeholder=" " ${attrs}><label for="${id}">${label}</label></div>`;
const pass = (id, label, ac) => `<div class="fl fl--pw"><input id="${id}" type="password" placeholder=" " autocomplete="${ac}" dir="ltr"><label for="${id}">${label}</label><button type="button" class="gin__eye" data-eye="${id}" aria-label="إظهار الباسورد" aria-pressed="false">${EYE}</button></div>`;
const goBtn = (t) => `<p class="glass__err" aria-live="assertive"></p><button class="btn glass__go" type="submit">${t} <span class="glass__arr">←</span></button>`;

// view: 'login' أو 'new' · back: { text, go } لينك رجوع (اختيار الموظفين، أو البرنامج نفسه)
// admin: الشاشة مفتوحة من لوحة المحلات، فالدخول بيودّي عليها
export function showEntry({ view = 'login', back = null, admin: toPanel = false } = {}) {
  if (open) return open;
  const has = A.enabled();            // الجهاز عليه محل بالفعل
  const solo = A.isSolo();            // بيانات قديمة من غير حساب
  const user0 = toPanel ? (hasAdmin() && !has ? toUser(savedEmail()) : '') : has ? A.ownerId() : toUser(savedEmail());
  let kept = toPanel ? !!user0 : has ? A.canResume() : hasAdmin() && !!user0; // "افتكريني": الدخول بدوسة واحدة
  const lonely = has && !A.usesPassword(A.people().find((u) => u.role === 'owner')) && !A.ownerId(); // محل برقم سري قديم بيعمل حساب

  const el = document.createElement('div');
  el.className = 'lock entry';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'الدخول للبرنامج');
  el.innerHTML = `
    ${cloudWindow()}
    ${dressArt()}
    <div class="lock__side"><div class="lock__in">
      ${brandRow()}

      <section class="lock__step" id="en-login" hidden>
        ${back ? `<button type="button" class="lock__back" data-back><span aria-hidden="true">→</span> ${esc(back.text)}</button>` : ''}
        <h2 class="lock__h">تسجيل <em>الدخول</em></h2>
        <p class="lock__p">${toPanel ? 'لوحة المحلات: ادخل بحساب الأدمن' : has && cloudInfo()?.shopName ? esc(cloudInfo().shopName) : 'اكتبي اليوزر والباسورد'}</p>
        <form class="glass" id="en-lf" novalidate>
          ${field('en-us', 'اسم المستخدم أو الإيميل', `autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr" maxlength="120" value="${esc(user0)}"`)}
          ${pass('en-pw', 'الباسورد', 'current-password')}
          <div class="en-row"><label class="rem"><input type="checkbox" id="en-rem"${remembered() || !user0 ? ' checked' : ''}><span>افتكريني</span></label>
            <button type="button" class="lock__link" data-go="forgot">نسيتي الباسورد؟</button></div>
          ${goBtn('دخول')}
        </form>
        ${has || toPanel ? '' : '<button type="button" class="en-new" data-go="new">حساب جديد</button>'}
        <p class="lock__alt" id="en-other"${kept ? '' : ' hidden'}><button type="button" class="lock__link" data-other>مش إنتي؟ ادخلي بحساب تاني</button></p>
        ${has || toPanel ? '' : '<p class="lock__alt lock__alt--sm"><button type="button" class="lock__link" id="en-rs">رجّعي نسخة احتياطي</button></p>'}
      </section>

      <section class="lock__step" id="en-new" hidden>
        ${solo || lonely ? (back ? `<button type="button" class="lock__back" data-back><span aria-hidden="true">→</span> ${esc(back.text)}</button>` : '') : '<button type="button" class="lock__back" data-go="login"><span aria-hidden="true">→</span> رجوع</button>'}
        <h2 class="lock__h">حساب <em>جديد</em></h2>
        <p class="lock__p" id="en-np">${solo || lonely ? 'بياناتك زي ما هي وهتتربط بالحساب. الباسورد 10 حروف على الأقل' : 'بتدخلي بيه من أي جهاز. الباسورد 10 حروف على الأقل'}</p>
        <form class="glass" id="en-nf" novalidate>
          <div class="en-two">
            ${field('en-sh', 'اسم المحل', 'maxlength="80" autocomplete="organization"')}
            ${field('en-nm', 'اسمك', `maxlength="40" autocomplete="name" value="${esc(A.soloName() || A.user()?.name || '')}"`)}
          </div>
          <div id="en-idf">${field('en-nu', 'اسم المستخدم (إنجليزي)', 'autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr" maxlength="120"')}</div>
          <div class="en-two" id="en-pwf" title="10 حروف على الأقل">
            ${pass('en-p1', 'الباسورد', 'new-password')}
            ${pass('en-p2', 'الباسورد تاني', 'new-password')}
          </div>
          ${goBtn('اعملي الحساب')}
        </form>
        ${solo && !back ? `<p class="lock__alt"><button type="button" class="lock__link" data-go="login">عندي حساب</button><span class="en-dot">·</span><button type="button" class="lock__link" id="en-skip">مش دلوقتي</button></p>` : ''}
      </section>

      <section class="lock__step" id="en-forgot" hidden>
        <button type="button" class="lock__back" data-go="login"><span aria-hidden="true">→</span> رجوع</button>
        <h2 class="lock__h">باسورد <em>جديد</em></h2>
        ${has && A.usesPassword(A.people().find((u) => u.role === 'owner')) && !toPanel ? `
        <p class="lock__p">اكتبي كود الاسترجاع اللي خدتيه لما عملتي الحساب</p>
        <form class="glass" id="en-ff" novalidate>
          ${field('en-rc', 'كود الاسترجاع', 'autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr" maxlength="24"')}
          <div class="en-two">${pass('en-f1', 'الباسورد الجديد', 'new-password')}${pass('en-f2', 'الباسورد تاني', 'new-password')}</div>
          ${goBtn('غيّري وادخلي')}
        </form>`
    : toPanel ? '<p class="lock__p">باسورد الأدمن بيتغير من Supabase نفسه: Authentication ثم Users.</p>'
      : `<ol class="en-how"><li>افتحي البرنامج على أي جهاز عليه المحل</li><li>من شاشة الدخول هناك دوسي "نسيتي الباسورد؟"</li><li>اكتبي كود الاسترجاع واختاري باسورد جديد، وبعدها ادخلي بيه هنا</li></ol>`}
      </section>

      <section class="lock__step" id="en-admin" hidden>
        <h2 class="lock__h">أهلاً <em>يا أدمن</em></h2>
        <p class="lock__p">تفتح إيه؟</p>
        <div class="glass en-choice">
          <button type="button" class="en-opt" id="en-panel">${icon('grid')}<span><b>لوحة المحلات</b><small>توافق على المحلات الجديدة وتتابعها</small></span></button>
          <button type="button" class="en-opt" id="en-mine">${icon('star')}<span><b>محل بالحساب ده</b><small>نفس اليوزر والباسورد</small></span></button>
        </div>
        <p class="lock__alt"><button type="button" class="lock__link" id="en-aout">ادخل بحساب تاني</button></p>
      </section>

      <section class="lock__step" id="en-sync" hidden>
        ${busyHTML('en-busy', 'بنتأكد من <em>حسابك</em>', 'ثواني')}
      </section>
    </div></div>
    </div>`;
  document.body.appendChild(el);
  const app = $('#app'); app.inert = true; app.classList.add('is-locked');
  document.documentElement.classList.add('locked');

  const pw = $('#en-pw', el), us = $('#en-us', el);
  let admin = null; // حساب الأدمن اللي داخل: { email, pw }، والباسورد فاضي لو راجع من "افتكريني"
  const errOf = (f) => $('.glass__err', f);
  const say = (f, t, focus) => { errOf(f).textContent = t; if (focus) $(focus, el)?.focus(); };
  const busy = (f, t) => { const b = $('.glass__go', f); b.dataset.t ??= b.innerHTML; b.disabled = !!t; b.innerHTML = t ? `<span class="spin"></span>${t}` : b.dataset.t; };
  const go = (v) => {
    for (const s of ['login', 'new', 'forgot', 'admin', 'sync']) $('#en-' + s, el).hidden = s !== v;
    const first = { login: us.value ? (kept ? '#en-login .glass__go' : '#en-pw') : '#en-us', new: '#en-sh', forgot: '#en-rc', admin: '#en-panel' }[v];
    if (first) setTimeout(() => $(first, el)?.focus(), 60);
  };
  // المحفوظ: نقط في خانة الباسورد والدخول بدوسة. أول ما تكتب حاجة بيرجع دخول عادي
  const paintKept = () => {
    pw.value = kept ? DOTS : '';
    $('[data-eye="en-pw"]', el).hidden = kept;
    $('#en-other', el).hidden = !kept;
  };
  const unkeep = () => { if (!kept) return; kept = false; paintKept(); };
  pw.addEventListener('focus', () => { if (kept) pw.select(); });
  pw.addEventListener('beforeinput', () => { if (kept) { kept = false; pw.value = ''; paintKept(); } });
  us.addEventListener('input', unkeep);

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (b) { if (b.dataset.go === 'new') asAdmin(null); go(b.dataset.go); return; }
    if (e.target.closest('[data-back]')) { close(); back.go(); return; }
    if (e.target.closest('[data-other]')) {
      kept = false; us.value = ''; paintKept(); $('#en-rem', el).checked = false;
      if (has) A.forgetMe(); else forgetAdmin();
      remember(false); us.focus(); return;
    }
    const eye = e.target.closest('[data-eye]');
    if (eye) {
      // الباسورد وتأكيده بيظهروا ويختفوا مع بعض
      const show = $('#' + eye.dataset.eye, el).type === 'password';
      for (const x of eye.closest('form').querySelectorAll('[data-eye]')) {
        $('#' + x.dataset.eye, el).type = show ? 'text' : 'password';
        x.classList.toggle('is-on', show); x.setAttribute('aria-pressed', String(show)); x.setAttribute('aria-label', show ? 'اخفي الباسورد' : 'إظهار الباسورد');
      }
    }
  });
  el.addEventListener('input', (e) => { const f = e.target.closest('form'); if (f) errOf(f).textContent = ''; });

  // بعد ما صاحبة المحل تدخل: "افتكريني"، ولو تسجيل المحل كان وقف في النص بيكمل
  async function after(id, password) {
    const on = $('#en-rem', el).checked;
    remember(on, id);
    if (on) await A.keepMe().catch(() => {}); else await A.forgetMe();
    const name = A.pendingShop();
    if (name && !connected() && password && navigator.onLine) {
      createShop({ ...PROJECT, email: id, password, shopName: name }).then(() => A.setPendingShop('')).catch((e) => toast(`المحل لسه ماتسجلش على السحابة: ${msg(e)}`, 'bad', 6000));
    }
  }
  const panel = () => { opened(); location.href = 'admin.html'; };

  // ---------- الدخول ----------
  $('#en-lf', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, id = us.value.trim(), password = pw.value;
    if (f.dataset.busy) return;
    if (!id) return say(f, 'اكتبي اسم المستخدم', '#en-us');
    if (!validId(id)) return say(f, 'اسم المستخدم مش مكتوب صح', '#en-us');
    if (!password) return say(f, 'اكتبي الباسورد', '#en-pw');
    f.dataset.busy = '1'; busy(f, 'بدخل…');
    try {
      if (kept) await enterKept(id);
      else if (toPanel) await enterAdmin(id, password);
      else if (has) await enterHere(id, password);
      else await enterNew(f, id, password);
    } catch (ex) {
      if ($('#en-login', el).hidden) go('login');
      say(f, msg(ex));
      if (el.isConnected && !$('#en-login', el).hidden) { pw.focus(); pw.select(); }
    } finally { delete f.dataset.busy; if (el.isConnected) busy(f, ''); }
  });
  async function enterKept(id) {
    if (has && !toPanel) { await A.resume(); if (!$('#en-rem', el).checked) { remember(false); await A.forgetMe(); } return; }
    if (!navigator.onLine) throw new Error('مفيش نت');
    const email = await adminResume();
    if (!email) { forgetAdmin(); kept = false; paintKept(); throw new Error('الدخول المحفوظ خلص. اكتبي الباسورد'); }
    if (toPanel) return panel();
    admin = { email, pw: '' }; go('admin');
  }
  async function enterAdmin(id, password) {
    if (!navigator.onLine) throw new Error('مفيش نت');
    if (has) adminOnce(); else remember($('#en-rem', el).checked, id);
    if (!(await adminLogin(id, password))) throw new Error('اليوزر أو الباسورد غلط، أو الحساب ده مش أدمن');
    panel();
  }
  // الجهاز عليه محل: الدخول من غير نت
  async function enterHere(id, password) {
    if (!A.isOwnerId(id)) {
      if (navigator.onLine) { adminOnce(); if (await adminLogin(id, password)) return panel(); }
      throw new Error(`الجهاز ده عليه محل${cloudInfo()?.shopName ? ` "${cloudInfo().shopName}"` : ''}. لو عايزة حساب تاني، ادخلي بيه واخرجي من صفحة حسابي الأول`);
    }
    try { await A.loginAccount(id, password); }
    catch (ex) {
      // يمكن الباسورد اتغير من جهاز تاني والجهاز ده لسه مايعرفش
      if (!ex.wrong || !(await refreshOwner(id, password).catch(() => false))) throw ex;
      await A.initAuth();
      await A.loginAccount(id, password);
    }
    await after(id, password);
  }
  // جهاز فاضي: البيانات بتنزل من السحابة
  async function enterNew(f, id, password) {
    if (!navigator.onLine) throw new Error('مفيش نت. أول دخول على جهاز جديد محتاج نت');
    const n = await hasRealData();
    if (n && !(await confirmBox('الجهاز ده عليه بيانات', `في ${n} حاجة متسجلة على الجهاز ده ومش على السحابة. لو دخلتي بحساب محل هتتمسح وبيانات السحابة هتنزل مكانها.`, { ok: 'امسحيها وادخلي' }))) return;
    const step = (s) => { setBusy($('#en-busy', el), STEPS[s]); go('sync'); };
    try { await linkDevice({ ...PROJECT, email: id, password }, step); }
    catch (ex) {
      // مش حساب محل: يمكن حساب الأدمن
      if (!ex?.noShop) throw ex;
      remember($('#en-rem', el).checked, id);
      if (await adminLogin(id, password).catch(() => false)) { admin = { email: toEmail(id), pw: password }; go('admin'); return; }
      throw new Error('الحساب ده لسه ملوش محل. دوسي "حساب جديد" وكمّليه بنفس اليوزر والباسورد');
    }
    await A.initAuth();
    if (A.isOwnerId(id)) { await A.loginAccount(id, password); await after(id, password); }
    else setTimeout(() => location.reload(), 400); // محل قديم برقم سري بس
  }

  // ---------- حساب جديد ----------
  // الأدمن بيفتح محل بنفس حسابه: اليوزر معروف، والباسورد لو لسه مكتوب
  function asAdmin(a) {
    $('#en-idf', el).hidden = !!a; $('#en-pwf', el).hidden = !!a?.pw;
    const p2 = $('#en-p2', el).closest('.fl'); p2.hidden = !!a;
    $('label[for="en-p1"]', el).textContent = a ? 'باسورد حسابك' : 'الباسورد';
    if (a) $('#en-np', el).textContent = `بالحساب ${toUser(a.email)}`;
    else admin = null;
  }
  $('#en-nf', el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, shopName = $('#en-sh', el).value.trim(), name = $('#en-nm', el).value.trim();
    const id = admin ? admin.email : $('#en-nu', el).value.trim(), p1 = admin?.pw || $('#en-p1', el).value;
    if (f.dataset.busy) return;
    if (!shopName) return say(f, 'اكتبي اسم المحل', '#en-sh');
    if (!name) return say(f, 'اكتبي اسمك', '#en-nm');
    if (!validId(id)) return say(f, 'اسم المستخدم من 3 لـ 24 حرف: إنجليزي وأرقام من غير مسافات', '#en-nu');
    if (p1.length < MIN) return say(f, `الباسورد لازم ${MIN} حروف على الأقل`, '#en-p1');
    if (!admin && p1 !== $('#en-p2', el).value) return say(f, 'الباسوردين مش زي بعض', '#en-p2');
    if (!navigator.onLine) return say(f, 'محتاجة نت عشان الحساب يتعمل');
    f.dataset.busy = '1'; busy(f, 'بعمل الحساب…');
    let code = null;
    try {
      if (admin && !admin.pw && !(await adminLogin(admin.email, p1))) throw new Error('الباسورد غلط');
      await createShop({ ...PROJECT, email: id, password: p1, shopName }, async () => {
        // السيرفر قبل اليوزر: دلوقتي بس الحساب بيتعمل على الجهاز
        if (!A.enabled()) code = await A.setupOwner(name, p1, { email: id });
        else await A.setPassword(id, p1, 'يوزر وباسورد للحساب');
        await A.setPendingShop(shopName);
      });
      await A.setPendingShop('');
      forgetAdmin(); // الجهاز بقى جهاز محل: لوحة المحلات متفضلش مفتوحة لأي موظفة
      remember(true, id); await A.keepMe().catch(() => {});
      const wait = shopBlocked() === 'pending';
      close(); A.announce();
      toast(wait ? `أهلاً ${name}. المحل مستني موافقة الإدارة عشان المزامنة، وتقدري تشتغلي من دلوقتي` : `أهلاً ${name}. المحل جاهز`, 'ok', 6000);
      const c = code;
      if (c) { const { showCode } = await import('./views/staff.js'); setTimeout(() => showCode(c, true), 600); }
    } catch (ex) {
      say(f, msg(ex));
      // الحساب اتعمل على الجهاز والنت فصل قبل ما المحل يتسجل: الدوسة التانية بتكمل من غير ما تضيع الكود
      if (code) { const { showCode } = await import('./views/staff.js'); await showCode(code, true); }
    } finally { delete f.dataset.busy; if (el.isConnected) busy(f, ''); }
  });

  // ---------- نسيت الباسورد ----------
  $('#en-ff', el)?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, code = $('#en-rc', el).value, p1 = $('#en-f1', el).value;
    if (f.dataset.busy) return;
    if (code.replace(/[^a-z0-9]/gi, '').length !== 16) return say(f, 'الكود 16 حرف ورقم', '#en-rc');
    if (p1.length < MIN) return say(f, `الباسورد لازم ${MIN} حروف على الأقل`, '#en-f1');
    if (p1 !== $('#en-f2', el).value) return say(f, 'الباسوردين مش زي بعض', '#en-f2');
    f.dataset.busy = '1'; busy(f, 'بغيّر الباسورد…');
    try { await A.recoverPassword(code, p1, changeCloudPassword); await after(A.ownerId(), p1); toast('الباسورد اتغير على كل الأجهزة'); }
    catch (ex) { say(f, msg(ex)); }
    finally { delete f.dataset.busy; if (el.isConnected) busy(f, ''); }
  });

  // ---------- الأدمن ----------
  $('#en-panel', el).addEventListener('click', panel);
  $('#en-mine', el).addEventListener('click', () => { asAdmin(admin); go('new'); });
  $('#en-aout', el).addEventListener('click', () => { admin = null; forgetAdmin(); kept = false; us.value = ''; paintKept(); go('login'); });

  $('#en-rs', el)?.addEventListener('click', async () => { const { restoreFlow } = await import('./views/me.js'); restoreFlow(); });
  $('#en-skip', el)?.addEventListener('click', () => A.continueSolo());

  let resolve;
  const close = () => {
    if (open === null) return;
    const app2 = $('#app'); app2.inert = false; app2.classList.remove('is-locked');
    document.documentElement.classList.remove('locked');
    el.classList.add('is-open');
    setTimeout(() => el.remove(), 400);
    open = null; closeCurrent = null; resolve();
  };
  closeCurrent = close;
  open = new Promise((r) => { resolve = r; });
  paintKept();
  go(view === 'new' || ((solo || lonely) && !toPanel) ? 'new' : 'login');
  return open;
}
