// شاشة القفل: مين بتشتغل دلوقتي + الرقم السري، ونافذة "اكتبي رقمك تاني" لفتح الخزن.
import { $, $$, esc, icon, modal, reduced, toast } from './ui.js';
import { callName } from './names.js';
import { people, login, setPassword, ownerId, forgetMe, recover, recoverWithAccount, acctRecovery, unlock, waitFor, user, PIN_LEN, validPin, changeMyPin } from './auth.js';
import { onCloud, changeCloudPassword } from './cloud.js';
import { latin } from './store.js';
import { dressArt, brandRow, cloudWindow, pill } from './shell.js';

export const hue = (id) => { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };
export const initials = (name) => (String(name || '؟').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '؟');
export const avatar = (u, cls = '') => `<span class="ava ${cls}" style="--h:${hue(u.id)}">${esc(initials(u.name))}</span>`;
const toLatin = latin;

// لوحة أرقام بنقط: بتستخدم في شاشة القفل وفي النوافذ
function pinPad(root, { onFull }) {
  let v = '';
  const dots = $('.dots', root);
  const paint = () => $$('.dots i', root).forEach((d, i) => d.classList.toggle('is-on', i < v.length));
  const api = {
    get value() { return v; },
    clear() { v = ''; paint(); },
    push(d) { if (api.busy || v.length >= PIN_LEN) return; v += d; paint(); if (v.length === PIN_LEN) onFull(v); },
    back() { if (api.busy) return; v = v.slice(0, -1); paint(); },
    busy: false,
    wrong() { dots.classList.remove('is-wrong'); void dots.offsetWidth; dots.classList.add('is-wrong'); setTimeout(() => api.clear(), reduced() ? 0 : 380); },
  };
  root.addEventListener('click', (e) => {
    const k = e.target.closest('[data-k]'); if (!k) return;
    if (k.dataset.k === 'back') api.back(); else api.push(k.dataset.k);
  });
  return api;
}
const padHTML = () => `
  <div class="dots" aria-hidden="true">${'<i></i>'.repeat(PIN_LEN)}</div>
  <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${n}</button>`).join('')}<span></span><button type="button" data-k="0">0</button><button type="button" data-k="back" aria-label="امسحي رقم">${icon('erase')}</button></div>`;

let open = null, closeCurrent = null;
export const closeLock = () => closeCurrent?.();
// بترجع لما حد يدخل
// owner: لو صاحبة المحل بتدخل بيوزر وباسورد، الدوس على اسمها بيفتح شاشة الدخول
export function showLock({ owner = null } = {}) {
  if (open) return open;
  const users = people().filter((u) => u.active !== false);
  const el = document.createElement('div');
  el.className = 'lock';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'البرنامج مقفول');
  el.innerHTML = `
    ${cloudWindow()}
    ${dressArt()}
    <div class="lock__side"><div class="lock__in">
      ${brandRow()}
      <h2 class="lock__h">أهلاً بيكي <em>تاني</em></h2>
      <div class="lock__cloud" id="lk-cloud" aria-live="polite"></div>
      <section class="lock__step" id="lk-who">
        <p class="lock__p">مين بتشتغل دلوقتي؟</p>
        <div class="lock__who">${users.map((u, i) => `<button type="button" class="lock__u" data-u="${u.id}" style="--i:${i}">${avatar(u, 'ava--lg')}<b>${esc(u.name)}</b><small>${u.role === 'owner' ? 'صاحبة المحل' : 'موظفة'}</small></button>`).join('')}</div>
      </section>
      <section class="lock__step" id="lk-pin" hidden>
        <button type="button" class="lock__me" id="lk-back"><span id="lk-av"></span><span><b id="lk-name"></b><small>${users.length > 1 ? 'مش إنتي؟ دوسي هنا' : 'اكتبي رقمك السري'}</small></span></button>
        <p class="lock__p">اكتبي رقمك السري</p>
        ${padHTML()}
        <p class="lock__msg" id="lk-msg" aria-live="assertive"></p>
        <button type="button" class="lock__forgot" id="lk-forgot">نسيتي الرقم السري؟</button>
      </section>
    </div></div>`;
  document.body.appendChild(el);
  const app = $('#app'); app.inert = true; app.classList.add('is-locked');
  document.documentElement.classList.add('locked');

  let sel = null, timer = null;
  const offCloud = onCloud((st) => { const c = $('#lk-cloud', el); if (c) c.innerHTML = pill(st); });
  const msg = (t, bad) => { const m = $('#lk-msg', el); m.textContent = t; m.classList.toggle('is-bad', !!bad); };
  const pad = pinPad($('#lk-pin', el), { onFull: async (pin) => {
    pad.busy = true; $('.dots', el).classList.add('is-busy'); msg('بتأكد…');
    try {
      await login(sel.id, pin);
      $('.dots', el).classList.replace('is-busy', 'is-ok');
      msg(`أهلاً يا ${callName(sel.name)} 🤍`);
      el.classList.add('is-open');
      setTimeout(() => close(), reduced() ? 0 : 650);
    } catch (err) {
      $('.dots', el).classList.remove('is-busy');
      pad.busy = false; pad.wrong(); msg(err.message, true);
      if (err.wait) cooldown(err.wait);
    }
  } });
  async function cooldown(ms) {
    clearInterval(timer);
    pad.busy = true; el.classList.add('is-wait');
    const end = Date.now() + ms;
    const tick = () => { const s = Math.ceil((end - Date.now()) / 1000); if (s <= 0) { clearInterval(timer); pad.busy = false; el.classList.remove('is-wait'); msg(''); return; } msg(`استني ${s} ثانية وجربي تاني`, true); };
    tick(); timer = setInterval(tick, 500);
  }
  async function pick(u) {
    if (u.pw && owner) { close(); owner(); return; }
    sel = u; pad.clear(); msg('');
    $('#lk-av', el).innerHTML = avatar(u, 'ava--md');
    $('#lk-name', el).textContent = u.name;
    $('#lk-who', el).hidden = true; $('#lk-pin', el).hidden = false;
    const w = await waitFor(u.id); if (w) cooldown(w);
  }
  el.addEventListener('click', (e) => {
    const u = e.target.closest('[data-u]'); if (u) { pick(users.find((x) => x.id === u.dataset.u)); return; }
    if (e.target.closest('#lk-back') && users.length > 1) { clearInterval(timer); pad.busy = false; el.classList.remove('is-wait'); $('#lk-pin', el).hidden = true; $('#lk-who', el).hidden = false; return; }
    if (e.target.closest('#lk-forgot')) forgot(sel);
  });
  const onKey = (e) => {
    if (document.querySelector('#modal[open]')) return;
    const k = toLatin(e.key);
    if ($('#lk-pin', el).hidden) return;
    if (/^\d$/.test(k)) { e.preventDefault(); pad.push(k); }
    else if (e.key === 'Backspace') { e.preventDefault(); pad.back(); }
    else if (e.key === 'Escape' && users.length > 1) $('#lk-back', el).click();
  };
  document.addEventListener('keydown', onKey);
  if (users.length === 1) pick(users[0]);

  let resolve, gone = false;
  const close = () => {
    if (gone) return; gone = true; // القفل ده خلص: لو قفل تاني ظهر بعده ماينفعش يتفتح بيه
    clearInterval(timer); offCloud();
    document.removeEventListener('keydown', onKey);
    app.inert = false; app.classList.remove('is-locked');
    document.documentElement.classList.remove('locked');
    el.remove(); open = null; closeCurrent = null; resolve();
  };
  closeCurrent = close;
  open = new Promise((r) => { resolve = r; });
  return open;
}

// نسيت الرقم السري
async function forgot(u) {
  if (u?.role !== 'owner') {
    await modal(`<h3 class="modal__t">${icon('info')} نسيتي الرقم السري؟</h3>
      <p class="modal__p">صاحبة المحل تقدر تعملك رقم جديد من شاشة <b>الموظفين</b>. اطلبي منها، وبعدها ادخلي بالرقم الجديد.</p>
      <div class="modal__acts"><button class="btn btn--gold" data-no>تمام</button></div>`, (box, done) => { $('[data-no]', box).onclick = () => done(); });
    return;
  }
  const acct = acctRecovery();
  let byCode = !acct;
  await modal(`<h3 class="modal__t">${icon('alert')} <span id="rt"></span></h3>
    <p class="modal__p" id="rd"></p>
    <div class="stack" style="gap:12px">
      <div id="ra" class="stack" style="gap:12px">
        <div class="f"><label for="re">إيميل حساب المحل</label><input class="in in--ltr" id="re" type="email" autocomplete="username" spellcheck="false" value="${esc(acct)}"></div>
        <div class="f"><label for="rw">باسورد حساب المحل</label><input class="in in--ltr" id="rw" type="password" autocomplete="current-password"></div>
      </div>
      <div class="f" id="rcw"><label for="rc">كود الاسترجاع</label><input class="in in--ltr in--code" id="rc" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX"></div>
      ${pinFields('rp', 'الرقم السري الجديد')}
      <p class="hint bad" id="rm" style="margin:0;min-height:1.3em"></p>
      ${acct ? '<button type="button" class="lock__link lock__link--dark" id="rs"></button>' : ''}
    </div>
    <div class="modal__acts"><button class="btn btn--gold" data-ok>ادخلي</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    const paint = () => {
      $('#rt', box).textContent = byCode ? 'دخول بكود الاسترجاع' : 'دخول بحساب المحل';
      $('#rd', box).textContent = byCode
        ? (acct ? 'اكتبي الكود (16 حرف ورقم إنجليزي)، واختاري رقم سري جديد.' : 'اكتبي الكود اللي البرنامج إداهولك (16 حرف ورقم إنجليزي)، واختاري رقم سري جديد. ولما تدخلي، اربطي الاسترجاع بحساب المحل من صفحة الموظفين عشان متحتاجيش الكود تاني.')
        : 'اكتبي إيميل وباسورد حساب المحل (اللي بتدخلي بيه على جهاز جديد)، واختاري رقم سري جديد.';
      $('#ra', box).hidden = byCode; $('#rcw', box).hidden = !byCode;
      if ($('#rs', box)) $('#rs', box).textContent = byCode ? 'ارجعي للدخول بحساب المحل' : 'معايا كود الاسترجاع';
      $('#rm', box).textContent = '';
      setTimeout(() => $(byCode ? '#rc' : (acct ? '#rw' : '#re'), box).focus(), 30);
    };
    paint();
    $('#rs', box)?.addEventListener('click', () => { byCode = !byCode; paint(); });
    $('[data-no]', box).onclick = () => done(false);
    $('[data-ok]', box).onclick = async () => {
      const m = $('#rm', box);
      if (!byCode && (!$('#re', box).value.trim() || !$('#rw', box).value)) { m.textContent = 'اكتبي الإيميل والباسورد'; return; }
      const p = readPins(box, 'rp'); if (p.error) { m.textContent = p.error; return; }
      const b = $('[data-ok]', box); b.disabled = true; b.textContent = 'بتأكد…';
      try {
        if (byCode) await recover($('#rc', box).value, p.pin);
        else await recoverWithAccount($('#re', box).value, $('#rw', box).value, p.pin);
        done(true); toast('دخلتي، والرقم السري اتغير'); closeCurrent?.();
      } catch (err) { m.textContent = byCode ? err.message.replace('الرقم', 'الكود') : err.message; b.disabled = false; b.textContent = 'ادخلي'; }
    };
  });
}
// خانتين للرقم السري (الرقم وتأكيده)
// العين جنب الرقم السري: بتظهر الخانتين مع بعض وتخبيهم
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-pin-eye]'); if (!b) return;
  const ins = [1, 2].map((n) => document.getElementById(b.dataset.pinEye + n)).filter(Boolean);
  const show = ins[0]?.type === 'password';
  ins.forEach((i) => { i.type = show ? 'text' : 'password'; });
  b.classList.toggle('is-on', show); b.setAttribute('aria-pressed', String(show));
  b.setAttribute('aria-label', show ? 'اخفي الرقم' : 'إظهار الرقم');
});
export const pinFields = (id, label = 'الرقم السري') => `
  <div class="fgrid">
    <div class="f"><label for="${id}1">${label} <span class="hint">${PIN_LEN} أرقام</span></label><div class="pinw"><input class="in in--ltr in--pin" id="${id}1" type="password" inputmode="numeric" maxlength="${PIN_LEN}" autocomplete="new-password"><button type="button" class="pin__eye" data-pin-eye="${id}" aria-label="إظهار الرقم" aria-pressed="false">${EYE}</button></div></div>
    <div class="f"><label for="${id}2">اكتبيه تاني</label><input class="in in--ltr in--pin" id="${id}2" type="password" inputmode="numeric" maxlength="${PIN_LEN}" autocomplete="new-password"></div>
  </div>`;
