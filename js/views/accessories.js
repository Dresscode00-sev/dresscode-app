// شاشة الإكسسوارات: العدد، وكام فاضي النهارده، وإيه اللي ضاع ولسه مارجعش.
import { esc, icon, $, stagger, still, modal, toast, confirmBox } from '../ui.js';
import { db, onChange } from '../db.js';
import { accessories, saveAcc, deleteAcc, freeOf, missingOf, settleMissing, ACC_TYPES } from '../acc.js';
import { settings, money, num } from '../store.js';
import { can, seesPeople } from '../auth.js';
import { today } from '../dates.js';

export const title = 'الإكسسوارات';
export async function render(el) {
  const s = await settings(), edit = can('dress.edit');
  let list = [], bs = [], cs = new Map();
  const load = async () => { [list, bs] = await Promise.all([accessories(), db.all('bookings')]); cs = new Map(seesPeople() ? (await db.all('customers')).map((c) => [c.id, c]) : []); };
  function paint() {
    const miss = bs.flatMap((b) => (b.acc || []).map((a) => ({ b, a, n: missingOf(b, a) })).filter((x) => x.n));
    el.innerHTML = `<a class="crumb" href="#/dresses">${icon('back')}الفساتين</a>
    <div class="head"><div><h1>الإكسسوارات</h1><p>بتتحجز مع الفستان، والبرنامج مابيسمحش بأكتر من الموجود في نفس الأيام.</p></div>${edit ? `<div class="head__acts"><button class="btn btn--gold" data-new>${icon('plus')}إكسسوار جديد</button></div>` : ''}</div>
    ${miss.length ? `<section class="card st" style="margin-bottom:16px"><h2 class="sec">${icon('alert')}ناقص من حجوزات رجعت <small>${miss.length}</small></h2><div class="tks">${miss.map(({ b, a, n }) => `<div class="tk tk--late"><span class="tk__ic">${icon('crown')}</span><div class="tk__b"><b>${esc(a.name)}${n > 1 ? ` × ${n}` : ''}</b><small>${seesPeople() ? `<a href="#/booking/${b.id}">حجز #${b.no}</a><i>·</i>${esc(cs.get(b.customerId)?.name || '')}` : `حجز #${b.no}`}</small></div>
      <span class="tk__acts">${can('booking.handover') ? `<button class="btn btn--ghost btn--sm" data-found="${b.id}|${esc(a.id)}">اتلاقى</button>` : ''}${edit && can('booking.handover') ? `<button class="btn btn--ghost btn--sm" data-gone="${b.id}|${esc(a.id)}">شيليه من العدد</button>` : ''}</span></div>`).join('')}</div></section>` : ''}
    ${list.length ? `<div class="accs">${list.map((a) => { const f = freeOf(bs, a, today(), today()); return `<${edit ? 'button type="button"' : 'div'} class="acc st" data-a="${esc(a.id)}"><span class="acc__ic">${icon('crown')}</span><span class="acc__b"><b>${esc(a.name)}</b><small>${esc(a.type || '')}${a.price ? ` · ${money(a.price, s.currency)}` : ' · مع الفستان'}</small></span><span class="acc__n${f ? '' : ' is-0'}"><b>${f}</b><small>فاضي من ${a.qty}</small></span></${edit ? 'button' : 'div'}>`; }).join('')}</div>`
      : `<div class="empty st">${icon('crown')}<p>ضيفي الطرح والتيجان والجيبونات بعددهم، وهيظهروا وإنتي بتعملي الحجز.</p>${edit ? `<button class="btn btn--dark" data-new>${icon('plus')}أول إكسسوار</button>` : ''}</div>`}`;
    stagger(el);
  }
  async function editor(a) {
    const r = await modal(`<h3 class="modal__t">${icon('crown')} ${a ? 'تعديل إكسسوار' : 'إكسسوار جديد'}</h3><div class="fgrid">
      <div class="f f--full"><label for="ac-n">الاسم</label><input class="in" id="ac-n" maxlength="60" placeholder="مثلاً: طرحة دانتيل طويلة" value="${esc(a?.name || '')}"></div>
      <div class="f f--full"><label for="ac-t">النوع</label><input class="in" id="ac-t" maxlength="30" list="ac-l" value="${esc(a?.type || '')}"><datalist id="ac-l">${ACC_TYPES.map((t) => `<option>${t}</option>`).join('')}</datalist></div>
      <div class="f"><label for="ac-q">عندك كام قطعة</label><input class="in" inputmode="numeric" id="ac-q" value="${a?.qty ?? 1}"></div>
      <div class="f"><label for="ac-p">سعر زيادة <span class="hint">فاضي = مع الفستان</span></label><div class="money"><input class="in" inputmode="numeric" id="ac-p" value="${a?.price || ''}"><em>${s.currency}</em></div></div></div>
      <div class="modal__acts" style="margin-top:16px"><button class="btn btn--gold" data-ok>${icon('check')}احفظي</button>${a ? '<button class="btn btn--ghost" data-del style="color:var(--bad)">امسحي</button>' : ''}<button class="btn btn--ghost" data-no>لأ</button></div>`,
    (box, done) => {
      $('[data-ok]', box).onclick = () => { const name = $('#ac-n', box).value.trim(), qty = Math.max(0, Math.min(999, Math.round(num($('#ac-q', box).value) || 0))); if (!name) { toast('اكتبي الاسم', 'bad'); return; } if ((!qty && !a) || !$('#ac-q', box).value.trim()) { toast('اكتبي العدد', 'bad'); return; } done({ name, type: $('#ac-t', box).value.trim(), qty, price: Math.round(num($('#ac-p', box).value) || 0) || null }); };
      if (a) $('[data-del]', box).onclick = () => done('del');
      $('[data-no]', box).onclick = () => done(null);
    });
    if (!r) return;
    try {
      if (r === 'del') { if (await confirmBox(`تمسحي ${a.name}؟`, 'هيفضل مكتوب على الحجوزات القديمة.', { ok: 'امسحي' })) { await deleteAcc(a); toast('اتمسح'); } return; }
      await saveAcc({ ...(a || {}), ...r }); toast('اتحفظ');
    } catch (e) { toast(e.message, 'bad', 4000); }
  }
  await load(); paint();
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-new]')) return editor(null);
    for (const k of ['found', 'gone']) { const x = e.target.closest(`[data-${k}]`); if (x) { try { await settleMissing(...x.dataset[k].split('|'), k === 'found'); toast(k === 'found' ? 'رجع للعدد' : 'اتشال من العدد'); } catch (er) { toast(er.message, 'bad'); } return; } }
    const a = e.target.closest('button[data-a]'); if (a) return editor(list.find((x) => x.id === a.dataset.a));
  });
  let tm;
  const off = onChange((n) => { if (['accessories', 'bookings'].includes(n)) { clearTimeout(tm); tm = setTimeout(async () => { await load(); if (el.isConnected) still(paint); }, 120); } });
  return () => { clearTimeout(tm); off(); };
}
