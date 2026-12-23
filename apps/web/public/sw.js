// NovaCashtera — service worker mínimo. Habilita la instalación como app (PWA) en
// Android, iPhone/iPad y escritorio. NO cachea datos financieros ni respuestas de
// API (son personales y cambian según quién inició sesión): solo guarda una
// pantalla de "sin conexión" autocontenida para cuando falla la navegación sin red.
//
// Si cambias /offline.html, sube la versión de CACHE_NAME para que los
// dispositivos descarguen la nueva (el evento `activate` borra las anteriores).
const CACHE_NAME = 'novacashtera-shell-v3';
const OFFLINE_URL = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      // `cache: 'reload'` evita que el caché HTTP del navegador entregue una copia vieja.
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: 'reload' })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  // Solo navegaciones (abrir una página). Todo lo demás —API, datos, imágenes— va siempre a la red.
  if (event.request.mode !== 'navigate') return;

  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_URL)));
});
