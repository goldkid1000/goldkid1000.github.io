// Nova phone app service worker — versioned cache, update-safe.
// Bump CACHE on every app change; old caches are deleted on activate.
// API calls are NEVER cached: chat/status/upload always go to the PC.
//
// Web Push: Nova sends a content-free tickle (no message text goes
// through Apple/Google). This worker wakes, fetches the real update
// from the PC with the stored token, and shows the notification.
// Push + service workers need a secure context (HTTPS/localhost);
// plain LAN HTTP cannot register them — polling still works there.
const CACHE = 'nova-phone-v45';
const CONFIG_CACHE = 'nova-phone-config';
const SHELL = ['./', './index.html', './manifest.webmanifest',
               './icons/icon-180.png', './icons/icon-192.png',
               './icons/icon-512.png',
               './icons/splash-1170x2532.png',
               './icons/splash-1290x2796.png',
               './icons/splash-750x1334.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) =>
      Promise.allSettled(SHELL.map((u) => c.add(u))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== CACHE && k !== CONFIG_CACHE)
      .map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/') || e.request.method !== 'GET') return;
  if (url.searchParams.has('token') ||
      url.searchParams.has('pair')) return;
  // Icons/manifest: cache-first (they only change with a
  // CACHE bump). Shell: network-first so updates land fast,
  // cached copy only as the offline fallback. Error responses
  // are never cached (a cached 404 used to stick offline).
  const isStatic = /\.(png|webmanifest)$/.test(url.pathname);
  e.respondWith(
    (isStatic
      ? caches.match(e.request, { ignoreSearch: true })
          .then((hit) => hit || fetch(e.request))
      : fetch(e.request)
    ).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })
      .then((hit) => hit || caches.match('./index.html')))
  );
});

// The page posts {type:'nova-config', base, token, lastId,
// notify, quietStart, quietEnd} so a push wake-up knows where
// Nova is, what was already shown, and the phone's quiet
// hours / notification switch (quiet = silent, calls ring).
self.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'nova-config') return;
  e.waitUntil(caches.open(CONFIG_CACHE).then((c) => c.put(
    'config', new Response(JSON.stringify(e.data),
      { headers: { 'Content-Type': 'application/json' } }))));
});

function inQuietHours(cfg) {
  if (!cfg || !cfg.quietStart || !cfg.quietEnd ||
      cfg.quietStart === cfg.quietEnd) return false;
  const m = (t) => { const p = String(t).split(':');
    return (+p[0]) * 60 + (+p[1]); };
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  return m(cfg.quietStart) < m(cfg.quietEnd)
    ? (mins >= m(cfg.quietStart) && mins < m(cfg.quietEnd))
    : (mins >= m(cfg.quietStart) || mins < m(cfg.quietEnd));
}

async function loadConfig() {
  try {
    const cache = await caches.open(CONFIG_CACHE);
    const hit = await cache.match('config');
    if (hit) return await hit.json();
  } catch (err) { /* fall through to generic notification */ }
  return null;
}

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let shown = false;
    try {
      const cfg = await loadConfig();
      if (cfg && cfg.base) {
        const res = await fetch(
          cfg.base + '/api/updates?since=' + (cfg.lastId || 0),
          { headers: cfg.token ? { 'X-Nova-Token': cfg.token } : {} });
        if (res.ok) {
          const data = await res.json();
          const quiet = inQuietHours(cfg);
          for (const u of (data.updates || [])) {
            const ring = (u.kind === 'call' ||
              u.kind === 'approval') && cfg.notify !== false;
            await self.registration.showNotification(
              u.kind === 'call' ? 'Nova is calling'
                : u.kind === 'approval'
                  ? 'Nova needs your yes'
                  : (u.title || 'Nova'),
              { body: u.body || 'Nova has an update for you.',
                icon: 'icons/icon-192.png',
                badge: 'icons/icon-192.png',
                tag: 'nova-update-' + u.id,
                silent: !ring && (quiet || cfg.notify === false),
                requireInteraction: ring,
                vibrate: ring ? [400, 200, 400] : undefined,
                data: { url: './index.html?tab=phone', kind: u.kind, id: u.id } });
            shown = true;
            cfg.lastId = Math.max(cfg.lastId || 0, u.id);
          }
          if (shown) {
            const cache = await caches.open(CONFIG_CACHE);
            await cache.put('config', new Response(
              JSON.stringify(cfg),
              { headers: { 'Content-Type': 'application/json' } }));
          }
        }
      }
    } catch (err) { /* PC unreachable: generic note below */ }
    if (!shown) {
      await self.registration.showNotification('Nova', {
        body: 'Nova has an update — tap to open and answer.',
        icon: 'icons/icon-192.png', tag: 'nova-update',
        data: { url: './index.html?tab=phone' } });
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url)
    || './index.html';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          // Land on the Phone tab (tap-to-answer), not
          // wherever the app happened to be left.
          if ('navigate' in client) {
            return client.navigate(target)
              .then((c) => (c || client).focus())
              .catch(() => client.focus());
          }
          return client.focus();
        }
      }
      return clients.openWindow(target);
    }));
});
