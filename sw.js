// オフライン用の仕組み（Service Worker）
// ・画面のファイル：保存しておき、ネットがなくても開ける
// ・動画：準備画面で保存した分は、ネットがなくても再生できる（iPadのSafariが送ってくる「一部だけちょうだい」要求にも対応）
var SHELL = 'kowasou-shell-v3';
var VIDEOS = 'kowasou-videos';
var SHELL_FILES = ['./', 'index.html', 'setup.html', 'config.js', 'manifest.webmanifest',
  'js/app.js', 'js/audio.js', 'js/prefs.js', 'js/videos.js', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(SHELL).then(function (c) { return c.addAll(SHELL_FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('kowasou-shell') === 0 && k !== SHELL; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.indexOf('/videos/') !== -1) { e.respondWith(video(req)); return; }
  // 画面のファイル：ネットがあれば最新を取り、なければ保存分を使う
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok) { var copy = res.clone(); caches.open(SHELL).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req, { ignoreSearch: true }); }));
});

function video(req) {
  var key = new URL(req.url); key.search = '';
  return caches.open(VIDEOS).then(function (c) { return c.match(key.href); }).then(function (hit) {
    if (!hit) return fetch(req);                     // 保存していない動画はネットから
    var range = req.headers.get('range');
    if (!range) return hit;
    return hit.blob().then(function (blob) {
      var m = /bytes=(\d*)-(\d*)/.exec(range), size = blob.size;
      var start = m && m[1] ? parseInt(m[1], 10) : 0;
      var end = m && m[2] ? parseInt(m[2], 10) : size - 1;
      if (m && !m[1] && m[2]) { start = size - parseInt(m[2], 10); end = size - 1; }
      end = Math.min(end, size - 1);
      if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
      return new Response(blob.slice(start, end + 1), {
        status: 206, statusText: 'Partial Content',
        headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
          'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' }
      });
    });
  });
}
