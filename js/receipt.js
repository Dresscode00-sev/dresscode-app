// إيصال وعقد الحجز للطباعة (أو حفظه PDF من شاشة الطباعة).
// بيتطبع من نفس الصفحة: ورقة مخفية بتظهر وقت الطباعة بس، فبيشتغل على الويندوز والموبايل والمتصفح.
import { planRows } from './payplan.js';
import { esc } from './ui.js';
import { db } from './db.js';
import { settings, site, money, showPhone } from './store.js';
import { PAY, summary, paymentsOf, blockEnd } from './bookings.js';
import { fmt } from './dates.js';
import { signed, signSVG } from './sign.js';
import { accText } from './acc.js';

export const DEFAULT_TERMS = [
  'الفستان بيتسلّم للعميلة سليم ونضيف، وبيرجع في ميعاده من غير تأخير.',
  'التأمين بيترد كامل لما الفستان يرجع سليم. أي تلف أو بقع صعبة بيتخصم تمن تصليحها من التأمين.',
  'التأخير في رجوع الفستان ممكن يتحسب عليه أيام زيادة.',
  'ممنوع تعديل الفستان (قص أو خياطة) من غير موافقة المحل.',
  'العربون مش بيترد لو الحجز اتلغى قبل الميعاد بأقل من أسبوع.',
].join('\n');

const day = (d) => (d ? fmt(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '—');

export async function receiptHTML(b) {
  const [s, st, pays, c, d] = await Promise.all([settings(), site(), paymentsOf(b.id), db.get('customers', b.customerId), db.get('dresses', b.dressId)]);
  const m = summary(b, pays), cur = s.currency, $m = (n) => money(n, cur);
  const sale = b.kind === 'sale';
  const brand = st?.brand || {};
  // موقّع: بتتطبع الشروط اللي وقّعت عليها هي، حتى لو اتغيرت في الإعدادات بعدها
  const sg = signed(b) ? b.sign : null;
  const terms = String(sg?.terms || (s.receiptTerms ?? DEFAULT_TERMS)).split('\n').map((x) => x.trim()).filter(Boolean);
  const rows = [
    ['المناسبة', day(b.event)],
    ['الاستلام', day(b.pickup)],
    ...(sale ? [] : [['الرجوع', day(b.ret)]]),
  ];
  return `
  <div class="rc">
    <header class="rc__head">
      <div><h1>${esc(brand.name || 'Dress Code')}</h1>${brand.tagline ? `<p>${esc(brand.tagline)}</p>` : ''}
        <p class="rc__contact">${[brand.address && !/^\[/.test(brand.address) ? esc(brand.address) : '', brand.phone ? `<span dir="ltr">${esc(brand.phone)}</span>` : ''].filter(Boolean).join(' · ')}</p></div>
      <div class="rc__no"><span>${sale ? 'إيصال بيع' : 'عقد إيجار'}</span><b>#${b.no}</b><small>${new Date().toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })}</small></div>
    </header>

    <section class="rc__grid">
      <div><h2>العميلة</h2><p><b>${esc(c?.name || '—')}</b></p><p dir="ltr" style="text-align:right">${esc(showPhone(c?.phone))}</p>${c?.area ? `<p>${esc(c.area)}</p>` : ''}</div>
      <div><h2>الفستان</h2><p><b>${esc(b.dressCode || d?.code || '')}</b>${d?.name ? ` · ${esc(d.name)}` : ''}</p><p>${esc(d?.type || '')}${d?.sizes?.length ? ` · مقاس ${esc(d.sizes.join('، '))}` : ''}${d?.color ? ` · ${esc(d.color)}` : ''}</p>${b.alter ? `<p>تعديلات: ${esc(b.alter)}</p>` : ''}${b.acc?.length ? `<p>معاه: ${esc(accText(b.acc))}</p>` : ''}</div>
    </section>

    <table class="rc__t"><tbody>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>

    <table class="rc__t rc__money"><tbody>
      <tr><th>${sale ? 'تمن البيع' : 'الإيجار'}</th><td>${$m(m.total)}</td></tr>
      <tr><th>المدفوع</th><td>${$m(m.paid)}</td></tr>
      <tr class="rc__strong"><th>الباقي</th><td>${$m(m.due)}</td></tr>
      ${m.over ? `<tr class="rc__strong"><th>ليها عند المحل</th><td>${$m(m.over)}</td></tr>` : ''}
      ${sale ? '' : `<tr><th>التأمين المطلوب</th><td>${$m(m.insReq)}</td></tr>`}
      ${sale && !m.insIn ? '' : `<tr><th>التأمين اللي معانا</th><td>${$m(m.insHeld)}</td></tr>`}
      ${m.insOut ? `<tr><th>التأمين اللي اترد</th><td>${$m(m.insOut)}</td></tr>` : ''}
      ${m.damage ? `<tr><th>تلف أو تأخير</th><td>${$m(m.damage)}</td></tr>` : ''}
      ${m.deducted ? `<tr><th>اتخصم من التأمين</th><td>${$m(m.deducted)}</td></tr>` : ''}
      ${m.debt ? `<tr class="rc__strong"><th>تعويض لسه عليها</th><td>${$m(m.debt)}</td></tr>` : ''}
    </tbody></table>

    ${pays.length ? `<h2 class="rc__h">الدفعات</h2><table class="rc__t rc__pays"><thead><tr><th>اليوم</th><th>البند</th><th>الطريقة</th><th>المبلغ</th></tr></thead><tbody>
      ${pays.map((p) => `<tr><td>${new Date(p.at).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' })}</td><td>${esc(PAY[p.kind] || p.kind)}</td><td>${esc(p.method || '')}</td><td>${['ins_out', 'refund'].includes(p.kind) ? '− ' : ''}${$m(p.amount)}</td></tr>`).join('')}
    </tbody></table>` : ''}

    ${m.due && planRows(b, m.due).rows.length ? `<h2 class="rc__h">مواعيد الباقي</h2><table class="rc__t rc__pays"><tbody>${planRows(b, m.due).rows.filter((r) => r.left).map((r) => `<tr><td>${day(r.date)}</td><td>${$m(r.left)}</td></tr>`).join('')}</tbody></table>` : ''}

    ${sale ? '' : `<h2 class="rc__h">الشروط</h2><ol class="rc__terms">${terms.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
    <p class="rc__note">الفستان مقفول لحد ${day(blockEnd(b))}.</p>`}

    <footer class="rc__sign">
      <div><span>إمضاء العميلة</span>${sg ? `<i class="rc__sg">${signSVG(sg)}</i><small>${new Date(sg.at).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</small>` : '<i></i>'}</div>
      <div><span>إمضاء المحل</span><i></i></div>
    </footer>
  </div>`;
}

export const printReceipt = async (b) => printSheet(await receiptHTML(b));
export async function printSheet(html) {
  document.getElementById('print-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.id = 'print-sheet';
  sheet.innerHTML = html;
  document.body.appendChild(sheet);
  document.documentElement.classList.add('printing');
  const done = () => { document.documentElement.classList.remove('printing'); sheet.remove(); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  // الخطوط والصفحة تترسم الأول
  await new Promise((r) => setTimeout(r, 120));
  window.print();
  // بعض المتصفحات مبتبعتش afterprint
  setTimeout(() => { if (document.getElementById('print-sheet')) done(); }, 60000);
}
