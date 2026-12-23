import type { DebtOption } from '@flowfinance/shared/schemas';

/** Resultado del alta rápida de un crédito desde un formulario (no redirige: el formulario sigue donde estaba). */
export type QuickDebtResult = { ok: true; debt: DebtOption } | { ok: false; error: string };
