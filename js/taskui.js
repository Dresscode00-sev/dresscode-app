// شكل البروفة والتعديل: السطر اللي بيظهر في كل الشاشات، ونافذة الإضافة والتعديل.
import { esc, icon, $, modal, toast, confirmBox } from './ui.js';
import { dateIn } from './datefield.js';
import { db } from './db.js';
import { can, activePeople, user, enabled, seesPeople } from './auth.js';
import { canTask, saveTask, deleteTask, doneTask, timeLabel, dayGroup } from './tasks.js';
import { today, addDays, rel, fmt, short, validDate } from './dates.js';

// opt.book: نكتب الحجز والعميلة (في الشاشات العامة)، جوه الحجز نفسه مالهاش لازمة
export function taskHTML(t, { b = null, c = null, code = '', book = false } = {}) {
  const g = t.done ? 'done' : dayGroup(t.date), fit = t.kind === 'fit';
  const name = c?.name || '';
  const main = fit ? `بروفة${book && name ? ` ${esc(name)}` : ''}` : esc(t.text || 'تعديل');
  const when = t.done ? `خلص ${rel(new Date(t.done).toLocaleDateString('en-CA'))}` : t.date ? `${fit ? '' : 'لازم يخلص '}${rel(t.date)}${t.time ? ' · ' + timeLabel(t.time) : ''}` : 'من غير ميعاد';
  const sub = [book && (b ? `<a href="${seesPeople() ? `#/booking/${b.id}` : `#/dress/${esc(b.dressId)}`}">${esc(code || b.dressCode)} · حجز #${b.no}</a>` : `<a href="#/dress/${esc(t.dressId)}">${esc(code || t.code || '')} · تصليح</a>`), !fit && book && name ? esc(name) : '', fit && t.text ? esc(t.text) : '', t.whoName ? `${icon('user')}${esc(t.whoName)}` : ''].filter(Boolean);
  return `<div class="tk tk--${g}" data-t="${esc(t.id)}">
    <button type="button" class="tk__ok" data-tdone aria-pressed="${!!t.done}" aria-label="${t.done ? 'رجّعيها مفتوحة' : fit ? 'البروفة تمت' : 'التعديل خلص'}"${canTask() ? '' : ' disabled'}>${icon('check')}</button>
    <span class="tk__ic">${icon(fit ? 'clock' : 'scissors')}</span>
    <div class="tk__b"><b>${main}</b>${sub.length ? `<small>${sub.join('<i>·</i>')}</small>` : ''}</div>
    <span class="tk__w">${when}</span>
    ${canTask() && !t.done ? `<button type="button" class="tk__e" data-tedit aria-label="عدّلي">${icon('pen')}</button>` : ''}
  </div>`;
}

export async function toggleTask(id) {
  const t = await db.get('tasks', id); if (!t) return;
  try {
    const back = await doneTask(t, !t.done);
    toast(back ? `التصليح خلص، و${back} بقى متاح` : t.done ? 'رجعت مفتوحة' : t.kind === 'fit' ? 'البروفة تمت' : 'التعديل خلص');
  } catch (e) { toast(e.message, 'bad'); }
}

const HOURS = Array.from({ length: 27 }, (_, i) => { const m = 600 + i * 30; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }); // 10 الصبح لـ 11 بالليل

export async function taskModal(kind, { b = null, t = null, dress = null } = {}) {
  const fit = kind === 'fit', people = enabled() ? activePeople() : [];
  const base = t || { kind, bookingId: b?.id || null, dressId: b?.dressId || dress?.id || '', customerId: b?.customerId || '', code: b?.dressCode || dress?.code || '', text: '', time: '', who: '', whoName: '', date: '' };
  const def = b ? addDays(b.pickup, fit ? -7 : -1) : '';
  const date0 = base.date || (def && def > today() ? def : b && b.pickup >= today() ? today() : '');
  const all = fit ? (await db.all('tasks')).filter((x) => x.kind === 'fit' && !x.done && x.id !== base.id) : [];
  const live = new Map((await db.all('bookings')).filter((x) => x.status === 'reserved').map((x) => [x.id, x]));
  const r = await modal(`<h3 class="modal__t">${icon(fit ? 'clock' : 'scissors')} ${t ? 'تعديل' : ''} ${fit ? 'بروفة' : 'تعديل على الفستان'} ${base.code ? `<span class="code">${esc(base.code)}</span>` : ''}</h3>
    <div class="fgrid">
      ${fit ? '' : `<div class="f f--full"><label for="tk-x">المطلوب إيه؟</label><input class="in" id="tk-x" maxlength="200" placeholder="مثلاً: تضييق الوسط 2 سم، تقصير الديل" value="${esc(base.text)}"></div>`}
      <div class="f"><label for="tk-d-b">${fit ? 'اليوم' : 'لازم يخلص يوم'}${fit ? '' : ' <span class="hint">اختياري</span>'}</label>${dateIn('tk-d', date0, { opt: !fit, max: b ? b.pickup : '', x: b ? [['قبل الاستلام بأسبوع', addDays(b.pickup, -7)], ['قبله بيومين', addDays(b.pickup, -2)]].filter((z) => z[1] >= today()) : [] })}</div>
      ${fit ? `<div class="f"><label for="tk-t">الساعة</label><select class="in" id="tk-t"><option value="">من غير ساعة</option>${[...new Set([...HOURS, base.time].filter(Boolean))].sort().map((h) => `<option value="${h}"${h === base.time ? ' selected' : ''}>${timeLabel(h)}</option>`).join('')}</select></div>` : ''}
      ${people.length > 1 ? `<div class="f"><label for="tk-w">مين مسؤولة</label><select class="in" id="tk-w"><option value="">أي حد</option>${people.map((p) => `<option value="${esc(p.id)}"${p.id === base.who ? ' selected' : ''}>${esc(p.name)}${p.id === user()?.id ? ' (إنتي)' : ''}</option>`).join('')}</select></div>` : ''}
      ${fit ? `<div class="f f--full"><label for="tk-x">ملاحظة <span class="hint">اختياري</span></label><input class="in" id="tk-x" maxlength="200" placeholder="مثلاً: تجيب الجزمة معاها" value="${esc(base.text)}"></div>` : ''}
    </div>
    <div class="range-msg" id="tk-m" style="margin-top:12px" hidden></div>
    <div class="modal__acts" style="margin-top:16px"><button class="btn btn--gold" data-ok>${icon('check')}احفظي</button>${t ? '<button class="btn btn--ghost" data-del style="color:var(--bad)">امسحي</button>' : ''}<button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    const val = () => ({ text: $('#tk-x', box).value.trim(), date: $('#tk-d', box).value, time: $('#tk-t', box)?.value || '', who: $('#tk-w', box)?.value ?? base.who });
    const chk = () => {
      const v = val(), m = $('#tk-m', box); let bad = '', warn = '';
      if (fit && !validDate(v.date)) bad = 'اختاري يوم البروفة';
      if (!fit && !v.text) bad = 'اكتبي المطلوب في الفستان';
      if (b && v.date && v.date > b.pickup) bad = `الاستلام ${fmt(b.pickup)}. الميعاد لازم يبقى قبله`;
      if (!bad && v.date && v.date < today()) warn = `التاريخ ده فات (${rel(v.date)})`;
      const same = fit && v.time && all.filter((x) => x.date === v.date && x.time === v.time && live.has(x.bookingId));
      if (!bad && same?.length) warn = `في بروفة تانية في نفس الميعاد: ${same.map((x) => 'حجز #' + live.get(x.bookingId).no).join('، ')}`;
      m.hidden = !bad && !warn; m.className = 'range-msg is-bad'; m.innerHTML = `${icon('alert')}<span>${bad || warn}</span>`;
      return !bad;
    };
    box.addEventListener('input', chk); box.addEventListener('change', chk);
    $('[data-ok]', box).onclick = () => { if (!chk()) { $('#tk-m', box).hidden = false; return; } done(val()); };
    if ($('[data-del]', box)) $('[data-del]', box).onclick = () => done('del');
    $('[data-no]', box).onclick = () => done(null);
  });
  if (!r) return false;
  try {
    if (r === 'del') { if (!(await confirmBox('تمسحيها؟', fit ? 'البروفة هتتشال من الحجز.' : 'التعديل هيتشال من القايمة.', { ok: 'امسحي' }))) return false; await deleteTask(t); toast('اتمسحت'); return true; }
    await saveTask({ ...base, ...r, whoName: people.find((p) => p.id === r.who)?.name || (r.who ? base.whoName : '') });
    toast(fit ? `البروفة ${rel(r.date)}${r.time ? ' · ' + timeLabel(r.time) : ''}` : 'اتسجل التعديل');
    return true;
  } catch (e) { toast(e.message, 'bad'); return false; }
}
// أي شاشة فيها سطور بروفات: الدوسة على الصح أو القلم. بترجع true لو الدوسة تخصها
export async function taskClick(e) {
  const row = e.target.closest('[data-t]'); if (!row) return false;
  if (e.target.closest('[data-tdone]')) { await toggleTask(row.dataset.t); return true; }
  if (e.target.closest('[data-tedit]')) { const t = await db.get('tasks', row.dataset.t); if (t) await taskModal(t.kind, { t, b: t.bookingId ? await db.get('bookings', t.bookingId) : null }); return true; }
  return false;
}
