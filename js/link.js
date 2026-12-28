// الأجهزة المتصلة: الموبايل يعرف إن برنامج الكمبيوتر شغال على نفس المحل، والعكس.
// بتظهر كزرار صغير (فوق في الموبايل، وتحت في قايمة الكمبيوتر)، والدوسة بتفتح التفاصيل.
import { $, $$, esc, icon, modal, toast } from './ui.js';
import { onCloud, cloudState, connected, syncWait, KIND } from './cloud.js';

const other = KIND === 'phone' ? 'pc' : 'phone';
const NAME = { pc: 'الكمبيوتر', phone: 'الموبايل' };
const ago = (t) => {
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'دلوقتي';
  if (m < 60) return m === 1 ? 'من دقيقة' : m === 2 ? 'من دقيقتين' : m <= 10 ? `من ${m} دقايق` : `من ${m} دقيقة`;
  const h = Math.floor(m / 60);
  if (h < 24) return h === 1 ? 'من ساعة' : h === 2 ? 'من ساعتين' : h <= 10 ? `من ${h} ساعات` : `من ${h} ساعة`;
  return new Date(t).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' });
};
// [الكلام، الحالة]
function status(s) {
  if (s.phase === 'offline') return ['مفيش نت', 'off'];
  if (['error', 'suspended'].includes(s.phase)) return ['المزامنة واقفة', 'bad'];
  if (s.phase === 'pending') return ['المحل مستني الموافقة', 'off'];
  if (s.phase === 'login') return ['بيتصل…', 'off'];
  return s.peers[other] ? [`${NAME[other]} متصل`, 'on'] : [`${NAME[other]} مش متصل`, 'idle'];
}
function paint(s) {
  const show = connected() && s.phase !== 'off';
  for (const b of $$('.dlink')) {
    // في الكمبيوتر حالة المزامنة مكتوبة تحتها، فمتتكررش
    b.hidden = !show || (b.classList.contains('dlink--side') && !['synced', 'syncing'].includes(s.phase)); if (b.hidden) continue;
    const [t, c] = status(s);
    if (b.dataset.t === t) continue;
    b.dataset.t = t; b.dataset.s = c;
    b.innerHTML = `${icon(other === 'pc' ? 'desktop' : 'phone')}<i></i><span>${t}</span>`;
    b.setAttribute('aria-label', t);
  }
}
const row = (k, s) => {
  const on = k === KIND || s.peers[k], n = (s.peers[k] || 0);
  const sub = k === KIND ? 'الجهاز ده' : on ? 'فاتح دلوقتي على نفس المحل' : s.seen[k] ? `آخر مرة كان فاتح: ${ago(s.seen[k])}` : 'لسه مافتحش على المحل ده';
  return `<div class="dl-row" data-on="${on ? 1 : 0}">${icon(k === 'pc' ? 'desktop' : 'phone')}<span><b>${NAME[k]}${n > 1 ? ` (${n})` : ''}</b><small>${sub}</small></span><i></i></div>`;
};
function open() {
  let off;
  return modal(`<h3 class="modal__t">الأجهزة المتصلة</h3><div id="dl-b"></div>
    <p class="hint" style="margin:12px 0 0">البيانات واحدة على كل الأجهزة. لو جهاز مقفول، التاني بيشتغل عادي واللي فات بيوصله أول ما يفتح.</p>
    <div class="modal__acts"><button class="btn btn--gold" id="dl-go">${icon('refresh')}حدّثي دلوقتي</button><button class="btn btn--ghost" data-no>تمام</button></div>`,
  (box, done) => {
    off = onCloud((s) => {
      $('#dl-b', box).innerHTML = `${row(KIND, s)}${row(other, s)}
        <div class="dl-row" data-on="${s.phase === 'synced' || s.phase === 'syncing' ? 1 : 0}">${icon('refresh')}<span><b>آخر تحديث للبيانات</b><small>${s.last ? ago(s.last) : 'لسه'}${s.pending ? ` · ${s.pending} لسه هيترفع` : ''}${s.error ? ` · ${esc(s.error)}` : ''}</small></span><i></i></div>`;
    });
    $('[data-no]', box).onclick = () => done();
    $('#dl-go', box).onclick = async (e) => { const b = e.currentTarget; b.disabled = true; await syncWait(); b.disabled = false; toast(cloudState().phase === 'synced' ? 'البيانات محدثة' : 'مقدرتش أحدّث. اتأكدي من النت', cloudState().phase === 'synced' ? 'ok' : 'bad'); };
  }).finally(() => off?.());
}
export function initLink() {
  const mk = (cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dlink ' + cls; b.hidden = true; b.addEventListener('click', open); return b; };
  $('.qk-top')?.before(mk('dlink--top'));
  $('#sync')?.before(mk('dlink--side'));
  onCloud(paint);
}
