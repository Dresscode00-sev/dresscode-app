// التواريخ بتتخزن نص "2026-12-24" بتوقيت الجهاز، عشان مفيش لخبطة في المناطق الزمنية.

const pad = (n) => String(n).padStart(2, '0');
export const iso = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
export const today = () => iso(new Date());
// يوم الشغل: المحل اللي بيقفل بعد نص الليل لسه في نفس اليوم لحد 5 الصبح
export const workDay = (t = Date.now()) => iso(new Date(t - 5 * 3600e3));
export const parse = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const overlaps = (a1, a2, b1, b2) => a1 <= b2 && b1 <= a2;
export const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

const L = 'ar-EG-u-nu-latn';
export const fmt = (s, opt = { weekday: 'long', day: 'numeric', month: 'long' }) => (validDate(s) ? parse(s).toLocaleDateString(L, opt) : '—');
export const short = (s) => fmt(s, { day: 'numeric', month: 'short' });
export const dayName = (s) => fmt(s, { weekday: 'long' });
export const monthName = (y, m) => new Date(y, m, 1).toLocaleDateString(L, { month: 'long', year: 'numeric' });

// "النهارده"، "بكرة"، "بعد 5 أيام"، "من يومين"
export function rel(s) {
  if (!validDate(s)) return '';
  const n = diffDays(today(), s);
  if (n === 0) return 'النهارده';
  if (n === 1) return 'بكرة';
  if (n === -1) return 'امبارح';
  if (n === 2) return 'بعد يومين';
  if (n === -2) return 'من يومين';
  const a = Math.abs(n), unit = a <= 10 ? 'أيام' : 'يوم';
  return n > 0 ? `بعد ${a} ${unit}` : `من ${a} ${unit}`;
}
export const days = (n) => (n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`);

// أول يوم في الأسبوع عندنا السبت
export function monthGrid(y, m) {
  const first = new Date(y, m, 1);
  const lead = (first.getDay() + 1) % 7; // السبت = 0
  const start = new Date(y, m, 1 - lead);
  return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return { iso: iso(d), day: d.getDate(), inMonth: d.getMonth() === m }; });
}
export const WEEK = ['السبت', 'الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة'];
