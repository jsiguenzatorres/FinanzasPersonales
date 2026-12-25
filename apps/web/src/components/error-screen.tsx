'use client';

import { useEffect } from 'react';
import { Button } from '@flowfinance/ui';

/** Lo que ve la persona cuando una pantalla falla. El detalle técnico va al registro, no aquí. */
export function ErrorScreen({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => console.error(error), [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-16 text-center">
      <h1 className="font-display text-2xl">Algo salió mal</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        No pudimos mostrar esta pantalla. Lo que ya habías guardado sigue ahí.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button type="button" onClick={retry}>
          Intentar otra vez
        </Button>
        <Button asChild variant="outline">
          <a href="/app">Ir al inicio</a>
        </Button>
      </div>
      {error.digest && (
        <p className="mt-6 text-xs text-muted-foreground">Código para soporte: {error.digest}</p>
      )}
    </div>
  );
}
