// لوحة الأدمن: المحلات اللي على السيرفر. توافق على محل جديد، توقفه، ترجّعه، أو تمسح طلب لسه مستني.
// كل حاجة هنا بيتأكد منها السيرفر نفسه (is_admin): الصفحة دي لوحدها متقدرش تعمل حاجة لحد مش أدمن.
// مفيش هنا ولا بيانات زباين ولا حجوزات: أرقام بس.
import { PROJECT } from './project.js';
import { adminStore, remember, remembered, savedEmail } from './remember.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (t) => (t ? new Date(t).toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const ago = (t) => {
  if (!t) return 'لسه مزامنش';
  const m = Math.round((Date.now() - new Date(t)) / 60000);
  if (m < 2) return 'دلوقتي';
  if (m < 60) return `من ${m} دقيقة`;
  const h = Math.round(m / 60); if (h < 24) return `من ${h} ساعة`;
  return `من ${Math.round(h / 24)} يوم`;
};
const STATUS = { pending: ['مستني موافقة', 'is-pend'], active: ['شغال', 'is-ok'], suspended: ['موقوف', 'is-bad'] };

// الجلسة بتتقفل لما التاب يتقفل، إلا لو "افتكرني" متعلّم. ومش بتتخلط مع حساب البرنامج
const sb = self.supabase.createClient(PROJECT.url, PROJECT.key, {
  auth: { storage: adminStore, storageKey: 'dc.admin', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

let shops = [], filter = 'all';

function msg(e) {
  const m = String(e?.message || e || '');
  if (/Invalid login credentials/i.test(m)) return 'الإيميل أو الباسورد غلط';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'مفيش نت، أو السيرفر مش بيرد';
  if (/rate limit|too many/i.test(m)) return 'محاولات كتير ورا بعض. استنى شوية وجرب تاني';
  if (/not allowed|42501/i.test(m)) return 'الحساب ده مش أدمن';
  if (/Could not find the function|does not exist/i.test(m)) return 'السيرفر لسه ماتحدثش بنسخة الأدمن';
  if (/only a pending shop/i.test(m)) return 'ينفع تمسح بس طلب محل لسه مستني ومحدش وافق عليه';
  return m || 'حصلت مشكلة';
}

function show(view) {
  $('#login').hidden = view !== 'login';
  $('#shops').hidden = view !== 'shops';
  $('#me').hidden = view !== 'shops';
}

// ---------- الدخول ----------
$('#em').value = savedEmail(); $('#rem').checked = remembered();
$('#eye').addEventListener('click', () => {
  const p = $('#pw'), on = p.type === 'password';
  p.type = on ? 'text' : 'password';
  $('#eye').classList.toggle('is-on', on); $('#eye').setAttribute('aria-pressed', String(on));
  $('#eye').setAttribute('aria-label', on ? 'اخفي الباسورد' : 'إظهار الباسورد');
});
$('#lf').addEventListener('input', () => { $('#le').textContent = ''; });
$('#lf').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#em').value.trim(), password = $('#pw').value, err = $('#le'), b = $('#go');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'اكتب الإيميل صح'; $('#em').focus(); return; }
  if (!password) { err.textContent = 'اكتب الباسورد'; $('#pw').focus(); return; }
  b.disabled = true; b.textContent = 'بدخل…';
  try {
    remember($('#rem').checked, email);
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    $('#pw').value = '';
    await enter();
  } catch (ex) { err.textContent = msg(ex); }
  finally { b.disabled = false; b.textContent = 'ادخل'; }
});
$('#out').addEventListener('click', async () => { await sb.auth.signOut().catch(() => {}); shops = []; $('#list').innerHTML = ''; show('login'); });

async function enter() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return show('login');
  const { data: ok, error } = await sb.rpc('is_admin');
  if (error || !ok) {
    await sb.auth.signOut().catch(() => {});
    show('login');
    $('#le').textContent = error ? msg(error) : 'الحساب ده مش أدمن';
    return;
  }
  $('#me-mail').textContent = session.user.email || '';
  show('shops');
  await load();
}

// ---------- المحلات ----------
async function load() {
  $('#se').textContent = '';
  $('#list').classList.add('is-busy');
  const { data, error } = await sb.rpc('admin_shops');
  $('#list').classList.remove('is-busy');
  if (error) { $('#se').textContent = msg(error); return; }
  shops = data || [];
  paint();
  loadErrors();
}

// ---------- سجل الأخطاء ----------
// نفس الخطأ من نفس النسخة بيتجمع في سطر واحد، والأحدث فوق
async function loadErrors() {
  const box = $('#errs');
  const { data, error } = await sb.rpc('admin_errors', { days: 14 });
  if (error) { box.innerHTML = `<p class="ad-empty">${/admin_errors|function|schema/i.test(error.message || '') ? 'سجل الأخطاء لسه مش متفعل على السيرفر.' : esc(msg(error))}</p>`; $('#er-clear').hidden = true; return; }
  const g = new Map();
  for (const e of data || []) {
    const k = `${e.version}|${e.route}|${e.message}`;
    const x = g.get(k) || { ...e, total: 0, shops: new Set(), first: e.at };
    x.total += Number(e.count) || 1; if (e.shop) x.shops.add(e.shop); if (e.at < x.first) x.first = e.at;
    g.set(k, x);
  }
  const rows = [...g.values()];
  $('#er-clear').hidden = !rows.length;
  $('#er-sum').textContent = rows.length ? `${rows.length} مشكلة مختلفة في آخر 14 يوم` : 'آخر 14 يوم من كل المحلات. رسالة الخطأ ومكانه بس، من غير أي بيانات زباين.';
  box.innerHTML = rows.length ? rows.map((e, i) => `<details class="ad-err-r" style="--i:${i}">
    <summary><b>${esc(e.message)}</b><span>${esc(e.route || '—')} · نسخة ${esc(e.version)} · ${e.total} مرة · ${ago(e.at)}${e.shops.size ? ` · ${esc([...e.shops].join('، '))}` : ''}</span></summary>
    <pre dir="ltr">${esc(e.stack || 'مفيش تفاصيل')}</pre><p dir="ltr">${esc(e.agent || '')}</p>
  </details>`).join('') : '<p class="ad-empty">مفيش أخطاء. البرنامج شغال تمام ✓</p>';
}
$('#er-clear').addEventListener('click', async () => {
  if (!(await ask(['تمسح سجل الأخطاء؟', 'كل الأخطاء المتسجلة هتتمسح. اعمل كده بعد ما تصلّحها.', 'امسح', 'ad-btn--bad']))) return;
  const { error } = await sb.rpc('admin_clear_errors');
  if (error) { $('#se').textContent = msg(error); return; }
  loadErrors();
});

