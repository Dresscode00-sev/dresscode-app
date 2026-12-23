// النشر: البرنامج بيبني ملفات الموقع ويرفعها على GitHub في تعديل واحد.
// الصور بتتسمّى ببصمة محتواها، فالصورة اللي اترفعت قبل كده مبتترفعش تاني.
import { db } from './db.js';
import { dresses, site, sortSizes, settings } from './store.js';
import { photosOf, asBlob } from './images.js';
import { isActive, blockEnd } from './bookings.js';
import { today, addDays } from './dates.js';
import { must } from './auth.js';
import { cloudInfo, PROJECT } from './cloud.js';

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

const textBlob =(obj) => new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json' });

// الأيام المحجوزة بس (من الاستلام لحد آخر يوم تنظيف)، من غير أي اسم أو رقم عميلة.
// الحجوزات اللي خلصت مبتطلعش، والفترات المتلاصقة بتتدمج عشان محدش يعرف عدد الحجوزات.
async function bookedRanges(dressId) {
  const t = today();
  const list = (await db.byIndex('bookings', 'dressId', dressId))
    .filter((b) => isActive(b) && blockEnd(b) >= t)
    .map((b) => [b.pickup < t ? t : b.pickup, blockEnd(b) === '9999-12-31' ? addDays(t, 730) : blockEnd(b)])
    .sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const out = [];
  for (const r of list) {
    const last = out.at(-1);
    if (last && r[0] <= addDays(last[1], 1)) { if (r[1] > last[1]) last[1] = r[1]; } else out.push([...r]);
  }
  return out;
}

export async function build() {
  const s = await site();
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
        const path = `assets/dresses/${d.code}-${await hash(blob)}-${w}.webp`;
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
      code: d.code, name: d.name || '', type: d.type, sizes: sortSizes(d.sizes || []), color: d.color || '',
      visible: true, forSale: !!d.forSale,
      price: d.rentPrice ?? null, salePrice: d.forSale ? d.salePrice ?? null : null,
      description: d.description || '',
      booked: await bookedRanges(d.id), photos, art: d.art || null,
    });
  }
  files.push({ path: 'data/dresses.json', blob: textBlob({ note: 'الملف ده بيتعمل من البرنامج. الحجوزات تواريخ بس من غير بيانات عملاء.', updated: new Date().toISOString(), dresses: out }) });

  // صورة الإطار اللي في آخر الموقع: الموقع بياخد مساراتها بدل الرقم اللي جوه البرنامج
  const pub = structuredClone(s);
  pub.brand.visitImage = null;
  // طلبات الحجز من الموقع: عنوان السيرفر ورقم المحل بس (الاتنين عامين، والسيرفر هو اللي بيتأكد من كل طلب)
  const cl = cloudInfo(), on = !!(await settings()).feat.req && !!cl?.shopId;
  pub.request = on ? { on: true, url: cl.url, key: PROJECT.key, shop: cl.shopId } : { on: false };
  const vp = s.brand.visitImage ? await db.meta('visitPhoto', null) : null;
  if (vp) {
    // الإطار صغير، فنسخة 1200 كفاية حتى على شاشات الموبايل الحادة
    const all = Object.keys(vp.versions).map(Number).sort((a, b) => a - b);
    const ws = all.filter((w) => w <= 1200).length ? all.filter((w) => w <= 1200) : [all[0]];
    const paths = {};
    for (const w of ws) {
      const blob = await asBlob(vp.versions[w]);
      const path = `assets/site/frame-${await hash(blob)}-${w}.webp`;
      paths[w] = path; files.push({ path, blob, image: true });
    }
    const big = ws.at(-1);
    pub.brand.visitImage = { src: paths[big], srcset: ws.map((w) => `${paths[w]} ${w}w`).join(', '), w: big, h: Math.round(vp.h * big / vp.w) };
  }
  files.push({ path: 'data/site.json', blob: textBlob(pub) });
  return { files, count: out.length };
}

async function gh(cfg, path, opt = {}) {
  const r = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`, {
    ...opt,
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (!r.ok) {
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

export async function publish(cfg, onStep = () => {}) {
  must('site.edit');
  onStep('بجهّز الملفات');
  const { files, count } = await build();
  const uploaded = new Set(await db.meta('uploaded', []));
  const branch = cfg.branch || 'main';
  onStep('بكلّم GitHub');
  const ref = await gh(cfg, `/git/ref/heads/${branch}`);
  const base = await gh(cfg, `/git/commits/${ref.object.sha}`);
  const tree = [];
  const todo = files.filter((f) => !f.image || !uploaded.has(f.path));
  let i = 0;
  for (const f of todo) {
    onStep(f.image ? `برفع صورة ${++i} من ${todo.filter((x) => x.image).length}` : 'برفع بيانات الموقع');
    const blob = await gh(cfg, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: await b64(f.blob), encoding: 'base64' }) });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  onStep('بحفظ التعديل');
  const t = await gh(cfg, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
  const commit = await gh(cfg, '/git/commits', { method: 'POST', body: JSON.stringify({ message: `تحديث الموقع من البرنامج: ${count} فستان`, tree: t.sha, parents: [ref.object.sha] }) });
  await gh(cfg, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  files.filter((f) => f.image).forEach((f) => uploaded.add(f.path));
  await db.setMeta('uploaded', [...uploaded]);
  await db.setMeta('siteDirty', false);
  await db.setMeta('publishedAt', Date.now());
  return { count, images: todo.filter((f) => f.image).length, commit: commit.sha };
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
