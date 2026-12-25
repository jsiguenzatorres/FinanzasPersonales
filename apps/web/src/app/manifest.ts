import type { MetadataRoute } from 'next';

/**
 * Manifiesto de la PWA (se sirve en /manifest.webmanifest).
 * Sin `orientation`: celulares y tablets pueden girar la pantalla libremente.
 * Los íconos viven en public/icons y se generan con `node apps/web/scripts/generate-pwa-icons.mjs`.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/app',
    name: 'NovaCashtera',
    short_name: 'NovaCashtera',
    description: 'Tu dinero en orden, tu progreso en números reales. La cartera inteligente de Nova para tu día a día.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#F7F0E3',
    theme_color: '#BD5A34',
    lang: 'es-SV',
    categories: ['finance', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Atajos al mantener presionado el ícono en Android.
    shortcuts: [
      {
        name: 'Registrar un gasto',
        short_name: 'Gasto',
        url: '/app/gastos/nuevo',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Hablar con MiCartera',
        short_name: 'MiCartera',
        url: '/app/finn',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
      {
        name: 'Mis préstamos',
        short_name: 'Préstamos',
        url: '/app/prestamos',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      },
    ],
  };
}
