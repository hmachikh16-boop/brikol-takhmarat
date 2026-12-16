'use strict';

/* بريكول تخمارت — Service Worker (PWA) */

const CACHE = 'bricol-takhmart-1.0.3';

const APP_SHELL = [
  '/',
  '/index.html',
  '/admin.html',
  '/manifest.webmanifest',
  '/assets/css/base.css',
  '/assets/css/app.css',
  '/assets/css/theme.css',
  '/assets/css/admin.css',
  '/assets/css/admin-pro.css',
  '/assets/css/theme-admin.css',
  '/assets/js/app.js',
  '/assets/js/admin.js',
  '/assets/icons/icon.svg',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // API دايماً من الشبكة، ما نكاشيش البيانات
  if (url.pathname.startsWith('/api/')) return;

  // الصفحات: الشبكة أولاً، وإلا الكاش
  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('/index.html'))
        )
    );
    return;
  }

  // الملفات الثابتة: الكاش أولاً
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
