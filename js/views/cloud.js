// السحابة: ربط البرنامج بـ Supabase عشان كل الأجهزة تبقى على نفس البيانات.
import { esc, icon, $, toast, confirmBox, stagger } from '../ui.js';
import { enabled, isOwner, vaultOpen, people, usesPassword } from '../auth.js';
import { askPin, avatar } from '../lock.js';
import { connected, cloudInfo, onCloud, unlink, syncNow, account } from '../cloud.js';
import { showEntry } from '../entry.js';

export let title = 'السحابة';
const when = (t) => (t ? new Date(t).toLocaleString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }) : '—');

export async function render(el, params, { navigate }) {
  if (connected()) return status(el, navigate);
  return setup(el, navigate);
}

// ---------- لسه مش متوصلة ----------
function setup(el, navigate) {
  title = 'السحابة';
  el.innerHTML = `
  <div class="head"><div><h1>السحابة</h1><p>الموبايل والكمبيوتر والتابلت كلهم على نفس البيانات، وإنتي تتابعي المحل من أي مكان.</p></div></div>
  <div class="stack">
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

    <section class="card st stack" style="gap:12px">
      <h2 class="sec" style="margin:0">${icon('user')}اعملي حساب للمحل</h2>
      <p style="margin:0">يوزر وباسورد، وبيهم تدخلي من أي جهاز وكل البيانات تنزل عليه. اللي على الجهاز ده دلوقتي بيترفع على حسابك.</p>
      ${isOwner() ? `<button class="btn btn--gold btn--lg" id="mk">${icon('user')}اعملي الحساب</button>` : `<div class="callout"><span>${icon('lock')}</span><div>دي لصاحبة المحل بس.</div></div>`}
      <p class="hint" style="margin:0">عندك حساب من جهاز تاني؟ اخرجي من صفحة <a href="#/me">حسابي</a>، وادخلي بيه من شاشة الدخول.</p>
    </section>
  </div>`;
  stagger(el);
  $('#mk', el)?.addEventListener('click', () => newAccount());
}

// بتفتح شاشة الدخول نفسها على "حساب جديد"، وبيانات الجهاز زي ما هي
export async function newAccount() {
  if (enabled() && !vaultOpen() && !(await askPin('عشان تعملي الحساب'))) return;
  showEntry({ view: 'new', back: { text: 'البرنامج', go: () => {} } });
}

// ---------- متوصلة ----------
const PH = {
  syncing: ['بيزامن دلوقتي', 'is-busy'],
  synced: ['كله متزامن', 'is-ok'],
  offline: ['من غير نت', 'is-off'],
  login: ['مستني حد يدخل', 'is-off'],
  pending: ['المحل مستني الموافقة', 'is-off'],
  suspended: ['المحل موقوف', 'is-bad'],
  error: ['المزامنة واقفة', 'is-bad'],
  off: ['مش متوصلة', 'is-off'],
};

// حساب الموظفة على السيرفر لسه ماتعملش: بنقول السبب الحقيقي، مش "مستني النت" والنت شغال
const noAcct = (u) => u.active !== false && (!u.cloud || u.cloud.stale);
function whyWait(s) {
  if (!isOwner()) return 'مستني صاحبة المحل';
  if (s.phase === 'offline' || !navigator.onLine) return 'هيتعمل أول ما النت يرجع';
  if (s.phase === 'pending' || s.phase === 'suspended') return 'مستني الموافقة على المحل';
  if (!vaultOpen()) return usesPassword() ? 'مستني الباسورد بتاعك' : 'مستني رقمك السري';
  return s.error ? 'ماتعملش، هيتجرب تاني' : 'بيتعمل دلوقتي';
}
function teamHTML(s) {
  const ask = isOwner() && !vaultOpen() && navigator.onLine && !['offline', 'pending', 'suspended'].includes(s.phase) && people().some(noAcct);
  return people().map((u) => `<div class="cl-mem">${avatar(u, 'ava--sm')}<b>${esc(u.name)}</b>${u.active === false ? `<span class="pill">${icon('lock')}موقوف</span>` : noAcct(u) ? `<span class="pill pill--warn">${icon('clock')}${whyWait(s)}</span>` : `<span class="pill pill--ok">${icon('check')}جاهز</span>`}</div>`).join('')
    + (ask ? `<div class="cl-need"><span>في حسابات لسه ماتعملتش على السيرفر، والبرنامج محتاج يتأكد إنك إنتي.</span><button type="button" class="btn btn--dark btn--sm" id="cl-un">${icon('key')}${usesPassword() ? 'اكتبي الباسورد' : 'اكتبي الرقم السري'}</button></div>` : '');
}

