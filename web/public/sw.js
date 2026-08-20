// Only caches the static app shell (HTML/JS/CSS/icons) so the panel installs as a real app on a
// phone home screen and reopens instantly - it deliberately never touches /api, /ws or /updates
// traffic, since this is a live admin panel and stale cached server data would be actively
// misleading (wrong player counts, stale console, etc).
const CACHE = 'nova-panel-shell-v1';
const BYPASS_PREFIXES = ['/api/', '/ws/', '/updates/'];

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || BYPASS_PREFIXES.some((p) => url.pathname.startsWith(p))) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      const network = fetch(event.request)
        .then((res) => {
          if (res.ok) cache.put(event.request, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
