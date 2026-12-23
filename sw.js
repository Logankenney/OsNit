/* OsNit service worker: lets the board be installed (phone home screen, desktop app window) and open with the last
   data this device saw when the network is gone. Network first, always: a fresh page and fresh snapshots whenever the
   network answers, the saved copy only when it does not. Only this site's own files are kept (the page, its scripts,
   the world outline and the collector snapshots in data/); live feeds from other publishers and map tiles are never
   stored. Nothing about you is stored or sent. */
'use strict';
var CACHE = 'osnit-v1';
var SHELL = ['./', 'index.html', 'css/osnit.css', 'css/shell.css', 'favicon.svg', 'manifest.webmanifest', 'data/static/land-50m.json', 'data/static/countries-110m.json'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).catch(function () { /* first visit offline: nothing to keep */ }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('osnit-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })); })
    .then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var url = new URL(req.url); if (url.origin !== self.location.origin) return;   // other publishers: straight to the network
  var key = url.origin + url.pathname;   // snapshots carry ?v=<ten-minute stamp>: keep one copy of each file
  e.respondWith(fetch(req).then(function (res) {
    if (res && res.ok && res.type === 'basic') { var copy = res.clone(); caches.open(CACHE).then(function (c) { return c.put(key, copy); }); }
    return res;
  }).catch(function () {
    return caches.open(CACHE).then(function (c) {
      return c.match(key).then(function (hit) { return hit || (req.mode === 'navigate' ? c.match(url.origin + url.pathname.replace(/[^/]*$/, '')) : null); })
        .then(function (hit) { return hit || Response.error(); });
    });
  }));
});
