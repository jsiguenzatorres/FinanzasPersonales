'use client';

import '@flowfinance/ui/styles';
import { ErrorScreen } from '@/components/error-screen';

/** Solo se usa si falla la plantilla general: por eso trae su propio <html>. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="es-SV">
      <body>
        <ErrorScreen error={error} retry={reset} />
      </body>
    </html>
  );
}