function status(el, navigate) {
  title = 'السحابة';
  const info = cloudInfo();
  el.innerHTML = `
  <div class="head"><div><h1>السحابة</h1><p>${esc(info.shopName || 'المحل')} · متربط بـ Supabase</p></div>
    <div class="head__acts"><button class="btn btn--gold" id="now">${icon('refresh')}زامني دلوقتي</button></div></div>
  <div class="flow">
    <section class="card st cl-state" id="state"></section>
    <section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('users')}حسابات السيرفر</h2>
      <p class="hint" style="margin:0">كل واحدة ليها حساب على السيرفر بنفس صلاحياتها. بيتعمل ويتحدث لوحده لما تغيّري حاجة في شاشة الموظفين.</p>
      <div class="cl-team" id="team"></div>
    </section>
    <section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('devices')}جهاز جديد؟</h2>
      <ol class="steps"><li><span>افتحي البرنامج على الجهاز الجديد.</span></li><li><span>في أول شاشة اكتبي اليوزر <b class="ltr">${esc(info.email || '')}</b> والباسورد.</span></li>${people().length > 1 ? '<li><span>وبعدها كل موظفة تدوس على اسمها وتكتب رقمها.</span></li>' : ''}</ol>
    </section>
    <details class="card st fold"><summary>المساحة وبيانات المشروع</summary>
      <p style="margin:0">الخطة المجانية فيها 1 جيجا للصور (حوالي 400 صورة فستان) و500 ميجا للبيانات. الأصل الكامل لكل صورة بيفضل على الجهاز اللي اتصورت منه.</p>
      <p class="hint" style="margin:8px 0 0">Project URL: <span class="ltr">${esc(info.url)}</span></p></details>
    ${isOwner() ? `<section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('alert')}فصل الجهاز ده</h2>
      <p class="hint" style="margin:0">الجهاز بيبطّل يزامن، والبيانات اللي عليه بتفضل. الأجهزة التانية مبتتأثرش.</p>
      <button class="btn btn--ghost" id="un" style="justify-self:start">افصلي الجهاز ده</button>
    </section>` : ''}
  </div>`;
  stagger(el);
  $('#now', el).onclick = () => { syncNow(); toast('بزامن…'); };
  $('#team', el).addEventListener('click', async (e) => {
    if (!e.target.closest('#cl-un')) return;
    if (await askPin('عشان حسابات الموظفين تتعمل على السيرفر')) syncNow();
  });
  $('#un', el)?.addEventListener('click', async () => {
    if (!(await confirmBox('تفصلي الجهاز ده عن السحابة؟', 'التعديلات اللي هتتعمل عليه بعد كده مش هتوصل للأجهزة التانية.', { ok: 'افصلي' }))) return;
    await unlink();
    toast('الجهاز اتفصل عن السحابة');
    render(el, [], { navigate });
  });
  const off = onCloud((s) => {
    const box = $('#state', el);
    if (!box) return;
    const [t, cls] = PH[s.phase] || PH.off;
    const a = account(), th = teamHTML(s), team = $('#team', el);
    if (team.dataset.h !== th) { team.innerHTML = th; team.dataset.h = th; }
    // متزامن بس في حسابات ناقصة: مانقولش "كله"
    const t2 = s.phase === 'synced' && people().some(noAcct) ? 'البيانات متزامنة' : t;
    box.innerHTML = `
      <div class="cl-orb ${cls}"><i></i>${icon('cloud')}</div>
      <div class="cl-state__b">
        <b>${t2}</b>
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
