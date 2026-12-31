// الرسايل اللي بتتبعت لوحدها. المواعيد نفسها في plan.js، وهنا: مين بيبعت، وإيه اللي اتبعت، وإيقاف أي رسالة.
//
// - كمبيوتر واحد بس هو اللي بيبعت (auto.dev)، وهو المربوط بالواتساب.
// - كل رسالة ليها سطر (msgs) بيتزامن بين الأجهزة: مستنية / اتبعت / ماوصلتش / اتلغت. فمفيش رسالة بتتكرر.
// - لو المحل على السحابة: مابنحسبش مواعيد غير والبيانات متزامنة (حجز اتلغى من الموبايل ماينفعش يتبعتله تذكير).
// - رسايل النهارده بتدخل طابور البرنامج بميعادها، فبتتبعت حتى لو الشاشة اتقفلت بعدها.
import { esc, icon, toast } from './ui.js';
import { db, onChange } from './db.js';
import { settings, saveSettings, normalizePhone, validPhone } from './store.js';
import { fillTemplate, fillRequest, summary, TEMPLATE_LABELS } from './bookings.js';
import { AUTO_KINDS, dueToday, occurrences, coveredBy, needs } from './plan.js';
import { isOpen } from './tasks.js';
import { connected, pulledLately, onCloud } from './cloud.js';
import { enabled, user, can, seesPeople } from './auth.js';
import { today, rel, iso } from './dates.js';
import { waOn, canQueue, queueMsg, dropMsgs, waIds, waReady, onWaResult, onWa } from './wa.js';
import { DEV } from './dev.js';

export const MST = { queued: ['مستنية', 'info'], sent: ['اتبعتت', 'ok'], manual: ['بعتيها بإيدك', 'ok'], failed: ['ماوصلتش', 'bad'], skipped: ['وقفتيها', 'mute'], cancelled: ['اتلغت', 'mute'] };
// "expired" = ميعادها عدّى قبل ما تتبعت (الكمبيوتر كان مقفول): مسموح تتبعت تاني لو لسه ليها لازمة
const HANDLED = new Set(['queued', 'sent', 'manual', 'failed', 'skipped']);
// رسالة دخلت طابور كمبيوتر تاني من يوم فات وماتبعتتش (الجهاز اتقفل أو خرب): ماتوقفش الكمبيوتر اللي بيبعت دلوقتي
const handled = (m, now) => !!m && HANDLED.has(m.st) && !(m.st === 'queued' && m.dev !== DEV && (m.key === 'confirm' ? now - m.at > 24 * 3600e3 : m.day < today()));
export const isSender = (a) => a.on && a.dev === DEV;
export const kindLabel = (k) => TEMPLATE_LABELS[k] || AUTO_KINDS.find((x) => x.k === k)?.label || k;

