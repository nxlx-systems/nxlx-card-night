/* Card Night Scorekeeper: offline copy.
   This file must stay byte-for-byte the same from one release to the next (see docs/RELEASING.md).
   A changed service worker makes browsers update installed apps on their own, past "Update now".
   So it holds no version number and no file list: the list of app files lives in version.json. */
const CACHE = 'nxcn-app';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // version.json is stored last, so its presence means a complete copy is already here.
    // A complete copy is never swapped by this worker: only "Update now" in the app replaces files.
    if (await cache.match('version.json')) { await self.skipWaiting(); return; }
    // All or nothing. If anything fails, the install fails and the browser tries again on the next visit.
    const info = await fetch('version.json', { cache: 'no-store' });
    if (!info.ok) throw new Error('version.json is not available');
    const listed = (await info.clone().json()).files;
    const files = [...new Set((Array.isArray(listed) ? listed : []).concat(['index.html']))];
    const fetched = await Promise.all(files.map(async (file) => {
      const res = await fetch(file, { cache: 'no-store' });
      if (!res.ok) throw new Error(file + ' is not available');
      return [file, res];
    }));
    await Promise.all(fetched.map(([file, res]) => cache.put(file, res)));
    await cache.put('version.json', info);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  // never touches caches that belong to other NXLX apps on this address
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.searchParams.has('fresh')) return; // update checks and downloads always go to the network
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // every way of opening the app is answered by the one stored page
    const hit = event.request.mode === 'navigate'
      ? await cache.match('index.html')
      : await cache.match(event.request, { ignoreSearch: true });
    return hit || fetch(event.request);
  })());
});
