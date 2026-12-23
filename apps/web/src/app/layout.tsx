import '@flowfinance/ui/styles';
import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { PwaRegister } from '@/components/pwa-register';
import { InstallProvider } from '@/components/pwa/install-provider';
import { ThemeProvider } from '@/components/theme-provider';
import { ToastProvider } from '@/components/toast-provider';
import { ToastFromParams } from '@/components/toast-from-params';

export const metadata: Metadata = {
  title: {
    default: 'FlowFinance',
    template: '%s · FlowFinance',
  },
  description: 'Finanzas personales con IA — diseñado para LATAM.',
  applicationName: 'FlowFinance',
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'),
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
    title: 'FlowFinance',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#BD5A34',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-SV" suppressHydrationWarning>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Sans:wght@300;400;500&family=DM+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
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
