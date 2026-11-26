// 오프라인 실행: 앱 파일을 저장해 두고, 인터넷이 되면 뒤에서 새 버전으로 갱신
const CACHE = 'tteugae-v4';
const FILES = ['./', './index.html', './app.js', './core.js', './knit.js', './importer.js', './xlsx.js', './store.js', './sync.js', './firebase-config.js',
  './firebase-app-compat.js', './firebase-auth-compat.js', './firebase-firestore-compat.js', './manifest.webmanifest', './sample.png', './icon-180.png', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const key = req.mode === 'navigate' ? './index.html' : req;
    const hit = await c.match(key, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) c.put(key, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
