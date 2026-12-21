// السحابة: ربط البرنامج بـ Supabase عشان كل الأجهزة تبقى على نفس البيانات.
import { esc, icon, $, toast, confirmBox, stagger } from '../ui.js';
import { enabled, isOwner, vaultOpen, people } from '../auth.js';
import { askPin, avatar } from '../lock.js';
import { connected, cloudInfo, onCloud, testProject, createShop, linkDevice, unlink, syncNow, account, msg, shopBlocked, PROJECT } from '../cloud.js';

export let title = 'السحابة';
const when = (t) => (t ? new Date(t).toLocaleString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }) : '—');

export async function render(el, params, { navigate }) {
  if (connected()) return status(el, navigate);
  return setup(el, navigate);
}

// ---------- لسه مش متوصلة ----------
function setup(el, navigate) {
  title = 'السحابة';
  const ready = enabled() && isOwner();
  el.innerHTML = `
  <div class="head"><div><h1>السحابة</h1><p>الموبايل والكمبيوتر والتابلت كلهم على نفس البيانات، وإنتي تتابعي المحل من أي مكان.</p></div></div>
  <div class="form">
    <section class="card st sx-hero cl-hero">
      <span class="sx-hero__ic">${icon('cloud')}</span>
      <h2>البيانات دلوقتي على الجهاز ده بس</h2>
      <ul class="sx-feat">
        <li style="--i:0">${icon('devices')}<span><b>كل الأجهزة متزامنة</b><small>أي حجز أو دفعة بتبان على الأجهزة التانية في ثواني</small></span></li>
        <li style="--i:1">${icon('wifi')}<span><b>بيشتغل من غير نت</b><small>وأول ما النت يرجع بيرفع كل اللي اتعمل</small></span></li>
        <li style="--i:2">${icon('shield')}<span><b>الصلاحيات على السيرفر نفسه</b><small>اللي ملهاش صلاحية متقدرش تعدّل حتى لو حاولت من برة البرنامج</small></span></li>
        <li style="--i:3">${icon('eyeOff')}<span><b>صور البطايق بتترفع متشفرة</b><small>ولا حتى Supabase نفسه يقدر يفتحها</small></span></li>
      </ul>
    </section>

    <section class="card st stack" style="gap:14px">
      <h2 class="sec" style="margin:0">${icon('key')}بيانات المشروع على Supabase</h2>
      <p class="hint" style="margin:0">مشروع المحل متحط جاهز. غيّريه بس لو عملتي مشروع تاني.</p>
      <details class="cl-how"><summary>ألاقيهم فين؟</summary>
        <ol>
          <li>افتحي مشروعك على <b>supabase.com</b></li>
          <li>من فوق دوسي <b>Connect</b> (أو Project Settings ← API Keys)</li>
          <li>انسخي <b>Project URL</b> و <b>anon / publishable key</b></li>
        </ol>
        <p class="hint">المفتاح ده عام ومعمول عشان يتحط في البرامج. <b>متحطيش</b> الـ service_role / secret key هنا أبداً.</p>
      </details>
      <div class="f"><label for="cu">Project URL</label><input class="in ltr" id="cu" value="${PROJECT.url}" placeholder="https://xxxx.supabase.co" autocomplete="off" spellcheck="false"></div>
      <div class="f"><label for="ck">anon / publishable key</label><input class="in ltr" id="ck" value="${PROJECT.key}" placeholder="eyJ… أو sb_publishable_…" autocomplete="off" spellcheck="false"></div>
    </section>

    <div class="cl-two">
      <section class="card st stack cl-opt" style="gap:12px">
        <span class="cl-opt__n">1</span>
        <h2 class="sec" style="margin:0">${icon('star')}أول جهاز: اربطي المحل</h2>
        <p class="hint" style="margin:0">مرة واحدة بس. كل اللي على الجهاز ده بيترفع، وبيتعمل حساب على السيرفر لكل موظفة بصلاحياتها.</p>
        ${ready ? `
        <div class="f"><label for="cn">اسم المحل</label><input class="in" id="cn" maxlength="80" autocomplete="organization" placeholder="مثلاً: أتيليه نور"></div>
        <div class="f"><label for="ce">إيميلك</label><input class="in ltr" id="ce" type="email" autocomplete="username" placeholder="name@gmail.com"></div>
        <div class="f"><label for="cp">باسورد للسحابة</label><input class="in ltr" id="cp" type="password" autocomplete="new-password" placeholder="10 حروف وأرقام على الأقل"></div>
        <div class="f"><label for="cp2">اكتبيه تاني</label><input class="in ltr" id="cp2" type="password" autocomplete="new-password"></div>
        <p class="hint" style="margin:0">ده غير رقمك السري. هتحتاجيه بس لما تربطي جهاز جديد.</p>
        <p class="hint bad" id="cm" style="margin:0;min-height:1.3em"></p>
        <button class="btn btn--gold btn--lg" id="mk">${icon('cloud')}اربطي المحل بالسحابة</button>`
        : `<div class="callout"><span>${icon('lock')}</span><div>${enabled() ? 'دي لصاحبة المحل بس.' : 'الأول لازم تحمي البرنامج برقم سري، عشان الصلاحيات تتنقل للسيرفر.'}</div></div>
        ${enabled() ? '' : `<a class="btn btn--dark" href="#/staff">${icon('shield')}احمي البرنامج</a>`}`}
      </section>

      <section class="card st stack cl-opt" style="gap:12px">
        <span class="cl-opt__n">2</span>
        <h2 class="sec" style="margin:0">${icon('devices')}جهاز جديد: اربطيه بالمحل</h2>
        <p class="hint" style="margin:0">لو المحل متربط قبل كده من جهاز تاني. ادخلي بإيميل صاحبة المحل، والجهاز ده بيجيب كل البيانات.</p>
        <div class="f"><label for="le">إيميل صاحبة المحل</label><input class="in ltr" id="le" type="email" autocomplete="username"></div>
        <div class="f"><label for="lp">باسورد السحابة</label><input class="in ltr" id="lp" type="password" autocomplete="current-password"></div>
        <div class="callout callout--warn"><span>${icon('alert')}</span><div>اللي على الجهاز ده دلوقتي هيتمسح ويتبدل ببيانات المحل.</div></div>
        <p class="hint bad" id="lm" style="margin:0;min-height:1.3em"></p>
        <button class="btn btn--dark btn--lg" id="ln">${icon('devices')}اربطي الجهاز ده</button>
      </section>
    </div>
  </div>`;
  stagger(el);

  const project = async (out) => {
    try { return await testProject($('#cu', el).value, $('#ck', el).value); }
    catch (e) { out.textContent = e.message; return null; }
  };
  const busy = (b, t) => { b.disabled = true; b.dataset.t = b.innerHTML; b.innerHTML = `<span class="spin"></span>${t}`; };
  const idle = (b) => { b.disabled = false; b.innerHTML = b.dataset.t; };

  $('#mk', el)?.addEventListener('click', async () => {
    const out = $('#cm', el), b = $('#mk', el);
    out.textContent = '';
    const email = $('#ce', el).value.trim(), pw = $('#cp', el).value;
    const shopName = $('#cn', el).value.trim();
    if (!shopName) { out.textContent = 'اكتبي اسم المحل'; $('#cn', el).focus(); return; }
    if (!/^\S+@\S+\.\S+$/.test(email)) { out.textContent = 'اكتبي إيميل صح'; return; }
    if (pw.length < 10) { out.textContent = 'الباسورد لازم 10 حروف على الأقل'; return; }
    if (pw !== $('#cp2', el).value) { out.textContent = 'الباسوردين مش زي بعض'; return; }
    if (!vaultOpen() && !(await askPin('عشان تعملي حسابات الموظفين على السحابة'))) return;
    busy(b, 'بتأكد من المشروع…');
    const p = await project(out);
    if (!p) return idle(b);
    try {
      b.innerHTML = '<span class="spin"></span>بعمل المحل والحسابات…';
      await createShop({ ...p, email, password: pw, shopName });
      toast(shopBlocked() === 'pending' ? 'المحل اتسجل ومستني الموافقة. البيانات محفوظة على الجهاز وهتترفع أول ما يتوافق عليه' : 'المحل اتربط بالسحابة. البيانات بتترفع دلوقتي', 'info', 6000);
      render(el, [], { navigate });
    } catch (e) { out.textContent = msg(e); idle(b); }
  });

  $('#ln', el).addEventListener('click', async () => {
    const out = $('#lm', el), b = $('#ln', el);
    out.textContent = '';
    const email = $('#le', el).value.trim(), pw = $('#lp', el).value;
    if (!email || !pw) { out.textContent = 'اكتبي الإيميل والباسورد'; return; }
    if (!(await confirmBox('تربطي الجهاز ده بالمحل؟', 'كل اللي على الجهاز ده دلوقتي هيتمسح، وهيتبدل ببيانات المحل من السحابة.', 'اربطي'))) return;
    busy(b, 'بتأكد من المشروع…');
    const p = await project(out);
    if (!p) return idle(b);
    try {
      await linkDevice({ ...p, email, password: pw }, (s) => { b.innerHTML = `<span class="spin"></span>${s}…`; });
      toast('الجهاز اتربط. كل واحدة تدخل برقمها السري');
      setTimeout(() => location.reload(), 600);
    } catch (e) { out.textContent = msg(e); idle(b); }
  });
}

