'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  categoryCreateSchema,
  categoryNameOverrideSchema,
  categoryNameRestoreSchema,
  categoryQuickCreateSchema,
  categoryUpdateSchema,
  categoryVisibilitySchema,
  type CategoryCreateInput,
} from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { hasDuplicateName, planVisibilityChange, sameName, type CategoryNode } from './rules';
import { withCategoryNames } from './names';
import type { QuickCategoryResult } from './quick-types';

/**
 * Configuración → Categorías de gasto. Las categorías del sistema (user_id null) son de todos y no se editan: el usuario
 * las oculta con una fila en `user_hidden_categories` o las renombra solo para él con una fila en
 * `user_category_overrides`. Las propias (is_system false) se crean, renombran y archivan.
 * La seguridad la da RLS (`categories_modify_own`, `uhc_owner`); aquí además se filtra por user_id por prudencia.
 */
const PAGE = '/app/configuracion/categorias';
const NODE_COLUMNS = 'id, parent_id, is_system, user_id';

function done(message: string): never {
  revalidatePath(PAGE);
  redirect(`${PAGE}?message=${encodeURIComponent(message)}`);
}

function fail(error: string): never {
  redirect(`${PAGE}?error=${encodeURIComponent(error)}`);
}

async function currentUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return { supabase, user };
}

type Supabase = Awaited<ReturnType<typeof currentUser>>['supabase'];

/** Las hermanas con el nombre que el usuario ve (si renombró una del sistema, cuenta el suyo, no el original). */
async function siblingsOf(supabase: Supabase, parentId: string | null) {
  const base = supabase.from('categories').select('id, name');
  const { data } = await (parentId ? base.eq('parent_id', parentId) : base.is('parent_id', null));
  return withCategoryNames(supabase, data ?? []);
}

type InsertResult =
  | { ok: true; id: string | null; parent: { id: string; name: string; icon: string | null } | null }
  | { ok: false; error: string };

/** Valida y guarda una categoría propia. La comparten el alta de Configuración (que redirige) y el alta rápida. */
async function insertCategory(supabase: Supabase, userId: string, input: CategoryCreateInput): Promise<InsertResult> {
  const { name, parent_id, money_class, icon } = input;

  let parent: { id: string; name: string; icon: string | null } | null = null;
  if (parent_id) {
    const { data } = await supabase
      .from('categories')
      .select('id, name, icon, parent_id')
      .eq('id', parent_id)
      .maybeSingle();
    // El padre tiene que existir (RLS solo deja ver las del sistema y las propias) y ser un grupo, no una subcategoría.
    if (!data || data.parent_id) return { ok: false, error: 'Elige un grupo válido.' };
    parent = { id: data.id, name: data.name, icon: data.icon };
  }

  if (hasDuplicateName(await siblingsOf(supabase, parent_id ?? null), name)) {
    return { ok: false, error: 'Ya existe una categoría con ese nombre en ese grupo.' };
  }

  const { data, error } = await supabase
    .from('categories')
    .insert({
      user_id: userId,
      parent_id: parent_id ?? null,
      name,
      icon: parent_id ? null : (icon ?? null), // el ícono solo aplica a los grupos
      money_class,
      is_system: false,
      sort_order: 1000, // después de las del sistema, que usan 1-5
    })
    .select('id')
    .single();
  if (error) return { ok: false, error: 'No se pudo guardar la categoría.' };

  return { ok: true, id: data?.id ?? null, parent };
}

export async function createCategoryAction(formData: FormData) {
  const parsed = categoryCreateSchema.safeParse({
    name: formData.get('name'),
    parent_id: formData.get('parent_id') || undefined,
    money_class: formData.get('money_class'),
    icon: formData.get('icon') || undefined,
  });
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  const { supabase, user } = await currentUser();
  const result = await insertCategory(supabase, user.id, parsed.data);
  if (!result.ok) fail(result.error);

  done(parsed.data.parent_id ? 'Categoría agregada.' : 'Grupo agregado. Agrégale categorías para poder usarlo.');
}

