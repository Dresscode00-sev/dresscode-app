// نسخة احتياطية كل يوم لوحدها على الكمبيوتر، من غير ما حد يفتكر.
// الباسورد بيتكتب مرة واحدة: بيتحول لمفتاح تشفير متحفوظ على الجهاز ومايتقراش، والباسورد نفسه مابيتحفظش في أي مكان.
// الملف بنفس شكل النسخة العادية، فبيرجع من "رجّعي نسخة" بنفس الباسورد على أي جهاز.
import { $, esc, icon, modal, toast } from './ui.js';
import { db } from './db.js';
import { makeBackup, keyFrom } from './backup.js';
import { isOwner, enabled, user, can } from './auth.js';
import { connected } from './cloud.js';
import { today, iso } from './dates.js';

const sh = window.dcShell?.backup || null;
export const abOn = () => !!sh;
const get = () => db.meta('autoBackup', null);
const put = (v) => db.setMeta('autoBackup', v);
let running = false;

export async function abRun(force = false) {
  const c = await get();
  if (!sh || !c?.on || running || (enabled() && !user())) return null;
  if (!force && c.last && iso(new Date(c.last)) === today()) return null;
  // موظفة مابتشوفش كل حاجة: النسخة بتتاخد، بس اليوم مابيتحسبش غير لما صاحبة المحل تدخل وتتاخد كاملة
  const part = enabled() && connected() && !can('money.view');
  if (!force && part && c.part && iso(new Date(c.part)) === today()) return null;
  if (!force && c.tryAt && Date.now() - c.tryAt < 30 * 60e3) return null; // فشلت: تاني محاولة بعد نص ساعة
  running = true;
  try {
    // الصور الأصلية كبيرة: لو عدّت 150 ميجا النسخة بتاخد نسخ العرض بس (لحد 2400 بكسل)
    const big = (await db.all('photos')).reduce((n, p) => n + (p.original?.size || 0) + Object.values(p.versions || {}).reduce((m, v) => m + (v?.size || 0), 0), 0);
    const blob = await makeBackup(null, { shop: c.shop || '', ready: { key: c.key, salt: c.salt }, light: big > 150e6 });
    const r = await sh.save({ data: new Uint8Array(await blob.arrayBuffer()), keep: c.keep });
    await put({ ...(await get()), ...(r?.error ? { err: r.error, tryAt: Date.now() } : part ? { err: '', part: Date.now(), tryAt: 0 } : { err: '', last: Date.now(), tryAt: 0 }) });
    if (!r?.error && !connected()) await db.setMeta('lastBackup', Date.now());
    return r;
  } catch (e) { await put({ ...(await get()), err: e.message, tryAt: Date.now() }); return { error: e.message }; } finally { running = false; }
}
export function initAutoBackup() { if (!sh) return; setTimeout(() => abRun().catch(() => {}), 60e3); setInterval(() => abRun().catch(() => {}), 20 * 60e3); }

