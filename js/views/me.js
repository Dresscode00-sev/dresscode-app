// حسابي: مين داخلة، الإيميل والسحابة، الرقم السري، النسخة الاحتياطي، والخروج من الجهاز.
import { esc, icon, $, toast, confirmBox, modal, stagger } from '../ui.js';
import { db } from '../db.js';
import { user, enabled, isOwner, soloName, lock, forgetMe, usesPassword, accountPassword, ownerId, people } from '../auth.js';
import { avatar, askPin, changePinModal } from '../lock.js';
import { connected, cloudInfo, cloudState, onCloud, syncNow, unsent, unlink, adminLogin, shopBlocked } from '../cloud.js';
import { makeBackup, backupName, download, readBackup, restoreBackup, counts } from '../backup.js';
import { settings } from '../store.js';
import { adminOnce, remember, forgetAdmin } from '../remember.js';

export const title = 'حسابي';

const when = (t) => (t ? new Date(t).toLocaleString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const PH = { syncing: 'بيزامن دلوقتي', synced: 'كله متزامن', offline: 'من غير نت', login: 'مستني حد يدخل', pending: 'المحل مستني موافقة الأدمن', suspended: 'المحل موقوف', error: 'المزامنة واقفة', off: '—' };

// اللي داخلة دلوقتي (من غير رقم سري: صاحبة المحل باسمها)
export const who = () => user() || (soloName() ? { id: 'solo', name: soloName(), role: 'owner', perms: [] } : null);

export async function render(el, params, { navigate }) {
  const u = who();
  if (!u) return;
  const owner = isOwner();
  const info = connected() ? cloudInfo() : null;
  const s = await settings().catch(() => ({}));
  const pw = usesPassword(u), team = people().length > 1;
  const shop = info?.shopName || s.shopName || '';
  el.innerHTML = `
  <div class="head"><div><h1>حسابي</h1><p>${owner ? 'حسابك، والسحابة، والنسخة الاحتياطي، والخروج من الجهاز ده.' : 'حسابك على الجهاز ده.'}</p></div></div>
  <div class="flow me-page">
    <section class="card st me-id">
      ${avatar(u, 'ava--lg')}
      <div class="me-id__b">
        <h2>${esc(u.name)}</h2>
        <p>${u.role === 'owner' ? 'صاحبة المحل · كل الصلاحيات' : `موظفة · ${u.perms.length} صلاحية`}</p>
        <div class="me-tags">
          <span class="pill ${enabled() ? 'pill--ok' : 'pill--warn'}">${icon(enabled() ? 'lock' : 'alert')}${pw ? 'بيوزر وباسورد' : enabled() ? 'محمي برقم سري' : 'من غير حساب'}</span>
          <span class="pill ${info ? 'pill--ok' : ''}">${icon('cloud')}${info ? 'متربط بالسحابة' : 'على الجهاز ده بس'}</span>
        </div>
      </div>
    </section>

    <section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('mail')}حساب المحل</h2>
      ${info ? `
        <dl class="me-dl">
          <div><dt>المحل</dt><dd>${esc(shop || '—')}</dd></div>
          <div><dt>اليوزر</dt><dd class="ltr">${esc(info.email || '—')}</dd></div>
          <div><dt>المزامنة</dt><dd id="me-sync">—</dd></div>
        </dl>
        ${owner ? `<p class="hint" style="margin:0">اليوزر والباسورد دول بتدخلي بيهم من أي جهاز.${team ? ' والموظفات بيدخلوا بأرقامهم.' : ''}</p>` : ''}
        ${owner && info.admin ? `<div class="me-acts"><button class="btn btn--dark" id="me-admin">${icon('grid')}لوحة المحلات</button></div>` : ''}`
      : `<p style="margin:0">مفيش حساب على السحابة لسه: البيانات محفوظة على الجهاز ده بس. لو الجهاز ضاع أو اتمسح، البيانات تضيع معاه.</p>
        ${owner ? `<div class="me-acts"><button class="btn btn--gold" id="me-new">${icon('user')}اعملي حساب للمحل</button></div>` : ''}`}
    </section>

    <section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('key')}${pw ? 'الباسورد' : 'الرقم السري'}</h2>
      ${pw ? `
        <p style="margin:0">${team ? 'لو هتسيبي الجهاز لموظفة، قفّلي وهي تدخل برقمها.' : 'قفّلي البرنامج لو هتسيبي الجهاز.'}</p>
        <div class="me-acts">
          <button class="btn btn--dark" id="me-lock">${icon('lock')}قفّلي${team ? ' (تبديل الحساب)' : ''}</button>
          <button class="btn btn--ghost" id="me-pin">${icon('key')}غيّري الباسورد</button>
        </div>`
      : enabled() ? `
        <p style="margin:0">كل واحدة بتفتح البرنامج برقمها السري (6 أرقام)، وبيتقفل لوحده لو محدش استعمله.</p>
        <div class="me-acts">
          <button class="btn btn--dark" id="me-lock">${icon('lock')}قفّلي (تبديل الحساب)</button>
          <button class="btn btn--ghost" id="me-pin">${icon('key')}غيّري رقمك السري</button>
        </div>`
      : `<p style="margin:0">لسه مفيش باسورد: أي حد ماسك الجهاز يقدر يفتح البرنامج. اعملي حساب وهيبقى ليكي يوزر وباسورد.</p>`}
    </section>

    ${owner ? `<section class="card st stack" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('archive')}نسخة احتياطي</h2>
      <p style="margin:0">ملف واحد فيه كل حاجة: الفساتين بصورها، والعملاء، والحجوزات، والفلوس، والموظفين. بيتشفر بباسورد إنتي بتختاريه، ومن غيره الملف مايتفتحش.</p>
      <p class="hint" style="margin:0" id="me-count"></p>
      <div class="me-acts">
        <button class="btn btn--gold" id="me-bk">${icon('download')}نزّلي نسخة دلوقتي</button>
        ${info ? '' : `<button class="btn btn--ghost" id="me-rs">${icon('upload')}رجّعي نسخة</button>`}
      </div>
      ${info ? '<p class="hint" style="margin:0">الاسترجاع بيتعمل على جهاز مش متربط بالسحابة (السحابة نفسها نسخة احتياطي لبياناتك).</p>' : ''}
    </section>` : ''}

    <section class="card st stack me-out" style="gap:10px">
      <h2 class="sec" style="margin:0">${icon('logout')}الخروج</h2>
      ${owner ? `<p style="margin:0">${info ? 'الجهاز ده بيتفضى من بيانات المحل ويرجع لشاشة الدخول. البيانات بتفضل على السحابة، وتقدري تدخلي تاني باليوزر والباسورد.' : 'الجهاز ده بيتفضى ويرجع لشاشة الدخول. البيانات مش على السحابة، فلازم تنزّلي نسخة احتياطي الأول.'}</p>
        <div class="me-acts"><button class="btn btn--danger" id="me-out">${icon('logout')}اخرجي من الجهاز ده</button></div>`
      : `<p style="margin:0">لو هتسيبي الجهاز، قفّلي البرنامج والتانية تدخل برقمها.</p>
        <div class="me-acts"><button class="btn btn--danger" id="me-lock2">${icon('logout')}اخرجي (قفّلي)</button></div>`}
    </section>
  </div>`;
  stagger(el);

  counts().then((n) => { const box = $('#me-count', el); if (box) box.textContent = `على الجهاز: ${n.dresses} فستان · ${n.photos} صورة · ${n.customers} عميلة · ${n.bookings} حجز · ${n.payments} حركة فلوس`; }).catch(() => {});

  $('#me-lock', el)?.addEventListener('click', () => lock());
  $('#me-lock2', el)?.addEventListener('click', () => lock());
  $('#me-new', el)?.addEventListener('click', async () => (await import('./cloud.js')).newAccount());
  // نفس الحساب أدمن: اللوحة بتفتح من غير دخول تاني
  $('#me-admin', el)?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    let p = await accountPassword();
    if (!p) { if (!(await askPin('عشان تفتحي لوحة المحلات'))) return; p = await accountPassword(); }
    b.disabled = true; adminOnce();
    try { if (!(await adminLogin(ownerId(), p))) throw new Error('السيرفر مقبلش الحساب، أو مفيش نت'); location.href = 'admin.html'; }
    catch (x) { toast(x.message, 'bad', 4000); b.disabled = false; }
  });
  $('#me-pin', el)?.addEventListener('click', () => changePinModal());
  $('#me-bk', el)?.addEventListener('click', () => backupFlow(shop));
  $('#me-rs', el)?.addEventListener('click', () => restoreFlow());
  $('#me-out', el)?.addEventListener('click', () => logoutFlow(shop));

  return onCloud((st) => {
    const b = $('#me-sync', el);
    if (b) b.textContent = `${PH[st.phase] || '—'}${st.pending ? ` · ${st.pending} تعديل لسه هيترفع` : ''}${st.last ? ` · آخر مرة ${when(st.last)}` : ''}`;
  });
}

