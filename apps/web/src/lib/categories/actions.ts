'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import {
  categoryCreateSchema,
  categoryUpdateSchema,
  categoryVisibilitySchema,
} from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { hasDuplicateName, planVisibilityChange, type CategoryNode } from './rules';

/**
 * Configuración → Categorías de gasto. Las categorías del sistema (user_id null) no se editan: el usuario las oculta
 * con una fila en `user_hidden_categories`. Las propias (is_system false) se crean, renombran y archivan.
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

async function siblingsOf(supabase: Supabase, parentId: string | null) {
  const base = supabase.from('categories').select('id, name');
  const { data } = await (parentId ? base.eq('parent_id', parentId) : base.is('parent_id', null));
  return data ?? [];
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
  const { name, parent_id, money_class, icon } = parsed.data;

  if (parent_id) {
    const { data: parent } = await supabase
      .from('categories')
      .select('id, parent_id')
      .eq('id', parent_id)
      .maybeSingle();
    // El padre tiene que existir (RLS solo deja ver las del sistema y las propias) y ser un grupo, no una subcategoría.
    if (!parent || parent.parent_id) fail('Elige un grupo válido.');
  }

  if (hasDuplicateName(await siblingsOf(supabase, parent_id ?? null), name)) {
    fail('Ya existe una categoría con ese nombre en ese grupo.');
  }

  const { error } = await supabase.from('categories').insert({
    user_id: user.id,
    parent_id: parent_id ?? null,
    name,
    icon: parent_id ? null : (icon ?? null), // el ícono solo aplica a los grupos
    money_class,
    is_system: false,
    sort_order: 1000, // después de las del sistema, que usan 1-5
  });
  if (error) fail('No se pudo guardar la categoría.');

  done(parent_id ? 'Categoría agregada.' : 'Grupo agregado. Agrégale categorías para poder usarlo.');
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
