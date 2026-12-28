// عرض الصورة الأصلية كاملة بجودتها: زوم بالعجلة أو بالصوابع، وسحب.
import { $ } from './ui.js';
import { urlFor, kb, biggest } from './images.js';

let z = 1, tx = 0, ty = 0, img, stage;
const pts = new Map(); let pinch0 = 0, z0 = 1, drag = null;

function apply() {
  const r = stage.getBoundingClientRect();
  const iw = img.offsetWidth * z, ih = img.offsetHeight * z;
  const mx = Math.max(0, (iw - r.width) / 2), my = Math.max(0, (ih - r.height) / 2);
  tx = Math.max(-mx, Math.min(mx, tx)); ty = Math.max(-my, Math.min(my, ty));
  img.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`;
  $('#pv-z').textContent = `${Math.round(z * 100)}%`;
}
function zoomTo(nz, cx, cy) {
  nz = Math.max(1, Math.min(8, nz));
  const r = stage.getBoundingClientRect();
  const ox = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2), oy = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
  tx = ox - (ox - tx) * (nz / z); ty = oy - (oy - ty) * (nz / z); z = nz;
  if (z === 1) { tx = 0; ty = 0; }
  apply();
}

let wired = false;
function wire() {
  if (wired) return; wired = true;
  const dlg = $('#pv'); stage = $('#pv-stage'); img = $('#pv-img');
  stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomTo(z * (e.deltaY < 0 ? 1.18 : 1 / 1.18), e.clientX, e.clientY); }, { passive: false });
  stage.addEventListener('dblclick', (e) => zoomTo(z > 1.5 ? 1 : 3, e.clientX, e.clientY));
  stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); z0 = z; } else drag = { x: e.clientX - tx, y: e.clientY - ty }; });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); zoomTo(z0 * d / pinch0, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); }
    else if (drag && z > 1) { tx = e.clientX - drag.x; ty = e.clientY - drag.y; apply(); }
  });
  const up = (e) => { pts.delete(e.pointerId); drag = null; };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  $('#pv-in').onclick = () => zoomTo(z * 1.5);
  $('#pv-out').onclick = () => zoomTo(z / 1.5);
  $('#pv-x').onclick = () => dlg.close();
  dlg.addEventListener('keydown', (e) => { if (e.key === '+' || e.key === '=') zoomTo(z * 1.5); if (e.key === '-') zoomTo(z / 1.5); if (e.key === '0') zoomTo(1); });
}

export function openOriginal(photo, title = '') {
  wire();
  z = 1; tx = 0; ty = 0;
  img.style.transform = '';
  const here = photo.original instanceof Blob;
  img.src = urlFor(here ? photo.original : biggest(photo), photo.id && `${photo.id}/${here ? 'o' : 'b'}`);
  img.alt = title;
  $('#pv-info').textContent = here ? `الأصل: \u2066${photo.w}×${photo.h}\u2069 · ${kb(photo.originalSize)}` : `أكبر نسخة (الأصل على الجهاز اللي اتصورت منه) · \u2066${Math.max(...Object.keys(photo.versions).map(Number))}\u2069 بكسل`;
  $('#pv').showModal();
  img.decode?.().catch(() => {}).then(apply);
}