// ---------- النسخة الاحتياطي ----------
// بترجع true لو الملف نزل فعلاً
export function backupFlow(shop = '') {
  return modal(`<h3 class="modal__t">${icon('archive')} نسخة احتياطي</h3>
    <p class="modal__p">اختاري باسورد للملف (8 حروف على الأقل). <b>من غيره الملف مايتفتحش أبداً</b>، فاكتبيه في مكان أمين.</p>
    <div class="stack" style="gap:12px">
      <div class="f"><label for="bk1">باسورد الملف</label><input class="in in--ltr" id="bk1" type="password" autocomplete="new-password"></div>
      <div class="f"><label for="bk2">اكتبيه تاني</label><input class="in in--ltr" id="bk2" type="password" autocomplete="new-password"></div>
      <p class="hint bad" id="bkm" style="margin:0;min-height:1.3em"></p>
    </div>
    <div class="modal__acts"><button class="btn btn--gold" data-ok>${icon('download')}نزّلي الملف</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    setTimeout(() => $('#bk1', box).focus(), 60);
    $('[data-no]', box).onclick = () => done(false);
    $('[data-ok]', box).onclick = async () => {
      const a = $('#bk1', box).value, b = $('#bk2', box).value, m = $('#bkm', box);
      if (a.length < 8) { m.textContent = 'الباسورد لازم 8 حروف على الأقل'; return; }
      if (a !== b) { m.textContent = 'الباسوردين مش زي بعض'; return; }
      const btn = $('[data-ok]', box); btn.disabled = true; btn.innerHTML = '<span class="spin"></span>بجهز الملف…';
      try {
        const blob = await makeBackup(a, { shop });
        download(blob, backupName(shop));
        await db.setMeta('lastBackup', Date.now()).catch(() => {});
        if (blob.missing) toast(`النسخة نزلت، بس ${blob.missing} صورة على السحابة مانزلتش جواها. نزّليها تاني والنت شغال`, 'bad', 8000);
        else toast(`النسخة نزلت (${(blob.size / 1048576).toFixed(1)} ميجا). احتفظي بيها برة الجهاز`, 'ok', 5000);
        done(true);
      } catch (e) { m.textContent = e.message; btn.disabled = false; btn.innerHTML = `${icon('download')}نزّلي الملف`; }
    };
  });
}

// بتختار الملف وتكتب الباسورد، وبعدين بتأكد قبل ما تبدّل اللي على الجهاز
export function restoreFlow() {
  return modal(`<h3 class="modal__t">${icon('upload')} رجّعي نسخة احتياطي</h3>
    <p class="modal__p">كل اللي على الجهاز دلوقتي هيتبدل باللي في الملف.</p>
    <div class="stack" style="gap:12px">
      <div class="f"><label for="rsf">ملف النسخة</label><input class="in" id="rsf" type="file" accept=".dcbackup,application/json"></div>
      <div class="f"><label for="rsp">باسورد الملف</label><input class="in in--ltr" id="rsp" type="password" autocomplete="current-password"></div>
      <p class="hint bad" id="rsm" style="margin:0;min-height:1.3em"></p>
    </div>
    <div class="modal__acts"><button class="btn btn--gold" data-ok>افتحي الملف</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    $('[data-no]', box).onclick = () => done(false);
    $('[data-ok]', box).onclick = async () => {
      const f = $('#rsf', box).files?.[0], pw = $('#rsp', box).value, m = $('#rsm', box);
      if (!f) { m.textContent = 'اختاري ملف النسخة'; return; }
      if (!pw) { m.textContent = 'اكتبي باسورد الملف'; return; }
      const btn = $('[data-ok]', box); btn.disabled = true; btn.innerHTML = '<span class="spin"></span>بفتح الملف…';
      try {
        const b = await readBackup(f, pw);
        const n = b.info.counts || {};
        const msg = `${b.info.shop ? b.info.shop + ' · ' : ''}نسخة ${when(b.info.at)}: ${n.dresses || 0} فستان، ${n.customers || 0} عميلة، ${n.bookings || 0} حجز. اللي على الجهاز دلوقتي هيتمسح ويتبدل بيها.`;
        done(true);
        setTimeout(async () => {
          if (!(await confirmBox('ترجّعي النسخة دي؟', msg, { ok: 'رجّعيها' }))) return;
          try {
            if (connected()) await unlink().catch(() => {});
            await restoreBackup(b);
          } catch (e) { toast(`النسخة مرجعتش: ${e.message}. اللي على الجهاز زي ما هو`, 'bad', 8000); return; }
          toast('النسخة رجعت. البرنامج هيفتح من الأول');
          setTimeout(() => location.reload(), 900);
        }, 220);
      } catch (e) { m.textContent = e.message; btn.disabled = false; btn.textContent = 'افتحي الملف'; }
    };
  });
}

