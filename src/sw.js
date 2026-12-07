/* Service worker: app shell + last-viewed pages for offline reading (FR-19). Forms are never queued. */
const VERSION = '__VERSION__';
const SHELL = "__SHELL__";
const ASSETS = `uccl-assets-${VERSION}`;
const PAGES = 'uccl-pages';
const MAX_PAGES = 30;
// '' at a domain root, '/UCCL-Redesign' on a GitHub Pages project site (the worker's scope is the base path)
const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, '');

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(ASSETS).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('uccl-assets-') && k !== ASSETS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_PAGES) await cache.delete(keys[0]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) { const c = await caches.open(PAGES); await c.put(req, res.clone()); trim(c); }
        return res;
      } catch {
        return (await caches.match(req)) || (await caches.match(`${BASE}/offline.html`));
      }
    })());
    return;
  }
  if (url.pathname.startsWith(`${BASE}/assets/`)) {
    // fingerprinted files never change, so cache-first is safe; images and PDFs use stale-while-revalidate
    e.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit && /\.[0-9a-f]{8}\.(css|js|json)$/.test(url.pathname)) return hit;
      const net = fetch(req).then(async (res) => { if (res.ok) { const c = await caches.open(ASSETS); c.put(req, res.clone()); } return res; }).catch(() => hit);
      return hit || net;
    })());
  }
});
