/**
 * Suma a lo que llegó del servidor lo que se agregó desde el formulario, sin repetir: si el formulario se refrescó
 * después de agregarlo, el servidor ya lo trae y no debe verse dos veces. Devuelve la misma lista si no hay nada nuevo.
 */
export function mergeById<T extends { id: string }>(fromServer: T[], added: T[]): T[] {
  const known = new Set(fromServer.map((item) => item.id));
  const extra: T[] = [];
  for (const item of added) {
    if (known.has(item.id)) continue;
    known.add(item.id);
    extra.push(item);
  }
  return extra.length === 0 ? fromServer : [...fromServer, ...extra];
}
