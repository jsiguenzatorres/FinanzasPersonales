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

/**
 * Aviso al editar un préstamo vinculado a un contacto: el correo del préstamo es la llave del portal del deudor y a
 * donde llegan los recordatorios, así que si el del contacto es otro, al guardar cambia quién lo ve. Null si el
 * correo no cambia.
 */
export function emailChangeNotice(stored: string | null, next: string | null): string | null {
  if (!emailDiffers(next, stored)) return null;
  const was = (stored ?? '').trim();
  const now = (next ?? '').trim();
  if (!was) return `Este préstamo no tenía correo; al guardar se usará el del contacto (${now}).`;
  if (!now) {
    return `El contacto no tiene correo: al guardar, el préstamo quedará sin correo (antes ${was}) y esa persona dejará de recibir recordatorios y de ver su préstamo en el portal.`;
  }
  return `Este préstamo tiene guardado otro correo (${was}). Al guardar se usará el del contacto (${now}) y el anterior dejará de ver el préstamo en su portal.`;
}

const words = (text: string) => normalizeLabel(text).split(' ').filter(Boolean);

/**
 * Contactos que podrían ser la persona que se está escribiendo a mano, para ofrecerlos antes de repetirla: el del mismo
 * correo o, si no, los que comparten el nombre completo o parte de él («María» y «María López»), por palabras enteras.
 */
export function similarContacts<T extends Pick<ContactOption, 'name' | 'alias' | 'email'>>(
  contacts: T[],
  name: string,
  email = '',
): T[] {
  const mail = email.trim().toLowerCase();
  const sameEmail = mail ? contacts.filter((c) => c.email?.toLowerCase() === mail) : [];
  if (sameEmail.length > 0) return sameEmail;

  const typed = words(name);
  if (typed.join(' ').length < 3) return [];
  return contacts
    .filter((c) => {
      if (c.alias && normalizeLabel(c.alias) === typed.join(' ')) return true;
      const own = words(c.name);
      return typed.every((w) => own.includes(w)) || own.every((w) => typed.includes(w));
    })
    .slice(0, 3);
}
