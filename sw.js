const CACHE_NAME = 'darkavatar-v29';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './config/avatar-config.json',
  './js/main.js',
  './js/scene/StageManager.js',
  './js/scene/BedroomScene.js',
  './js/scene/AcervoScene.js',
  './js/scene/OfficeScene.js',
  './js/scene/CameraController.js',
  './js/scene/PBRMaterialLibrary.js',
  './js/scene/PostProcessPipeline.js',
  './js/avatar/AvatarManager.js',
  './js/avatar/AnimationManager.js',
  './js/life/AvatarLifeManager.js',
  './js/env/WeatherSyncManager.js',
  './js/closet/ThumbnailRenderer.js',
  './js/ui/UIController.js',
  './assets/textures/avatar_skin_thickness.webp',
  './assets/textures/hair_flow_map.webp',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        APP_SHELL.map((url) =>
          fetch(new Request(url, { cache: 'no-cache' }))
            .then((res) => (res && res.ok ? cache.put(url, res) : null))
            .catch((err) => {
              console.warn('[DarkAvatar SW] Precache skipped:', url, err);
            })
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
          for (const client of clients) {
            client.postMessage({ type: 'SW_UPDATED', cache: CACHE_NAME });
          }
        })
      )
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'FORCE_CLEAR_CACHE') {
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .then(() => {
          if (event.source && event.source.postMessage) {
            event.source.postMessage({ type: 'CACHE_CLEARED', cache: CACHE_NAME });
          }
        })
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const p = url.pathname.toLowerCase();
  const isHeavyAsset = p.endsWith('.glb') || p.endsWith('.wasm') || p.endsWith('.png') || p.endsWith('.webp');

  if (isHeavyAsset) {
    // Cache-first for heavy assets; ?v=<version> busts automatically on new releases
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req, { cache: 'no-cache' }).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // Network-first bypassing HTTP cache (avoids GitHub Pages 10-min stale cache!)
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
