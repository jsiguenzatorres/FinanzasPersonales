import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import { CONTACT_NAME_MAX_LENGTH, contactCreateSchema } from '@flowfinance/shared/schemas';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { normalizeLabel } from '@/lib/catalogs/rules';
import { emailTaken, insertContact } from './insert';
import { contactServes, type ContactRole } from './rules';
import type { ContactKind } from '@flowfinance/shared/schemas';

type Supabase = SupabaseClient<Database>;

interface NewPerson {
  role: ContactRole;
  name: string;
  email?: string | null;
  phone?: string | null;
  /** Nombre del parentesco elegido; el formulario también puede mandar su id en `contact_relationship_id`. */
  relationship?: string | null;
}

/** El parentesco es obligatorio en una persona que me debe: el elegido o, si no eligió, «Otro». */
async function relationshipId(supabase: Supabase, formData: FormData, label?: string | null) {
  const active = (await listCatalogRows(supabase, 'relationship')).filter((r) => !r.archived_at);
  const chosen = formData.get('contact_relationship_id');
  return (
    active.find((r) => r.id === chosen) ??
    active.find((r) => !!label && normalizeLabel(r.label) === normalizeLabel(label)) ??
    active.find((r) => r.code === 'other') ??
    active.find((r) => normalizeLabel(r.label) === 'otro')
  )?.id;
}

/**
 * Casilla «Guardar en mis contactos» de un préstamo o una deuda escritos a mano: guarda a la persona y devuelve su id
 * para vincularla. Si ya hay un contacto con ese correo usa ese en vez de repetirlo.
 *
 * Nunca impide el registro: sin la casilla, o si algo falla, devuelve null y el préstamo se guarda sin contacto.
 */
export async function saveNewContact(
  supabase: Supabase,
  userId: string,
  formData: FormData,
  person: NewPerson,
): Promise<string | null> {
  if (formData.get('save_contact') !== 'on') return null;
  try {
    const debtor = person.role === 'debtor';
    const relationship = debtor
      ? await relationshipId(supabase, formData, person.relationship)
      : undefined;

    const known = await emailTaken(supabase, person.email || undefined);
    if (known) {
      if (contactServes(known.kind as ContactKind, person.role)) return known.id;
      // Estaba solo como acreedor (o solo como deudor): desde ahora sirve para los dos.
      const { error } = await supabase
        .from('contacts')
        .update({ kind: 'both', relationship_id: known.relationship_id ?? relationship ?? null })
        .eq('id', known.id)
        .eq('user_id', userId);
      if (error) throw new Error(error.message);
      return known.id;
    }

    const parsed = contactCreateSchema.safeParse({
      kind: person.role,
      entity_type:
        !debtor && formData.get('contact_entity_type') !== 'person' ? 'institution' : 'person',
      full_name: person.name.slice(0, CONTACT_NAME_MAX_LENGTH),
      relationship_id: relationship,
      email: person.email || undefined,
      phone: person.phone || undefined,
    });
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message);
    const saved = await insertContact(supabase, userId, parsed.data);
    if (!saved.ok) throw new Error(saved.error);
    return saved.contact.id;
  } catch (err) {
    console.error('[contactos] no se guardó la persona del registro:', err);
    return null;
  }
}
