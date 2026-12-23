import type { ContactOption } from '@flowfinance/shared/schemas';

/** Resultado del alta rápida de un contacto desde un formulario (no redirige: el formulario sigue donde estaba). */
export type QuickContactResult =
  { ok: true; contact: ContactOption } | { ok: false; error: string };
