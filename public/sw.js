// Netz zuerst, damit neue Fassungen sofort ankommen. Ohne Netz kommt alles aus dem Speicher.
const CACHE = 'trainingsplan-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => {
  if (e.data?.type === 'precache') e.waitUntil(caches.open(CACHE).then(c => c.addAll(e.data.urls)));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Rückkehr von der Anmeldung (?code=…) nie speichern
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.search) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreVary: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
