'use client';

import Script from 'next/script';
import { useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

/** La casilla de Cloudflare Turnstile. Debe ir DENTRO del <form>: añade ahí su respuesta como campo oculto. */
export function TurnstileWidget({ siteKey }: { siteKey: string }) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const { pending } = useFormStatus();
  const sent = useRef(false);

  useEffect(() => {
    if (!ready || !container.current || !window.turnstile) return;
    // La casilla ancha necesita 300 px; en las pantallas donde no caben se usa la compacta.
    const size = container.current.clientWidth < 300 ? 'compact' : 'flexible';
    const id = window.turnstile.render(container.current, { sitekey: siteKey, language: 'es', size });
    widget.current = id;
    return () => {
      widget.current = null;
      window.turnstile?.remove(id);
    };
  }, [ready, siteKey]);

  // Cada respuesta sirve una sola vez: si el formulario vuelve con un error, se pide otra.
  useEffect(() => {
    if (pending) {
      sent.current = true;
    } else if (sent.current) {
      sent.current = false;
      if (widget.current) window.turnstile?.reset(widget.current);
    }
  }, [pending]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setReady(true)}
      />
      <div ref={container} className="-mx-3 flex min-h-[65px] justify-center sm:mx-0" />
    </>
  );
}