export function readPins(box, id) {
  const a = toLatin($(`#${id}1`, box).value.trim()), b = toLatin($(`#${id}2`, box).value.trim());
  if (!new RegExp(`^\\d{${PIN_LEN}}$`).test(a)) return { error: `الرقم السري لازم يبقى ${PIN_LEN} أرقام` };
  if (!validPin(a)) return { error: 'الرقم سهل أوي (زي 123456 أو 111111). اختاري رقم تاني' };
  if (a !== b) return { error: 'الرقمين مش زي بعض' };
  return { pin: a };
}

// "اكتبي رقمك تاني": بتفتح الخزن (صور البطايق ومفتاح GitHub) بعد ما الصفحة اتعملت من الأول
// check: لو اتبعت، بيتعمل بالرقم بدل فتح الخزن (زي شيل الرقم السري)
export function askPin(why = 'عشان تفتحي الحاجات المتشفرة', check = unlock) {
  const u = user();
  if (u.pw) return askPassword(u, why, check);
  return modal(`<div class="pinbox">
      ${avatar(u, 'ava--md')}
      <h3 class="modal__t" style="margin:8px 0 2px">اكتبي رقمك السري</h3>
      <p class="modal__p" style="margin:0 0 6px">${esc(why)}</p>
      ${padHTML()}
      <p class="lock__msg" id="ap-msg" aria-live="assertive"></p>
      <button class="btn btn--ghost btn--sm" data-no>لأ</button>
    </div>`, (box, done) => {
    box.classList.add('modal__in--pin');
    const m = $('#ap-msg', box);
    const pad = pinPad(box, { onFull: async (pin) => {
      pad.busy = true; m.textContent = 'بتأكد…'; m.classList.remove('is-bad');
      try { await check(pin); $('.dots', box).classList.add('is-ok'); setTimeout(() => done(true), reduced() ? 0 : 300); }
      catch (err) { pad.busy = false; pad.wrong(); m.textContent = err.message; m.classList.add('is-bad'); }
    } });
    const onKey = (e) => { const k = toLatin(e.key); if (/^\d$/.test(k)) { e.preventDefault(); pad.push(k); } else if (e.key === 'Backspace') pad.back(); };
    box.addEventListener('keydown', onKey);
    box.tabIndex = -1; setTimeout(() => box.focus(), 50);
    $('[data-no]', box).onclick = () => done(false);
  });
}

