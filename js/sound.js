// أصوات البرنامج: نغمات هارب وأجراس صغيرة بتتولّد في الجهاز نفسه (من غير ملفات ومن غير نت).
// كلها من سلم واحد (ري ماجور خماسي)، فأي صوتين ورا بعض بيطلعوا متناغمين.
const N = { D4: 293.66, A4: 440, B4: 493.88, D5: 587.33, E5: 659.26, F5: 739.99, A5: 880, B5: 987.77, D6: 1174.66, E6: 1318.51, F6: 1479.98, A6: 1760 };

// كل صوت: [النغمة، بعد قد إيه، القوة، الطول]
const S = {
  key: { p: 1, wet: 0.2, n: [[N.A5, 0, 0.09, 0.16]] },
  on: { p: 1, wet: 0.2, n: [[N.A5, 0, 0.07, 0.12], [N.D6, 0.06, 0.08, 0.2]] },
  off: { p: 1, wet: 0.2, n: [[N.D6, 0, 0.07, 0.12], [N.A5, 0.06, 0.07, 0.2]] },
  open: { p: 2, wet: 0.4, n: [[N.A5, 0, 0.05, 0.3], [N.E6, 0.05, 0.045, 0.45]] },
  info: { p: 3, wet: 0.4, n: [[N.F5, 0, 0.1, 0.5]] },
  done: { p: 4, wet: 0.45, n: [[N.A5, 0, 0.11, 0.45], [N.D6, 0.09, 0.12, 0.8]] },
  away: { p: 5, wet: 0.35, n: [[N.B5, 0, 0.08, 0.25], [N.F5, 0.08, 0.08, 0.3], [N.D5, 0.16, 0.08, 0.55]] },
  coin: { p: 6, wet: 0.4, n: [[N.E6, 0, 0.1, 0.18], [N.A6, 0.07, 0.11, 0.75], [N.D6, 0.07, 0.05, 0.6]] },
  bad: { p: 7, wet: 0.2, soft: 900, n: [[N.E5, 0, 0.12, 0.2], [N.D4 * 1.5, 0.13, 0.13, 0.42]] },
  lock: { p: 7, wet: 0.5, n: [[N.A5, 0, 0.08, 0.4], [N.D5, 0.13, 0.09, 0.8]] },
  joy: { p: 8, wet: 0.55, n: [[N.D5, 0, 0.1, 0.7], [N.F5, 0.075, 0.1, 0.7], [N.A5, 0.15, 0.11, 0.8], [N.D6, 0.225, 0.12, 1.1], [N.F6, 0.32, 0.08, 1.4]] },
  hello: { p: 9, wet: 0.6, n: [[N.D5, 0, 0.09, 0.9], [N.A5, 0.13, 0.1, 1], [N.B5, 0.26, 0.09, 1], [N.E6, 0.42, 0.1, 1.6]] },
};
export const SOUNDS = Object.keys(S);

// الصدى الخفيف اللي بيخلّي النغمة "في مكان" بدل ما تبقى إلكترونية ناشفة
function room(ctx) {
  const len = ctx.sampleRate * 1.3, buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
  const conv = ctx.createConvolver(); conv.buffer = buf; return conv;
}
const LOUD = 1.8; // عشان النغمات الخفيفة تتسمع من سماعة اللاب والموبايل
export function bus(ctx, vol) {
  const out = ctx.createGain(); out.gain.value = vol * LOUD;
  const wet = room(ctx), low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 4200;
  wet.connect(low).connect(out); out.connect(ctx.destination);
  return { out, wet };
}
export function render(ctx, b, name, at) {
  const s = S[name];
  for (const [f, dt, g, len] of s.n) {
    const t = at + dt, amp = ctx.createGain(), tone = ctx.createBiquadFilter(), send = ctx.createGain();
    tone.type = 'lowpass'; tone.frequency.value = s.soft || 3800; send.gain.value = s.wet;
    amp.connect(tone); tone.connect(b.out); tone.connect(send).connect(b.wet);
    // الأساس ومعاه لمعة صغيرة بتموت بسرعة، زي وتر الهارب
    for (const [k, v, l] of [[1, 1, 1], [2, 0.22, 0.45], [3.01, 0.07, 0.2]]) {
      const o = ctx.createOscillator(), e = ctx.createGain(), end = t + len * l;
      o.type = 'sine'; o.frequency.value = f * k;
      e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g * v, t + 0.006); e.gain.exponentialRampToValueAtTime(0.0001, Math.max(end, t + 0.03));
      o.connect(e).connect(amp); o.start(t); o.stop(Math.max(end, t + 0.03) + 0.02);
    }
  }
}

let ctx = null, b = null, next = null, last = 0, rest = 0;
const vol = () => window.dcPrefs?.get().vol ?? 0.7;
// المتصفح مابيسمحش بصوت غير بعد أول دوسة
function wake() {
  if (!vol() || !(window.AudioContext || window.webkitAudioContext)) return;
  if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); b = bus(ctx, vol()); }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
// لو أكتر من صوت جم مع بعض (دوسة + حفظ + احتفال)، بيطلع أهمهم بس
export function sound(name) {
  if (!S[name] || !vol() || document.hidden || !ctx) return;
  if (next) { if (S[name].p > S[next].p) next = name; return; }
  next = name;
  setTimeout(() => {
    const n = next; next = null;
    const now = performance.now(), p = S[n].p;
    if (p < 2 && now - last < 50) return;
    last = now;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    clearTimeout(rest); rest = setTimeout(() => ctx.suspend().catch(() => {}), 15000); // السماعة بترتاح، عشان بطارية الموبايل
    try { b.out.gain.value = vol() * LOUD; render(ctx, b, n, ctx.currentTime + 0.01); } catch { /* مفيش سماعة */ }
  }, 35);
}

export function initSound() {
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, wake, { capture: true, passive: true });
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('[data-k]') && e.target.closest('.pad')) sound('key');
  }, true);
  document.addEventListener('change', (e) => { if (e.target.type === 'checkbox') sound(e.target.checked ? 'on' : 'off'); }, true);
  // رسالة الغلط تحت خانات الدخول والرقم السري والنوافذ. التنبيه اللي بيتغير وإنتي بتكتبي (رقم الموبايل) ساكت
  let typed = -1e9; document.addEventListener('input', () => { typed = performance.now(); }, true);
  new MutationObserver((ms) => {
    for (const m of ms) {
      const n = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (n?.matches?.('.glass__err, .hint.bad[id], .lock__msg.is-bad') && n.textContent.trim() && !(n.matches('.hint') && performance.now() - typed < 150)) { sound('bad'); return; }
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true });
}
