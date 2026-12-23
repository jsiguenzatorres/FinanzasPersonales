/** Pequeñas ayudas para leer el contacto elegido en un formulario (sin 'use server': las usan varias acciones). */

/** Un campo de texto del formulario, o null si no llegó o está vacío. */
export function formText(value: FormDataEntryValue | null): string | null {
  return typeof value === 'string' && value ? value : null;
}

/** Aviso cuando el contacto elegido ya no sirve (archivado, ajeno o de otro rol). */
export function contactErrorMessage(role: 'debtor' | 'creditor'): string {
  return role === 'debtor'
    ? 'El contacto elegido no existe, está oculto o no es un deudor. Elige otro o escribe los datos a mano.'
    : 'El contacto elegido no existe, está oculto o no es un acreedor. Elige otro o escribe el acreedor a mano.';
}
