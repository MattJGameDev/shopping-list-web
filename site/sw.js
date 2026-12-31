// Keeps a copy of the app on the phone, so it opens without a signal.
// VERSION is filled in when the site is published, so each release replaces the last one's files.
const VERSION = '__VERSION__';
// Other apps of ours share this web address: only ever touch files saved under this app's own name.
const PREFIX = 'shopping-list-';
const CACHE = PREFIX + VERSION;
// The recipe reader is large and rarely changes, so it's only fetched when it's first used, and then kept. Change the
// number if its files are ever replaced.
const READER = PREFIX + 'reader-1';
const READER_FILES = new URL('vendor/tesseract/', self.registration.scope).href;
const SHELL = [
  './', 'app.js', 'config.js', 'core.js', 'expiry.js', 'foods.js', 'list.js', 'recipes.js', 'scanner.js', 'sharing.js', 'store.js', 'style.css',
  'sync.js', 'ui.js',
  'reader.js', 'scan.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'vendor/preact-htm.js', 'vendor/zxing-reader.js', 'vendor/zxing-share.js', 'vendor/zxing_reader.wasm',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(file => new Request(file, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CACHE && name !== READER);
    await Promise.all(old.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    if (event.request.url.startsWith(READER_FILES)) {
      const kept = await caches.open(READER);
      const saved = await kept.match(event.request.url);
      if (saved) return saved;
      const reply = await fetch(event.request);
      if (reply.ok) await kept.put(event.request.url, reply.clone()).catch(() => {}); // no room: it still works today
      return reply;
    }
    const cache = await caches.open(CACHE);
    const file = event.request.mode === 'navigate' ? './' : event.request;
    return (await cache.match(file, { ignoreSearch: true })) ?? fetch(event.request);
  })());
});
