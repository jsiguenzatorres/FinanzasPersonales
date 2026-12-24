'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Settings2 } from 'lucide-react';

/**
 * «Administrar …» dentro de un formulario: abre la pantalla de Configuración en OTRA pestaña, para que el usuario no
 * pierda lo que llevaba escrito. Al volver a la pestaña del formulario se vuelven a pedir los datos al servidor
 * (`router.refresh()` conserva lo escrito), así que lo que agregó, renombró u ocultó ya aparece en las listas.
 *
 * Solo refresca si el enlace se usó (y una sola vez por visita): sin eso, cada cambio de pestaña recargaría la pantalla.
 */
export function ManageLink({ href, label }: { href: string; label: string }) {
  const router = useRouter();
  const opened = useRef(false);

  useEffect(() => {
    function onReturn() {
      if (!opened.current || document.visibilityState !== 'visible') return;
      opened.current = false; // «focus» y «visibilitychange» llegan juntos: refrescar una sola vez
      router.refresh();
    }
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [router]);

  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener"
      onClick={() => {
        opened.current = true;
      }}
      className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Settings2 className="h-4 w-4" aria-hidden="true" />
      {label}
      <span className="sr-only"> (se abre en otra pestaña)</span>
    </Link>
  );
}
