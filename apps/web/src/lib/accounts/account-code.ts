const VISIBLES = 4;

/**
 * Cómo se muestra el código de la cuenta en las listas: solo los últimos 4 caracteres, el resto oculto
 * (`•••• 0000`), para distinguir cuentas del mismo banco sin dejar el número completo a la vista de quien
 * mire la pantalla. El código completo solo aparece al editar la cuenta.
 * Devuelve `null` si no hay código. Los separadores (guiones, espacios, puntos) no cuentan.
 */
export function maskAccountCode(code: string | null | undefined): string | null {
  const limpio = (code ?? '').replace(/[^A-Za-z0-9]/g, '');
  if (!limpio) return null;
  // Un código que ya es corto (por ejemplo los 4 dígitos guardados antes) se muestra tal cual.
  if (limpio.length <= VISIBLES) return limpio;
  return `•••• ${limpio.slice(-VISIBLES)}`;
}