async function setup(shop) {
  const r = await modal(`<h3 class="modal__t">${icon('archive')} نسخة كل يوم</h3>
    <p class="modal__p">اختاري باسورد للنسخ (8 حروف على الأقل). هتحتاجيه لو رجّعتي نسخة، <b>ومن غيره الملفات مابتتفتحش</b>. اكتبيه في مكان أمين.</p>
    <div class="stack" style="gap:12px"><div class="f"><label for="ab1">الباسورد</label><input class="in in--ltr" id="ab1" type="password" autocomplete="new-password"></div>
    <div class="f"><label for="ab2">اكتبيه تاني</label><input class="in in--ltr" id="ab2" type="password" autocomplete="new-password"></div><p class="hint bad" id="abm" style="margin:0;min-height:1.3em"></p></div>
    <div class="modal__acts"><button class="btn btn--gold" data-ok>${icon('check')}شغّليها</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    $('[data-no]', box).onclick = () => done(null);
    $('[data-ok]', box).onclick = () => { const a = $('#ab1', box).value; if (a.length < 8) { $('#abm', box).textContent = 'الباسورد لازم 8 حروف على الأقل'; return; } if (a !== $('#ab2', box).value) { $('#abm', box).textContent = 'الباسوردين مش زي بعض'; return; } done(a); };
  });
  if (!r) return false;
  const salt = crypto.getRandomValues(new Uint8Array(16)), old = await get();
  await put({ keep: 14, ...(old || {}), on: true, salt, key: await keyFrom(r, salt), shop, last: 0, tryAt: 0, err: '' });
  return true;
}
// ---------- الكارت في صفحة التحكم ----------
export async function mountBackup(el, shop) {
  const b = $('#ab-b', el); if (!b) return;
  const paint = async () => {
    const c = await get(), i = sh ? await sh.info() : null;
    b.innerHTML = !sh ? `<p class="hint" style="margin:0">${window.dcShell ? 'محتاجة آخر نسخة من برنامج الكمبيوتر.' : 'دي بتتشغل من برنامج الكمبيوتر.'}</p>`
      : !isOwner() ? '<p class="hint" style="margin:0">لصاحبة المحل بس.</p>'
        : `<label class="toggle"><span><b>نسخة كل يوم لوحدها</b><small>${c?.on ? (c.err ? `<span class="bad">${esc(c.err)}</span>` : c.last ? `آخر نسخة ${new Date(c.last).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })} · ${i.n} نسخة محفوظة` : 'أول نسخة في السكة') : 'ملف متشفر بكل البيانات والصور'}</small></span><span class="sw"><input type="checkbox" data-ab="on"${c?.on ? ' checked' : ''}><i></i></span></label>
        ${c?.on ? `<div class="fgrid"><div class="f"><label for="ab-k">نحتفظ بآخر</label><select class="in" id="ab-k">${[[7, '7 نسخ'], [14, '14 نسخة'], [30, '30 نسخة']].map(([v, l]) => `<option value="${v}"${v === c.keep ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="f"><span class="lbl">الفولدر${i.ok ? '' : ' <span class="bad">مش موجود دلوقتي</span>'}</span><p class="hint ltr-ok" dir="ltr" style="margin:0;overflow-wrap:anywhere">${esc(i.folder)}</p></div></div>
        <div class="wa-acts"><button type="button" class="btn btn--ghost btn--sm" data-ab="now">${icon('archive')}اعملي نسخة دلوقتي</button><button type="button" class="btn btn--ghost btn--sm" data-ab="open">افتحي الفولدر</button><button type="button" class="btn btn--ghost btn--sm" data-ab="pick">غيّري الفولدر</button><button type="button" class="btn btn--ghost btn--sm" data-ab="pw">غيّري الباسورد</button></div><p class="hint" style="margin:0">الأأمن يبقى الفولدر على فلاشة أو هارد تاني. لو الجهاز نفسه خرب، النسخة تفضل.</p>` : ''}`;
  };
  const now = async (t) => { toast('بعمل النسخة…', 'info'); const r = await abRun(true); toast(r?.error || t, r?.error ? 'bad' : 'ok', 4000); await paint(); };
  b.addEventListener('change', async (e) => {
    if (e.target.id === 'ab-k') { await put({ ...(await get()), keep: Number(e.target.value) }); toast('اتحفظ'); return; }
    if (e.target.dataset.ab === 'on') { if (e.target.checked) { if (await setup(shop)) await now('أول نسخة اتحفظت'); else await paint(); } else { await put({ ...(await get()), on: false }); toast('اتقفلت. النسخ القديمة زي ما هي'); await paint(); } }
  });
  b.addEventListener('click', async (e) => {
    const k = e.target.closest('button')?.dataset.ab; if (!k) return;
    if (k === 'now') await now('النسخة اتحفظت');
    if (k === 'open') sh.open();
    if (k === 'pick') { const r = await sh.pick(); if (r?.error) toast(r.error, 'bad'); await paint(); }
    if (k === 'pw' && await setup(shop)) await now('النسخ الجاية بالباسورد الجديد');
  });
  await paint();
}
