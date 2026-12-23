import type { CatalogOption } from '@flowfinance/shared/schemas';

/** Resultado del alta rápida de un elemento de catálogo desde un formulario (no redirige: el formulario sigue donde estaba). */
export type QuickCatalogResult = { ok: true; item: CatalogOption } | { ok: false; error: string };
