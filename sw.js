const CACHE = "mtc-pwa-v4";
const ASSETS = [
  "./",
  "./index.html",
  "./css/app.css",
  "./js/app.js",
  "./js/util.js",
  "./js/catalog.js",
  "./js/voice.js",
  "./js/gps.js",
  "./js/invoice.js",
  "./js/payments.js",
  "./js/settings.js",
  "./js/seed.js",
  "./js/db.js",
  "./js/backup.js",
  "./js/scan.js",
  "./js/geo.js",
  "./js/merge-catalog.js",
  "./js/config.js",
  "./js/backend.js",
  "./js/order-site.js",
  "./js/zones.js",
  "./js/orders-ui.js",
  "./vendor/html5-qrcode.min.js",
  "./vendor/leaflet/leaflet.js",
  "./vendor/leaflet/leaflet.css",
  "./vendor/geoman/leaflet-geoman.min.js",
  "./vendor/geoman/leaflet-geoman.css",
  "./vendor/xlsx.full.min.js",
  "./cornwell-catalog.csv",
  "./cornwell-catalog.xlsx",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./test-barcodes.html",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  event.respondWith(
    caches.match(req).then((hit) => {
      const fetched = fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => hit);
      return hit || fetched;
    })
  );
});
