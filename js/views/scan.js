// تصوير كود الفستان: بيفتحه ويقترح الخطوة الجاية على طول (استلمي، سلّمي، خلص تنظيف، احجزي).
// شغال بكاميرا الموبايل، أو بقارئ باركود USB على الكمبيوتر، أو بكتابة الكود.
import { esc, icon, $, toast } from '../ui.js';
import { db } from '../db.js';
import { dresses, statusOf, patchDress, trashed } from '../store.js';
import { allBookings, isActive } from '../bookings.js';
import { loadCtx, dressThumb } from '../bookui.js';
import { readCode } from '../qr.js';
import { can, seesPeople } from '../auth.js';
import { today, rel } from '../dates.js';
import { sound } from '../sound.js';

export const title = 'صوّري كود الفستان';
export async function render(el) {
  el.innerHTML = `<div class="head"><div><h1>صوّري كود الفستان</h1></div></div>
    <div class="scan-g"><section class="card st scan"><div class="scan__v" id="sc-v"><video id="sc-vid" playsinline muted></video><i></i><p id="sc-m">بفتح الكاميرا…</p></div>
      <form id="sc-f" class="scan__f"><input class="in in--ltr" id="sc-i" placeholder="W-001" autocomplete="off" aria-label="كود الفستان"><button class="btn btn--dark">${icon('search')}افتحي</button></form></section>
    <div id="sc-r"></div></div>`;
  let stream = null, dead = false, last = '', lastAt = 0, cur = null;
  const msg = (t) => { const p = $('#sc-m', el); p.textContent = t; p.hidden = !t; };

  async function show(text) {
    const q = readCode(text);
    if (q.kb) { toast('الكيبورد عربي. حوّليه إنجليزي وصوّري الكود تاني', 'bad', 4500); return false; }
    const all = await dresses();
    const d = all.find((x) => (q.id ? x.id === q.id : x.code.toUpperCase() === q.code || x.code.toUpperCase() === q.alt) && !trashed().has(x.id));
    if (!d) { toast(q.id ? 'الكود ده لفستان مش موجود هنا' : `مفيش فستان بكود ${q.code}`, 'bad'); return false; }
    sound('joy'); navigator.vibrate?.(60); cur = d.id;
    const [bs, ctx] = await Promise.all([allBookings(), loadCtx()]);
    const mine = bs.filter((b) => b.dressId === d.id && isActive(b)).sort((a, b) => a.pickup.localeCompare(b.pickup));
    const out = mine.find((b) => b.status === 'out'), next = mine.find((b) => b.status === 'reserved'), t = today(), who = (b) => esc(ctx.customers.get(b.customerId)?.name || '');
    const hand = can('booking.handover'), acts = [];
    if (out && hand) acts.push([`#/booking/${out.id}?do=receive`, 'download', 'استلمي الفستان', `من ${who(out)}، رجوعه ${rel(out.ret)}`]);
    if (!out && next && hand && next.pickup <= t) acts.push([`#/booking/${next.id}?do=deliver`, 'upload', 'سلّمي الفستان', `لـ ${who(next)}، استلام ${rel(next.pickup)}`]);
    if (['cleaning', 'alteration'].includes(d.status) && (can('dress.edit') || can('dress.status'))) acts.push(['ready', 'check', d.status === 'cleaning' ? 'خلص تنظيف' : 'خلص تعديل', 'يبقى متاح']);
    if (next && seesPeople() && !acts.some((a) => a[0].includes(next.id))) acts.push([`#/booking/${next.id}`, 'calendar', `الحجز الجاي #${next.no}`, `${who(next)}، ${rel(next.pickup)}`]);
    if (can('booking.create') && d.status !== 'sold') acts.push([`#/booking/new?dress=${d.id}`, 'plus', 'حجز جديد', '']);
    acts.push([`#/dress/${d.id}`, 'dress', 'صفحة الفستان', '']);
    $('#sc-r', el).innerHTML = `<section class="card scan__r"><div class="scan__d"><span>${dressThumb(d, ctx)}</span><div><b class="code">${esc(d.code)}</b><p>${esc([d.name || d.type, d.sizes?.length ? 'مقاس ' + d.sizes.join('، ') : ''].filter(Boolean).join(' · '))}</p><span class="pill t-${statusOf(d.status).tone}">${statusOf(d.status).label}</span></div></div>
      <div class="scan__a">${acts.map(([to, ic, l, s], i) => `<${to === 'ready' ? 'button type="button" data-ready' : `a href="${to}"`} class="btn ${i ? 'btn--ghost' : 'btn--gold'}">${icon(ic)}<span>${l}${s ? `<small>${s}</small>` : ''}</span></${to === 'ready' ? 'button' : 'a'}>`).join('')}</div></section>`;
    $('#sc-r', el).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return true;
  }
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ready]')) {
      const d = await db.get('dresses', cur);
      if (d && ['cleaning', 'alteration'].includes(d.status)) { await patchDress(d.id, { status: 'available', autoStatus: false }); toast(`${d.code} بقى متاح`); } else if (d) toast(`${d.code} حالته اتغيرت: ${statusOf(d.status).label}`, 'info');
      if (d) await show(d.code);
    }
    if (e.target.closest('#sc-again')) { $('#sc-v', el).classList.remove('is-off'); msg('بفتح الكاميرا…'); cam(); }
  });
  $('#sc-f', el).addEventListener('submit', async (e) => { e.preventDefault(); const i = $('#sc-i', el); if (i.value.trim() && await show(i.value)) i.value = ''; i.focus(); });
  if (matchMedia('(pointer: fine)').matches) $('#sc-i', el).focus(); // قارئ USB بيكتب ويدوس Enter لوحده

  const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  async function cam() {
    const no = (t) => { stop(); $('#sc-v', el).classList.add('is-off'); msg(t); const b = document.createElement('button'); b.type = 'button'; b.id = 'sc-again'; b.className = 'btn btn--ghost btn--sm'; b.style.color = 'inherit'; b.textContent = 'جربي الكاميرا تاني'; if (navigator.mediaDevices?.getUserMedia) $('#sc-m', el).append(document.createElement('br'), b); };
    if (!navigator.mediaDevices?.getUserMedia) return no('مفيش كاميرا هنا. اكتبي الكود تحت.');
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }); }
    catch (e) { return no(e.name === 'NotAllowedError' ? 'الكاميرا مقفولة. اسمحي بيها من إعدادات الموبايل، أو اكتبي الكود تحت.' : 'مفيش كاميرا هنا. اكتبي الكود تحت.'); }
    if (dead) return stop();
    const v = $('#sc-vid', el); v.srcObject = stream; await v.play().catch(() => {}); msg('');
    let det = null; try { if ((await self.BarcodeDetector?.getSupportedFormats?.())?.includes('qr_code')) det = new BarcodeDetector({ formats: ['qr_code'] }); } catch { /* */ }
    let read = null;
    if (!det) try { read = await jsqr(); if (!read) throw 0; } catch { return no('مقدرتش أشغّل قارئ الكود. اتأكدي من النت، أو اكتبي الكود تحت.'); }
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (dead || !stream) return;
      try {
        let t = '';
        if (v.videoWidth && !document.hidden) {
          if (det) t = (await det.detect(v))[0]?.rawValue || '';
          else { const k = Math.min(1, 640 / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k; cx.drawImage(v, 0, 0, cv.width, cv.height); t = read(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height)?.data || ''; }
        }
        // نفس الكود قدام الكاميرا: مرة واحدة كل 4 ثواني
        if (t && (t !== last || Date.now() - lastAt > 4000)) { last = t; lastAt = Date.now(); await show(t); } else if (t) lastAt = Date.now();
      } catch { /* صورة مهزوزة */ }
      setTimeout(tick, 160);
    };
    tick();
  }
  cam();
  return () => { dead = true; stop(); };
}
const jsqr = () => (self.jsQR ? self.jsQR : new Promise((ok, no) => { const s = document.createElement('script'); s.src = new URL('../vendor/jsqr.js', import.meta.url).href; s.onload = () => ok(self.jsQR); s.onerror = () => { s.remove(); no(new Error('jsqr')); }; document.head.append(s); }));
