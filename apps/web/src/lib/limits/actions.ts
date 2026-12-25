'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const PAGE = '/app/presupuesto/limites';

const limitSchema = z.object({
  source: z.string().regex(/^(card|account):[0-9a-f-]{36}$/i, 'Elige una tarjeta o cuenta.'),
  amount: z.coerce
    .number({ invalid_type_error: 'Escribe el monto del límite.' })
    .positive('El límite debe ser mayor que cero.')
    .max(9_999_999_999, 'El monto es demasiado grande.'),
  alert_pct: z.coerce.number().int().min(1).max(100).catch(80),
});

async function currentUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  return { supabase, userId: user.id };
}

function finish(result: { error?: string; message?: string }): never {
  revalidatePath(PAGE);
  revalidatePath('/app');
  redirect(`${PAGE}?${new URLSearchParams(result as Record<string, string>)}`);
}

/** Pone o cambia el límite de una tarjeta o cuenta. Que sea del usuario lo comprueba la base. */
export async function saveLimitAction(formData: FormData) {
  const parsed = limitSchema.safeParse({
    source: formData.get('source'),
    amount: formData.get('amount'),
    alert_pct: formData.get('alert_pct'),
  });
  if (!parsed.success) finish({ error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' });

  const { supabase, userId } = await currentUser();
  const [type, id] = parsed.data.source.split(':') as ['card' | 'account', string];
  const column = type === 'card' ? 'card_id' : 'account_id';
  const { error } = await supabase.from('spending_limits').upsert(
    {
      user_id: userId,
      card_id: type === 'card' ? id : null,
      account_id: type === 'account' ? id : null,
      amount: parsed.data.amount,
      alert_pct: parsed.data.alert_pct,
    },
    { onConflict: column },
  );
  finish(
    error
      ? { error: 'No se pudo guardar el límite. Inténtalo de nuevo.' }
      : { message: 'Límite guardado.' },
  );
}

export async function deleteLimitAction(formData: FormData) {
  const { supabase, userId } = await currentUser();
  const { error } = await supabase
    .from('spending_limits')
    .delete()
    .eq('id', String(formData.get('id') ?? ''))
    .eq('user_id', userId);
  finish(
    error
      ? { error: 'No se pudo quitar el límite. Inténtalo de nuevo.' }
      : { message: 'Límite quitado.' },
  );
}
