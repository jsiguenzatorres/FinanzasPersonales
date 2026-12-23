'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { accountCreateSchema, accountUpdateSchema } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { resolveCatalogItem } from '@/lib/catalogs/queries';

const BANK_ERROR = 'El banco elegido no existe o está oculto. Elige otro de la lista.';

export async function createAccountAction(formData: FormData) {
  const parsed = accountCreateSchema.safeParse({
    name: formData.get('name'),
    type: formData.get('type'),
    bank_id: formData.get('bank_id') || undefined,
    account_code: formData.get('account_code') || undefined,
    currency: formData.get('currency'),
    initial_balance: Number(formData.get('initial_balance')),
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect('/app/cuentas/nueva?error=' + encodeURIComponent(message));
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // El banco es opcional; si se elige, sale del catálogo del usuario y su nombre se guarda también como texto.
  const bank = parsed.data.bank_id
    ? await resolveCatalogItem(supabase, 'bank', parsed.data.bank_id)
    : null;
  if (parsed.data.bank_id && !bank) {
    redirect('/app/cuentas/nueva?error=' + encodeURIComponent(BANK_ERROR));
  }

  const { error } = await supabase.from('accounts').insert({
    user_id: user.id,
    name: parsed.data.name,
    type: parsed.data.type,
    bank_id: bank?.id ?? null,
    bank_name: bank?.label ?? null,
    account_number_mask: parsed.data.account_code ?? null, // columna heredada; guarda el código de la cuenta
    currency: parsed.data.currency,
    balance: parsed.data.initial_balance,
    initial_balance: parsed.data.initial_balance,
  });

  if (error) {
    redirect('/app/cuentas/nueva?error=' + encodeURIComponent(error.message));
  }

  revalidatePath('/app/cuentas');
  redirect('/app/cuentas');
}

export async function editAccountAction(formData: FormData) {
  const accountId = formData.get('account_id');
  if (typeof accountId !== 'string') return;

  const parsed = accountUpdateSchema.safeParse({
    name: formData.get('name'),
    type: formData.get('type'),
    bank_id: formData.get('bank_id') || undefined,
    account_code: formData.get('account_code') || undefined,
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
    redirect(`/app/cuentas/${accountId}/editar?error=` + encodeURIComponent(message));
  }

  const supabase = await createSupabaseServerClient();

  // Se acepta el banco que la cuenta ya tenía aunque se haya ocultado después.
  const { data: current } = await supabase
    .from('accounts')
    .select('bank_id')
    .eq('id', accountId)
    .maybeSingle();
  const bank = parsed.data.bank_id
    ? await resolveCatalogItem(supabase, 'bank', parsed.data.bank_id, current?.bank_id)
    : null;
  if (parsed.data.bank_id && !bank) {
    redirect(`/app/cuentas/${accountId}/editar?error=` + encodeURIComponent(BANK_ERROR));
  }

  const { error } = await supabase
    .from('accounts')
    .update({
      name: parsed.data.name,
      type: parsed.data.type,
      // Una cuenta sin banco enlazado (texto anterior a los catálogos) conserva su texto si no se elige uno.
      ...(parsed.data.bank_id || current?.bank_id
        ? { bank_id: bank?.id ?? null, bank_name: bank?.label ?? null }
        : {}),
      account_number_mask: parsed.data.account_code ?? null,
    })
    .eq('id', accountId);

  if (error) {
    redirect(`/app/cuentas/${accountId}/editar?error=` + encodeURIComponent(error.message));
  }

  revalidatePath('/app/cuentas');
  redirect('/app/cuentas');
}

export async function archiveAccountAction(formData: FormData) {
  const accountId = formData.get('account_id');
  if (typeof accountId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase.from('accounts').update({ is_archived: true }).eq('id', accountId);

  revalidatePath('/app/cuentas');
}

/**
 * Intenta un borrado real. `transactions.account_id` tiene ON DELETE RESTRICT,
 * así que si la cuenta tiene movimientos, Postgres rechaza el delete
 * (código 23503) — en ese caso sugerimos archivar en vez de forzar nada.
 */
export async function deleteAccountAction(formData: FormData) {
  const accountId = formData.get('account_id');
  if (typeof accountId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('accounts').delete().eq('id', accountId);

  if (error) {
    const message =
      error.code === '23503'
        ? 'Esta cuenta tiene movimientos registrados y no se puede eliminar. Archívala para conservar el historial, o elimina primero sus transacciones.'
        : 'No se pudo eliminar la cuenta.';
    redirect('/app/cuentas?error=' + encodeURIComponent(message));
  }

  revalidatePath('/app/cuentas');
  redirect('/app/cuentas');
}
