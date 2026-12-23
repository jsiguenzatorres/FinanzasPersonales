import type { ContactKind, ContactOption } from '@flowfinance/shared/schemas';
import { normalizeLabel } from '@/lib/catalogs/rules';

/**
 * Reglas puras del directorio de contactos (sin base de datos, para poder probarlas).
 */

/** Para qué formulario se ofrece un contacto: quien me debe (préstamos, cartera) o a quien le debo (deudas). */
export type ContactRole = 'debtor' | 'creditor';

/** ¿Este contacto sirve para el rol pedido? Los de «ambos» sirven para los dos. */
export function contactServes(kind: ContactKind, role: ContactRole): boolean {
  return kind === 'both' || kind === role;
}

interface Searchable {
  full_name: string;
  alias?: string | null;
  email?: string | null;
  phone?: string | null;
}

/** ¿El contacto coincide con lo que se escribió en el buscador? Sin mayúsculas ni acentos, en nombre, alias, correo o celular. */
export function matchesQuery(contact: Searchable, query: string): boolean {
  const wanted = normalizeLabel(query);
  if (!wanted) return true;
  return [contact.full_name, contact.alias, contact.email, contact.phone].some(
    (text) => !!text && normalizeLabel(text).includes(wanted),
  );
}

interface Sortable {
  full_name: string;
  is_favorite: boolean;
}

/** Los favoritos primero y luego por nombre, sin distinguir mayúsculas ni acentos. No modifica la lista recibida. */
export function sortContacts<T extends Sortable>(contacts: T[]): T[] {
  return [...contacts].sort((a, b) => {
    if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
    return normalizeLabel(a.full_name).localeCompare(normalizeLabel(b.full_name));
  });
}

/** Cómo se ve un contacto en un selector: «Nombre (alias)». */
export function contactLabel(contact: Pick<ContactOption, 'name' | 'alias'>): string {
  return contact.alias ? `${contact.name} (${contact.alias})` : contact.name;
}

/**
 * Los contactos que se ofrecen en un formulario: activos y que sirven para el rol. Si el registro que se edita ya
 * tenía uno, se incluye aunque se haya archivado después, para no perderlo de vista.
 */
export function selectableContacts<
  T extends Sortable & { id: string; kind: ContactKind; archived_at: string | null },
>(contacts: T[], role: ContactRole, currentId?: string | null): T[] {
  return sortContacts(
    contacts.filter((c) => c.id === currentId || (!c.archived_at && contactServes(c.kind, role))),
  );
}

/** Cambiar el correo de un contacto no toca los préstamos que ya existen: solo avisa de cuántos quedan con el anterior. */
export function emailDiffers(contactEmail: string | null, recordEmail: string | null): boolean {
  return (contactEmail ?? '').trim().toLowerCase() !== (recordEmail ?? '').trim().toLowerCase();
}
