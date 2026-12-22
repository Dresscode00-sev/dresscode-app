// "افتكرني": الإيميل بيتحفظ على الجهاز، وجلسة الأدمن بتفضل بعد ما البرنامج يتقفل.
// الباسورد نفسه عمره ما بيتحفظ.
const ON = 'dc.remember', EMAIL = 'dc.email', ADMIN = 'dc.admin';
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

export const remembered = () => get(ON) === '1';
export const savedEmail = () => (remembered() ? get(EMAIL) || '' : '');
export function remember(on, email) {
  try {
    if (on) { localStorage.setItem(ON, '1'); localStorage.setItem(EMAIL, email); }
    else { for (const k of [ON, EMAIL, ADMIN]) localStorage.removeItem(k); }
  } catch { /* المساحة مليانة */ }
}
// مكان جلسة الأدمن: على الجهاز لو "افتكرني" متعلّم، وإلا لحد ما الشباك يتقفل
export const adminStore = {
  getItem: (k) => sessionStorage.getItem(k) || (remembered() ? get(k) : null),
  setItem: (k, v) => { sessionStorage.setItem(k, v); if (remembered()) try { localStorage.setItem(k, v); } catch { /* */ } },
  removeItem: (k) => { sessionStorage.removeItem(k); try { localStorage.removeItem(k); } catch { /* */ } },
};
export const forgetAdmin = () => adminStore.removeItem(ADMIN);
export const hasAdmin = () => !!adminStore.getItem(ADMIN);
