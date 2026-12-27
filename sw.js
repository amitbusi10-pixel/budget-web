// Offline shell: the app files are cached; data calls to Google always go to the network.
const V = 'budget-web-v11';
const FILES = ['./', 'index.html', 'app.js', 'calc.js', 'web-api.js', 'auto.js', 'auto-ui.js', 'styles.css', 'web.css', 'manifest.json', 'register-sw.js', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // network first (so updates arrive), cache as the offline fallback. no-cache: GitHub lets the browser keep files for 10 minutes, so always ask it for the current one
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(V).then(ch => ch.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(m => m || caches.match('index.html'))));
});
