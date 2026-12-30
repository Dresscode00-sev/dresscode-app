// فساتين كتير مرة واحدة: صور كتير، كل صورة (أو كام صورة ورا بعض) فستان بكوده لوحده.
import { esc, icon, $, $$, toast, stagger } from '../ui.js';
import { db, uid } from '../db.js';
import { settings, saveSettings, saveDress, nextCode, sortSizes, num, latin } from '../store.js';
import { can } from '../auth.js';
import { processPhoto } from '../images.js';
import { celebrate } from '../motion.js';
import { setLeave } from '../leave.js';

export const title = 'فساتين كتير بصورهم';
// "فري سايز" مقاس واحد مش اتنين: الأسامي اللي فيها مسافة بتتلقط الأول
const MULTI = ['فري سايز', 'فرى سايز', 'Free Size'];
export function parseSizes(v, known = []) {
  let t = latin(v); const got = [];
  for (const k of [...known.filter((x) => /\s/.test(x)), ...MULTI].sort((a, b) => b.length - a.length)) { const i = t.toLowerCase().indexOf(k.toLowerCase()); if (i >= 0) { got.push(k); t = t.slice(0, i) + ' ' + t.slice(i + k.length); } }
  return sortSizes([...new Set([...got, ...words(t, known)])]);
}
const words = (v, known) => ([...new Set(String(v).split(/[\s,،/+-]+/).filter(Boolean).map((x) => known.find((k) => k.toLowerCase() === x.toLowerCase()) || x.toUpperCase()))]);
// صورة صغيرة للعرض بس: 50 صورة موبايل بحجمها الكامل بتوقّف الجهاز
async function mini(file) {
  const b = await createImageBitmap(file, { resizeWidth: 260, resizeQuality: 'medium' });
  const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(b, 0, 0); b.close?.();
  return URL.createObjectURL(await new Promise((r) => { c.toBlob(r, 'image/jpeg', 0.75); }));
}