function askPassword(u, why, check) {
  return modal(`<form class="pinbox" novalidate>
      ${avatar(u, 'ava--md')}
      <h3 class="modal__t" style="margin:8px 0 2px">اكتبي الباسورد</h3>
      <p class="modal__p" style="margin:0 0 10px">${esc(why)}</p>
      <div class="f" style="width:100%"><label for="apw">الباسورد</label><input class="in in--ltr" id="apw" type="password" autocomplete="current-password"></div>
      <p class="lock__msg" id="ap-msg" aria-live="assertive"></p>
      <div class="modal__acts"><button class="btn btn--gold" type="submit">تمام</button><button class="btn btn--ghost" type="button" data-no>لأ</button></div>
    </form>`, (box, done) => {
    box.classList.add('modal__in--pin');
    const m = $('#ap-msg', box), i = $('#apw', box), b = $('[type=submit]', box);
    setTimeout(() => i.focus(), 50);
    $('[data-no]', box).onclick = () => done(false);
    $('form', box).onsubmit = async (e) => {
      e.preventDefault();
      if (!i.value) { i.focus(); return; }
      b.disabled = true; m.textContent = 'بتأكد…'; m.classList.remove('is-bad');
      try { await check(i.value); done(true); }
      catch (err) { b.disabled = false; m.textContent = err.message; m.classList.add('is-bad'); i.select(); }
    };
  });
}

