/* 线粒体养成 · Service Worker
   策略：
   - 页面导航：网络优先（保证每次改动都能拿到新 HTML），离线回退缓存
   - 静态资源：缓存优先，但按「完整 URL（含 ?v=）」精确匹配
     这样 index.html 里 ?v= 一升，新版本立刻走网络重新缓存，旧缓存不干扰
   - 版本变更时清掉所有旧缓存
*/
const VERSION = '20261211a';
const CACHE = 'mito-' + VERSION;
const PRECACHE = ['./', 'index.html', 'manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(PRECACHE).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.indexOf('mito-') === 0 && k !== CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;
  // 只接管本应用目录下的请求，避免干扰同域其他应用
  const scope = self.registration.scope;
  if (req.url.indexOf(scope) !== 0) return;

  // 页面导航：网络优先
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() =>
          caches.match('index.html').then((r) => r || caches.match('./'))
        )
    );
    return;
  }

  // 静态资源：缓存优先（精确匹配含查询串），未命中走网络并回写
  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit);
    })
  );
});
