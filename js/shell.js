// شكل السحابة: الرسمة اللي فوق شاشة الدخول، وشباك الويندوز اللي بيفتح على شكل سحابة.
// برنامج الويندوز بيدّي الصفحة window.dcShell (من preload.js). في المتصفح والموبايل مش موجود.
import { esc } from './ui.js';

const shell = window.dcShell || null;
const root = document.documentElement;
export const inCloud = () => root.classList.contains('shell-cloud');

export function initShell() {
  if (!shell) return;
  root.classList.add('shell');
  try { root.classList.toggle('shell-cloud', shell.mode() === 'cloud'); } catch { /* شباك قديم */ }
  shell.onMode?.((m) => { root.classList.toggle('shell-cloud', m === 'cloud'); fit(); });
  addEventListener('resize', fit); fit();
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sh]'); if (!b) return;
    if (b.dataset.sh === 'close') shell.close?.(); else shell.minimize?.();
  });
  // سحب شباك الفستان بالماوس. مش بنستخدم -webkit-app-region في الـ CSS: أماكن السحب كانت بتفضل
  // متسجلة بعد ما الصفحة تنتقل للشباك العادي، والدوس عليها مكانش بيوصل (زي أرقام شاشة القفل)
  document.addEventListener('pointerdown', (e) => {
    if (!inCloud() || e.button !== 0 || !shell.dragStart) return;
    if (e.target.closest('.cwin__bar, button, input, a, label, select, textarea, [contenteditable], .fl, .pad, dialog, #modal, .toast')) return;
    e.preventDefault();
    const t = e.target;
    try { t.setPointerCapture(e.pointerId); } catch { /* */ }
    shell.dragStart();
    const end = () => { shell.dragEnd(); t.removeEventListener('pointerup', end); t.removeEventListener('pointercancel', end); t.removeEventListener('lostpointercapture', end); };
    t.addEventListener('pointerup', end); t.addEventListener('pointercancel', end); t.addEventListener('lostpointercapture', end);
  });
}
// الفستان مرسوم على 600×740. لو الشاشة صغيرة أو الويندوز مكبّر الكلام (125% / 150%) أو حد كبّر الصفحة،
// بنصغّر الفستان كله على قد الشباك ونوسّطه، عشان مفيش حاجة تطلع بره الرسمة
function fit() {
  if (!inCloud()) { root.style.removeProperty('--cw-s'); root.style.removeProperty('--cw-x'); return; }
  const s = Math.min(innerWidth / 600, innerHeight / 740);
  root.style.setProperty('--cw-s', s.toFixed(4));
  root.style.setProperty('--cw-x', (Math.max(0, innerWidth - 600 * s) / 2 / s).toFixed(1) + 'px');
}
// حد دخل: شباك السحابة بيتقفل والبرنامج بيفتح في شباكه العادي
export function opened() { if (inCloud()) shell?.opened?.(); }

// الناحية الغامقة في شاشة الدخول: فستان بيترسم بخط دهبي وبعدين بيلمع
const DRESS = 'M126 58Q150 74 174 58L180 64Q178 110 170 150Q166 170 172 190Q210 330 262 540Q150 566 38 540Q90 330 128 190Q134 170 130 150Q122 110 120 64Z';
const SPARKS = [[60, 520], [110, 470], [200, 480], [240, 530], [150, 300], [175, 120], [95, 400], [215, 380]];
const star = ([x, y]) => `M${x} ${y - 6}L${x + 1.5} ${y - 1.5}L${x + 6} ${y}L${x + 1.5} ${y + 1.5}L${x} ${y + 6}L${x - 1.5} ${y + 1.5}L${x - 6} ${y}L${x - 1.5} ${y - 1.5}Z`;
export const dressArt = () => `
  <section class="lk-art" aria-hidden="true">
    <div class="lk-art__spot"></div>
    <svg class="lk-dress" viewBox="0 0 300 600">
      <defs><linearGradient id="lk-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6E3AC"/><stop offset=".5" stop-color="#D2AE67"/><stop offset="1" stop-color="#A27B32"/></linearGradient></defs>
      <path class="lk-fill" d="${DRESS}"/>
      <path class="lk-d" pathLength="1" style="--t:.2s" d="M150 6Q162 6 162 16Q162 24 150 28L150 34M150 34L118 52M150 34L182 52"/>
      <path class="lk-d" pathLength="1" style="--t:.5s" d="${DRESS}"/>
      <path class="lk-d" pathLength="1" style="--t:1.4s" d="M128 190Q150 198 172 190"/>
      <path class="lk-d lk-fold" pathLength="1" style="--t:1.7s" d="M150 200Q148 380 140 552"/>
      <path class="lk-d lk-fold" pathLength="1" style="--t:1.85s" d="M140 205Q110 380 92 548"/>
      <path class="lk-d lk-fold" pathLength="1" style="--t:2s" d="M160 205Q190 380 208 548"/>
      ${SPARKS.map((p, i) => `<path class="lk-spark" style="--t:${(2.8 + i * 0.35).toFixed(2)}s;transform-origin:${p[0]}px ${p[1]}px" d="${star(p)}"/>`).join('')}
    </svg>
    <p class="lk-art__q">every dress tells a story</p>
  </section>`;
