'use client';

import { useRouter } from 'next/navigation';
import { Share2 } from 'lucide-react';
import { Button } from '@flowfinance/ui';

/** Abre el menú de compartir del equipo; donde no lo hay, lleva a las demás formas de invitar. */
export function ShareAppButton({ url, message }: { url: string; message: string }) {
  const router = useRouter();

  const share = async () => {
    if (!navigator.share) return router.push('/app/invitar');
    try {
      await navigator.share({ title: 'NovaCashtera', text: message, url });
    } catch (error) {
      // Cerrar el menú sin elegir nada no es una falla.
      if ((error as Error).name !== 'AbortError') router.push('/app/invitar');
    }
  };

  return (
    <Button type="button" variant="outline" size="sm" onClick={share} className="mt-2 rounded-full">
      <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
      Compartir la app
    </Button>
  );
}
