const CACHE_NAME = 'rtmcoc-cache-v1';
const ASSETS = [
  '/',
  '/index.html',
  '/app.js',
  '/sw.js',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.map((key) => key !== CACHE_NAME ? caches.delete(key) : null)
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(event.request).then((networkResponse) => {
        if (ASSETS.includes(requestUrl.pathname)) {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkResponse;
      }).catch(() => caches.match('/'));
    })
  );
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  const payload = event.data.json();
  const title = payload.title || 'Contact notification';
  const options = {
    body: payload.text,
    tag: payload.from ? `msg-${payload.from}` : 'contact-notification',
    data: payload,
    actions: [
      { action: 'reply', title: 'Reply' }
    ]
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const payload = event.notification.data || {};
  const replyUrl = `/index.html?user=${encodeURIComponent(payload.to || '')}&replyTo=${encodeURIComponent(payload.from || '')}`;
  if (event.action === 'reply') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes('/index.html') || client.url.includes('/')) {
            client.focus();
            client.navigate(replyUrl);
            return;
          }
        }
        return self.clients.openWindow(replyUrl);
      })
    );
  } else {
    event.waitUntil(self.clients.openWindow('/'));
  }
});
