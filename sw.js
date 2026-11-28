/* 競馬予想アプリ (standalone PWA) - service worker
 * App shell: cache-first. data/*.json: network-first, falling back to cache.
 */
'use strict';

var CACHE_NAME = 'keiba-web-v2';
var APP_SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME) return caches.delete(key);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isDataRequest(url) {
  return /\/data\/[^/]+\.json$/.test(url.pathname);
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  if (isDataRequest(url)) {
    // Network-first: always try to get fresh predictions, fall back to cache.
    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) {
          var clone = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            // Cache under the URL without the cache-bust query string.
            var clean = new URL(request.url);
            clean.search = '';
            cache.put(clean.toString(), clone);
          });
        }
        return response;
      }).catch(function () {
        return caches.match(request, { ignoreSearch: true }).then(function (cached) {
          if (cached) return cached;
          return new Response(JSON.stringify({ error: 'offline' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
          });
        });
      })
    );
    return;
  }

  // App shell / static assets: cache-first.
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        if (response && response.ok && response.type === 'basic') {
          var clone = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(request, clone); });
        }
        return response;
      }).catch(function () {
        if (request.mode === 'navigate') {
          return caches.match('index.html', { ignoreSearch: true });
        }
        throw new Error('offline');
      });
    })
  );
});