// ---------- متوصلة ----------
const PH = {
  syncing: ['بيزامن دلوقتي', 'is-busy'],
  synced: ['كله متزامن', 'is-ok'],
  offline: ['من غير نت', 'is-off'],
  login: ['مستني حد يدخل برقمه السري', 'is-off'],
  pending: ['المحل مستني الموافقة', 'is-off'],
  suspended: ['المحل موقوف', 'is-bad'],
  error: ['المزامنة واقفة', 'is-bad'],
  off: ['مش متوصلة', 'is-off'],
};

function status(el, navigate) {
  title = 'السحابة';
  const info = cloudInfo();
  el.innerHTML = `
  <div class="head"><div><h1>السحابة</h1><p>${esc(info.shopName || 'المحل')} · متربط بـ Supabase</p></div>
    <div class="head__acts"><button class="btn btn--gold" id="now">${icon('refresh')}زامني دلوقتي</button></div></div>
  <div class="form">
    <section class="card st cl-state" id="state"></section>
    <section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('users')}حسابات السيرفر</h2>
      <p class="hint" style="margin:0">كل واحدة ليها حساب على السيرفر بنفس صلاحياتها. بيتعمل ويتحدث لوحده لما تغيّري حاجة في شاشة الموظفين.</p>
      <div class="cl-team">${people().map((u) => `<div class="cl-mem">${avatar(u, 'ava--sm')}<b>${esc(u.name)}</b>${u.active === false ? `<span class="pill">${icon('lock')}موقوف</span>` : u.cloud && !u.cloud.stale ? `<span class="pill pill--ok">${icon('check')}جاهز</span>` : `<span class="pill pill--warn">${icon('clock')}${isOwner() ? 'هيتعمل أول ما النت يكون موجود' : 'مستني صاحبة المحل'}</span>`}</div>`).join('')}</div>
    </section>
    <section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('devices')}جهاز جديد؟</h2>
      <p style="margin:0">افتحي البرنامج على الجهاز الجديد، وادخلي على <b>السحابة</b> ← <b>جهاز جديد</b>، واكتبي بيانات المشروع وإيميلك (${esc(info.email || '')}) والباسورد. بعد كده كل الموظفين يدخلوا عليه بأرقامهم.</p>
      <p class="hint" style="margin:0">Project URL: <span class="ltr">${esc(info.url)}</span></p>
    </section>
    <section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('image')}المساحة</h2>
      <p style="margin:0">الخطة المجانية فيها 1 جيجا للصور (حوالي 400 صورة فستان) و500 ميجا للبيانات. الأصل الكامل لكل صورة بيفضل على الجهاز اللي اتصورت منه، والأجهزة التانية بتاخد أكبر نسخة (بنفس جودة الزوم على الموقع).</p>
    </section>
    ${isOwner() ? `<section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('alert')}فصل الجهاز ده</h2>
      <p class="hint" style="margin:0">الجهاز بيبطّل يزامن، والبيانات اللي عليه بتفضل. الأجهزة التانية مبتتأثرش.</p>
      <button class="btn btn--ghost" id="un" style="justify-self:start">افصلي الجهاز ده</button>
    </section>` : ''}
  </div>`;
  stagger(el);
  $('#now', el).onclick = () => { syncNow(); toast('بزامن…'); };
  $('#un', el)?.addEventListener('click', async () => {
    if (!(await confirmBox('تفصلي الجهاز ده عن السحابة؟', 'التعديلات اللي هتتعمل عليه بعد كده مش هتوصل للأجهزة التانية.', 'افصلي'))) return;
    await unlink();
    toast('الجهاز اتفصل عن السحابة');
    render(el, [], { navigate });
  });
  const off = onCloud((s) => {
    const box = $('#state', el);
    if (!box) return;
    const [t, cls] = PH[s.phase] || PH.off;
    const a = account();
    box.innerHTML = `
      <div class="cl-orb ${cls}"><i></i>${icon('cloud')}</div>
      <div class="cl-state__b">
        <b>${t}</b>
        <small>آخر مزامنة: ${when(s.last)}${a ? ` · داخلة على السيرفر: ${esc(people().find((u) => u.id === a.staffId)?.name || '')}` : ''}</small>
        <div class="cl-nums">
          <span><b>${s.pending}</b>تعديل لسه هيترفع</span>
          ${s.waiting ? `<span><b>${s.waiting}</b>مستنيين صاحبتهم تدخل</span>` : ''}
        </div>
        ${s.error ? `<p class="hint bad" style="margin:6px 0 0">${esc(s.error)}</p>` : ''}
        ${s.note ? `<p class="hint" style="margin:6px 0 0">${esc(s.note)}</p>` : ''}
      </div>`;
  });
  return off;
}
