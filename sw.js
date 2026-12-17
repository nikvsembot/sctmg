// Network first, so the newest version always wins; the saved copy is used offline.
// Only this app's own caches are touched: other apps live on the same address.
const CACHE = 'sctmg-v4';
const SHELL = ['./', 'index.html', 'app.css', 'boot.mjs', 'app.mjs', 'cut.mjs', 'vendor/fb.mjs', 'manifest.webmanifest', 'icons/app-192.png', 'fonts/plex-400.woff2', 'fonts/plex-500.woff2', 'fonts/plex-600.woff2', 'fonts/plex-700.woff2', 'fonts/terran.woff2', 'fonts/zerg.woff2', 'fonts/protoss.woff2', 'fonts/cargo.woff2', 'art/space.webp', 'art/steel.webp', 'art/creep.webp', 'art/gold.webp', 'art/cargo.webp', 'art/creep-edge.webp', 'art/frame-terran.webp', 'art/frame-zerg.webp', 'art/frame-protoss.webp'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sctmg-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // sign-in and saved data go straight to Google
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