export const brandRow = () => `<div class="lkb"><img src="assets/icon-192.png" width="46" height="46" alt=""><b>Dress Code</b></div>`;

// شباك الويندوز أول ما البرنامج يفتح: الشباك نفسه فستان. اللوجو في الصدر والدخول في الجيبة
const GOWN = 'M244 70Q300 98 356 70L374 80Q372 150 356 206Q350 226 360 246Q470 300 560 640Q574 700 548 720Q300 748 52 720Q26 700 40 640Q130 300 240 246Q250 226 244 206Q228 150 226 80Z';
const HEM = [[90, 660], [160, 560], [450, 580], [520, 670], [300, 706], [230, 640], [380, 650]];
const star7 = ([x, y]) => `M${x} ${y - 7}L${x + 2} ${y - 2}L${x + 7} ${y}L${x + 2} ${y + 2}L${x} ${y + 7}L${x - 2} ${y + 2}L${x - 7} ${y}L${x - 2} ${y - 2}Z`;
export const cloudWindow = () => `
  <svg class="cwin" viewBox="0 0 600 740" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="cwin-g" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="560" y2="740"><stop offset="0" stop-color="#F6E3AC"/><stop offset=".5" stop-color="#C49A4A"/><stop offset="1" stop-color="#8E6A2A"/></linearGradient>
      <linearGradient id="cwin-f" gradientUnits="userSpaceOnUse" x1="0" y1="60" x2="0" y2="740"><stop offset="0" stop-color="#FFFDF9"/><stop offset=".7" stop-color="#FBF7F0"/><stop offset="1" stop-color="#F1E8D8"/></linearGradient></defs>
    <path class="cwin__hang" pathLength="1" d="M300 6Q316 6 316 20Q316 30 300 34V42L250 62M300 42L350 62"/>
    <path class="cwin__fill" d="${GOWN}"/>
    <path class="cwin__line" pathLength="1" d="${GOWN}"/>
    <path class="cwin__belt" pathLength="1" d="M242 240Q300 256 358 240"/>
    ${HEM.map((p, i) => `<path class="cwin__spark" style="--t:${(2 + i * 0.4).toFixed(1)}s" d="${star7(p)}"/>`).join('')}
  </svg>
  <div class="cwin__splash" aria-hidden="true"><img src="assets/icon-192.png" alt=""><b>Dress Code</b><i>every dress tells a story</i></div>
  <div class="cwin__bar"><button type="button" data-sh="min" aria-label="صغّري الشباك">–</button><button type="button" data-sh="close" aria-label="اقفلي البرنامج">×</button></div>`;

// حالة السحابة فوق الأسامي
const PILL = { synced: ['متصل بالسحابة', 'ok'], syncing: ['بيزامن…', 'busy'], offline: ['من غير نت', 'off'], login: ['متصل بالسحابة', 'ok'], pending: ['مستني الموافقة', 'off'], suspended: ['المحل موقوف', 'bad'], error: ['السحابة واقفة', 'bad'] };
export function pill(s) {
  const p = PILL[s?.phase]; if (!p) return '';
  return `<span class="cpill is-${p[1]}"><i></i>${esc(p[0])}</span>`;
}
