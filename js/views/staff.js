// الموظفين والصلاحيات: أول مرة صاحبة المحل بتعمل حسابها، وبعدين بتضيف الموظفين وتحدد كل واحدة تعمل إيه.
import { esc, icon, $, $$, toast, modal, confirmBox, stagger, tabs, tabBar, askedTab } from '../ui.js';
import { db } from '../db.js';
import {
  enabled, user, people, vaultOpen, setupOwner, addStaff, updateStaff, resetPin, removeStaff, setAutoLock, autoLock,
  newRecoveryCode, acctRecovery, bindAccount, lock, disableProtection, soloName, PERMS, PRESETS, presetOf, ALL, permLabel, PIN_LEN,
} from '../auth.js';
import { avatar, pinFields, readPins, askPin, changePinModal } from '../lock.js';
import { connected, cloudInfo, checkOwnerLogin } from '../cloud.js';

export let title = 'الموظفين';
const when = (t) => (t ? new Date(t).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'لسه مدخلتش');

export async function render(el, params, { navigate }) {
  if (!enabled()) return setup(el, navigate);
  if (!vaultOpen()) {
    el.innerHTML = `<div class="empty st">${icon('lock')}<h2>اكتبي رقمك السري الأول</h2><p>عشان تعدّلي الموظفين والصلاحيات، البرنامج محتاج يتأكد إنك إنتي.</p><button class="btn btn--gold" id="un">${icon('key')}اكتبي الرقم</button></div>`;
    $('#un', el).onclick = async () => { if (await askPin('عشان تفتحي إعدادات الموظفين')) render(el, params, { navigate }); };
    return;
  }
  if (params[1]) return member(el, params[1] === 'new' ? null : people().find((u) => u.id === params[1]), navigate);
  return list(el, navigate);
}

// ---------- أول مرة ----------
function setup(el, navigate) {
  title = 'احمي البرنامج';
  el.innerHTML = `
  <div class="head"><div><h1>الموظفين والصلاحيات</h1><p>كل واحدة تدخل باسمها ورقمها السري، وإنتي اللي تحددي كل واحدة تشوف وتعمل إيه.</p></div></div>
  <div class="form">
    <section class="card st sx-hero">
      <span class="sx-hero__ic">${icon('shield')}</span>
      <h2>البرنامج دلوقتي مفتوح لأي حد ماسك الجهاز</h2>
      <ul class="sx-feat">
        <li style="--i:0">${icon('lock')}<span><b>رقم سري لكل واحدة</b><small>والبرنامج بيقفل لوحده لو محدش لمسه شوية</small></span></li>
        <li style="--i:1">${icon('shield')}<span><b>صلاحيات</b><small>مين تشوف الفلوس، مين تلغي حجز، مين تمسح فستان…</small></span></li>
        <li style="--i:2">${icon('eyeOff')}<span><b>صور البطايق ومفتاح GitHub بيتشفروا بجد</b><small>محدش يفتحهم غير اللي معاها الصلاحية، حتى لو حد فتح ملفات البرنامج</small></span></li>
        <li style="--i:3">${icon('clock')}<span><b>كل حركة باسم اللي عملتها</b><small>الحجز والدفعة والمسح وفتح صورة البطاقة</small></span></li>
      </ul>
    </section>
    <section class="card st stack" style="gap:14px">
      <h2 class="sec" style="margin:0">${icon('star')}ابدئي بحسابك إنتي</h2>
      <p class="hint" style="margin:0">إنتي صاحبة المحل: معاكي كل الصلاحيات، وإنتي بس اللي تضيفي موظفين.</p>
      <div class="f"><label for="on">اسمك</label><input class="in" id="on" placeholder="مثلاً: مدام هبة" autocomplete="off" value="${esc(soloName())}"></div>
      ${pinFields('op', 'رقمك السري')}
      <p class="hint" style="margin:0">اختاري رقم محدش يعرفه، ومش تاريخ ميلادك. هتكتبيه كل ما تفتحي البرنامج.</p>
      <p class="hint bad" id="om" style="margin:0;min-height:1.3em"></p>
      <button class="btn btn--gold btn--lg" id="go">${icon('shield')}احمي البرنامج</button>
    </section>
  </div>`;
  stagger(el);
  $('#go', el).onclick = async () => {
    const name = $('#on', el).value.trim();
    if (!name) { $('#om', el).textContent = 'اكتبي اسمك'; $('#on', el).focus(); return; }
    const p = readPins(el, 'op'); if (p.error) { $('#om', el).textContent = p.error; return; }
    const b = $('#go', el); b.disabled = true; b.innerHTML = `${icon('lock')}بجهّز التشفير…`;
    try {
      const code = await setupOwner(name, p.pin);
      await showCode(code, true);
      toast('البرنامج اتحمى. ضيفي الموظفين دلوقتي');
      navigate('staff');
    } catch (err) { $('#om', el).textContent = err.message; b.disabled = false; b.innerHTML = `${icon('shield')}احمي البرنامج`; }
  };
}

