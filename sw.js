// Service worker: precache the whole app, cache-first. Bump VERSION on every release to refresh caches.
const VERSION = 'wobble-v3';

// === PRECACHE LIST (edit here) ===
// Art SVG names are discovered from each pack's meta.json at install time (art/<pack>/meta.json),
// so only the packs themselves are listed. Missing files are skipped, not fatal.
const ART_PACKS = ['dinos', 'space', 'wizard'];
const PRECACHE = [
  './', './index.html', './manifest.webmanifest',
  './css/app.css', './css/fun.css', './css/engine.css',
  './js/main.js', './js/router.js', './js/state.js', './js/storage.js', './js/levels.js', './js/rewards.js',
  './js/packs.js', './js/builtinPacks.js', './js/stickers.js', './js/parentGate.js', './js/ui.js',
  './js/mascot.js', './js/surprise.js', './js/sound.js', './js/speech.js', './js/jokes.js',
  './js/engine/geometry.js', './js/engine/engine.js',
  './js/screens/profiles.js', './js/screens/home.js', './js/screens/pictures.js', './js/screens/play.js',
  './js/screens/celebrate.js', './js/screens/stickerBook.js', './js/screens/breakTime.js', './js/screens/grownups.js',
  './icons/icon.svg', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const urls = new Set(PRECACHE);
    for (const pack of ART_PACKS) {
      const metaUrl = `./art/${pack}/meta.json`;
      urls.add(metaUrl);
      try {
        const res = await fetch(metaUrl, { cache: 'no-cache' });
        if (res.ok) {
          const meta = await res.json();
          for (const p of meta.pictures || []) urls.add(`./art/${pack}/${p.file}`);
        }
      } catch (e) { /* pack missing: skip */ }
    }
    await Promise.allSettled([...urls].map((u) => cache.add(new Request(u, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') (await caches.open(VERSION)).put(req, res.clone());
      return res;
    } catch (e) {
      if (req.mode === 'navigate') { const idx = await caches.match('./index.html'); if (idx) return idx; }
      throw e;
    }
  })());
});
