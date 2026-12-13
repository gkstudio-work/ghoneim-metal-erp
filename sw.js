/* GHONEIM METAL — service worker للأوفلاين.
   القاعدة: الشبكة الأول (عشان أي رفعة جديدة توصل فورًا)، والكاش بديل بس لما النت يقطع.
   مفيش أي داتا شغل هنا — الداتا كلها في المتصفح على الجهاز. الكاش للبرنامج نفسه بس. */
var CACHE = 'gm-shell-v1';
var TIMEOUT = 4000;   /* لو الشبكة علّقت أكتر من كده، بنفتح من الكاش بدل ما نقعد مستنيين */

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(['./', './index.html', './sw.js', './three.min.js', './GLTFLoader.js', './SkeletonUtils.js']).catch(function () { });
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;   /* الخطوط والسوبابيز بره الكاش */

  e.respondWith(new Promise(function (resolve) {
    var done = false;
    var timer = setTimeout(function () { fallback(); }, TIMEOUT);
    function ok(res) {
      if (done) return; done = true; clearTimeout(timer);
      if (res && res.status === 200 && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () { });
      }
      resolve(res);
    }
    function fallback() {
      if (done) return; done = true; clearTimeout(timer);
      caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return resolve(hit);
        if (req.mode === 'navigate') {
          return caches.match('./index.html').then(function (idx) {
            resolve(idx || new Response('مفيش نسخة محفوظة على الجهاز', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
          });
        }
        resolve(new Response('', { status: 504 }));
      }).catch(function () { resolve(new Response('', { status: 504 })); });
    }
    fetch(req).then(ok).catch(fallback);
  }));
});
