/* Card Night Scorekeeper: offline copy.
   This file must stay byte-for-byte the same from one release to the next (see docs/RELEASING.md).
   A changed service worker makes browsers update installed apps on their own, past "Update now".
   So it holds no version number and no file list: the list of app files lives in version.json. */
const CACHE = 'nxcn-app';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    let files = ['index.html'];
    try {
      const res = await fetch('version.json?fresh=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        const info = await res.clone().json();
        if (Array.isArray(info.files)) files = info.files;
        if (!(await cache.match('version.json'))) await cache.put('version.json', res);
      }
    } catch (err) { /* offline at install: keep what is there */ }
    // only add what is missing, so an installed copy is never swapped file by file
    await Promise.all([...new Set(files.concat(['./']))].map(async (file) => {
      if (await cache.match(file)) return;
      try {
        const res = await fetch(file, { cache: 'no-store' });
        if (res.ok) await cache.put(file, res);
      } catch (err) { /* try again on the next visit */ }
    }));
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
  if (url.searchParams.has('fresh')) return; // update checks always go to the network
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(event.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(event.request);
    } catch (err) {
      if (event.request.mode === 'navigate') {
        const page = (await cache.match('index.html')) || (await cache.match('./'));
        if (page) return page;
      }
      throw err;
    }
  })());
});
