// بيخلي البرنامج يفتح من غير نت، وبيجيب النسخة الجديدة لما تترفع.
// غيّري الرقم ده مع كل نسخة جديدة عشان الأجهزة تعرف إن في تحديث.
const CACHE = 'dresscode-app-0.9.0';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/main.js', 'js/ui.js', 'js/db.js', 'js/store.js', 'js/images.js', 'js/viewer.js', 'js/art.js', 'js/seed.js', 'js/publish.js', 'js/dates.js', 'js/bookings.js', 'js/bookui.js', 'js/customers.js', 'js/money.js', 'js/auth.js', 'js/lock.js', 'js/entry.js', 'js/shell.js', 'js/cloud.js', 'js/project.js', 'js/vendor/supabase.js',
  'js/views/home.js', 'js/views/dresses.js', 'js/views/dress.js', 'js/views/site.js', 'js/views/settings.js', 'js/views/soon.js', 'js/views/bookings.js', 'js/views/booking.js', 'js/views/customers.js', 'js/views/customer.js', 'js/views/money.js', 'js/views/staff.js', 'js/views/cloud.js', 'js/views/me.js', 'js/backup.js', 'js/receipt.js', 'js/errors.js', 'js/prefs.js', 'js/remember.js', 'js/motion.js', 'js/quick.js', 'js/remove.js', 'js/update.js', 'js/sound.js',
  'assets/icon-192.png', 'assets/icon-512.png', 'assets/favicon-48.png',
];

// cache: 'reload' عشان النسخة الجديدة متتخلطش بملفات قديمة من كاش المتصفح
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' }))))
  // النسخ قبل 0.8 بتستنى حد يدوس "حدّث دلوقتي"، وشاشة دخولها مابتفهمش اليوزر. فالنسخة الجديدة بتشتغل من غير ما تستنى
  .then(() => caches.keys()).then((ks) => { if (ks.some((k) => /^dresscode-app-0\.[0-7]\./.test(k))) return self.skipWaiting(); })));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'dresscode-photos').map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'api.github.com') return; // النشر لازم يروح للنت دايماً
  if (url.origin === location.origin) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
  } else if (url.hostname.endsWith('.supabase.co') && url.pathname.includes('/storage/v1/object/public/photos/')) {
    // صور الفساتين من السحابة: بتتحفظ أول مرة عشان تفتح من غير نت (اسمها مبيتغيرش)
    e.respondWith(caches.open('dresscode-photos').then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { c.put(e.request, r.clone()); return r; })));
  }
});
