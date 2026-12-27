import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { ContactCreateInput, ContactOption } from '@flowfinance/shared/schemas';
import { resolveCatalogItem } from '@/lib/catalogs/queries';
import { toOption, toRow } from './queries';

type Supabase = SupabaseClient<Database>;

export const CONTACT_COLUMNS =
  'id, kind, entity_type, full_name, alias, relationship_id, email, phone, address, notes, is_favorite, archived_at';
export const CONTACT_SAVE_ERROR = 'No se pudo guardar. Inténtalo de nuevo.';
export const RELATIONSHIP_GONE =
  'El parentesco elegido no existe o está oculto. Elige otro de la lista.';

/** ¿Hay otro contacto activo con ese correo? Evita duplicados que luego confunden al elegir. */
export async function emailTaken(supabase: Supabase, email: string | undefined, exceptId?: string) {
  if (!email) return null;
  const { data } = await supabase
    .from('contacts')
    .select('id, full_name, kind, relationship_id')
    .eq('email', email.toLowerCase())
    .is('archived_at', null)
    .limit(2);
  return (data ?? []).find((c) => c.id !== exceptId) ?? null;
}

export function duplicateMessage(name: string) {
  return `Ya tienes un contacto con ese correo: ${name}.`;
}

type Inserted = { ok: true; contact: ContactOption } | { ok: false; error: string };

/** Valida y guarda un contacto propio. Lo comparten Configuración, el alta rápida y el guardado de un préstamo o deuda. */
export async function insertContact(
  supabase: Supabase,
  userId: string,
  input: ContactCreateInput,
): Promise<Inserted> {
  const relationship = input.relationship_id
    ? await resolveCatalogItem(supabase, 'relationship', input.relationship_id)
    : null;
  if (input.relationship_id && !relationship) return { ok: false, error: RELATIONSHIP_GONE };

  const taken = await emailTaken(supabase, input.email || undefined);
  if (taken) return { ok: false, error: duplicateMessage(taken.full_name) };

  const { data, error } = await supabase
    .from('contacts')
    .insert({
      user_id: userId,
      kind: input.kind,
      entity_type: input.entity_type,
      full_name: input.full_name,
      alias: input.alias ?? null,
      relationship_id: relationship?.id ?? null,
      email: input.email || null,
      phone: input.phone ?? null,
      address: input.address ?? null,
      notes: input.notes ?? null,
      is_favorite: input.is_favorite,
    })
    .select(CONTACT_COLUMNS)
    .single();

  if (error || !data) return { ok: false, error: CONTACT_SAVE_ERROR };
  return { ok: true, contact: toOption(toRow(data, relationship?.label ?? null)) };
}
