// كود QR لكل فستان: ليبل بيتطبع ويتعلق عليه، وأي موبايل يصوّره يفتح صفحة الفستان.
// جوه الكود لينك الفستان بس (رقم داخلي)، من غير سعر ولا اسم. اللي مش داخلة بحسابها بتشوف شاشة الدخول.
import { esc, icon, $, $$, modal, toast } from './ui.js';
import { dresses, site, settings, money, latin, fromArabicKeys } from './store.js';

const HOME = 'https://dresscode00-sev.github.io/dresscode-app/';
// الرقم الداخلي بيتكتب مختصر (22 حرف بدل 36): المربعات بتطلع أكبر والكاميرا بتقراها أسهل على ليبل صغير
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const short = (id) => btoa(String.fromCharCode(...id.replace(/-/g, '').match(/../g).map((h) => parseInt(h, 16)))).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22);
const long = (s) => [...atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==')].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
export const dressUrl = (id) => HOME + (UUID.test(id) ? '#/d/' + short(id) : '#/dress/' + id);
// بيقبل لينك الكود، أو كود الفستان مكتوب (W-001)
export const readCode = (text) => { const k = /#\/d\/([\w-]{22})(?![\w-])/.exec(String(text || '')); if (k) return { id: long(k[1]) }; const m = /#\/dress\/([\w-]+)/.exec(String(text || '')); if (m) return { id: m[1] };
  const c = latin(text).trim(); if (c.length > 25 && /[\u0600-\u06FF]/.test(c)) return { kb: true };
  return { code: c.toUpperCase(), alt: fromArabicKeys(c) }; };

export async function qrSVG(text) {
  const { default: qrcode } = await import('./vendor/qrcode.js');
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#fff" d="M0 0h${n + 4}v${n + 4}H0z"/><path fill="#000" d="${d}"/></svg>`;
}

const SIZES = [['a4', 'ورقة A4 (21 ليبل)', 'A4'], ['50x30', 'طابعة ليبل 50×30 مم', '50mm 30mm'], ['40x40', 'طابعة ليبل 40×40 مم', '40mm 40mm']];
async function printLabels(list, size) {
  const [st, s] = await Promise.all([site(), settings()]);
  const cells = await Promise.all(list.map(async (d) => `<div class="lb">${await qrSVG(dressUrl(d.id))}<div><b>${esc(d.code)}</b><span>${esc([d.type, d.sizes?.length ? 'مقاس ' + d.sizes.join('، ') : ''].filter(Boolean).join(' · '))}</span><small>${esc(st.brand?.name || 'Dress Code')}</small></div></div>`));
  document.getElementById('print-sheet')?.remove();
  const sh = document.createElement('div'); sh.id = 'print-sheet';
  sh.innerHTML = `<style>@media print{@page{size:${SIZES.find((x) => x[0] === size)[2]};margin:${size === 'a4' ? '10mm' : '0'}}}</style><div class="lbs lbs--${size}">${cells.join('')}</div>`;
  document.body.append(sh); document.documentElement.classList.add('printing');
  const done = () => { document.documentElement.classList.remove('printing'); sh.remove(); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  await new Promise((r) => setTimeout(r, 150)); window.print();
  setTimeout(() => { if (sh.isConnected) done(); }, 60000);
}
// ids فاضي = تختار من الكل
export async function labelsModal(ids = null) {
  const all = (await dresses()).filter((d) => d.status !== 'sold').sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
  if (!all.length) { toast('مفيش فساتين', 'bad'); return; }
  let size = localStorage.getItem('dc.label') || 'a4'; const on = new Set(ids || all.map((d) => d.id));
  const one = ids?.length === 1 ? all.find((d) => d.id === ids[0]) : null;
  const r = await modal(`<h3 class="modal__t">${icon('qr')} ${one ? `كود ${esc(one.code)}` : 'ليبلات الفساتين'}</h3>
    ${one ? `<div class="qrb">${await qrSVG(dressUrl(one.id))}</div>` : `<p class="modal__p">اطبعيها وعلّقيها على الفساتين، وصوّريها بالموبايل للتسليم والاستلام.</p>
    <div class="lbp">${all.map((d) => `<label class="sopt"><input type="checkbox" value="${d.id}"${on.has(d.id) ? ' checked' : ''}><span>${esc(d.code)}</span></label>`).join('')}</div>
    <div class="wa-acts" style="margin:10px 0"><button type="button" class="btn btn--ghost btn--sm" data-all="1">الكل</button><button type="button" class="btn btn--ghost btn--sm" data-all="">ولا واحد</button></div>`}
    <div class="pick" role="radiogroup" aria-label="مقاس الورق">${SIZES.map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === size}" data-z="${k}">${l}</button>`).join('')}</div>
    <div class="modal__acts" style="margin-top:16px"><button class="btn btn--gold" data-ok>${icon('print')}اطبعي</button><button class="btn btn--ghost" data-no>لأ</button></div>`,
  (box, done) => {
    box.addEventListener('click', (e) => {
      const z = e.target.closest('[data-z]'); if (z) { size = z.dataset.z; $$('[data-z]', box).forEach((x) => x.setAttribute('aria-checked', x === z)); }
      const a = e.target.closest('[data-all]'); if (a) $$('input', box).forEach((i) => { i.checked = !!a.dataset.all; });
    });
    $('[data-no]', box).onclick = () => done(null);
    $('[data-ok]', box).onclick = () => { const l = one ? [one.id] : $$('input:checked', box).map((i) => i.value); if (!l.length) { toast('اختاري فستان واحد على الأقل', 'bad'); return; } done(l); };
  });
  if (!r) return;
  try { localStorage.setItem('dc.label', size); } catch { /* */ }
  await new Promise((x) => setTimeout(x, 250)); // النافذة تقفل الأول
  await printLabels(all.filter((d) => r.includes(d.id)), size);
}
