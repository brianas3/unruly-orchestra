// 離線快取：第一次載入後，所有同源資源（程式、WASM、模型、取樣、樂譜）都進快取，之後斷網可玩。
const CACHE = 'unruly-orchestra-v8';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(e.request);
      const net = fetch(e.request)
        .then((res) => {
          if (res.ok && res.status === 200) cache.put(e.request, res.clone());
          return res;
        })
        .catch(() => hit);
      return hit || net; // 有快取先回快取，背景更新
    }),
  );
});
