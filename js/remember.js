// "افتكرني": الإيميل بيتحفظ على الجهاز، وجلسة الأدمن بتفضل بعد ما البرنامج يتقفل.
// الباسورد نفسه عمره ما بيتحفظ.
const ON = 'dc.remember', EMAIL = 'dc.email', ADMIN = 'dc.admin';
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

// اسم المستخدم: السيرفر بيتعامل بإيميل، فاليوزر بيتحول لعنوان داخلي ثابت (مفيش رسايل بتتبعت عليه).
// لو اتكتب إيميل حقيقي بيتساب زي ما هو.
const USERS = '@users.dresscode.app';
export const toEmail = (id) => { const s = String(id || '').trim().toLowerCase(); return s && !s.includes('@') ? s + USERS : s; };
export const toUser = (email) => { const s = String(email || ''); return s.endsWith(USERS) ? s.slice(0, -USERS.length) : s; };
export const validId = (id) => { const s = String(id || '').trim().toLowerCase(); return s.includes('@') ? /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s) && !s.endsWith(USERS) : /^[a-z0-9][a-z0-9._-]{2,23}$/.test(s); };

export const remembered = () => get(ON) === '1';
export const savedEmail = () => (remembered() ? get(EMAIL) || '' : '');
export function remember(on, email) {
  try {
    if (on) { localStorage.setItem(ON, '1'); localStorage.setItem(EMAIL, email); }
    else { for (const k of [ON, EMAIL, ADMIN]) localStorage.removeItem(k); }
  } catch { /* المساحة مليانة */ }
}
// على جهاز عليه محل: جلسة الأدمن للمرة دي بس، حتى لو "افتكريني" شغال لصاحبة المحل (الجهاز ممكن يبقى مع موظفة)
const ONCE = 'dc.admin.once';
export const adminOnce = () => sessionStorage.setItem(ONCE, '1');
const keep = () => remembered() && !sessionStorage.getItem(ONCE);
// مكان جلسة الأدمن: على الجهاز لو "افتكرني" متعلّم، وإلا لحد ما الشباك يتقفل
export const adminStore = {
  getItem: (k) => sessionStorage.getItem(k) || (keep() ? get(k) : null),
  setItem: (k, v) => { sessionStorage.setItem(k, v); if (keep()) try { localStorage.setItem(k, v); } catch { /* */ } },
  removeItem: (k) => { sessionStorage.removeItem(k); try { localStorage.removeItem(k); } catch { /* */ } },
};
export const forgetAdmin = () => adminStore.removeItem(ADMIN);
export const hasAdmin = () => !!adminStore.getItem(ADMIN);
