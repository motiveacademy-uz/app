// Offline support: keeps the app shell cached; data always comes fresh from the internet.
const CACHE = 'motive-v11';
const SHELL = ['./', 'index.html', 'install.html', 'css/app.css', 'js/app.js', 'js/api.js', 'js/ui.js', 'js/i18n.js', 'js/config.js', 'js/store.js',
  'js/screens-student.js', 'js/screens-staff.js', 'js/screens-learn.js', 'js/learn.js', 'js/learn-seed.js', 'js/shop-images.js', 'js/wordlib.js', 'js/screens-progress.js', 'js/api-demo.js', 'js/api-supabase.js', 'assets/logo.png', 'assets/coin.png', 'assets/icons/icon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'motive-photos').map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // word photos from Wikimedia: keep them on the phone so cards open instantly next time
  if (u.hostname === 'upload.wikimedia.org') {
    e.respondWith(caches.open('motive-photos').then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (u.origin !== location.origin) return;
  // network first, cache as fallback (so updates arrive immediately)
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
