// مسح الفساتين: تأكيد واضح، وبعدها 7 ثواني فيهم زرار "رجّعيه". المسح الحقيقي (بالصور) بعد المهلة.
// لو البرنامج اتقفل في النص، الفستان بيفضل مخفي والمسح بيكمل أول ما يفتح تاني.
import { esc, icon, $, modal, toast } from './ui.js';
import { db } from './db.js';
import { can } from './auth.js';
import { deleteDress, trashed, setTrashed } from './store.js';
import { isActive, BSTATUS } from './bookings.js';
import { dressThumb, loadCtx } from './bookui.js';
import { short } from './dates.js';

const WAIT = 7000;
export const samples = (n) => (n === 1 ? 'فستان تجريبي' : n === 2 ? 'فستانين تجريبيين' : n < 11 ? `${n} فساتين تجريبية` : `${n} فستان تجريبي`);
const activeOf = async (id) => (await db.byIndex('bookings', 'dressId', id)).filter(isActive);

async function purge(ids) {
  for (const id of ids) {
    if (!trashed().has(id)) continue;
    const d = await db.get('dresses', id);
    try { if (d) await deleteDress(d); } catch (e) { toast(e.message, 'bad', 4500); }
    setTrashed(id, false);
  }
  db.changed('dresses');
}
// اللي فضل من مرة قبل كده. اللي لسه في مهلة "رجّعي" (شباك تاني، أو دخول بعد قفل) بيستنى مهلته
const AT = 'dc.trashAt';
const times = () => { try { return JSON.parse(localStorage.getItem(AT)) || {}; } catch { return {}; } };
export async function finishTrash() {
  if (!can('dress.delete') || !trashed().size) return;
  const t = times(), old = [...trashed()].filter((id) => !(Date.now() - (t[id] || 0) < WAIT + 1500));
  if (old.length) await purge(old);
  if (trashed().size) setTimeout(() => finishTrash().catch(() => {}), WAIT + 2000);
}

function drop(list, text, onChange) {
  const ids = list.map((d) => d.id);
  localStorage.setItem(AT, JSON.stringify(Object.fromEntries(ids.map((id) => [id, Date.now()]))));
  ids.forEach((id) => setTrashed(id, true));
  db.changed('dresses');
  onChange?.();
  const t = setTimeout(() => purge(ids), WAIT);
  toast(text, 'ok', WAIT, { label: 'رجّعي', run: async () => {
    clearTimeout(t); const gone = (await Promise.all(ids.map((id) => db.get('dresses', id)))).filter((x) => !x).length;
    if (gone) { db.changed('dresses'); toast('الفستان اتمسح خلاص', 'bad'); return; }
    ids.forEach((id) => setTrashed(id, false)); db.changed('dresses'); onChange?.(); toast(list.length > 1 ? 'الفساتين رجعت' : 'الفستان رجع'); } });
}

export async function removeDress(d, onChange) {
  const act = await activeOf(d.id);
  const ctx = await loadCtx();
  if (act.length) {
    await modal(`<h3 class="modal__t">${icon('lock')}فستان ${esc(d.code)} عليه حجز</h3>
      <p class="modal__p">مينفعش يتمسح وهو محجوز. خلّصي ${act.length > 1 ? 'الحجوزات دي' : 'الحجز ده'} أو الغيه الأول.</p>
      <div class="rows">${act.map((b) => `<a class="mini" href="#/booking/${b.id}" data-go><b>#${b.no}</b><span>${esc(ctx.customers.get(b.customerId)?.name || 'من غير اسم')}<small>${short(b.pickup)}${b.ret ? ' ← ' + short(b.ret) : ''}</small></span><span class="pill t-${BSTATUS[b.status].tone}">${BSTATUS[b.status].label}</span></a>`).join('')}</div>
      <div class="modal__acts" style="margin-top:16px"><button class="btn btn--ghost" data-no>تمام</button></div>`,
    (box, done) => { $('[data-no]', box).onclick = () => done(null); box.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', () => done(null))); });
    return false;
  }
  const old = (await db.byIndex('bookings', 'dressId', d.id)).length;
  const ok = await modal(`<div class="rmv"><span class="rmv__img">${dressThumb(d, ctx)}</span><div><h3 class="modal__t">تمسحي فستان ${esc(d.code)}؟</h3>
      <p class="modal__p" style="margin:0">هيتمسح هو وصوره، وهيختفي من الموقع بعد النشر الجاي.${old ? ` الحجوزات القديمة (${old}) وفلوسها هتفضل متسجلة.` : ''}</p></div></div>
    <div class="modal__acts" style="margin-top:18px"><button class="btn btn--danger" data-ok>${icon('trash')}امسحيه</button><button class="btn btn--ghost" data-no>لأ، سيبيه</button></div>`,
  (box, done) => { $('[data-ok]', box).onclick = () => done(true); $('[data-no]', box).onclick = () => done(false); });
  if (!ok) return false;
  drop([d], `اتمسح فستان ${d.code}`, onChange);
  return true;
}

export async function removeSamples(list, onChange) {
  const free = [];
  for (const d of list) if (!(await activeOf(d.id)).length) free.push(d);
  if (!free.length) { toast('الفساتين التجريبية كلها عليها حجوزات شغالة', 'bad', 4000); return false; }
  const stay = list.length - free.length;
  const ok = await modal(`<h3 class="modal__t">تمسحي ${samples(free.length)}؟</h3>
    <p class="modal__p">دول اللي جم مع البرنامج للتجربة. الفساتين اللي ضفتيها أو عدّلتيها مش هتتلمس.${stay ? ` هيفضل ${samples(stay)} عشان ${stay === 1 ? 'عليه' : 'عليهم'} حجز شغال.` : ''}</p>
    <div class="modal__acts"><button class="btn btn--danger" data-ok>${icon('trash')}امسحيهم</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => { $('[data-ok]', box).onclick = () => done(true); $('[data-no]', box).onclick = () => done(false); });
  if (!ok) return false;
  drop(free, `${free.length === 1 ? 'اتمسح' : 'اتمسحوا'}: ${samples(free.length)}`, onChange);
  return true;
}
