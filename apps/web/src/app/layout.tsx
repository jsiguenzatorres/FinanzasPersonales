import '@flowfinance/ui/styles';
import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { DM_Mono, DM_Sans, Syne } from 'next/font/google';
import { PwaRegister } from '@/components/pwa-register';
import { InstallProvider } from '@/components/pwa/install-provider';
import { ThemeProvider } from '@/components/theme-provider';
import { ToastProvider } from '@/components/toast-provider';
import { ToastFromParams } from '@/components/toast-from-params';
import { HIDE_AMOUNTS_SCRIPT } from '@/lib/privacy/amounts';

const DESCRIPCION = 'Tu dinero en orden, tu progreso en números reales. La cartera inteligente de Nova para tu día a día.';

export const metadata: Metadata = {
  title: {
    default: 'NovaCashtera',
    template: '%s · NovaCashtera',
  },
  description: DESCRIPCION,
  applicationName: 'NovaCashtera',
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'),
  // Imagen al compartir el enlace (WhatsApp, redes). Se genera con scripts/generate-brand-assets.mjs.
  openGraph: {
    type: 'website',
    siteName: 'NovaCashtera',
    locale: 'es_SV',
    title: 'NovaCashtera · Tu dinero en orden',
    description: DESCRIPCION,
    images: [{ url: '/brand/og-novacashtera.png', width: 1200, height: 630, alt: 'NovaCashtera — Tu Dinero en Orden' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'NovaCashtera · Tu dinero en orden',
    description: DESCRIPCION,
    images: ['/brand/og-novacashtera.png'],
  },
  // Íconos de marca generados por scripts/generate-pwa-icons.mjs (public/icons).
  icons: {
    icon: [
      { url: '/icons/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'NovaCashtera',
  },
};

// Se descargan al compilar y las sirve la propia app: la visita no le avisa nada a Google.
const syne = Syne({ subsets: ['latin'], variable: '--font-syne' });
const dmSans = DM_Sans({ subsets: ['latin'], variable: '--font-dm-sans' });
const dmMono = DM_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-dm-mono' });

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#BD5A34',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es-SV"
      className={`${syne.variable} ${dmSans.variable} ${dmMono.variable}`}
      suppressHydrationWarning
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: HIDE_AMOUNTS_SCRIPT }} />
        <ThemeProvider>
          <InstallProvider>
            {children}
            <PwaRegister />
            <ToastProvider />
            <Suspense fallback={null}>
              <ToastFromParams />
            </Suspense>
          </InstallProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
