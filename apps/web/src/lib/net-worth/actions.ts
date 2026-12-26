'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { manualAssetCreateSchema, manualLiabilityCreateSchema } from '@flowfinance/shared/schemas';
import { snapshotRow } from '@/lib/net-worth/snapshot';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveCatalogItem } from '@/lib/catalogs/queries';
import { contactErrorMessage, formText } from '@/lib/contacts/form';
import { resolveContact } from '@/lib/contacts/queries';
import { todayIn } from '@flowfinance/shared/utils';

const ASSET_TYPE_ERROR = 'Elige el tipo de activo.';
const LIABILITY_TYPE_ERROR = 'Elige el tipo de pasivo.';

export async function createManualAssetAction(formData: FormData) {
  const supabase = await createSupabaseServerClient();

  // El tipo sale del catálogo del usuario; `type` (valor interno) se deduce de su comportamiento.
  const typeId = formData.get('asset_type_id');
  const assetType =
    typeof typeId === 'string' && typeId
      ? await resolveCatalogItem(supabase, 'asset_type', typeId)
      : null;
  if (!assetType) redirect('/app/patrimonio/activos?error=' + encodeURIComponent(ASSET_TYPE_ERROR));

  const raw = {
    name: formData.get('name'),
    type: assetType.behavior,
    asset_type_id: assetType.id,
    value: Number(formData.get('value')),
    currency: formData.get('currency'),
    notes: formData.get('notes') || undefined,
  };

  const parsed = manualAssetCreateSchema.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/app/patrimonio/activos?error=' + encodeURIComponent(message));
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const { error } = await supabase.from('manual_assets').insert({
    user_id: user.id,
    name: parsed.data.name,
    type: parsed.data.type,
    asset_type_id: parsed.data.asset_type_id ?? null,
    value: parsed.data.value,
    currency: parsed.data.currency,
    notes: parsed.data.notes ?? null,
  });

  if (error) {
    redirect('/app/patrimonio/activos?error=' + encodeURIComponent(error.message));
  }

  revalidatePath('/app/patrimonio');
  revalidatePath('/app/patrimonio/activos');
  redirect('/app/patrimonio/activos');
}

export async function deleteManualAssetAction(formData: FormData) {
  const assetId = formData.get('asset_id');
  if (typeof assetId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase.from('manual_assets').update({ is_active: false }).eq('id', assetId);

  revalidatePath('/app/patrimonio');
  revalidatePath('/app/patrimonio/activos');
}

const LIABILITIES = '/app/patrimonio/pasivos';

/**
 * Lee el pasivo del formulario; si algo no sirve vuelve a `page` con el motivo. `current` es lo que el pasivo ya
 * tenía: se aceptan su tipo y su contacto aunque se hayan archivado después.
 */
async function readLiability(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  formData: FormData,
  page: string,
  current?: { liability_type_id: string | null; contact_id: string | null },
) {
  const fail = (message: string): never => redirect(`${page}?error=` + encodeURIComponent(message));

  const typeId = formText(formData.get('liability_type_id'));
  const liabilityType = typeId
    ? await resolveCatalogItem(supabase, 'liability_type', typeId, current?.liability_type_id)
    : null;
  if (!liabilityType) return fail(LIABILITY_TYPE_ERROR);

  // Propio, o para un familiar o amigo. Si eligió un contacto, el nombre sale de él y no de lo que llegue escrito.
  const forFamily = formData.get('owner') === 'family';
  const contactId = forFamily ? formText(formData.get('contact_id')) : null;
  const contact = contactId
    ? await resolveContact(supabase, contactId, 'debtor', current?.contact_id)
    : null;
  if (contactId && !contact) return fail(contactErrorMessage('debtor'));
  const familyAmount = forFamily ? formText(formData.get('family_amount')) : null;

  const parsed = manualLiabilityCreateSchema.safeParse({
    name: formData.get('name'),
    type: liabilityType.behavior,
    liability_type_id: liabilityType.id,
    amount: Number(formData.get('amount')),
    currency: formData.get('currency'),
    notes: formData.get('notes') || undefined,
    person_name: forFamily
      ? (contact?.name.slice(0, 100) ?? formData.get('person_name') ?? '')
      : undefined,
    family_amount: familyAmount === null ? undefined : Number(familyAmount),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Datos inválidos.');

  return {
    name: parsed.data.name,
    type: parsed.data.type,
    liability_type_id: parsed.data.liability_type_id ?? null,
    amount: parsed.data.amount,
    currency: parsed.data.currency,
    person_name: parsed.data.person_name ?? null,
    contact_id: contact?.id ?? null,
    family_amount: parsed.data.family_amount ?? null,
  };
}

function refreshLiabilities() {
  revalidatePath('/app');
  revalidatePath('/app/metas');
  revalidatePath('/app/patrimonio');
  revalidatePath(LIABILITIES);
}

export async function createManualLiabilityAction(formData: FormData) {
  const supabase = await createSupabaseServerClient();
  const liability = await readLiability(supabase, formData, LIABILITIES);

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const { error } = await supabase
    .from('manual_liabilities')
    .insert({ user_id: user.id, ...liability, notes: formText(formData.get('notes')) });
  if (error) {
    redirect(`${LIABILITIES}?error=` + encodeURIComponent(error.message));
  }

  refreshLiabilities();
  redirect(LIABILITIES);
}

export async function updateManualLiabilityAction(formData: FormData) {
  const id = formText(formData.get('liability_id'));
  if (!id) return;
  const supabase = await createSupabaseServerClient();
  const page = `${LIABILITIES}/${encodeURIComponent(id)}/editar`;

  const { data: current } = await supabase
    .from('manual_liabilities')
    .select('liability_type_id, contact_id')
    .eq('id', id)
    .eq('is_active', true)
    .maybeSingle();
  if (!current) {
    redirect(`${LIABILITIES}?error=` + encodeURIComponent('No se encontró el pasivo.'));
  }

  const liability = await readLiability(supabase, formData, page, current);
  const { error } = await supabase.from('manual_liabilities').update(liability).eq('id', id);
  if (error) {
    redirect(`${page}?error=` + encodeURIComponent(error.message));
  }

  refreshLiabilities();
  redirect(LIABILITIES);
}

export async function deleteManualLiabilityAction(formData: FormData) {
  const liabilityId = formData.get('liability_id');
  if (typeof liabilityId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase.from('manual_liabilities').update({ is_active: false }).eq('id', liabilityId);

  refreshLiabilities();
}

export async function takeSnapshotAction() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const { data: netWorth } = await supabase.from('v_net_worth_current').select('*').single();

  if (!netWorth) {
    redirect('/app/patrimonio?error=' + encodeURIComponent('No se pudo calcular el patrimonio'));
  }

  const row = snapshotRow(user.id, netWorth, todayIn(null), 'manual');
  let { error } = await supabase.from('net_worth_snapshots').insert(row);

  if (error?.code === '23505') {
    // La base no deja cambiar un guardado desde la API: el de hoy se reemplaza con la llave del servidor. Solo se llega
    // aquí si el insert de arriba pasó las reglas de la base y lo único que chocó fue la fecha.
    ({ error } = await createSupabaseAdminClient()
      .from('net_worth_snapshots')
      .update(row)
      .eq('user_id', user.id)
      .eq('snapshot_date', row.snapshot_date));
  }

  if (error) {
    redirect('/app/patrimonio?error=' + encodeURIComponent('No se pudo guardar. Intenta de nuevo.'));
  }

  revalidatePath('/app/patrimonio');
  redirect('/app/patrimonio');
}
