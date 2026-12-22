// إعدادات الشكل على الجهاز ده بس (الثيم، الفاتح والغامق، حجم الخط، الحركة، أول شاشة).
// بتتحفظ على الجهاز من غير نت ومابتروحش السحابة: كل جهاز ليه شكله.
// ملف عادي مش module، وبيتحمّل في الـ head: عشان الألوان تتظبط قبل ما أي حاجة تترسم.
(() => {
  const KEY = 'dc.prefs';
  const DEF = { theme: 'gold', mode: 'light', fs: 1, motion: true, vol: 0.7, start: '' };
  const THEMES = [
    ['gold', 'دهبي', '#D2AE67', '#0F0E0D', '#F8F4EE'], ['rose', 'وردي', '#D98CA0', '#170E11', '#FBF4F5'],
    ['emerald', 'زمردي', '#7DBE9C', '#0B1410', '#F3F8F5'], ['sapphire', 'أزرق', '#8FB0E0', '#0C111B', '#F4F6FB'],
    ['plum', 'بنفسجي', '#B79AD9', '#120D18', '#F7F4FB'], ['silver', 'فضي', '#B8B8B8', '#101010', '#F6F6F6'],
  ];
  const SIZES = [[0.9, 'صغير'], [1, 'عادي'], [1.1, 'كبير'], [1.2, 'أكبر'], [1.35, 'كبير جداً']];
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const clean = (p) => ({
    theme: THEMES.some(([t]) => t === p.theme) ? p.theme : DEF.theme,
    mode: ['light', 'dark', 'auto'].includes(p.mode) ? p.mode : DEF.mode,
    fs: SIZES.some(([n]) => n === p.fs) ? p.fs : DEF.fs,
    motion: p.motion !== false,
    vol: [0, 0.35, 0.7, 1].includes(p.vol) ? p.vol : DEF.vol, // الصوت: 0 = مقفول
    start: ['', 'dresses', 'bookings', 'customers', 'money'].includes(p.start) ? p.start : '',
  });
  let cur;
  try { cur = clean(JSON.parse(localStorage.getItem(KEY)) || {}); } catch { cur = { ...DEF }; }
  function apply() {
    root.dataset.theme = cur.theme;
    root.dataset.mode = cur.mode === 'auto' ? (dark.matches ? 'dark' : 'light') : cur.mode;
    root.style.setProperty('--fs', cur.fs);
    root.classList.toggle('no-motion', !cur.motion);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES.find(([t]) => t === cur.theme)[3]);
  }
  dark.addEventListener('change', apply);
  // تغيير من شباك تاني على نفس الجهاز
  addEventListener('storage', (e) => { if (e.key === KEY) { try { cur = clean(JSON.parse(e.newValue) || {}); } catch { cur = { ...DEF }; } apply(); } });
  apply();
  window.dcPrefs = {
    THEMES, SIZES, DEF,
    get: () => ({ ...cur }),
    set(p) { cur = clean({ ...cur, ...p }); try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* المساحة مليانة */ } apply(); return { ...cur }; },
  };
})();