function changePassword() {
  return modal(`<h3 class="modal__t">${icon('lock')} غيّري الباسورد</h3>
    <form class="stack" style="gap:12px" id="cpf" novalidate>
      <div class="f"><label for="op">الباسورد الحالي</label><input class="in in--ltr" id="op" type="password" autocomplete="current-password"></div>
      <div class="f"><label for="np1">الباسورد الجديد <span class="hint">10 حروف على الأقل</span></label><div class="pinw"><input class="in in--ltr" id="np1" type="password" autocomplete="new-password"><button type="button" class="pin__eye" data-pin-eye="np" aria-pressed="false" aria-label="إظهار الباسورد">${EYE}</button></div></div>
      <div class="f"><label for="np2">اكتبيه تاني</label><input class="in in--ltr" id="np2" type="password" autocomplete="new-password"></div>
      <p class="hint bad" id="pm" style="margin:0;min-height:1.3em"></p>
      <div class="modal__acts"><button class="btn btn--gold" type="submit">غيّري</button><button class="btn btn--ghost" type="button" data-no>لأ</button></div>
    </form>`,
  (box, done) => {
    const m = $('#pm', box), v = (s) => $(s, box).value;
    $('#op', box).focus();
    $('[data-no]', box).onclick = () => done(false);
    $('#cpf', box).onsubmit = async (e) => {
      e.preventDefault();
      if (v('#np1').length < 10) { m.textContent = 'الباسورد لازم 10 حروف على الأقل'; return; }
      if (v('#np1') !== v('#np2')) { m.textContent = 'الباسوردين مش زي بعض'; return; }
      const b = $('[type=submit]', box); b.disabled = true; b.textContent = 'بغيّر…';
      try {
        // بيتأكد من الحالي، وبيفتح الخزن لو مقفولة، وبعدين السيرفر، وبعدين الجهاز
        await unlock(v('#op'));
        await changeCloudPassword(ownerId(), v('#op'), v('#np1'));
        await setPassword(ownerId(), v('#np1'));
        await forgetMe();
        done(true); toast('الباسورد اتغير على كل الأجهزة');
      } catch (err) { m.textContent = err.message; b.disabled = false; b.textContent = 'غيّري'; }
    };
  });
}

