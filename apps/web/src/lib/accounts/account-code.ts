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

/**
 * Cómo se ve una cuenta en un selector: «Nómina · •••• 0000». Sin código, solo el nombre. Distingue cuentas del
 * mismo banco igual que la lista de cuentas, sin mostrar el código completo.
 */
export function accountSelectLabel(account: {
  name: string;
  account_number_mask?: string | null;
}): string {
  const masked = maskAccountCode(account.account_number_mask);
  return masked ? `${account.name} · ${masked}` : account.name;
}

/**
 * Las cuentas que lee una pantalla del servidor, listas para un selector del cliente: el nombre ya lleva los últimos
 * 4 del código y el código completo NO se pasa al navegador. Acepta lo que devuelve la consulta (puede ser null).
 */
export function withAccountLabels<T extends { name: string; account_number_mask: string | null }>(
  rows: readonly T[] | null | undefined,
): Array<Omit<T, 'account_number_mask'>> {
  return (rows ?? []).map(({ account_number_mask, ...rest }) => ({
    ...rest,
    name: accountSelectLabel({ name: rest.name, account_number_mask }),
  }));
}
