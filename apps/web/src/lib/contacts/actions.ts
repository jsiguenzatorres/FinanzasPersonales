'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  contactCreateSchema,
  contactUpdateSchema,
  type ContactCreateInput,
} from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveCatalogItem } from '@/lib/catalogs/queries';
import { toOption, toRow } from './queries';
import { emailDiffers } from './rules';
import type { QuickContactResult } from './quick-types';

/**
 * Configuración → Contactos y alta rápida desde los formularios de préstamos, cartera y deudas.
 * La seguridad la da RLS (`contacts_owner`); además se filtra por usuario por prudencia. Un contacto no se borra:
 * se archiva y deja de ofrecerse, pero lo ya registrado lo conserva (los textos del préstamo no dependen de él).
 *
 * El correo de un préstamo es la llave del portal del deudor, así que cambiar el correo de un contacto NO toca los
 * préstamos que ya existen: se avisa y el usuario decide (`syncContactEmailAction`).
 */
const LIST = '/app/configuracion/contactos';
const GENERIC = 'No se pudo guardar. Inténtalo de nuevo.';
const NOT_FOUND = 'No se encontró el contacto.';
const RELATIONSHIP_GONE = 'El parentesco elegido no existe o está oculto. Elige otro de la lista.';

const COLUMNS =
  'id, kind, entity_type, full_name, alias, relationship_id, email, phone, address, notes, is_favorite, archived_at';

async function currentUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return { supabase, user };
}

type Supabase = Awaited<ReturnType<typeof currentUser>>['supabase'];

function refresh(contactId?: string) {
  for (const path of [LIST, '/app/prestamos/nuevo', '/app/mi-cartera/nuevo', '/app/deudas/nueva']) {
    revalidatePath(path);
  }
  if (contactId) revalidatePath(`${LIST}/${contactId}`);
}

function done(path: string, message: string): never {
  redirect(`${path}?message=${encodeURIComponent(message)}`);
}

function fail(path: string, error: string): never {
  redirect(`${path}?error=${encodeURIComponent(error)}`);
}

function text(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function contactInput(formData: FormData) {
  return {
    kind: formData.get('kind'),
    entity_type: formData.get('entity_type'),
    full_name: String(formData.get('full_name') ?? ''),
    alias: text(formData, 'alias'),
    relationship_id: text(formData, 'relationship_id'),
    email: text(formData, 'email'),
    phone: text(formData, 'phone'),
    address: text(formData, 'address'),
    notes: text(formData, 'notes'),
    is_favorite: formData.get('is_favorite') === 'on',
  };
}

/** ¿Hay otro contacto activo con ese correo? Evita duplicados que luego confunden al elegir. */
async function emailTaken(supabase: Supabase, email: string | undefined, exceptId?: string) {
  if (!email) return null;
  const { data } = await supabase
    .from('contacts')
    .select('id, full_name')
    .eq('email', email.toLowerCase())
    .is('archived_at', null)
    .limit(2);
  return (data ?? []).find((c) => c.id !== exceptId) ?? null;
}

function duplicateMessage(name: string) {
  return `Ya tienes un contacto con ese correo: ${name}.`;
}

type Inserted = { ok: true; contact: ReturnType<typeof toOption> } | { ok: false; error: string };

/** Valida y guarda un contacto propio. Lo comparten el alta de Configuración (que redirige) y el alta rápida. */
async function insertContact(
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
    .select(COLUMNS)
    .single();

  if (error || !data) return { ok: false, error: GENERIC };
  return { ok: true, contact: toOption(toRow(data, relationship?.label ?? null)) };
}

/** Alta rápida desde un formulario: no redirige, devuelve el contacto para que quede elegido. */
export async function createContactQuickAction(input: unknown): Promise<QuickContactResult> {
  const parsed = contactCreateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' };
  }
  const { supabase, user } = await currentUser();
  const saved = await insertContact(supabase, user.id, parsed.data);
  if (!saved.ok) return saved;
  refresh();
  return saved;
}

