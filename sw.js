/**
 * Bộ đệm nền PWA cho Vật Lý Trị Liệu 3D (vatlitrilieu.pages.dev)
 * Tối ưu cho mạng yếu & truy cập ngoại tuyến:
 * - Ưu tiên bộ đệm (Cache-First) cho toàn bộ mô hình 3D (.glb), bộ giải nén Draco,
 *   thư viện đồ hoạ 3D cục bộ, biểu tượng và dữ liệu JSON.
 * - Trả nhanh bản đệm & tự cập nhật ngầm (Stale-While-Revalidate) cho HTML/CSS/JS.
 */
const TEN_BO_DEM = 'vatlitrilieu-pwa-v2';
const TEP_CO_BAN = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './assets/vendor/three/three.module.js',
  './assets/vendor/three/addons/controls/OrbitControls.js',
  './assets/vendor/three/addons/loaders/GLTFLoader.js',
  './assets/vendor/three/addons/loaders/DRACOLoader.js',
  './assets/vendor/three/addons/utils/BufferGeometryUtils.js',
  './assets/draco/draco_wasm_wrapper.js',
  './assets/draco/draco_decoder.wasm',
  './data/muscular-system.json',
  './data/skeletal-system.json',
  './data/catalog.json',
  './data/quiz.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(TEN_BO_DEM)
      .then((cache) => cache.addAll(TEP_CO_BAN))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== TEN_BO_DEM).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  const laTaiNguyenTinh =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/data/');

  // 1. Tài nguyên nặng (mô hình 3D .glb, Draco, thư viện 3D, dữ liệu JSON): Cache-First
  if (laTaiNguyenTinh) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(TEN_BO_DEM).then((cache) => cache.put(event.request, clone));
          }
          return res;
        });
      })
    );
    return;
  }

  // 2. HTML / CSS / JS: Stale-While-Revalidate (mở tức thì khi mạng yếu, tự làm mới ngầm)
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const capNhatMang = fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(TEN_BO_DEM).then((cache) => cache.put(event.request, clone));
          }
          return res;
        })
        .catch(() => cached);

      return cached || capNhatMang;
    })
  );
});
