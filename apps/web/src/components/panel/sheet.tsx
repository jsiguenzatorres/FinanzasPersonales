'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Hoja que sube desde abajo en el celular y ventana centrada en pantallas grandes. Usa `<dialog>` del navegador: el
 * foco, la tecla Escape y el fondo inactivo ya vienen resueltos.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="!m-0 !mt-auto max-h-[85dvh] w-full max-w-none rounded-t-2xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/40 sm:!m-auto sm:max-w-lg sm:rounded-2xl"
    >
      {open && (
        <div className="animate-fade-in-up flex max-h-[85dvh] flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
            <h2 className="font-display text-lg">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            {children}
          </div>
          {footer && (
            <div className="flex gap-3 border-t border-border px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
