/* COSTUM TAILOR · offline mode (service worker)
 * - keeps the app's files (scripts, styles, fonts, logo, model photos) so the app opens without internet
 * - keeps the "Mode hors ligne" screen; any page opened without internet shows it
 * - never keeps the pages with client data, the API answers or the PDFs (they always need the server)
 * The data itself (orders, clients, measurements) is kept by the app in IndexedDB, not here. */
const SHELL = 'ct-shell-v1';
const STATIC = 'ct-static-v1';
const LOCALES = ['fr', 'ar', 'en', 'de'];
const MAX_STATIC = 600;

const shellUrl = (locale) => `/${LOCALES.includes(locale) ? locale : 'fr'}/offline`;

async function trim() {
  const c = await caches.open(STATIC);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_STATIC; i++) await c.delete(keys[i]);
}

/** Downloads the offline screen and every script / style / font it needs. */
async function refreshShell(locale) {
  const url = shellUrl(locale);
  const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
  if (!r.ok || !(r.headers.get('content-type') || '').includes('text/html')) return false;
  const html = await r.text();
  const assets = new Set((html.match(/\/_next\/static\/[A-Za-z0-9_\-.~%@/]+/g) || []).map((a) => a.replace(/[.]+$/, '')));
  const st = await caches.open(STATIC);
  await Promise.all([...assets].map(async (a) => {
    if (await st.match(a)) return;
    try { const x = await fetch(a, { credentials: 'same-origin' }); if (x.ok) await st.put(a, x); } catch { /* next time */ }
  }));
  for (const a of ['/brand/logo.webp', '/brand/app-192.png', '/icon.svg']) {
    try { if (!(await st.match(a))) { const x = await fetch(a); if (x.ok) await st.put(a, x); } } catch { /* optional */ }
  }
  const shell = await caches.open(SHELL);
  await shell.put(url, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
  await trim();
  return true;
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(refreshShell('fr').catch(() => false));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('ct-') && k !== SHELL && k !== STATIC) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'refresh-shell') {
    e.waitUntil(refreshShell(d.locale).then((ok) => e.source && e.source.postMessage({ type: 'shell-ready', ok })).catch(() => false));
  }
});

async function cacheFirst(req) {
  const st = await caches.open(STATIC);
  const hit = await st.match(req, { ignoreSearch: req.url.includes('/_next/static/') });
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok && r.type === 'basic') st.put(req, r.clone()).catch(() => {});
  return r;
}

async function offlinePage(path) {
  const shell = await caches.open(SHELL);
  const locale = path.split('/')[1];
  const hit = (await shell.match(shellUrl(locale))) || (await shell.match(shellUrl('fr')));
  if (hit) return hit;
  for (const l of LOCALES) { const x = await shell.match(shellUrl(l)); if (x) return x; }
  return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;background:#F7F4EE;padding:40px;text-align:center"><h1>COSTUM TAILOR</h1><p>Pas de connexion internet. / No internet connection.</p><button onclick="location.reload()">Réessayer</button>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  if (p.startsWith('/api/') || p.startsWith('/auth/') || p === '/sw.js') return;
  if (p.startsWith('/_next/static/') || p.startsWith('/brand/') || p.startsWith('/models/') || p === '/icon.svg') {
    e.respondWith(cacheFirst(req));
    return;
  }
  if (req.mode === 'navigate') {
    // the offline screen itself: the kept copy when there is no internet
    e.respondWith(fetch(req).catch(() => offlinePage(p)));
  }
  // page data requests of the app (RSC) are not answered here: when they fail, the app reloads the page,
  // which lands on the offline screen above
});

// a reminder (fitting, deadline) tapped in the device's notifications: open the order in the app
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0];
    if (!open) return self.clients.openWindow(url.href);
    await open.focus();
    return open.navigate(url.href).catch(() => self.clients.openWindow(url.href));
  })());
});