/**
 * Alta rápida desde los formularios de gasto, suscripción y presupuesto: devuelve la categoría creada en lugar de
 * redirigir, para que el formulario la agregue al selector sin perder lo que el usuario llevaba escrito.
 * Con `with_first_subcategory` (grupo nuevo) crea también una subcategoría con el mismo nombre, para poder usarla ya.
 */
export async function createCategoryQuickAction(input: unknown): Promise<QuickCategoryResult> {
  const parsed = categoryQuickCreateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' };

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Tu sesión venció. Vuelve a iniciar sesión.' };

  const { with_first_subcategory, ...base } = parsed.data;
  const data: CategoryCreateInput = { ...base, icon: base.icon || undefined };
  const failed = { ok: false, error: 'No se pudo guardar la categoría.' } as const;

  const first = await insertCategory(supabase, user.id, data);
  if (!first.ok) return first;
  if (!first.id) return failed;

  let result: QuickCategoryResult;
  if (first.parent) {
    result = {
      ok: true,
      group: first.parent,
      category: { id: first.id, name: data.name, parent_id: first.parent.id },
    };
  } else {
    const group = { id: first.id, name: data.name, icon: data.icon ?? null };
    if (!with_first_subcategory) {
      result = { ok: true, group, category: { id: first.id, name: data.name, parent_id: null } };
    } else {
      const child = await insertCategory(supabase, user.id, {
        name: data.name,
        parent_id: first.id,
        money_class: data.money_class,
      });
      if (!child.ok || !child.id) {
        // No dejar un grupo vacío huérfano si la subcategoría no se pudo crear.
        await supabase.from('categories').delete().eq('id', first.id).eq('user_id', user.id);
        return failed;
      }
      result = { ok: true, group, category: { id: child.id, name: data.name, parent_id: first.id } };
    }
  }

  revalidatePath(PAGE);
  return result;
}

export async function updateCategoryAction(formData: FormData) {
  const parsed = categoryUpdateSchema.safeParse({
    category_id: formData.get('category_id'),
    name: formData.get('name'),
    money_class: formData.get('money_class'),
  });
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  const { supabase, user } = await currentUser();
  const { category_id, name, money_class } = parsed.data;

  const { data: target } = await supabase
    .from('categories')
    .select(NODE_COLUMNS)
    .eq('id', category_id)
    .maybeSingle();
  if (!target) fail('No encontré esa categoría.');
  if (target.is_system) fail('Las categorías del sistema no se editan; puedes ocultarla y crear la tuya.');

  if (hasDuplicateName(await siblingsOf(supabase, target.parent_id), name, category_id)) {
    fail('Ya existe una categoría con ese nombre en ese grupo.');
  }

  const { error } = await supabase
    .from('categories')
    .update({ name, money_class })
    .eq('id', category_id)
    .eq('user_id', user.id);
  if (error) fail('No se pudo guardar el cambio.');

  done('Categoría actualizada.');
}

/**
 * Renombrar para mí una categoría del sistema. Guarda una fila en `user_category_overrides` (la categoría compartida
 * no cambia para nadie más). Si el nombre nuevo es el original, equivale a restaurarlo.
 */
export async function renameCategoryForMeAction(formData: FormData) {
  const parsed = categoryNameOverrideSchema.safeParse({
    category_id: formData.get('category_id'),
    name: formData.get('name'),
  });
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  const { supabase, user } = await currentUser();
  const { category_id, name } = parsed.data;

  const { data: target } = await supabase
    .from('categories')
    .select(`${NODE_COLUMNS}, name`)
    .eq('id', category_id)
    .maybeSingle();
  if (!target) fail('No encontré esa categoría.');
  if (!target.is_system) fail('Esa categoría es tuya: renómbrala con «Editar».');

  if (hasDuplicateName(await siblingsOf(supabase, target.parent_id), name, category_id)) {
    fail('Ya existe una categoría con ese nombre en ese grupo.');
  }

  if (sameName(target.name, name)) {
    // Escribir el nombre original deja la categoría como venía: no hace falta guardar nada.
    const { error } = await supabase
      .from('user_category_overrides')
      .delete()
      .eq('user_id', user.id)
      .eq('category_id', category_id);
    if (error) fail('No se pudo guardar el cambio.');
    done('Nombre original restaurado.');
  }

  const { error } = await supabase
    .from('user_category_overrides')
    .upsert({ user_id: user.id, category_id, name }, { onConflict: 'user_id,category_id' });
  if (error) fail('No se pudo guardar el cambio.');

  done('Listo. Solo tú ves el nombre nuevo; tus gastos anteriores conservan su categoría.');
}

