import { esc, icon, $, toast, confirmBox, stagger } from '../ui.js';
import { settings, saveSettings, dresses, saveDress, DEFAULT_TEMPLATES, sortSizes } from '../store.js';
import { TEMPLATE_LABELS } from '../bookings.js';
import { VERSION } from '../main.js';
import { isOwner, enabled, people } from '../auth.js';

export const title = 'الإعدادات';

export async function render(el) {
  const s = await settings();
  const used = await dresses();
  const paint = () => {
    el.innerHTML = `
    <div class="head"><div><h1>الإعدادات</h1><p>الأنواع والمقاسات، مواعيد الحجز، طرق الدفع، ورسايل الواتساب.</p></div></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr));align-items:start">
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">${icon('dress')}أنواع الفساتين</h2>
        <p class="hint" style="margin:0">الحرف هو أول الكود: زفاف W يعني W-001، W-002…</p>
        <div class="sec-list">${s.types.map((t, i) => `<div class="sec-item"><input class="in" data-tn="${i}" value="${esc(t.name)}" style="flex:1"><input class="in in--ltr" data-tp="${i}" value="${esc(t.prefix)}" maxlength="2" style="width:64px;text-align:center"><span class="hint">${used.filter((d) => d.type === t.name).length}</span><button class="btn btn--ghost btn--sm btn--icon" data-tdel="${i}" aria-label="امسحي">${icon('trash')}</button></div>`).join('')}</div>
        <button class="btn btn--ghost btn--sm" id="t-add" style="justify-self:start">${icon('plus')}نوع جديد</button>
      </section>
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">المقاسات</h2>
        <p class="hint" style="margin:0">دي اللي بتظهر لما تضيفي فستان، وفي فلتر المقاس على الموقع. بتترتب لوحدها: S ثم M ثم L ثم XL.</p>
        <div class="chips">${s.sizes.map((z, i) => `<span class="chip">${esc(z)} <button type="button" data-zdel="${i}" aria-label="امسحي ${esc(z)}" style="border:0;background:none;cursor:pointer;color:var(--mute);padding:0 2px">✕</button></span>`).join('')}</div>
        <div style="display:flex;gap:8px"><input class="in" id="z-new" placeholder="مقاس جديد"><button class="btn btn--dark" id="z-add">ضيفي</button></div>
      </section>
      <section class="card st stack" style="gap:12px">
        <h2 class="sec" style="margin:0">${icon('calendar')}الحجوزات</h2>
        <div class="fgrid">
          <div class="f"><label for="s-pb">الاستلام قبل المناسبة بـ</label><input class="in" type="number" min="0" max="7" id="s-pb" data-num="pickupBefore" value="${s.pickupBefore}"></div>
          <div class="f"><label for="s-ra">الرجوع بعد المناسبة بـ</label><input class="in" type="number" min="0" max="7" id="s-ra" data-num="returnAfter" value="${s.returnAfter}"></div>
          <div class="f f--full"><label for="s-cd">أيام التنظيف بعد الرجوع <span class="hint">الفستان بيفضل مقفول فيها</span></label><input class="in" type="number" min="0" max="14" id="s-cd" data-num="cleanDays" value="${s.cleanDays}"></div>
        </div>
        <span class="lbl hint">طرق الدفع</span>
        <div class="chips">${s.methods.map((m, i) => `<span class="chip">${esc(m)} <button type="button" data-mdel="${i}" aria-label="امسحي ${esc(m)}" style="border:0;background:none;cursor:pointer;color:var(--mute);padding:0 2px">✕</button></span>`).join('')}</div>
        <div style="display:flex;gap:8px"><input class="in" id="m-new" placeholder="طريقة دفع جديدة"><button class="btn btn--dark" id="m-add">ضيفي</button></div>
      </section>
      <section class="card st stack" style="gap:12px;grid-column:1/-1">
        <h2 class="sec" style="margin:0">${icon('wa')}رسايل الواتساب</h2>
        <p class="hint" style="margin:0">الكلام اللي بين القوسين البرنامج بيحط مكانه البيانات الحقيقية: {الاسم} {الكود} {المناسبة} {الاستلام} {الرجوع} {يوم_الاستلام} {يوم_الرجوع} {المدفوع} {الباقي} {التأمين} {الخصم} {المديونية} {سبب_الخصم} {رقم_الحجز} {العنوان}</p>
        <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))">${Object.entries(TEMPLATE_LABELS).map(([k, l]) => `<div class="f"><label for="tp-${k}">${l} ${s.templates[k] !== DEFAULT_TEMPLATES[k] ? `<button type="button" class="hint" data-treset="${k}" style="border:0;background:none;cursor:pointer;text-decoration:underline">رجّعي الأصلي</button>` : ''}</label><textarea class="in" id="tp-${k}" data-tpl="${k}" rows="7">${esc(s.templates[k])}</textarea></div>`).join('')}</div>
      </section>
      ${isOwner() ? `<a class="card st stack sx-link" href="#/staff" style="gap:8px">
        <h2 class="sec" style="margin:0">${icon('shield')}الموظفين والصلاحيات</h2>
        <p style="margin:0">${enabled() ? `فيه ${people().length} حساب. ضيفي موظفة أو غيّري صلاحياتها.` : 'البرنامج لسه مفتوح لأي حد. اعملي رقم سري ليكي وللموظفين.'}</p>
        <span class="btn btn--dark btn--sm" style="justify-self:start">${enabled() ? 'افتحي' : 'احمي البرنامج'}</span>
      </a>` : ''}
      <section class="card st stack" style="gap:8px">
        <h2 class="sec" style="margin:0">عن البرنامج</h2>
        <p style="margin:0">نسخة ${VERSION}. البرنامج بيتحدّث لوحده: لما تنزل نسخة جديدة هيظهرلك زرار "حدّث دلوقتي".</p>
        <p class="hint" style="margin:0">كل البيانات محفوظة على الجهاز ده دلوقتي. المزامنة بين الأجهزة والموبايل هتتضاف لما نربط قاعدة البيانات السحابية.</p>
      </section>
    </div>`;
    stagger(el);
  };
  paint();
  const save = async () => { await saveSettings(s); };
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.num) { s[t.dataset.num] = Math.max(0, Math.min(14, parseInt(t.value, 10) || 0)); t.value = s[t.dataset.num]; await save(); toast('اتحفظ'); return; }
    if (t.dataset.tpl) { s.templates[t.dataset.tpl] = t.value; await save(); toast('اتحفظت الرسالة'); paint(); return; }
    if (t.dataset.tn) {
      const old = s.types[t.dataset.tn].name, v = t.value.trim();
      if (!v || s.types.some((x, i) => x.name === v && i != t.dataset.tn)) { toast('الاسم ده فاضي أو موجود قبل كده', 'bad'); t.value = old; return; }
      s.types[t.dataset.tn].name = v; await save();
      // الفساتين اللي من النوع ده بتاخد الاسم الجديد
      for (const d of used.filter((x) => x.type === old)) { d.type = v; await saveDress(d); }
      toast('اتحفظ');
    }
    if (t.dataset.tp) { const v = t.value.trim().toUpperCase(); if (s.types.some((x, i) => x.prefix === v && i != t.dataset.tp)) { toast('الحرف ده مستخدم لنوع تاني', 'bad'); t.value = s.types[t.dataset.tp].prefix; return; } s.types[t.dataset.tp].prefix = v; await save(); toast('اتحفظ'); }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 't-add') { const used2 = new Set(s.types.map((t) => t.prefix)); s.types.push({ name: 'نوع جديد', prefix: [...'KHAMNPRTVXYZ'].find((c) => !used2.has(c)) || 'X' }); await save(); paint(); }
    if (b.dataset.tdel) { const t = s.types[b.dataset.tdel]; const n = used.filter((d) => d.type === t.name).length; if (n) { toast(`في ${n} فستان من النوع ده، غيّري نوعهم الأول`, 'bad'); return; } if (await confirmBox(`تمسحي نوع ${t.name}؟`, 'هيختفي من البرنامج ومن فلاتر الموقع.', { ok: 'امسحي' })) { s.types.splice(b.dataset.tdel, 1); await save(); paint(); } }
    if (b.dataset.treset) { s.templates[b.dataset.treset] = DEFAULT_TEMPLATES[b.dataset.treset]; await save(); paint(); toast('رجعت الرسالة الأصلية'); }
    if (b.dataset.mdel) { if (s.methods.length < 2) { toast('لازم تفضل طريقة دفع واحدة على الأقل', 'bad'); return; } s.methods.splice(b.dataset.mdel, 1); await save(); paint(); }
    if (b.id === 'm-add') { const v = $('#m-new', el).value.trim(); if (v && !s.methods.includes(v)) { s.methods.push(v); await save(); paint(); toast(`اتضافت ${v}`); } }
    if (b.dataset.zdel) { const z = s.sizes[b.dataset.zdel]; const n = used.filter((d) => d.sizes?.includes(z)).length; if (n && !(await confirmBox(`تمسحي مقاس ${z}؟`, `في ${n} فستان عليهم المقاس ده. هيفضل مكتوب عليهم، بس مش هيظهر في الاختيارات وانتي بتضيفي فستان جديد.`, { ok: 'امسحي' }))) return; s.sizes.splice(b.dataset.zdel, 1); await save(); paint(); }
    if (b.id === 'z-add') { const v = $('#z-new', el).value.trim(); if (v && !s.sizes.includes(v)) { s.sizes = sortSizes([...s.sizes, v]); await save(); paint(); toast(`اتضاف مقاس ${v}`); } }
  });
}
