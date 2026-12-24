/**
 * Bộ đệm nền PWA cho Vật Lý Trị Liệu 3D (vatlitrilieu.pages.dev)
 * Ưu tiên tải mạng cho giao diện để luôn cập nhật bản mới nhất, dự phòng bộ đệm khi ngoại tuyến.
 */
const TEN_BO_DEM = 'vatlitrilieu-pwa-v1';
const TEP_CO_BAN = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(TEN_BO_DEM).then((cache) => cache.addAll(TEP_CO_BAN)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== TEN_BO_DEM).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Ưu tiên mạng, lỗi mạng mới dùng bản đệm
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(TEN_BO_DEM).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
