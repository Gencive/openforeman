// Service worker of OpenForeman app.
// Keeps the page, the manifest and the icons in cache so the app opens even when the Mac does not answer
// (network first, cache as a fallback). Data (/api/…) never goes through the cache.
// No access to t() here: the rare fallback strings stay in plain English.
const SHELL = 'brief-shell-v1';
const KEEP = /^\/($|index\.html$|manifest\.webmanifest$|icons\/)/;
const PRECACHE = ['/', '/manifest.webmanifest', '/icons/brief-192.png'];

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => {}))))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function shell(request) {
  const cache = await caches.open(SHELL);
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 5000);
    const r = await fetch(request, { signal: ctl.signal }); clearTimeout(t);
    if (r.ok) cache.put(request.url.split('#')[0], r.clone());
    return r;
  } catch (e) {
    const hit = await cache.match(request.url.split('#')[0], { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

// Notifications sent by the Mac (push.js): an agent asks a question, a message is waiting for approval, an agent failed.
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'OpenForeman', { body: d.body || '', tag: d.tag || 'brief', renotify: true, icon: '/icons/brief-192.png', data: { url: d.url || '/#agents' } }));
});
// Tap on the notification: brings the already open app to the Agents view, otherwise opens it there.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/#agents';
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of open) { try { await c.focus(); c.postMessage({ type: 'brief-open' }); return; } catch {} }
    await self.clients.openWindow(url);
  })());
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin === location.origin && e.request.method === 'GET' && KEEP.test(u.pathname)) e.respondWith(shell(e.request));
});