// كود الاسترجاع: بيظهر مرة واحدة بس
export function showCode(code, first) {
  return modal(`
    <h3 class="modal__t">${icon('key')} كود الاسترجاع</h3>
    <p class="modal__p">${first ? 'لو نسيتي رقمك السري، الكود ده هو الطريقة الوحيدة ترجعي بيها. من غيره صور البطايق المتشفرة مش هتتفتح تاني.' : 'الكود القديم مبقاش شغال. احتفظي بالجديد ده بداله.'}</p>
    <div class="rcode" dir="ltr" id="rc">${esc(code)}</div>
    <div class="modal__acts" style="justify-content:center;margin:10px 0 4px"><button class="btn btn--ghost btn--sm" id="cp">${icon('check')}انسخيه</button></div>
    <ul class="hint" style="margin:6px 0 12px;padding-inline-start:18px;line-height:1.9">
      <li>اكتبيه في ورقة وشيليها في مكان أمان برّه المحل.</li>
      <li>متبعتيهوش لحد، ومتحطيهوش صورة على الموبايل نفسه.</li>
      <li>البرنامج مش هيعرضه تاني، بس تقدري تعملي كود جديد من هنا.</li>
    </ul>
    <label class="toggle"><span><b>كتبته في مكان أمان</b></span><span class="sw"><input type="checkbox" id="ok"><i></i></span></label>
    <div class="modal__acts" style="margin-top:12px"><button class="btn btn--gold" data-ok disabled>تمام</button></div>`,
  (box, done) => {
    // متتقفلش بالغلط (Esc أو دوسة برّه) قبل ما تأكد إنها كتبت الكود
    const dlg = $('#modal');
    dlg.onclick = null;
    dlg.oncancel = (e) => e.preventDefault();
    $('#cp', box).onclick = async () => { try { await navigator.clipboard.writeText(code); toast('اتنسخ'); } catch { toast('انسخيه بإيدك', 'info'); } };
    $('#ok', box).onchange = (e) => { $('[data-ok]', box).disabled = !e.target.checked; };
    $('[data-ok]', box).onclick = () => done(true);
  });
}

