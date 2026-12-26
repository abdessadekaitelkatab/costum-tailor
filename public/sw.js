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

/** The host sometimes answers 5xx for a moment (its Node process could not start), and a phone on the move loses one
 *  request while it still has internet: ask again before showing an error or the offline screen.
 *  GET only, so asking twice changes nothing. A device that knows it has no internet does not wait. */
const RETRY_AFTER = [500, 1500, 3000];
async function fetchWithRetry(req) {
  for (let i = 0; ; i++) {
    const last = i === RETRY_AFTER.length;
    try {
      const r = await fetch(req);
      if (r.status < 500 || last) return r;
    } catch (err) {
      if (last || self.navigator.onLine === false) throw err;
    }
    await new Promise((ok) => setTimeout(ok, RETRY_AFTER[i]));
  }
}

const BUSY = {
  fr: ['Le serveur redémarre…', 'La page se recharge toute seule dans quelques secondes.', 'Réessayer'],
  ar: ['الخادم يعيد التشغيل…', 'ستُعاد تحميل الصفحة تلقائياً بعد بضع ثوانٍ.', 'إعادة المحاولة'],
  en: ['The server is restarting…', 'The page reloads by itself in a few seconds.', 'Try again'],
  de: ['Der Server startet neu…', 'Die Seite lädt in wenigen Sekunden von selbst neu.', 'Erneut versuchen'],
};
function busyPage(path) {
  const l = LOCALES.includes(path.split('/')[1]) ? path.split('/')[1] : 'fr';
  const [title, text, button] = BUSY[l];
  return new Response(`<!doctype html><html lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>COSTUM TAILOR</title><body style="font-family:sans-serif;background:#F7F4EE;color:#111;padding:30vh 32px 0;text-align:center"><h1 style="font-size:22px">${title}</h1><p>${text}</p><button onclick="location.reload()" style="background:#111;color:#F5F2EC;border:0;border-radius:999px;padding:12px 28px;font-size:16px">${button}</button><script>setTimeout(()=>location.reload(),6000)</script>`,
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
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
    // no internet: the kept offline screen. Host error (500…) that lasts: a waiting page that reloads by itself
    e.respondWith(fetchWithRetry(req).then((r) => (r.status >= 500 ? busyPage(p) : r)).catch(() => offlinePage(p)));
    return;
  }
  // page data requests of the app (RSC): same retries; when they still fail, the app reloads the page,
  // which lands on the screens above
  if (req.headers.get('rsc')) e.respondWith(fetchWithRetry(req));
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