// اللي اتبعت فعلاً من الكمبيوتر ده، متسجل على الجهاز نفسه: لو سطر الرسالة ضاع أو السيرفر رفضه مابتتبعتش تاني
const LEDGER = 'dc.wasent';
const ledger = () => { try { return JSON.parse(localStorage.getItem(LEDGER)) || {}; } catch { return {}; } };
function sentHere(id) { const l = ledger(), old = Date.now() - 40 * 864e5; l[id] = Date.now(); for (const k of Object.keys(l)) if (l[k] < old) delete l[k]; try { localStorage.setItem(LEDGER, JSON.stringify(l)); } catch { /* المساحة مليانة */ } }
// بصمة الرسالة: لو رقمها أو المواعيد اتغيروا وهي مستنية بتتكتب من جديد
const mark = (s) => { let h = 5381; for (const c of s) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
async function compose(x, D) {
  const phone = normalizePhone(x.c?.phone || x.r?.phone);
  const text = x.r ? await fillRequest(x.key, x.r) : await fillTemplate(x.key, x.b, x.c, await db.get('dresses', x.b.dressId), D.sum(x.b), x.task, x.inst);
  return { phone, text, h: mark([phone, x.after, x.until, text].join('|')) };
}
let pull = async () => {};

const put = (o) => db.put('msgs', { ...o, day: o.day || today(), at: o.at || Date.now(), dev: DEV });

async function data() {
  const [bookings, cs, tasks, requests, pays, ms] = await Promise.all(['bookings', 'customers', 'tasks', 'requests', 'payments', 'msgs'].map((s) => db.all(s)));
  const by = new Map(); for (const p of pays) if (p.bookingId) (by.get(p.bookingId) || by.set(p.bookingId, []).get(p.bookingId)).push(p);
  return { bookings, customers: new Map(cs.map((c) => [c.id, c])), tasks, requests, by, msgs: new Map(ms.map((m) => [m.id, m])), sum: (b) => summary(b, by.get(b.id) || []) };
}

// ---------- الدورة ----------
let busy = false, again = false, timer = null;
export const autoKick = (ms = 1500) => { clearTimeout(timer); timer = setTimeout(cycle, ms); };
const fresh = () => !connected() || pulledLately();
async function cycle() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    if (!canQueue() || (enabled() && !user())) return;
    // الطابور الأول وبعدين السجلات: رسالة اتبعتت بين الاتنين ماتبانش إنها ضاعت
    await pull();
    // اللي داخلة مابتشوفش العميلات: الحجوزات عندها مختصرة، فالطابور بيفضل زي ما هو ومابيتراجعش ببيانات ناقصة
    if (!seesPeople()) return;
    const ids = new Set(await waIds());
    const s = await settings(), a = s.auto, D = await data();
    const mine = [...D.msgs.values()].filter((m) => m.st === 'queued' && m.dev === DEV);
    if (!isSender(a)) { if (ids.size) await dropMsgs([...ids]); if (mine.length) { await dropMsgs(mine.map((m) => m.id)); for (const m of mine) await put({ ...m, st: 'cancelled' }); } return; }
    if (!fresh()) return;
    const now = Date.now();
    // في الطابور وسجلها مش "مستنية" (اتوقفت من جهاز تاني، أو السيرفر رفض السطر)
    const stray = [...ids].filter((id) => D.msgs.get(id)?.st !== 'queued');
    if (stray.length) { await dropMsgs(stray); stray.forEach((id) => ids.delete(id)); }
    // اللي في الطابور ومالوش لازمة دلوقتي (الحجز اتلغى، الميعاد اتغير، النوع اتقفل): بيتشال قبل ما يتبعت
    const still = new Map(dueToday({ now, auto: a, ...D, debtOf: (b) => D.sum(b).debt, dueOf: (b) => D.sum(b).due }).map((x) => [x.id, x]));
    for (const m of mine) {
      if (still.has(m.id) && ids.has(m.id) && (!m.h || (await compose(still.get(m.id), D)).h === m.h)) continue;
      if (ids.has(m.id)) await dropMsgs([m.id]);
      else if (now - m.at < 60e3) continue; // لسه داخلة الطابور أو نتيجتها في السكة
      const n = { ...m, st: still.has(m.id) ? 'expired' : 'cancelled' }; await put(n); D.msgs.set(m.id, n);
    }
    waReady();
    if (!waOn()) return;
    const gone = ledger();
    let left = a.cap - [...D.msgs.values()].filter((m) => m.auto && m.day === today() && ['queued', 'sent', 'failed'].includes(m.st)).length;
    for (const x of still.values()) {
      if (left <= 0) break;
      if (handled(D.msgs.get(x.id), now) || gone[x.id]) continue;
      const { phone, text, h } = await compose(x, D), name = x.c?.name || x.r?.name || '';
      const rec = { id: x.id, key: x.key, b: x.b?.id || null, r: x.r?.id || null, name, auto: true };
      if (!validPhone(phone)) { await put({ ...rec, st: 'failed', err: 'رقم العميلة مش مظبوط' }); continue; }
      if (!text.trim()) continue;
      const r = await queueMsg({ id: x.id, to: phone, text, label: name, after: x.after, until: x.until });
      if (r?.error) break;
      await put({ ...rec, st: 'queued', after: x.after, h }); left--;
    }
  } catch (e) { console.warn('auto', e); } finally { busy = false; if (again) { again = false; autoKick(500); } }
}
async function result(r) {
  if (r.ok) sentHere(r.id);
  const m = await db.get('msgs', r.id); if (!m || m.st === 'sent') return;
  await put({ ...m, st: r.ok ? 'sent' : r.expired ? 'expired' : 'failed', err: r.ok ? '' : r.error || '', at: r.at || Date.now(), day: iso(new Date(r.at || Date.now())) });
}
export function initAuto() {
  if (!canQueue()) return;
  pull = onWaResult(result);
  onChange((n) => { if (['bookings', 'tasks', 'customers', 'requests', 'meta', 'payments'].includes(n)) autoKick(2500); });
  let ph = ''; onCloud((s) => { if (s.phase !== ph) { ph = s.phase; if (ph === 'synced') autoKick(1500); } });
  let ws = ''; onWa((s) => { if (s.status !== ws) { ws = s.status; if (ws === 'open') autoKick(1500); } });
  setInterval(() => autoKick(0), 60e3);
}

// ---------- تحكم ----------
export async function setAuto(change) {
  const s = await settings(); const a = { ...s.auto, ...change };
  if (change.on || change.dev) { a.dev = change.dev || DEV; if (!s.auto.on) a.since = Date.now(); } // الحجوزات القديمة مايوصلهاش تأكيد متأخر
  s.auto = a; await saveSettings(s); autoKick(300); return a;
}
export async function skipMsg(id, meta = {}) { const m = await db.get('msgs', id); if (canQueue()) await dropMsgs([id]); await put({ ...(m || { id, auto: true, ...meta }), st: 'skipped' }); }
export async function unskipMsg(id) { const m = await db.get('msgs', id); if (m) await put({ ...m, st: 'expired' }); autoKick(300); }
// رسالة بعتيها بإيدك: نفس الرسالة ماتتبعتش تاني لوحدها
export async function markSent(key, b, taskId) {
  const s = await settings(), due = summary(b, await db.byIndex('payments', 'bookingId', b.id)).due;
  const id = coveredBy(key, b, s.auto, await db.byIndex('tasks', 'bookingId', b.id), Date.now(), taskId, due);
  if (!id) return;
  const m = await db.get('msgs', id); if (m?.st === 'sent') return;
  if (m?.st === 'queued' && canQueue()) await dropMsgs([id]);
  const c = await db.get('customers', b.customerId);
  await put({ id, key, b: b.id, r: null, name: c?.name || '', auto: false, st: 'manual' });
}