// ---------- الخروج من الجهاز ----------
async function wipeDevice() {
  // إشعارات المحل متفضلش توصل لجهاز خرج منه (قبل فصل السحابة، عشان السيرفر يعرف)
  await Promise.race([import('../push.js').then((p) => p.off()).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  await window.dcShell?.wa?.unlink().catch(() => {}); // واتساب المحل ميفضلش مربوط على جهاز خرج منه
  if (connected()) await unlink().catch(() => {});
  await db.clearAll();
  await forgetMe();
  forgetAdmin(); remember(false); sessionStorage.removeItem('dc.admin.once'); localStorage.removeItem('dc.trash');
  sessionStorage.removeItem('dc.solo');
  sessionStorage.removeItem('dc.session');
  localStorage.removeItem('dc.sb');
  location.hash = '#/';
  location.reload();
}

// تعديلات لسه على الجهاز ده بس (شغلها أو شغل موظفة)؟ الخروج بيقف لحد ما تترفع
async function stillHere() {
  const { n, names } = await unsent(); if (!n) return false;
  syncNow();
  await confirmBox('لسه فيه تعديلات مترفعتش', `فيه ${n} تعديل على الجهاز ده لسه مطلعش على السحابة. ${names.length ? `منهم شغل ${names.join(' و')}: كل واحدة تدخل برقمها والنت شغال وهيترفع.` : 'استني النت يرفعهم.'} لو خرجتي دلوقتي هيضيعوا.`, { ok: 'تمام', tone: 'gold' });
  return true;
}

async function logoutFlow(shop) {
  if (!isOwner()) return lock();
  if (connected() && !shopBlocked()) {
    if (await stillHere()) return;
    if (!(await confirmBox('تخرجي من الجهاز ده؟', 'بيانات المحل هتتشال من الجهاز ده بس، وهتفضل على السحابة. تقدري تدخلي تاني باليوزر والباسورد.', { ok: 'اخرجي' }))) return;
  } else {
    if (!(await confirmBox('البيانات على الجهاز ده بس', (connected() ? 'المحل لسه مستني الموافقة، فمفيش حاجة اترفعت على السحابة. ' : '') + 'لو خرجتي من غير نسخة احتياطي، كل الفساتين والحجوزات والفلوس هتضيع ومش هترجع. هننزّل نسخة الأول.', { ok: 'نزّلي نسخة وكمّلي', tone: 'gold' }))) return;
    if (!(await backupFlow(shop))) return;
    if (!(await confirmBox('النسخة نزلت. تمسحي الجهاز؟', 'اتأكدي إن الملف نزل وإنك فاكرة الباسورد بتاعه. بعد كده الجهاز هيتفضى خالص.', { ok: 'امسحي واخرجي' }))) return;
  }
  if (enabled() && !(await askPin('عشان تخرجي من الجهاز ده'))) return;
  if (connected() && !shopBlocked() && await stillHere()) return;
  await wipeDevice();
}