/** Alta desde Configuración → Contactos. */
export async function createContactAction(formData: FormData) {
  const parsed = contactCreateSchema.safeParse(contactInput(formData));
  if (!parsed.success) fail(LIST, parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  const { supabase, user } = await currentUser();
  const saved = await insertContact(supabase, user.id, parsed.data);
  if (!saved.ok) fail(LIST, saved.error);

  refresh();
  done(LIST, `Se agregó a ${saved.contact.name}.`);
}

export async function updateContactAction(formData: FormData) {
  const id = text(formData, 'id');
  const page = id ? `${LIST}/${id}` : LIST;
  const parsed = contactUpdateSchema.safeParse({ id, ...contactInput(formData) });
  if (!parsed.success) fail(page, parsed.error.issues[0]?.message ?? 'Datos inválidos.');
  const input = parsed.data;

  const { supabase } = await currentUser();
  const { data: current } = await supabase
    .from('contacts')
    .select('relationship_id, email')
    .eq('id', input.id)
    .maybeSingle();
  if (!current) fail(LIST, NOT_FOUND);

  // Se acepta el parentesco que el contacto ya tenía aunque se haya ocultado después.
  const relationship = input.relationship_id
    ? await resolveCatalogItem(
        supabase,
        'relationship',
        input.relationship_id,
        current.relationship_id,
      )
    : null;
  if (input.relationship_id && !relationship) fail(page, RELATIONSHIP_GONE);

  const taken = await emailTaken(supabase, input.email || undefined, input.id);
  if (taken) fail(page, duplicateMessage(taken.full_name));

  const newEmail = input.email || null;
  const { error } = await supabase
    .from('contacts')
    .update({
      kind: input.kind,
      entity_type: input.entity_type,
      full_name: input.full_name,
      alias: input.alias ?? null,
      relationship_id: relationship?.id ?? null,
      email: newEmail,
      phone: input.phone ?? null,
      address: input.address ?? null,
      notes: input.notes ?? null,
      is_favorite: input.is_favorite,
    })
    .eq('id', input.id);
  if (error) fail(page, GENERIC);

  refresh(input.id);

  // Un correo distinto no se copia solo a los préstamos que ya existen (es la llave del portal del deudor).
  let message = 'Se guardó el contacto.';
  if (emailDiffers(newEmail, current.email)) {
    const [{ data: loans }, { data: portfolio }] = await Promise.all([
      supabase.from('family_loans').select('person_email').eq('contact_id', input.id),
      supabase.from('loan_portfolio').select('borrower_email').eq('contact_id', input.id),
    ]);
    const stale =
      (loans ?? []).filter((l) => emailDiffers(newEmail, l.person_email)).length +
      (portfolio ?? []).filter((l) => emailDiffers(newEmail, l.borrower_email)).length;
    if (stale > 0) {
      message += ` ${stale} préstamo${stale === 1 ? ' sigue' : 's siguen'} con el correo anterior: revísalo abajo antes de actualizarlo.`;
    }
  }
  done(page, message);
}

/**
 * Copia el correo del contacto a los préstamos que tiene vinculados. Pide confirmar porque ese correo es la llave
 * con la que el deudor entra a su portal: con otro correo, el anterior deja de ver el préstamo.
 */
export async function syncContactEmailAction(formData: FormData) {
  const id = text(formData, 'id');
  if (!id) fail(LIST, NOT_FOUND);
  const page = `${LIST}/${id}`;
  if (formData.get('confirm') !== 'on') {
    fail(page, 'Marca la casilla para confirmar que quieres cambiar el correo de esos préstamos.');
  }

  const { supabase } = await currentUser();
  const { data: contact } = await supabase
    .from('contacts')
    .select('email')
    .eq('id', id)
    .maybeSingle();
  if (!contact) fail(LIST, NOT_FOUND);
  if (!contact.email) fail(page, 'El contacto no tiene correo para copiar.');

  const [loans, portfolio] = await Promise.all([
    supabase.from('family_loans').update({ person_email: contact.email }).eq('contact_id', id),
    supabase.from('loan_portfolio').update({ borrower_email: contact.email }).eq('contact_id', id),
  ]);
  if (loans.error || portfolio.error) fail(page, GENERIC);

  for (const path of ['/app/prestamos', '/app/mi-cartera']) revalidatePath(path);
  refresh(id);
  done(page, 'Se actualizó el correo de los préstamos vinculados.');
}

/** La lista de contactos con lo que se estaba buscando (`q`) y, si hay, un aviso o un error. */
function listUrl(formData: FormData, params: { message?: string; error?: string } = {}): string {
  const query = new URLSearchParams();
  const q = text(formData, 'q');
  if (q) query.set('q', q);
  if (params.message) query.set('message', params.message);
  if (params.error) query.set('error', params.error);
  const qs = query.toString();
  return qs ? `${LIST}?${qs}` : LIST;
}

export async function setContactFavoriteAction(formData: FormData) {
  const id = text(formData, 'id');
  if (!id) fail(LIST, NOT_FOUND);
  const { supabase } = await currentUser();
  const { error } = await supabase
    .from('contacts')
    .update({ is_favorite: formData.get('favorite') === 'true' })
    .eq('id', id);
  if (error) redirect(listUrl(formData, { error: GENERIC }));
  refresh(id);
  redirect(listUrl(formData));
}

export async function setContactArchivedAction(formData: FormData) {
  const id = text(formData, 'id');
  if (!id) fail(LIST, NOT_FOUND);
  const archive = formData.get('archived') === 'true';
  const { supabase } = await currentUser();
  const { error } = await supabase
    .from('contacts')
    .update({ archived_at: archive ? new Date().toISOString() : null })
    .eq('id', id);
  if (error) redirect(listUrl(formData, { error: GENERIC }));
  refresh(id);
  redirect(
    listUrl(formData, {
      message: archive ? 'Se ocultó el contacto.' : 'Se volvió a mostrar el contacto.',
    }),
  );
}

/** «Crear contactos desde mis préstamos y deudas»: sin duplicar por correo o nombre, y los vincula. */
export async function createContactsFromExistingAction() {
  const { supabase } = await currentUser();
  const { data, error } = await supabase.rpc('create_contacts_from_existing');
  if (error) fail(LIST, GENERIC);
  for (const path of ['/app/prestamos', '/app/mi-cartera', '/app/deudas']) revalidatePath(path);
  refresh();
  const created = typeof data === 'number' ? data : 0;
  done(
    LIST,
    created > 0
      ? `Se crearon ${created} contacto${created === 1 ? '' : 's'} a partir de tus préstamos y deudas.`
      : 'No había nada nuevo: tus préstamos y deudas ya tienen su contacto.',
  );
}
