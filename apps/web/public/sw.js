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

// Avisos en el teléfono. El contenido llega cifrado desde el servidor (src/lib/push).
self.addEventListener('push', (event) => {
  let notice = {};
  try {
    notice = event.data?.json() ?? {};
  } catch {
    // Mejor un aviso genérico: si no se muestra ninguno, el navegador retira el permiso.
  }
  event.waitUntil(
    self.registration.showNotification(notice.title || 'NovaCashtera', {
      body: notice.body || 'Tienes algo pendiente.',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      lang: 'es',
      tag: notice.tag,
      data: { url: notice.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/app', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // Solo se reutiliza una ventana que ya está en esa página: cambiarla podría borrar algo a medio escribir.
      const open = windows.find((client) => client.url === target.href);
      return open ? open.focus() : self.clients.openWindow(target.href);
    }),
  );
});
