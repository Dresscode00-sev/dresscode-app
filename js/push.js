// إشعارات الجهاز ده: حجز جديد، طلب من الموقع، فستان متأخر، فرق في الدرج. كل جهاز بيختار اللي يوصله.
// الإشعار بيوصل حتى والبرنامج مقفول، ومن غير أسامي عملاء (بيبان على الشاشة وهي مقفولة).
import { $, icon, toast } from './ui.js';
import { db } from './db.js';
import { can, canAny, isOwner, user } from './auth.js';
import { connected, cloudState, pulledLately, syncWait, onCloud, call, PROJECT } from './cloud.js';
import { allBookings, isLate } from './bookings.js';
import { DEV } from './dev.js';
import { today } from './dates.js';

const URL0 = PROJECT.url + '/functions/v1/push';
export const KINDS = [['request', 'طلب حجز من الموقع', () => canAny(['booking.create', 'booking.edit'])], ['booking', 'حجز جديد من جهاز تاني', () => true], ['cancel', 'حجز اتلغى', () => true], ['late', 'فستان متأخر (مرة في اليوم)', () => true], ['drawer', 'فرق في عدّ الدرج', () => isOwner() || can('money.view')]];
const ios = /iP(hone|ad|od)/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !window.dcShell;
const un64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// إبلاغ باقي الأجهزة. لو مفيش نت أو سحابة: بيعدي في هدوء، والبيانات نفسها بتوصل مع المزامنة
export function notify(kind, o = {}) {
  if (!connected()) return;
  (async () => { await syncWait(); if (cloudState().phase !== 'synced' && !pulledLately()) return; await call({ kind, ref: o.id || '', dev: DEV, no: o.no, code: o.code, day: o.day }); })().catch(() => {});
}
async function lateCheck() {
  const k = 'dc.late', t = today(); if (new Date().getHours() < 11 || localStorage.getItem(k) === t) return;
  const n = (await allBookings()).filter(isLate).length; localStorage.setItem(k, t);
  if (n) notify('late', { no: n });
}
export function initPush() {
  onCloud((s) => { if (s.phase === 'synced') lateCheck().catch(() => {}); });
  // الاشتراك ممكن يتغير لوحده، والصلاحيات كمان: بيتجدد مع كل فتحة، ومع كل واحدة بتدخل (كل واحدة ليها اللي يخصها)
  let done = null;
  onCloud(async (s) => { const id = user()?.id || 'owner'; if (done === id || s.phase !== 'synced' || !able) return; done = id; const c = await db.meta('push', null); if (c?.on && Notification.permission === 'granted') save(c.kinds, false).catch(() => {}); });
}
async function save(kinds, ask) {
  const reg = await navigator.serviceWorker.ready;
  if (ask && await Notification.requestPermission() !== 'granted') throw new Error('الإشعارات مقفولة من إعدادات الموبايل. اسمحي بيها وجربي تاني.');
  const r = await fetch(URL0); if (!r.ok) throw new Error('خدمة الإشعارات لسه مش شغالة على السيرفر');
  const { key } = await r.json();
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))) !== btoa(String.fromCharCode(...un64(key)))) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: un64(key) });
  const j = sub.toJSON();
  await call(null, 'save_push', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_kinds: kinds.join(','), p_dev: DEV });
  await db.setMeta('push', { on: true, kinds });
}
export async function off() {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (sub) { await call(null, 'drop_push', { p_endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
  await db.setMeta('push', { ...(await db.meta('push', {})), on: false });
}
// ---------- الكارت في صفحة التحكم ----------
export async function mountPush(el) {
  const b = $('#pu-b', el); if (!b) return;
  const paint = async () => {
    const c = await db.meta('push', null), on = c?.on && able && Notification.permission === 'granted';
    b.innerHTML = window.dcShell ? '<p class="hint" style="margin:0">الإشعارات بتتشغل من الموبايل: افتحي نفس الصفحة دي منه. على الكمبيوتر الطلبات الجديدة بتظهر جوه البرنامج.</p>'
      : !connected() ? '<p class="hint" style="margin:0">محتاجة المحل يبقى مربوط بالسحابة.</p>'
        : ios && !standalone ? '<p class="hint" style="margin:0">على الآيفون: من زرار المشاركة اختاري "إضافة إلى الشاشة الرئيسية"، وافتحي البرنامج من هناك.</p>'
          : !able ? '<p class="hint" style="margin:0">المتصفح ده مابيدعمش الإشعارات.</p>'
            : `<label class="toggle"><span><b>إشعارات على الجهاز ده</b><small>بتوصل والبرنامج مقفول</small></span><span class="sw"><input type="checkbox" data-pu="on"${on ? ' checked' : ''}><i></i></span></label>
      ${on ? KINDS.filter((k) => k[2]()).map(([k, l]) => `<label class="toggle toggle--sm"><span><b>${l}</b></span><span class="sw"><input type="checkbox" data-pu="${k}"${c.kinds.includes(k) ? ' checked' : ''}><i></i></span></label>`).join('') + `<button type="button" class="btn btn--ghost btn--sm" data-put style="align-self:start">${icon('bell')}ابعتي إشعار تجربة</button>` : ''}`;
  };
  b.addEventListener('change', async (e) => {
    const k = e.target.dataset.pu; if (!k) return; e.target.disabled = true;
    try {
      if (k === 'on') { if (e.target.checked) { await save(KINDS.filter((x) => x[2]()).map((x) => x[0]), true); toast('الإشعارات اشتغلت'); } else { await off(); toast('الإشعارات اتقفلت'); } }
      else { const c = await db.meta('push', null); await save(e.target.checked ? [...new Set([...c.kinds, k])] : c.kinds.filter((x) => x !== k), false); toast('اتحفظ'); }
    } catch (x) { toast(x.message, 'bad', 5000); }
    await paint();
  });
  b.addEventListener('click', async (e) => { if (e.target.closest('[data-put]')) { try { const r = await call({ kind: 'test', dev: DEV }); toast(r?.sent ? 'اتبعت، هيوصلك دلوقتي' : 'ماتبعتش. جربي بعد دقيقة', r?.sent ? 'ok' : 'bad'); } catch (x) { toast(x.message, 'bad'); } } });
  await paint();
}