// ---------- القايمة ----------
async function list(el, navigate) {
  title = 'الموظفين';
  const me = user();
  const log = (await db.all('log')).filter((l) => l.byId).sort((a, b) => b.at - a.at);
  const lastOf = (id) => log.find((l) => l.byId === id);
  const all = [...people()].sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : (a.active === false) - (b.active === false) || a.createdAt - b.createdAt));
  const groupsOf = (u) => (u.role === 'owner' ? PERMS : PERMS.filter((g) => g.items.some(([p]) => u.perms.includes(p))));
  const lock$ = autoLock();

  el.innerHTML = `
  <div class="head">
    <div><h1>الموظفين</h1><p>${all.length} ${all.length === 1 ? 'حساب' : 'حسابات'} · البرنامج بيقفل لوحده ${lock$ ? `بعد ${lock$} دقيقة من غير استخدام` : '— القفل التلقائي مقفول'}</p></div>
    <div class="head__acts"><a class="btn btn--gold" href="#/staff/new">${icon('plus')}موظفة جديدة</a></div>
  </div>
  ${tabBar([['team', 'الفريق', 'users', all.length], ['safe', 'الأمان', 'lock'], ['log', 'السجل', 'clock']])}
  <div class="sgrid" data-pane="team">${all.map((u) => {
    const pre = u.role === 'owner' ? null : presetOf(u.perms);
    const l = lastOf(u.id);
    return `<a class="scard st${u.role === 'owner' ? ' scard--owner' : ''}${u.active === false ? ' is-off' : ''}" href="#/staff/${u.role === 'owner' ? '' : u.id}" ${u.role === 'owner' ? 'data-owner' : ''}>
      ${avatar(u, 'ava--lg')}
      <div class="scard__b">
        <b>${esc(u.name)}${u.id === me.id ? ' <small class="hint">(إنتي)</small>' : ''}</b>
        <span class="pill ${u.role === 'owner' ? 't-gold' : u.active === false ? 't-bad' : 't-mute'}">${u.role === 'owner' ? 'صاحبة المحل' : u.active === false ? 'موقوفة' : pre ? pre.label : `${u.perms.length} صلاحية`}</span>
        <small class="hint">${l ? `آخر حاجة: ${esc(l.text)} · ${when(l.at)}` : `آخر دخول: ${when(u.lastAt)}`}</small>
        <span class="scard__g">${groupsOf(u).map((g) => `<i title="${esc(g.g)}">${icon(g.icon)}</i>`).join('')}${u.role !== 'owner' && !u.perms.length ? '<small class="hint">بتتفرج بس</small>' : ''}</span>
      </div>
      ${u.role === 'owner' ? '' : `<span class="scard__go">${icon('back')}</span>`}
    </a>`; }).join('')}
    <a class="scard scard--add st" href="#/staff/new">${icon('plus')}<b>ضيفي موظفة</b><small class="hint">اسم ورقم سري وصلاحيات</small></a>
  </div>

  <div class="set-g" data-pane="safe">
    <section class="card st stack" style="gap:12px">
      <h2 class="sec" style="margin:0">${icon('lock')}الأمان</h2>
      <div class="f"><label for="al">البرنامج يقفل لوحده بعد</label>
        <select class="in" id="al">${[[2, 'دقيقتين'], [5, '5 دقايق'], [10, '10 دقايق'], [30, 'نص ساعة'], [60, 'ساعة'], [0, 'ميقفلش لوحده']].map(([v, l]) => `<option value="${v}"${v === lock$ ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <span class="hint">على الموبايل خليها قصيرة. لو حد ساب البرنامج مفتوح، بيقفل لوحده.</span></div>
      <div class="acts-row">
        <button class="btn btn--ghost btn--sm" id="mypin">${icon('key')}غيّري رقمك السري</button>
        <button class="btn btn--ghost btn--sm" id="rec">${icon('shield')}كود استرجاع جديد</button>
        <button class="btn btn--dark btn--sm" id="lk">${icon('lock')}قفّلي دلوقتي</button>
      </div>
      ${all.length === 1 && !connected() ? `<p class="hint" style="margin:0">إنتي لوحدك ومفيش سحابة؟ تقدري تشيلي الرقم السري والبرنامج يفتح على طول. <button type="button" class="lock__link" id="nopin">شيلي الرقم السري</button></p>` : ''}
      <div class="recbox ${acctRecovery() ? 'is-on' : ''}">
        ${icon('shield')}
        <div><b>لو نسيتي رقمك السري</b>
          <span class="hint">${acctRecovery() ? `تقدري ترجعي بإيميل وباسورد حساب المحل (${esc(acctRecovery())}).` : connected() ? 'اربطيه بحساب المحل، فترجعي بالإيميل والباسورد بدل الكود.' : 'دلوقتي بكود الاسترجاع بس. لما تربطي البرنامج بالسحابة، تقدري ترجعي بحساب المحل.'}</span></div>
        ${connected() ? `<button class="btn btn--ghost btn--sm" id="bind">${acctRecovery() ? 'حدّثيه' : 'اربطيه'}</button>` : ''}
      </div>
    </section>
    <section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('info')}الحماية بتغطي إيه</h2>
      <p style="margin:0"><b>متشفر بجد:</b> صور البطايق ومفتاح GitHub. محدش يفتحهم غير اللي معاها الصلاحية، حتى لو حد فتح ملفات المتصفح.</p>
      <p style="margin:0"><b>ممنوع من الشاشات والزراير:</b> الفلوس، المسح، الإلغاء، الإعدادات… الموظفة مش هتلاقيهم أصلاً.</p>
      <p class="hint" style="margin:0">${connected() ? 'والسيرفر نفسه بيراجع الصلاحيات، فاللي ملهاش صلاحية متقدرش تعدّل حتى من برة البرنامج.' : 'لما تربطي المحل بالسحابة، السيرفر كمان بيراجع الصلاحيات.'}</p>
    </section>
  </div>

  <section class="card st" data-pane="log">
    <h2 class="sec">${icon('clock')}آخر حاجات حصلت <small>باسم اللي عملتها</small></h2>
    <div class="log">${log.slice(0, 40).map((l) => `<div><span><b>${esc(l.by)}</b> · ${esc(l.text)}</span><time>${when(l.at)}</time></div>`).join('') || '<p class="hint">لسه مفيش حاجة.</p>'}</div>
  </section>`;
  stagger(el);
  tabs(el, 'staff', askedTab());
  $('[data-owner]', el)?.addEventListener('click', (e) => { e.preventDefault(); toast('صاحبة المحل معاها كل الصلاحيات', 'info'); });
  $('#al', el).onchange = async (e) => { await setAutoLock(e.target.value); toast('اتحفظ'); list(el, navigate); };
  $('#mypin', el).onclick = () => changePinModal();
  $('#rec', el).onclick = async () => {
    if (!(await confirmBox('تعملي كود استرجاع جديد؟', 'الكود القديم هيبطل يشتغل خالص.', { ok: 'اعملي كود جديد', tone: 'gold' }))) return;
    await showCode(await newRecoveryCode(), false);
  };
  $('#lk', el).onclick = () => lock();
  $('#nopin', el)?.addEventListener('click', async () => {
    if (!(await confirmBox('تشيلي الرقم السري؟', 'البرنامج هيفتح لأي حد ماسك الجهاز من غير رقم، وصور البطايق هتتحفظ على الجهاز من غير تشفير. تقدري ترجعي تحميه في أي وقت من هنا.', { ok: 'كمّلي', tone: 'gold' }))) return;
    if (await askPin('اكتبي رقمك السري عشان تشيليه', (pin) => disableProtection(pin, connected()))) { toast('اتشال. البرنامج بيفتح من غير رقم دلوقتي'); navigate(''); }
  });
  $('#bind', el)?.addEventListener('click', async () => {
    const ok = await modal(`<h3 class="modal__t">${icon('shield')} الاسترجاع بحساب المحل</h3>
      <p class="modal__p">اكتبي باسورد حساب المحل. لو نسيتي رقمك السري بعد كده، ترجعي بيه (حتى من غير نت). لو غيّرتي باسورد الحساب، ارجعي هنا وحدّثيه.</p>
      <div class="stack" style="gap:12px">
        <div class="f"><label for="be">الإيميل</label><input class="in in--ltr" id="be" type="email" value="${esc(cloudInfo()?.email || '')}" autocomplete="username"></div>
        <div class="f"><label for="bw">الباسورد</label><input class="in in--ltr" id="bw" type="password" autocomplete="current-password"></div>
        <p class="hint bad" id="bm" style="margin:0;min-height:1.3em"></p>
      </div>
      <div class="modal__acts"><button class="btn btn--gold" data-ok>اربطيه</button><button class="btn btn--ghost" data-no>لأ</button></div>`, (box, done) => {
      setTimeout(() => $('#bw', box).focus(), 30);
      $('[data-no]', box).onclick = () => done(false);
      $('[data-ok]', box).onclick = async () => {
        const b = $('[data-ok]', box); b.disabled = true; b.textContent = 'بتأكد…';
        try { await checkOwnerLogin($('#be', box).value, $('#bw', box).value); await bindAccount($('#be', box).value, $('#bw', box).value); done(true); }
        catch (err) { $('#bm', box).textContent = err.message; b.disabled = false; b.textContent = 'اربطيه'; }
      };
    });
    if (ok) { toast('تمام، الاسترجاع بقى بحساب المحل'); list(el, navigate); }
  });
}

// ---------- موظفة (جديدة أو تعديل) ----------
async function member(el, u, navigate) {
  const isNew = !u;
  if (!isNew && (!u || u.role === 'owner')) { navigate('staff'); return; }
  title = isNew ? 'موظفة جديدة' : u.name;
  const perms = new Set(isNew ? PRESETS[0].perms : u.perms);
  let active = isNew ? true : u.active !== false;
  const acts = isNew ? [] : (await db.all('log')).filter((l) => l.byId === u.id || (l.kind === 'staff' && l.ref === u.id)).sort((a, b) => b.at - a.at).slice(0, 15);

  el.innerHTML = `
  <a class="crumb" href="#/staff">${icon('back')}الموظفين</a>
  <div class="head"><div><h1>${isNew ? 'موظفة جديدة' : esc(u.name)}</h1><p>${isNew ? 'اكتبي اسمها واختاري لها رقم سري، وقوليلها عليه.' : `آخر دخول: ${when(u.lastAt)}`}</p></div></div>
  <div class="form">
    <div class="stack">
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">${icon('users')}البيانات</h2>
        <div class="f"><label for="sn">الاسم</label><input class="in" id="sn" value="${esc(u?.name || '')}" placeholder="الاسم اللي هيظهر في شاشة الدخول" autocomplete="off"></div>
        ${isNew ? `${pinFields('sp', 'رقمها السري')}<p class="hint" style="margin:0">قوليلها على الرقم بنفسك، وهي تقدر تغيّره بعد كده من حسابها.</p>`
          : `<button class="btn btn--ghost btn--sm" id="rp" style="justify-self:start">${icon('key')}نسيت رقمها؟ اعملي لها رقم جديد</button>`}
        ${isNew ? '' : `<label class="toggle"><span><b>الحساب شغال</b><small>لو قفلتيه مش هتقدر تدخل، وكل اللي عملته بيفضل متسجل</small></span><span class="sw"><input type="checkbox" id="sa"${active ? ' checked' : ''}><i></i></span></label>`}
      </section>
      ${isNew ? '' : `<section class="card st">
        <h2 class="sec">${icon('clock')}آخر حاجات عملتها</h2>
        <div class="log">${acts.map((l) => `<div><span>${esc(l.text)}</span><time>${when(l.at)}</time></div>`).join('') || '<p class="hint">لسه معملتش حاجة.</p>'}</div>
      </section>
      <button class="btn btn--ghost st" id="sd" style="color:var(--bad);justify-self:start">${icon('trash')}امسحي الحساب</button>`}
    </div>

    <div class="stack">
      <section class="card st stack" style="gap:14px">
        <h2 class="sec" style="margin:0">${icon('shield')}الصلاحيات <small id="pc"></small></h2>
        <div><span class="lbl hint" style="display:block;margin-bottom:8px">ابدئي من شكل جاهز وعدّلي عليه</span>
          <div class="chips" id="pre">${PRESETS.map((p) => `<button type="button" class="chip" data-pre="${p.id}" title="${esc(p.hint)}">${esc(p.label)}</button>`).join('')}<button type="button" class="chip" data-pre="none">تتفرج بس</button></div>
          <p class="hint" id="pre-h" style="margin:8px 0 0;min-height:1.3em"></p></div>
        <div class="pgroups">${PERMS.map((g) => `<div class="pg">
          <div class="pg__h">${icon(g.icon)}<b>${esc(g.g)}</b><button type="button" class="pg__all" data-all="${esc(g.g)}"></button></div>
          ${g.items.map(([p, l, h]) => `<label class="toggle toggle--sm"><span><b>${esc(l)}</b>${h ? `<small>${esc(h)}</small>` : ''}</span><span class="sw"><input type="checkbox" data-p="${p}"><i></i></span></label>`).join('')}
        </div>`).join('')}</div>
        <p class="hint" style="margin:0">الحاجات اللي مش معاها مش هتظهرلها خالص في البرنامج. الفساتين والحجوزات بتشوفهم كلها، بس بتتفرج لو مفيش صلاحية تعديل.</p>
      </section>
    </div>
  </div>
  <div class="savebar"><span class="savebar__msg" id="msg">${isNew ? 'حساب جديد لسه متحفظش' : 'مفيش تعديلات'}</span><button class="btn btn--gold" id="save">${icon('check')}${isNew ? 'ضيفي الحساب' : 'احفظي'}</button></div>`;
  stagger(el);

  const dirty = () => { $('#msg', el).innerHTML = '<span class="dirty-dot"></span>في تعديلات لسه متحفظتش'; };
  function paint() {
    $$('[data-p]', el).forEach((c) => { c.checked = perms.has(c.dataset.p); });
    $$('[data-all]', el).forEach((b) => { const g = PERMS.find((x) => x.g === b.dataset.all); const on = g.items.every(([p]) => perms.has(p)); b.textContent = on ? 'شيلي الكل' : 'الكل'; b.dataset.on = on ? '1' : ''; });
    const pre = presetOf(perms);
    $$('[data-pre]', el).forEach((b) => b.classList.toggle('is-on', b.dataset.pre === (pre?.id || (perms.size ? '' : 'none'))));
    $('#pre-h', el).textContent = pre ? pre.hint : perms.size ? 'صلاحيات مخصوصة' : 'تشوف الفساتين والحجوزات بس، من غير ما تعدّل حاجة';
    $('#pc', el).textContent = `${perms.size} من ${ALL.length}`;
  }
  paint();
  el.addEventListener('change', (e) => {
    const p = e.target.dataset.p;
    if (p) { e.target.checked ? perms.add(p) : perms.delete(p); paint(); dirty(); }
    if (e.target.id === 'sa') { active = e.target.checked; dirty(); }
  });
  el.addEventListener('input', (e) => { if (e.target.id === 'sn') dirty(); });
  el.addEventListener('click', async (e) => {
    const pr = e.target.closest('[data-pre]');
    if (pr) { perms.clear(); (PRESETS.find((x) => x.id === pr.dataset.pre)?.perms || []).forEach((p) => perms.add(p)); paint(); dirty(); return; }
    const all = e.target.closest('[data-all]');
    if (all) { const g = PERMS.find((x) => x.g === all.dataset.all); g.items.forEach(([p]) => (all.dataset.on ? perms.delete(p) : perms.add(p))); paint(); dirty(); return; }
    if (e.target.closest('#rp')) {
      const ok = await modal(`<h3 class="modal__t">${icon('key')} رقم سري جديد لـ ${esc(u.name)}</h3>
        <p class="modal__p">الرقم القديم هيبطل يشتغل. قوليلها على الجديد بنفسك.</p>
        ${pinFields('np', 'الرقم الجديد')}<p class="hint bad" id="nm" style="margin:8px 0 0;min-height:1.3em"></p>
        <div class="modal__acts"><button class="btn btn--gold" data-ok>غيّري</button><button class="btn btn--ghost" data-no>لأ</button></div>`, (box, done) => {
        $('#np1', box).focus();
        $('[data-no]', box).onclick = () => done(false);
        $('[data-ok]', box).onclick = async () => { const p = readPins(box, 'np'); if (p.error) { $('#nm', box).textContent = p.error; return; } try { await resetPin(u.id, p.pin); done(true); } catch (err) { $('#nm', box).textContent = err.message; } };
      });
      if (ok) toast(`اتعمل رقم جديد لـ ${u.name}`);
      return;
    }
    if (e.target.closest('#sd')) {
      if (!(await confirmBox(`تمسحي حساب ${u.name}؟`, 'مش هتقدر تدخل تاني. كل اللي عملته هيفضل متسجل باسمها. لو ممكن ترجع، الأحسن تقفلي الحساب بس.', { ok: 'امسحي' }))) return;
      try { await removeStaff(u.id); toast('الحساب اتمسح'); navigate('staff'); } catch (err) { toast(err.message, 'bad', 4000); }
      return;
    }
    if (e.target.closest('#save')) {
      const name = $('#sn', el).value.trim();
      if (!name) { toast('اكتبي الاسم', 'bad'); $('#sn', el).focus(); return; }
      const b = $('#save', el); b.disabled = true;
      try {
        if (isNew) {
          const p = readPins(el, 'sp'); if (p.error) { toast(p.error, 'bad', 3500); b.disabled = false; return; }
          const nu = await addStaff({ name, perms: [...perms], pin: p.pin });
          toast(`اتعمل حساب ${nu.name}. قوليلها على رقمها السري`, 'ok', 4000);
        } else {
          const had = u.perms.filter((p) => !perms.has(p));
          await updateStaff(u.id, { name, perms: [...perms], active });
          toast(had.length ? `اتحفظ. ${had.length > 1 ? 'الصلاحيات اللي اتشالت' : `"${permLabel(had[0])}"`} مبقتش معاها` : 'اتحفظ');
        }
        navigate('staff');
      } catch (err) { toast(err.message, 'bad', 4000); b.disabled = false; }
    }
  });
}
