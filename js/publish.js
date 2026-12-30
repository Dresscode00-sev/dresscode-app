// النشر: البرنامج بيبني ملفات الموقع ويرفعها على GitHub في تعديل واحد.
// الصور بتتسمّى ببصمة محتواها، فالصورة اللي اترفعت قبل كده مبتترفعش تاني.
import { db } from './db.js';
import { dresses, site, sortSizes, settings } from './store.js';
import { photosOf, asBlob } from './images.js';
import { isActive, blockStart, blockEnd } from './bookings.js';
import { today, addDays } from './dates.js';
import { must } from './auth.js';
import { cloudInfo, PROJECT, PUB_HOLD } from './cloud.js';

const enc = new TextEncoder();
async function hash(blob) {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function b64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// تيك توك: بيقبل لينك الحساب أو اسمه بس (@dresscode) ويرجع لينك صحيح، أو فاضي لو الكلام مش حساب
export function tiktokUrl(v) {
  v = String(v || '').trim();
  if (!v) return '';
  if (/^https:\/\/(www\.|vm\.|vt\.)?tiktok\.com\//i.test(v)) return v;
  const h = v.replace(/^(https?:\/\/)?(www\.)?tiktok\.com\//i, '').replace(/^@/, '').split(/[/?#\s]/)[0];
  return /^[\w.]{2,24}$/.test(h) ? `https://www.tiktok.com/@${h}` : '';
}

const ext = (b) => ({ 'image/jpeg': 'jpg', 'image/png': 'png' }[b.type] || 'webp');
const textBlob = (obj) => new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json' });

// الأيام المحجوزة بس (من الاستلام لحد آخر يوم تنظيف)، من غير أي اسم أو رقم عميلة.
// الحجوزات اللي خلصت مبتطلعش، والفترات المتلاصقة بتتدمج عشان محدش يعرف عدد الحجوزات.
// الموقع بيسأل عن يوم المناسبة: فاليوم بيتقفل لو الاستلام قبله أو الرجوع والتنظيف بعده هيخبطوا في حجز (زي حساب البرنامج)
async function bookedRanges(dressId, s) {
  const t = today(), after = (Number(s.returnAfter) || 0) + (Number(s.cleanDays) || 0), before = Number(s.pickupBefore) || 0;
  const list = (await db.byIndex('bookings', 'dressId', dressId))
    .filter((b) => isActive(b) && blockEnd(b) >= t)
    .map((b) => [addDays(blockStart(b), -after), blockEnd(b) === '9999-12-31' ? addDays(t, 730) : addDays(blockEnd(b), before)])
    .map(([a, z]) => [a < t ? t : a, z])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const out = [];
  for (const r of list) {
    const last = out.at(-1);
    if (last && r[0] <= addDays(last[1], 1)) { if (r[1] > last[1]) last[1] = r[1]; } else out.push([...r]);
  }
  return out;
}

export async function build() {
  const s = await site(), S = await settings(), prices = !!s.settings?.showPrices;
  const files = [];          // { path, blob }
  const out = [];
  for (const d of await dresses()) {
    // التالف مبيتأجرش، فمبيظهرش للزباين لحد ما يتصلّح
    if (!d.visible || d.status === 'sold' || d.status === 'damaged') continue;
    const photos = [];
    for (const p of await photosOf(d)) {
      const ws = Object.keys(p.versions).map(Number).sort((a, b) => a - b);
      const paths = {};
      for (const w of ws) {
        const blob = await asBlob(p.versions[w]);
        const path = `assets/dresses/${String(d.code).replace(/[^\w-]+/g, '_')}-${await hash(blob)}-${w}.${ext(blob)}`;
        paths[w] = path; files.push({ path, blob, image: true });
      }
      const big = ws.at(-1), mid = ws.find((w) => w >= 1200) || big;
      photos.push({
        src: paths[mid], full: paths[big],
        srcset: ws.map((w) => `${paths[w]} ${w}w`).join(', '),
        w: big, h: Math.round(p.h * big / p.w),
        focus: `${p.focus.x}% ${p.focus.y}%`,
      });
    }
    out.push({
      id: d.id, code: d.code, name: d.name || '', type: d.type, sizes: sortSizes(d.sizes || []), color: d.color || '',
      visible: true, forSale: !!d.forSale,
      // الأسعار مقفولة في الموقع؟ مابتطلعش في الملف أصلاً (الملف أي حد يقدر يفتحه)
      price: prices ? d.rentPrice ?? null : null, salePrice: prices && d.forSale ? d.salePrice ?? null : null,
      description: d.description || '',
      booked: await bookedRanges(d.id, S), photos, art: d.art || null,
    });
  }
  files.push({ path: 'data/dresses.json', blob: textBlob({ note: 'الملف ده بيتعمل من البرنامج. الحجوزات تواريخ بس من غير بيانات عملاء.', updated: new Date().toISOString(), ...(myShop() ? { shop: myShop() } : {}), dresses: out }) });

  // صورة الإطار اللي في آخر الموقع: الموقع بياخد مساراتها بدل الرقم اللي جوه البرنامج
  const pub = structuredClone(s);
  pub.brand.visitImage = null;
  // طلبات الحجز من الموقع: عنوان السيرفر ورقم المحل بس (الاتنين عامين، والسيرفر هو اللي بيتأكد من كل طلب)
  const cl = cloudInfo(), on = !!S.feat.req && !!cl?.shopId;
  pub.request = on ? { on: true, url: cl.url, key: PROJECT.key, shop: cl.shopId } : { on: false };
  const vp = s.brand.visitImage ? await db.meta('visitPhoto', null) : null;
  if (vp) {
    // الإطار صغير، فنسخة 1200 كفاية حتى على شاشات الموبايل الحادة
    const all = Object.keys(vp.versions).map(Number).sort((a, b) => a - b);
    const ws = all.filter((w) => w <= 1200).length ? all.filter((w) => w <= 1200) : [all[0]];
    const paths = {};
    for (const w of ws) {
      const blob = await asBlob(vp.versions[w]);
      const path = `assets/site/frame-${await hash(blob)}-${w}.${ext(blob)}`;
      paths[w] = path; files.push({ path, blob, image: true });
    }
    const big = ws.at(-1);
    pub.brand.visitImage = { src: paths[big], srcset: ws.map((w) => `${paths[w]} ${w}w`).join(', '), w: big, h: Math.round(vp.h * big / vp.w) };
  }
  files.push({ path: 'data/site.json', blob: textBlob(pub) });
  return { files, count: out.length };
}

async function gh(cfg, path, opt = {}) {
  if (!cfg.owner || !cfg.repo) throw new Error('اكتبي حساب ومستودع موقع المحل في إعدادات الربط');
  // نت واقف: من غير مهلة النشر كان بيفضل "بيحدّث" على طول. (مش AbortSignal.timeout: مش موجودة في الآيفون القديم)
  const stop = new AbortController(), clock = setTimeout(() => stop.abort(), path === '/git/blobs' ? 180e3 : 45e3);
  try { return await ask(cfg, path, opt, stop.signal); }
  catch (e) { throw stop.signal.aborted ? new Error('النت ضعيف وGitHub مردش. جربي تاني') : e instanceof TypeError ? new Error('مفيش نت') : e; }
  finally { clearTimeout(clock); }
}
async function ask(cfg, path, opt, signal) {
  const r = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`, {
    signal, cache: 'no-store', // من غيره المتصفح ممكن يرجّع آخر حالة للمستودع من دقيقة فاتت
    ...opt,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!r.ok) {
    // GitHub له حد في الساعة: ده مش عيب في المفتاح
    const why = r.status === 403 || r.status === 429 ? await r.json().then((x) => x.message || '', () => '') : '';
    if (r.status === 429 || r.headers.get('x-ratelimit-remaining') === '0' || r.headers.get('retry-after') || /rate limit|abuse/i.test(why)) {
      const s = Number(r.headers.get('retry-after')) || Math.max(60, (Number(r.headers.get('x-ratelimit-reset')) || 0) - Date.now() / 1000);
      throw Object.assign(new Error(`GitHub وصل لحد الرفع. جربي بعد ${Math.max(1, Math.ceil(Math.min(s, 3600) / 60))} دقيقة، واللي اترفع محفوظ وهيكمّل من مكانه`), { limit: true });
    }
    const msg = r.status === 401 ? 'المفتاح غلط أو انتهى. اعملي مفتاح جديد.' : r.status === 403 || r.status === 404 ? 'المفتاح مش معاه صلاحية على المستودع ده (لازم Contents: Read and write).' : `GitHub رجّع خطأ ${r.status}`;
    throw new Error(msg);
  }
  return r.status === 204 ? null : r.json();
}

export async function testConnection(cfg) {
  const repo = await gh(cfg, '');
  if (!repo.permissions?.push) throw new Error('المفتاح بيقرا بس، ومش بيكتب. خليه Contents: Read and write.');
  return repo;
}

// نشرة واحدة في المرة (الزرار والنشر اللي لوحده)
let line = Promise.resolve();
const inLine = (fn) => { const p = line.then(fn); line = p.catch(() => {}); return p; };

// ---------- الأيام المحجوزة بس ----------
export async function daysOf(S) {
  const out = [];
  for (const d of await dresses()) out.push({ id: d.id, code: d.code, off: d.status === 'sold' || d.status === 'damaged', show: !!d.visible, booked: await bookedRanges(d.id, S) });
  return out;
}
// اليوم بيعدّي لوحده: فترة بدأت امبارح أو من شهر نفس الحاجة، فمابتتحسبش تغيير
const same = (a, b, t) => { const k = (l) => JSON.stringify((l || []).filter((r) => r[1] >= t).map(([x, y]) => [x < t ? t : x, y > addDays(t, 600) ? '~' : y])); return k(a) === k(b); };
// live: فساتين الموقع دلوقتي. مابنلمسش غير الأيام والظهور: أي تعديل تاني مستني النشر بيفضل مستني
export function mergeDays(live, list, t = today()) {
  let changed = false; const seen = new Set();
  const rows = live.map((x) => {
    const d = list.find((y) => x.id && y.id === x.id) || list.find((y) => !x.id && y.code === x.code);
    if (!d) { if (!x.id || x.visible === false) return x; changed = true; return { ...x, visible: false }; } // اتمسح من البرنامج
    seen.add(d.id);
    const visible = d.off ? false : x.visible !== false || d.show;
    if ((x.visible !== false) === visible && same(x.booked, d.booked, t)) return x;
    changed = true; return { ...x, visible, booked: d.booked };
  });
  return { rows, changed, missing: list.filter((d) => d.show && !d.off && !seen.has(d.id)).length };
}
// موقع محل تاني؟ (مستودع غلط، أو جهاز كان مربوط بمحل واتربط بغيره)
const myShop = () => cloudInfo()?.shopId || '';
const notMine = (live) => !!live?.shop && live.shop !== myShop();
const OTHER = 'المستودع ده عليه موقع محل تاني. راجعي إعدادات الربط في صفحة الموقع';
async function liveFile(cfg, at) {
  const f = await gh(cfg, `/contents/data/dresses.json?ref=${at}`);
  const raw = f.content || (f.sha ? (await gh(cfg, `/git/blobs/${f.sha}`)).content : ''); // أكبر من 1 ميجا: بييجي من هنا
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw.replace(/\s/g, '')), (c) => c.charCodeAt(0))));
}
export const publishDays = (cfg, list) => inLine(async () => {
  must('site.edit');
  const branch = cfg.branch || 'main', ref = await gh(cfg, `/git/ref/heads/${branch}`), at = ref.object.sha;
  const live = await liveFile(cfg, at);
  if (notMine(live)) throw new Error(OTHER);
  // محلات من غير سحابة مالهاش رقم: لو ولا فستان على الموقع معروف هنا، يبقى الموقع ده مش بتاعنا
  if (live.dresses?.filter((x) => x.id && x.visible !== false).length > 2 && !live.dresses.some((x) => list.some((y) => y.id === x.id || y.code === x.code && !x.id))) throw new Error(OTHER);
  if (!Array.isArray(live.dresses)) throw new Error('ملف الفساتين على الموقع مش مفهوم. انشري مرة بإيدك');
  const { rows, changed, missing } = mergeDays(live.dresses, list);
  if (!changed) return { changed, missing };
  const base = await gh(cfg, `/git/commits/${at}`);
  const tree = await gh(cfg, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree: [{ path: 'data/dresses.json', mode: '100644', type: 'blob', content: JSON.stringify({ ...live, updated: new Date().toISOString(), dresses: rows }, null, 2) + '\n' }] }) });
  const c = await gh(cfg, '/git/commits', { method: 'POST', body: JSON.stringify({ message: 'تحديث الأيام المحجوزة من البرنامج', tree: tree.sha, parents: [at] }) });
  await gh(cfg, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) });
  return { changed, missing };
});

export const publish = (cfg, onStep = () => {}) => inLine(() => publishAll(cfg, onStep));
async function publishAll(cfg, onStep) {
  must('site.edit');
  // العلامة بتتشال بعد النشر، ولو ماتغيرتش بس: تعديل حصل واحنا بننشر، أو البرنامج اتقفل في النص، بيفضل متعلّم
  const mark = await db.meta('siteDirty', false);
  const r = await send(cfg, onStep);
  await db.edit('meta', 'siteDirty', (cur) => ((cur?.value ?? false) === mark ? { key: 'siteDirty', value: false } : undefined));
  localStorage.removeItem(PUB_HOLD);
  return r;
}
async function send(cfg, onStep) {
  onStep('بجهّز الملفات');
  const { files, count } = await build();
  const branch = cfg.branch || 'main';
  onStep('بكلّم GitHub');
  const ref = await gh(cfg, `/git/ref/heads/${branch}`);
  if (!cfg.force) { const live = await liveFile(cfg, ref.object.sha).catch((e) => { if (e.limit) throw e; return null; }); if (notMine(live)) throw Object.assign(new Error(OTHER), { other: true }); }
  const base = await gh(cfg, `/git/commits/${ref.object.sha}`);
  let head = ref.object.sha, root = base.tree.sha;
  const commit = async (tree, message) => {
    const t = await gh(cfg, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: root, tree }) });
    const c = await gh(cfg, '/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: t.sha, parents: [head] }) });
    await gh(cfg, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: c.sha }) });
    head = c.sha; root = t.sha;
  };
  // الصور الموجودة فعلاً في المستودع ده (مش قايمة محفوظة: المستودع ممكن يتغير أو صورة تتمسح منه)
  const have = await gh(cfg, `/git/trees/${base.tree.sha}?recursive=1`).catch(() => null);
  const uploaded = new Set((have?.tree || []).filter((x) => x.type === 'blob').map((x) => x.path));
  let tree = [];
  // نفس الصورة على فستانين: مرة واحدة. والصور الأول، والبيانات آخر حاجة
  const seen = new Set(), todo = files.filter((f) => (!f.image || !uploaded.has(f.path)) && !seen.has(f.path) && seen.add(f.path)).sort((a, b) => !!b.image - !!a.image);
  let i = 0;
  for (const f of todo) {
    onStep(f.image ? `برفع صورة ${++i} من ${todo.filter((x) => x.image).length}` : 'برفع بيانات الموقع');
    let blob;
    try { blob = await gh(cfg, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: await b64(f.blob), encoding: 'base64' }) }); }
    catch (e) { if (tree.some((x) => x.path.startsWith('assets/'))) await commit(tree.filter((x) => x.path.startsWith('assets/')), 'صور من البرنامج').catch(() => {}); throw e; }
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    // كل 60 صورة بتتحفظ: لو النشر وقف في النص بيكمّل من مكانه مش من الأول
    if (f.image && tree.length >= 60) { await commit(tree, `صور من البرنامج (${i})`); tree = []; }
  }
  // صور فساتين اتمسحت أو اتغيرت: مالهاش مكان على الموقع
  if (have && !have.truncated) { const use = new Set(files.map((f) => f.path)); for (const p of uploaded) if (/^assets\/(dresses\/|site\/frame-)/.test(p) && !use.has(p)) tree.push({ path: p, mode: '100644', type: 'blob', sha: null }); }
  onStep('بحفظ التعديل');
  await commit(tree, `تحديث الموقع من البرنامج: ${count} فستان`);
  await db.setMeta('publishedAt', Date.now());
  return { count, images: todo.filter((f) => f.image).length, commit: head };
}

// من غير مفتاح: تنزيل ملفات البيانات عشان ترفعيها بإيدك
export async function downloadData() {
  const { files } = await build();
  for (const f of files.filter((x) => !x.image)) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f.blob); a.download = f.path.split('/').pop(); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
}