export async function changePinModal() {
  if (user()?.pw) return changePassword();
  return modal(`<h3 class="modal__t">${icon('lock')} غيّري رقمك السري</h3>
    <div class="stack" style="gap:12px">
      <div class="f"><label for="op">الرقم الحالي</label><input class="in in--ltr in--pin" id="op" type="password" inputmode="numeric" maxlength="${PIN_LEN}" autocomplete="current-password"></div>
      ${pinFields('np', 'الرقم الجديد')}
      <p class="hint bad" id="pm" style="margin:0;min-height:1.3em"></p>
    </div>
    <div class="modal__acts"><button class="btn btn--gold" data-ok>غيّري</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    $('#op', box).focus();
    $('[data-no]', box).onclick = () => done(false);
    $('[data-ok]', box).onclick = async () => {
      const p = readPins(box, 'np'); if (p.error) { $('#pm', box).textContent = p.error; return; }
      const b = $('[data-ok]', box); b.disabled = true; b.textContent = 'بغيّر…';
      try { await changeMyPin(toLatin($('#op', box).value.trim()), p.pin); toast('الرقم السري اتغير'); done(true); }
      catch (err) { $('#pm', box).textContent = err.message.replace('الرقم غلط', 'الرقم الحالي غلط'); b.disabled = false; b.textContent = 'غيّري'; }
    };
  });
}
