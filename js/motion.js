// الأنيميشن المشترك: مؤشر بينزلق في القوايم والتبويبات، ظهور الكروت مع النزول، اهتزاز الغلط،
// إعادة ترتيب ناعمة، احتفال صغير لما حاجة مهمة تخلص، وتغيير اللون بموجة من مكان الدوسة.
import { icon, reduced, esc } from './ui.js';
import { sound } from './sound.js';

const EASE = 'cubic-bezier(.22,.9,.3,1)';

// ---------- المؤشر المنزلق ----------
const INK = '.seg, .side__nav';
const pos = new WeakMap();
function ink(c) {
  const on = c.querySelector(':scope > .is-on');
  let i = c.querySelector(':scope > .ink');
  if (!on || !on.offsetWidth) { i?.remove(); c.classList.remove('has-ink'); pos.delete(c); return; }
  if (!i) { i = document.createElement('i'); i.className = 'ink'; i.setAttribute('aria-hidden', 'true'); c.prepend(i); c.classList.add('has-ink'); }
  const n = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight }, o = pos.get(c);
  if (o && o.x === n.x && o.y === n.y && o.w === n.w && o.h === n.h) return;
  i.style.cssText = `left:${n.x}px;top:${n.y}px;width:${n.w}px;height:${n.h}px`;
  if (o && !reduced()) i.animate([
    { left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px' },
    { left: n.x + 'px', top: n.y + 'px', width: n.w + 'px', height: n.h + 'px' },
  ], { duration: 420, easing: 'cubic-bezier(.3,1.35,.5,1)' });
  pos.set(c, n);
}
let q = 0;
const inkAll = () => { if (q) return; q = requestAnimationFrame(() => { q = 0; document.querySelectorAll(INK).forEach(ink); }); };

// ---------- الكروت اللي تحت بتظهر لما توصليلها ----------
const seen = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) { e.target.classList.remove('is-wait'); seen.unobserve(e.target); }
}, { rootMargin: '0px 0px -6% 0px' }) : null;
export function reveal(view) {
  if (!seen || reduced() || document.hidden) return;
  view.querySelectorAll('.st').forEach((n) => {
    if (n.getBoundingClientRect().top < innerHeight) return;
    n.style.setProperty('--i', 0); n.classList.add('is-wait'); seen.observe(n);
  });
}

export function shake(n) {
  if (!n) return;
  n.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
  if (reduced()) return;
  n.classList.add('is-miss'); setTimeout(() => n.classList.remove('is-miss'), 1500);
  n.animate([0, -7, 6, -4, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 420, delay: 180, easing: 'ease-out' });
}

// العناصر بتتحرك لمكانها الجديد بدل ما تنط (كل عنصر لازم data-k)
export function flip(box, mutate) {
  if (reduced()) { mutate(); return; }
  const old = new Map([...box.querySelectorAll('[data-k]')].map((n) => [n.dataset.k, n.getBoundingClientRect()]));
  mutate();
  let i = 0;
  for (const n of box.querySelectorAll('[data-k]')) {
    const o = old.get(n.dataset.k);
    n.classList.remove('st');
    if (!o) { n.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: Math.min(i++, 10) * 25, easing: EASE, fill: 'backwards' }); continue; }
    const r = n.getBoundingClientRect(), x = o.left - r.left, y = o.top - r.top;
    if (x || y) n.animate([{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], { duration: 440, easing: EASE });
  }
}

// علامة صح بترسم نفسها وحواليها شرار دهبي
export function celebrate(text = '') {
  sound('joy');
  if (reduced() || document.hidden) return;
  document.querySelector('.cele')?.remove();
  const c = document.createElement('div');
  c.className = 'cele'; c.setAttribute('aria-hidden', 'true');
  c.innerHTML = `<div class="cele__b"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/><path d="M25 41l10 10 21-22"/></svg>${Array.from({ length: 12 }, (_, i) => `<i style="--a:${i * 30}deg;--d:${i % 2 ? 74 : 92}px"></i>`).join('')}</div>${text ? `<b>${esc(text)}</b>` : ''}`;
  document.body.append(c);
  setTimeout(() => c.remove(), 1500);
}

// تغيير لون البرنامج: اللون الجديد بيفرش من مكان الدوسة
export function themeWave(e, apply) {
  if (!document.startViewTransition || reduced() || document.hidden) { apply(); return; }
  const r = e.target.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  root.dataset.nav = 'theme';
  const t = document.startViewTransition(apply);
  t.ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] }, { duration: 620, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  t.finished.catch(() => {}).finally(() => { if (root.dataset.nav === 'theme') delete root.dataset.nav; });
}

export function initMotion() {
  new MutationObserver(inkAll).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  addEventListener('resize', inkAll);
  document.fonts?.ready.then(inkAll);
  inkAll();
}
