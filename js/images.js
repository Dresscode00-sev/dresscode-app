// الصور: الأصل بيتحفظ زي ما هو بالظبط، ونسخ الموقع بتتعمل منه.
// 600 للكروت على الموبايل، 1200 للكروت الكبيرة، 2400 للزوم.
import { db, uid } from './db.js';

export const WIDTHS = [600, 1200, 2400];
export const GUIDE = {
  minLong: 2400,   // أقل طول للضلع الكبير عشان الزوم يفضل حاد
  okLong: 1600,    // تحت كده الصورة هتبان مش حادة
  ratio: 3 / 4,    // طولي (عرض ÷ طول)، زي كروت الموقع
};

async function bitmap(blob) {
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); }
  catch { return await createImageBitmap(blob); }
}

// تصغير على مراحل (نص بنص) عشان الصورة متبقاش مشرشرة
function resize(src, w, h) {
  let cur = src, cw = src.width, ch = src.height;
  while (cw / 2 > w) {
    const c = new OffscreenCanvas(Math.round(cw / 2), Math.round(ch / 2));
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, c.width, c.height);
    cur = c; cw = c.width; ch = c.height;
  }
  const out = new OffscreenCanvas(w, h);
  const x = out.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, w, h);
  return out;
}

// حدة الصورة: لو قليلة يبقى الصورة مهزوزة أو مش في الفوكس
function sharpness(bmp) {
  const W = 512, H = Math.round(512 * bmp.height / bmp.width);
  const c = resize(bmp, W, H); const d = c.getContext('2d').getImageData(0, 0, W, H).data;
  const g = new Float32Array(W * H); for (let i = 0; i < W * H; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  let sum = 0, sq = 0, n = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W];
    sum += l; sq += l * l; n++;
  }
  const mean = sum / n; return sq / n - mean * mean;
}

export function checkQuality({ w, h, sharp }) {
  const long = Math.max(w, h), notes = [];
  if (long < GUIDE.okLong) notes.push({ tone: 'bad', text: `الصورة صغيرة (\u2066${w}×${h}\u2069). هتبان مش حادة في الزوم، صوّريها تاني بكاميرا الموبايل العادية من غير زوم.` });
  else if (long < GUIDE.minLong) notes.push({ tone: 'warn', text: `الصورة مقبولة (\u2066${w}×${h}\u2069)، بس الزوم مش هيبقى في أحسن حالاته. الأفضل ${GUIDE.minLong} بكسل أو أكتر.` });
  if (w > h) notes.push({ tone: 'warn', text: 'الصورة بالعرض. الفستان بيبان أحسن في صورة طولية (امسكي الموبايل واقف).' });
  if (sharp < 60) notes.push({ tone: 'bad', text: 'الصورة شكلها مهزوزة أو مش واضحة. ثبّتي الموبايل واضغطي على الفستان في الشاشة قبل ما تصوّري.' });
  else if (sharp < 140) notes.push({ tone: 'warn', text: 'الصورة ممكن تبقى أوضح. جرّبي إضاءة أكتر (جنب الشباك أحسن).' });
  return notes;
}

// بياخد ملف من الموبايل أو الكمبيوتر ويرجع سجل صورة جاهز للحفظ
export async function processPhoto(file, dressId, order, onStep = () => {}) {
  onStep('بقرا الصورة');
  const bmp = await bitmap(file);
  const w = bmp.width, h = bmp.height;
  onStep('بفحص الجودة');
  const sharp = sharpness(bmp);
  const versions = {};
  // منكبّرش صورة صغيرة أبداً، ده بيبوّظها: أكبر نسخة بتبقى بحجم الأصل
  // وأكبر نسخة بحجم الصورة الأصلية (لحد 4000) عشان الزوم على الموقع يبقى بنفس جودة الأصل
  const targets = WIDTHS.filter((t) => t < w);
  const top = Math.min(w, 4000);
  if (!targets.includes(top)) targets.push(top);
  for (const tw of targets) {
    onStep(`بعمل نسخة ${tw}`);
    const th = Math.round(h * tw / w);
    const c = resize(bmp, tw, th);
    const quality = tw >= 2400 ? 0.9 : 0.86;
    let b = await c.convertToBlob({ type: 'image/webp', quality });
    if (b.type !== 'image/webp') b = await c.convertToBlob({ type: 'image/jpeg', quality }); // سفاري مابيعملش webp وكان بيطلّع PNG ضخم
    versions[tw] = b;
  }
  bmp.close?.();
  return {
    id: uid(), dressId, order,
    original: file, originalType: file.type, originalName: file.name, originalSize: file.size,
    w, h, sharp: Math.round(sharp), versions,
    focus: { x: 50, y: 40 },
    addedAt: Date.now(),
  };
}

export async function photosOf(dress) {
  let all = await db.byIndex('photos', 'dressId', dress.id);
  const order = dress.photos || [];
  // صورة اتضافت والتعديل متحفظش: مش من صور الفستان
  if (dress.photos) all = all.filter((p) => order.includes(p.id));
  return all.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

// روابط مؤقتة للصور جوه البرنامج
const urls = new Map();
// key: رقم الصورة. كل قراية من الجهاز بترجع نسخة جديدة من نفس الصورة، ومن غيره كان كل فتح شاشة بيحجز مكان تاني في الذاكرة
export function urlFor(blob, key) {
  key ||= blob;
  if (!blob) return '';
  if (typeof blob === 'string') return blob; // صورة على السحابة
  if (!(blob instanceof Blob)) return '';
  if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob));
  return urls.get(key);
}
export const thumb = (p) => urlFor(p.versions[600] || p.versions[Object.keys(p.versions)[0]] || p.original, p.id + '/t');
// أكبر نسخة موجودة: للزوم على الأجهزة اللي الأصل مش عليها
export const biggest = (p) => p.versions[Math.max(...Object.keys(p.versions).map(Number))];
export async function asBlob(v) {
  if (v instanceof Blob) return v;
  const r = await fetch(v); if (!r.ok) throw new Error('الصورة مانزلتش من السحابة');
  return r.blob();
}
export const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} ميجا` : `${Math.round(n / 1024)} ك.ب`);