function paint() {
  const n = { all: shops.length, pending: 0, active: 0, suspended: 0 };
  for (const s of shops) n[s.status]++;
  for (const k in n) $('#n-' + k).textContent = n[k];
  $('#sum').textContent = n.pending ? `في ${n.pending} محل مستني موافقتك` : `${n.active} محل شغال`;
  for (const t of document.querySelectorAll('#tabs [data-f]')) t.setAttribute('aria-selected', String(t.dataset.f === filter));
  const list = shops.filter((s) => filter === 'all' || s.status === filter);
  if (!list.length) { $('#list').innerHTML = `<p class="ad-empty">مفيش محلات هنا</p>`; return; }
  $('#list').innerHTML = list.map((s, i) => {
    const [st, cls] = STATUS[s.status] || [s.status, ''];
    const acts = s.status === 'pending'
      ? `<button type="button" class="ad-btn ad-btn--gold" data-a="active" data-id="${esc(s.id)}">وافق</button><button type="button" class="ad-btn ad-btn--ghost ad-btn--bad" data-a="delete" data-id="${esc(s.id)}">امسح الطلب</button>`
      : s.status === 'active'
        ? `<button type="button" class="ad-btn ad-btn--ghost ad-btn--bad" data-a="suspended" data-id="${esc(s.id)}">وقّف المحل</button>`
        : `<button type="button" class="ad-btn ad-btn--gold" data-a="active" data-id="${esc(s.id)}">رجّع المحل</button>`;
    return `<article class="ad-card ${cls}" style="--i:${i}">
      <div class="ad-card__h"><h2>${esc(s.name)}</h2><span class="ad-chip ${cls}">${st}</span></div>
      <p class="ad-card__mail" dir="ltr">${esc(s.owner_email || '—')}</p>
      <dl class="ad-nums">
        <div><dt>اتسجل</dt><dd>${day(s.created_at)}</dd></div>
        <div><dt>الموظفين</dt><dd>${Number(s.staff) || 0}</dd></div>
        <div><dt>الحاجات المتسجلة</dt><dd>${Number(s.records) || 0}</dd></div>
        <div><dt>آخر مزامنة</dt><dd>${ago(s.last_sync)}</dd></div>
      </dl>
      <div class="ad-card__a">${acts}</div>
    </article>`;
  }).join('');
}

$('#tabs').addEventListener('click', (e) => { const t = e.target.closest('[data-f]'); if (t) { filter = t.dataset.f; paint(); } });
$('#reload').addEventListener('click', load);

const ASK = {
  active: (s) => [s.status === 'pending' ? `توافق على "${s.name}"؟` : `ترجّع "${s.name}"؟`, s.status === 'pending' ? 'المحل هيبدأ يزامن على السيرفر، والبيانات اللي على أجهزتهم هتترفع.' : 'المحل هيرجع يشتغل على السيرفر زي الأول، وكل بياناته موجودة.', s.status === 'pending' ? 'وافق' : 'رجّعه', 'ad-btn--gold'],
  suspended: (s) => [`توقف "${s.name}"؟`, 'محدش في المحل ده هيقدر يقرا أو يكتب على السيرفر لحد ما ترجّعه. البيانات مش هتتمسح.', 'وقّفه', 'ad-btn--bad'],
  delete: (s) => [`تمسح طلب "${s.name}"؟`, 'الطلب هيتمسح، وصاحبته تقدر تسجل من جديد. ده مينفعش يترجع.', 'امسحه', 'ad-btn--bad'],
};
function ask([t, p, ok, cls]) {
  return new Promise((res) => {
    const d = $('#dlg'), b = $('#dlg-ok');
    $('#dlg-t').textContent = t; $('#dlg-p').textContent = p;
    b.textContent = ok; b.className = 'ad-btn ' + cls;
    d.hidden = false; b.focus();
    const done = (v) => { d.hidden = true; b.onclick = null; $('#dlg-no').onclick = null; document.removeEventListener('keydown', key); res(v); };
    const key = (e) => { if (e.key === 'Escape') done(false); };
    b.onclick = () => done(true); $('#dlg-no').onclick = () => done(false);
    document.addEventListener('keydown', key);
  });
}

$('#list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const s = shops.find((x) => x.id === b.dataset.id); if (!s) return;
  const a = b.dataset.a;
  if (!(await ask(ASK[a](s)))) return;
  b.disabled = true;
  const { error } = a === 'delete'
    ? await sb.rpc('admin_delete_pending', { shop: s.id })
    : await sb.rpc('admin_set_status', { shop: s.id, new_status: a });
  if (error) { $('#se').textContent = msg(error); b.disabled = false; return; }
  await load();
});

enter().catch(() => show('login'));