export async function render(el, _p, { navigate }) {
  const s = await settings(), urls = [], bases = {};
  for (const t of s.types) bases[t.name] = await nextCode(t.name);
  const base = { type: s.types[0]?.name || '', sizes: '', rent: '', deposit: '', visible: false, per: 1 };
  let items = [], busy = false, stop = false, loading = 0; // items: [{ id, photos: [{ id, file, url }], type, sizes, rent }]
  // الكود المتوقع لكل فستان بالترتيب. الكود النهائي بيتحسب وقت الحفظ
  const codes = () => { const n = {}; return items.map((it) => { const [p, x] = bases[it.type].split('-'); n[it.type] = (n[it.type] ?? parseInt(x, 10) - 1) + 1; return `${p}-${String(n[it.type]).padStart(3, '0')}`; }); };
  const opts = (v) => s.types.map((t) => `<option${t.name === v ? ' selected' : ''}>${esc(t.name)}</option>`).join('');

  el.innerHTML = `<a class="crumb" href="#/dresses">${icon('back')}الفساتين</a>
  <div class="head"><div><h1>فساتين كتير بصورهم</h1><p>كل صورة بتبقى فستان بكوده. الباقي تكمليه بعدين على مهلك.</p></div></div>
  <section class="card st" style="margin-bottom:16px"><h2 class="sec">${icon('sliders')}بيانات للكل <small>تتغير لأي فستان لوحده تحت</small></h2>
    <div class="fgrid blk-b">
      <div class="f"><label for="bk-t">النوع</label><select class="in" id="bk-t">${opts(base.type)}</select></div>
      <div class="f"><label for="bk-n">كل فستان ليه</label><select class="in" id="bk-n">${[[1, 'صورة واحدة'], [2, 'صورتين ورا بعض'], [3, '3 صور ورا بعض'], [4, '4 صور ورا بعض'], [5, '5 صور ورا بعض']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
      <div class="f"><label for="bk-z">المقاسات <span class="hint">بمسافة بينهم</span></label><input class="in" id="bk-z" placeholder="38 40" autocomplete="off"></div>
      <div class="f"><label for="bk-r">سعر الإيجار</label><div class="money"><input class="in" id="bk-r" inputmode="numeric" autocomplete="off"><em>${esc(s.currency)}</em></div></div>
      <div class="f"><label for="bk-d">التأمين</label><div class="money"><input class="in" id="bk-d" inputmode="numeric" autocomplete="off"><em>${esc(s.currency)}</em></div></div>
    </div>
    <label class="toggle" style="margin-top:12px"><span><b>ظاهرين على الموقع</b><small>سيبيه مقفول لحد ما تراجعيهم</small></span><span class="sw"><input type="checkbox" id="bk-v"><i></i></span></label></section>
  <section class="card st ph-drop" id="bk-x" style="margin-bottom:16px"><b>حطي صور الفساتين هنا</b><span class="hint">اختاريهم كلهم مرة واحدة، بنفس ترتيب تصويرهم.</span>
    <div class="acts"><label class="btn btn--dark">${icon('image')}اختاري الصور<input type="file" accept="image/*" multiple id="bk-f" hidden></label></div></section>
  <div class="blk" id="bk-l"></div>
  <div class="savebar"><span class="savebar__msg" id="bk-m">لسه مفيش صور</span><progress id="bk-p" max="1" value="0" hidden></progress><button class="btn btn--ghost" id="bk-stop" hidden>وقّفي</button><button class="btn btn--gold" id="bk-s" disabled>${icon('check')}احفظيهم</button></div>`;
  stagger(el);

  function paint() {
    const cs = codes();
    $('#bk-l', el).innerHTML = items.map((it, i) => `<article class="blk__c" data-i="${i}">
      <div class="blk__p">${it.photos.map((p, k) => `<span class="blk__f${k ? '' : ' is-first'}"><img src="${p.url}" alt="">${it.photos.length > 1 ? `<button type="button" data-split="${k}" title="خليها فستان لوحده" aria-label="خلي الصورة ${k + 1} فستان لوحده">${icon('scissors')}</button>` : ''}</span>`).join('')}</div>
      <div class="blk__h"><b class="code">${cs[i]}</b><button type="button" class="btn btn--ghost btn--sm btn--icon" data-rm aria-label="شيلي ${cs[i]}">${icon('trash')}</button></div>
      <select class="in in--sm" data-k="type" aria-label="نوع ${cs[i]}">${opts(it.type)}</select>
      <div class="blk__r"><input class="in in--sm" data-k="sizes" aria-label="مقاسات ${cs[i]}" placeholder="المقاس" value="${esc(it.sizes)}" autocomplete="off"><input class="in in--sm" data-k="rent" aria-label="إيجار ${cs[i]}" placeholder="الإيجار" inputmode="numeric" value="${esc(it.rent)}" autocomplete="off"></div>
      ${i < items.length - 1 ? `<button type="button" class="btn btn--ghost btn--sm" data-join>${icon('plus')}ضمّي اللي بعده عليه</button>` : ''}</article>`).join('');
    bar();
  }
  const bar = () => { const n = items.length, ph = items.reduce((t, x) => t + x.photos.length, 0); if (busy) return;
    $('#bk-m', el).innerHTML = loading ? `بقرا الصور، فاضل ${loading}` : n ? `<b>${n}</b> فستان من ${ph} صورة` : 'لسه مفيش صور';
    const b = $('#bk-s', el); b.disabled = !n || !!loading; b.classList.toggle('is-ready', !!n && !loading); b.innerHTML = `${icon('check')}${n ? `احفظي ${n === 1 ? 'الفستان' : n === 2 ? 'الفستانين' : `الـ${n}`}` : 'احفظيهم'}`; };
  const make = (photos) => ({ id: uid(), photos, type: base.type, sizes: base.sizes, rent: base.rent });
  // "كل فستان ليه كام صورة": بيقسم كل الصور من جديد بنفس الترتيب
  function regroup() { const all = items.flatMap((x) => x.photos), old = new Map(items.map((x) => [x.photos[0].id, x])); items = []; for (let i = 0; i < all.length; i += base.per) { const g = all.slice(i, i + base.per), o = old.get(g[0].id); items.push(o ? { ...o, photos: g } : make(g)); } paint(); }

  async function add(files) {
    if (busy) return;
    const have = new Set(items.flatMap((x) => x.photos.map((p) => p.key))), key = (f) => `${f.name}|${f.size}|${f.lastModified}`;
    const l = [...files].filter((f) => f.type.startsWith('image/')), fresh = l.filter((f) => !have.has(key(f)) && have.add(key(f)));
    if (l.length > fresh.length) toast(`${l.length - fresh.length} صورة متضافة قبل كده`, 'info');
    let bad = 0; loading += fresh.length; bar();
    for (const f of fresh) {
      try {
        const u = await mini(f); urls.push(u); if (!el.isConnected) return;
        const p = { id: uid(), key: key(f), file: f, url: u }, last = items.at(-1);
        // مكان فاضي في آخر فستان من نفس الدفعة
        if (last?.open && last.photos.length < base.per) last.photos.push(p); else { if (last) last.open = false; items.push({ ...make([p]), open: true }); }
      } catch { bad++; }
      loading--; paint();
    }
    if (items.length) items.at(-1).open = false;
    if (bad) toast(`${bad} صورة مقدرتش أفتحها`, 'bad');
  }
  $('#bk-f', el).addEventListener('change', (e) => { add([...e.target.files]); e.target.value = ''; });
  const dz = $('#bk-x', el);
  dz.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); dz.classList.add('is-over'); } });
  dz.addEventListener('dragleave', () => dz.classList.remove('is-over'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('is-over'); add([...e.dataTransfer.files]); });

  // قيمة "للكل" بتتكتب في كل فستان لسه عليه القيمة القديمة، واللي اتغير بالإيد بيفضل زي ما هو
  const all = (k, v) => { for (const it of items) if (it[k] === base[k]) it[k] = v; base[k] = v; };
  $('.blk-b', el).addEventListener('change', (e) => { const t = e.target; if (t.id === 'bk-t') { all('type', t.value); paint(); } if (t.id === 'bk-n') { base.per = Number(t.value); regroup(); } });
  $('.blk-b', el).addEventListener('input', (e) => { const t = e.target, k = { 'bk-z': 'sizes', 'bk-r': 'rent' }[t.id]; if (k) { all(k, t.value); $$('.blk__c', el).forEach((c, i) => { $(`[data-k="${k}"]`, c).value = items[i][k]; }); } if (t.id === 'bk-d') base.deposit = t.value; });
  $('#bk-v', el).addEventListener('change', (e) => { base.visible = e.target.checked; });
  $('#bk-l', el).addEventListener('input', (e) => { const c = e.target.closest('[data-i]'), k = e.target.dataset.k; if (c && k) items[c.dataset.i][k] = e.target.value; });
  $('#bk-l', el).addEventListener('change', (e) => { if (e.target.dataset.k === 'type') paint(); });
  $('#bk-l', el).addEventListener('click', (e) => {
    const c = e.target.closest('[data-i]'); if (!c || busy) return; const i = Number(c.dataset.i), it = items[i], sp = e.target.closest('[data-split]');
    if (e.target.closest('[data-rm]')) { items.splice(i, 1); paint(); }
    else if (e.target.closest('[data-join]')) { it.photos.push(...items[i + 1].photos); items.splice(i + 1, 1); paint(); }
    else if (sp) { const [p] = it.photos.splice(Number(sp.dataset.split), 1); items.splice(i + 1, 0, { ...it, id: uid(), photos: [p] }); paint(); }
  });

  $('#bk-stop', el).addEventListener('click', () => { stop = true; $('#bk-stop', el).disabled = true; });
  $('#bk-s', el).addEventListener('click', async () => {
    if (busy || loading || !items.length) return;
    busy = true; stop = false; el.classList.add('is-saving');
    const pr = $('#bk-p', el), msg = $('#bk-m', el), total = items.reduce((t, x) => t + x.photos.length, 0); let done = 0, made = 0, bad = 0;
    pr.hidden = false; pr.max = total; pr.value = 0; $('#bk-s', el).hidden = true; $('#bk-stop', el).hidden = false; $('#bk-stop', el).disabled = false;
    $$('.blk-b input, .blk-b select, #bk-v, #bk-f, .blk__c input, .blk__c select, .blk__c button', el).forEach((x) => { x.disabled = true; });
    const known = new Set(s.sizes); let failed = null; const left = [];
    // فستان فستان: لو وقفت في النص، اللي اتحفظ اتحفظ كامل واللي لسه بيفضل هنا
    while (items.length && !stop && el.isConnected) {
      const it = items[0], id = uid(), saved = [];
      try {
        for (const p of it.photos) {
          msg.textContent = `بحفظ ${done + 1} من ${total}`;
          let rec = null; try { rec = await processPhoto(p.file, id, saved.length); } catch { bad++; }
          if (rec) { await db.put('photos', rec); saved.push(rec.id); }
          pr.value = ++done;
        }
        if (!saved.length) { left.push(it); items.shift(); continue; }
        const sizes = parseSizes(it.sizes, s.sizes); sizes.forEach((z) => known.add(z));
        await saveDress({ id, code: await nextCode(it.type), name: '', type: it.type, sizes, color: '', status: 'available', visible: base.visible, forSale: false, rentPrice: num(it.rent), salePrice: null, deposit: num(base.deposit), cost: null, description: '', photos: saved });
        made++; items.shift(); $('.blk__c', el)?.remove();
      } catch (x) { failed = x; for (const k of saved) await db.del('photos', k).catch(() => {}); break; }
    }
    items.push(...left);
    if (known.size > s.sizes.length && can('settings')) { const now = await settings(); s.sizes = now.sizes = sortSizes([...new Set([...now.sizes, ...known])]); await saveSettings(now); }
    for (const t of s.types) bases[t.name] = await nextCode(t.name);
    busy = false; if (!el.isConnected) return;
    el.classList.remove('is-saving'); pr.hidden = true; $('#bk-stop', el).hidden = true; $('#bk-s', el).hidden = false;
    $$('.blk-b input, .blk-b select, #bk-v, #bk-f', el).forEach((x) => { x.disabled = false; });
    if (made) celebrate(`اتحفظ ${made} فستان`);
    if (failed) { console.error(failed); toast(/quota/i.test(failed.name + failed.message) ? 'مساحة الجهاز خلصت' : 'حصلت مشكلة في الحفظ', 'bad', 5000); }
    else if (bad) toast(`${bad} صورة مقدرتش أجهزها`, 'bad', 5000);
    if (!items.length) { toast(`اتحفظ ${made} فستان`); navigate('dresses'); } else { if (made) toast(`اتحفظ ${made}، ولسه ${items.length}`); paint(); }
  });
  const warn = (e) => { if (items.length) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', warn);
  setLeave(() => (busy ? { title: 'لسه بيحفظ', text: `لو خرجتي، ${items.length} فستان مش هيتحفظوا.` } : items.length || loading ? { title: 'تخرجي وتسيبي الصور؟', text: `${items.length || 'الصور دي'}${items.length ? ' فستان' : ''} لسه متحفظوش، وهتختاري الصور من الأول.` } : null));
  return () => { setLeave(null); removeEventListener('beforeunload', warn); urls.forEach((u) => URL.revokeObjectURL(u)); };
}
