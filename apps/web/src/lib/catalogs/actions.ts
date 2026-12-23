'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  catalogItemCreateSchema,
  catalogItemRenameSchema,
  catalogKindSchema,
  type CatalogItemCreateInput,
} from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CATALOG_UI, isManagedKind, type ManagedKind } from './config';
import { listCatalogRows } from './queries';
import { hasDuplicateLabel } from './rules';
import type { QuickCatalogResult } from './quick-types';

/**
 * Configuración → catálogos (bancos, tipos de ingreso) y alta rápida desde los formularios.
 * La seguridad la da RLS (`catalog_items_owner`); además se filtra por usuario por prudencia. Renombrar un
 * elemento que ya está en uso es válido: los datos lo referencian por id (el texto del banco lo actualiza la base).
 * Lo que está en uso no se borra: se archiva y deja de ofrecerse, pero lo ya registrado lo conserva.
 */
const DUPLICATE = 'Ya tienes un elemento con ese nombre.';
const GENERIC = 'No se pudo guardar. Inténtalo de nuevo.';

async function currentUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return { supabase, user };
}

type Supabase = Awaited<ReturnType<typeof currentUser>>['supabase'];

function refresh(kind: ManagedKind) {
  const ui = CATALOG_UI[kind];
  for (const path of [ui.path, ...ui.revalidate]) revalidatePath(path);
}

function pageFor(kind: unknown): { kind: ManagedKind; path: string } {
  const parsed = catalogKindSchema.safeParse(kind);
  if (!parsed.success || !isManagedKind(parsed.data)) {
    redirect(
      '/app/configuracion?error=' + encodeURIComponent('Ese catálogo no se puede editar todavía.'),
    );
  }
  return { kind: parsed.data, path: CATALOG_UI[parsed.data].path };
}

function done(path: string, message: string): never {
  redirect(`${path}?message=${encodeURIComponent(message)}`);
}

function fail(path: string, error: string): never {
  redirect(`${path}?error=${encodeURIComponent(error)}`);
}

type Inserted =
  | { ok: true; item: { id: string; label: string; behavior: string | null } }
  | { ok: false; error: string };

/** Valida y guarda un elemento propio. Lo comparten el alta de Configuración (que redirige) y el alta rápida. */
async function insertItem(
  supabase: Supabase,
  userId: string,
  input: CatalogItemCreateInput,
): Promise<Inserted> {
  const rows = await listCatalogRows(supabase, input.kind);
  if (hasDuplicateLabel(rows, input.label)) return { ok: false, error: DUPLICATE };

  const { data, error } = await supabase
    .from('catalog_items')
    .insert({
      user_id: userId,
      kind: input.kind,
      label: input.label,
      behavior: input.kind === 'income_type' ? input.behavior : null,
    })
    .select('id, label, behavior')
    .single();

  if (error || !data) return { ok: false, error: error?.code === '23505' ? DUPLICATE : GENERIC };
  return { ok: true, item: data };
}

/**
 * Alta rápida desde un formulario: devuelve el elemento creado en lugar de redirigir, para que el formulario lo
 * agregue al selector y lo deje elegido sin perder lo que el usuario llevaba escrito.
 */
export async function createCatalogItemQuickAction(input: unknown): Promise<QuickCatalogResult> {
  const parsed = catalogItemCreateSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Tu sesión venció. Vuelve a iniciar sesión.' };

  const result = await insertItem(supabase, user.id, parsed.data);
  if (!result.ok) return result;

  refresh(parsed.data.kind);
  return { ok: true, item: { ...result.item, archived: false } };
}

export async function createCatalogItemAction(formData: FormData) {
  const { kind, path } = pageFor(formData.get('kind'));
  const parsed = catalogItemCreateSchema.safeParse({
    kind,
    label: formData.get('label'),
    behavior: formData.get('behavior') || undefined,
  });
  if (!parsed.success) fail(path, parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  const { supabase, user } = await currentUser();
  const result = await insertItem(supabase, user.id, parsed.data);
  if (!result.ok) fail(path, result.error);

  refresh(kind);
  done(path, `Se agregó «${result.item.label}».`);
}

export async function renameCatalogItemAction(formData: FormData) {
  const { kind, path } = pageFor(formData.get('kind'));
  const parsed = catalogItemRenameSchema.safeParse({
    id: formData.get('id'),
    label: formData.get('label'),
  });
  if (!parsed.success) fail(path, parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  const { supabase } = await currentUser();
  const rows = await listCatalogRows(supabase, kind);
  if (!rows.some((r) => r.id === parsed.data.id)) fail(path, 'Ese elemento no existe.');
  if (hasDuplicateLabel(rows, parsed.data.label, parsed.data.id)) fail(path, DUPLICATE);

  const { error } = await supabase
    .from('catalog_items')
    .update({ label: parsed.data.label })
    .eq('id', parsed.data.id)
    .eq('kind', kind);
  if (error) fail(path, error.code === '23505' ? DUPLICATE : GENERIC);

  refresh(kind);
  done(path, 'Nombre actualizado. Lo que ya registraste muestra el nombre nuevo.');
}

export async function setCatalogItemArchivedAction(formData: FormData) {
  const { kind, path } = pageFor(formData.get('kind'));
  const id = formData.get('id');
  if (typeof id !== 'string') fail(path, 'Ese elemento no existe.');
  const archive = formData.get('archived') === 'true';

  const { supabase } = await currentUser();
  const rows = await listCatalogRows(supabase, kind);
  const item = rows.find((r) => r.id === id);
  if (!item) fail(path, 'Ese elemento no existe.');
  // Volver a mostrar un nombre que otro elemento activo ya usa chocaría con la regla de no repetir nombres.
  if (!archive && hasDuplicateLabel(rows, item.label, item.id)) {
    fail(path, 'Ya hay otro elemento activo con ese nombre. Renómbralo antes de mostrarlo.');
  }

  const { error } = await supabase
    .from('catalog_items')
    .update({ archived_at: archive ? new Date().toISOString() : null })
    .eq('id', id)
    .eq('kind', kind);
  if (error) fail(path, error.code === '23505' ? DUPLICATE : GENERIC);

  refresh(kind);
  done(path, archive ? 'Oculto. Lo ya registrado lo conserva.' : 'Vuelve a mostrarse.');
}
