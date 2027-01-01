/* Only the public app shell belongs in this cache. Never cache API, sign-in or financial responses here. */
const VERSION = '__BUILD_VERSION__';
const PREFIX = 'mw-financials-shell-';
const CACHE = PREFIX + VERSION;
const APP_ASSETS = /*APP_ASSETS*/[];
const SHELL = ['/', ...APP_ASSETS, '/offline.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png', '/icons/loan.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL.map(path => new Request(path, {cache: 'no-store', credentials: 'omit'})))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // The build before this one stays: a tab that is just opening may still ask for its files. They are in the order of their making.
    const older = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CACHE);
    for (const name of older.slice(0, -1)) await caches.delete(name);
    await self.clients.claim();
  })());
});

// A new build waits until the page says that nothing would be lost (update.ts). Only the page can know that.
self.addEventListener('message', event => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'WHICH_BUILD') event.ports[0]?.postMessage(VERSION);
});

self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('Authorization')) return;
  if (request.mode === 'navigate') {
    // The app has one page. Any other address (for example a future sign-in page) goes to the network.
    if (url.pathname !== '/') return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const shell = await cache.match('/');
      if (shell) return shell;
      try { return await fetch(request); } catch (error) {
        const fallback = await cache.match('/offline.html');
        if (fallback) return fallback;
        throw error;
      }
    })());
    return;
  }
  if (SHELL.includes(url.pathname)) event.respondWith(caches.match(url.pathname, {cacheName: CACHE}).then(cached => cached ?? fetch(request)));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(caches.match(url.pathname).then(cached => cached ?? fetch(request)));
});