// رد على طلب من الموقع اتبعت بإيدك: "وصلنا طلبك" مايتبعتش تاني لوحده
export async function markReq(r) {
  const id = `${r.id}|reqGot|x`, m = await db.get('msgs', id); if (m?.st === 'sent') return;
  if (m?.st === 'queued' && canQueue()) await dropMsgs([id]);
  await put({ id, key: 'reqGot', b: null, r: r.id, name: r.name || '', auto: false, st: 'manual' });
}

// ---------- الجاي: لكارت الحجز ولشاشة الرسايل ----------
export async function upcoming(days = 7, only = null) {
  const s = await settings(), a = s.auto; if (!a.on) return [];
  const D = await data(), t = today(), out = [];
  for (const b of only ? [only] : D.bookings) {
    const c = D.customers.get(b.customerId); if (!c?.phone || c.noAuto) continue;
    for (const o of occurrences(b, a, D.tasks, D.sum(b).debt, D.sum(b).due)) {
      if (o.key === 'late' && b.status !== 'out') continue;
      // تذكير الرجوع بيظهر من دلوقتي على الحجز اللي لسه ماتسلّمش، في صفحته بس
      if (!needs(o, b.status) && !(only && b.status === 'reserved' && o.need === 'out')) continue;
      const m = D.msgs.get(o.id);
      // التذكير التاني بالقسط: بيظهر بس لو القسط فات فعلاً
      if (o.key === 'inst' && o.id.endsWith('#2') && !m && o.inst >= t) continue;
      if (o.key === 'confirm' && !m && (b.createdAt < a.since || Date.now() > o.end)) continue;
      if (!m && o.to < t) continue;
      if (m ? !only && !['queued', 'skipped', 'expired', 'cancelled'].includes(m.st) : false) continue;
      const day = o.from < t ? t : o.from;
      if (!only && (new Date(day) - new Date(t)) / 864e5 > days) continue;
      if (o.key === 'late' && !m && out.some((x) => x.b.id === b.id && x.o.key === 'late' && !x.m)) continue; // الجاية بس
      out.push({ o, b, c, m, day });
    }
  }
  return out.sort((x, y) => x.day.localeCompare(y.day));
}
export async function autoCard(b) {
  const s = await settings(); if (!s.auto.on) return '';
  const c = await db.get('customers', b.customerId);
  if (c?.noAuto) return `<section class="card st"><h2 class="sec">${icon('sliders')}رسايل لوحدها</h2><p class="hint" style="margin:0">مقفولة للعميلة دي من صفحتها.</p></section>`;
  const l = await upcoming(0, b); if (!l.length) return '';
  return `<section class="card st"><h2 class="sec">${icon('sliders')}رسايل لوحدها</h2><div class="tks">${l.map(({ o, m, day }) => {
    const st = m && MST[m.st] && m.st !== 'cancelled' ? MST[m.st] : null, open = !m || ['queued', 'expired', 'cancelled'].includes(m.st);
    return `<div class="tk tk--msg"><span class="tk__ic">${icon('wa')}</span><div class="tk__b"><b>${kindLabel(o.key)}</b>${m?.err && m.st === 'failed' ? `<small class="bad">${esc(m.err)}</small>` : ''}</div>
      <span class="tk__w">${st && m.st !== 'queued' ? `<span class="pill t-${st[1]}">${st[0]}</span>` : o.key === 'confirm' ? 'دلوقتي' : rel(day)}</span>
      ${open ? `<button type="button" class="btn btn--ghost btn--sm" data-mskip="${esc(o.id)}" data-mk="${o.key}">وقّفيها</button>` : m.st === 'skipped' ? `<button type="button" class="btn btn--ghost btn--sm" data-munskip="${esc(o.id)}">رجّعيها</button>` : ''}</div>`; }).join('')}</div></section>`;
}
export async function autoClick(e, b = null) {
  const k = e.target.closest('[data-mskip]'), u = e.target.closest('[data-munskip]'); if (!k && !u) return false;
  if (k) { const c = b && await db.get('customers', b.customerId); await skipMsg(k.dataset.mskip, { key: k.dataset.mk, b: b?.id || k.dataset.mb || null, name: c?.name || k.dataset.mn || '' }); toast('الرسالة دي مش هتتبعت'); } else { await unskipMsg(u.dataset.munskip); toast('رجعت في ميعادها'); }
  return true;
}
export const canControl = () => can('settings');