/** Volver al nombre original de una categoría del sistema que el usuario había renombrado. */
export async function restoreCategoryNameAction(formData: FormData) {
  const parsed = categoryNameRestoreSchema.safeParse({ category_id: formData.get('category_id') });
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  const { supabase, user } = await currentUser();
  const { category_id } = parsed.data;

  // Si otra categoría hermana ya usa el nombre original, volver a él dejaría dos iguales.
  const { data: target } = await supabase
    .from('categories')
    .select(`${NODE_COLUMNS}, name`)
    .eq('id', category_id)
    .maybeSingle();
  if (!target) fail('No encontré esa categoría.');
  if (hasDuplicateName(await siblingsOf(supabase, target.parent_id), target.name, category_id)) {
    fail(`Ya tienes otra categoría llamada «${target.name}» en ese grupo. Cámbiale el nombre primero.`);
  }

  const { error } = await supabase
    .from('user_category_overrides')
    .delete()
    .eq('user_id', user.id)
    .eq('category_id', category_id);
  if (error) fail('No se pudo restaurar el nombre.');

  done('Nombre original restaurado.');
}

export async function setCategoryVisibilityAction(formData: FormData) {
  const parsed = categoryVisibilitySchema.safeParse({
    category_id: formData.get('category_id'),
    visible: formData.get('visible') === 'true',
  });
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  const { supabase, user } = await currentUser();
  const { category_id, visible } = parsed.data;

  const { data: target } = await supabase
    .from('categories')
    .select(NODE_COLUMNS)
    .eq('id', category_id)
    .maybeSingle();
  if (!target) fail('No encontré esa categoría.');

  let children: CategoryNode[] = [];
  let parent: CategoryNode | null = null;
  if (target.parent_id === null) {
    const { data } = await supabase.from('categories').select(NODE_COLUMNS).eq('parent_id', target.id);
    children = data ?? [];
  } else {
    const { data } = await supabase.from('categories').select(NODE_COLUMNS).eq('id', target.parent_id).maybeSingle();
    parent = data;
  }

  const { systemIds, ownIds } = planVisibilityChange(target, children, parent, visible);

  if (visible) {
    if (systemIds.length > 0) {
      const { error } = await supabase
        .from('user_hidden_categories')
        .delete()
        .eq('user_id', user.id)
        .in('category_id', systemIds);
      if (error) fail('No se pudo mostrar la categoría.');
    }
    if (ownIds.length > 0) {
      const { error } = await supabase
        .from('categories')
        .update({ archived_at: null })
        .in('id', ownIds)
        .eq('user_id', user.id);
      if (error) fail('No se pudo mostrar la categoría.');
    }
    done(target.parent_id === null ? 'Grupo visible de nuevo, con sus categorías.' : 'Categoría visible de nuevo.');
  }

  if (systemIds.length > 0) {
    const { error } = await supabase
      .from('user_hidden_categories')
      .upsert(
        systemIds.map((id) => ({ user_id: user.id, category_id: id })),
        { onConflict: 'user_id,category_id', ignoreDuplicates: true },
      );
    if (error) fail('No se pudo ocultar la categoría.');
  }
  if (ownIds.length > 0) {
    const { error } = await supabase
      .from('categories')
      .update({ archived_at: new Date().toISOString() })
      .in('id', ownIds)
      .eq('user_id', user.id);
    if (error) fail('No se pudo ocultar la categoría.');
  }
  done(
    target.parent_id === null
      ? 'Grupo oculto con sus categorías. Tus gastos anteriores no cambian.'
      : 'Categoría oculta. Tus gastos anteriores no cambian.',
  );
}
