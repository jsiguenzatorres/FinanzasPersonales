'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Cancela el plan de cuotas de una compra sin borrar la compra: el banco dejó de financiarla y todo el saldo se
 * cobra de una vez. La compra y su cargo siguen igual; solo deja de apartarse lo que faltaba por facturar.
 */
export async function cancelInstallmentPlanAction(formData: FormData) {
  const planId = formData.get('plan_id');
  if (typeof planId !== 'string') return;

  const supabase = await createSupabaseServerClient();
  await supabase
    .from('cc_installment_plans')
    .update({ status: 'cancelled' })
    .eq('id', planId)
    .eq('status', 'active');

  for (const path of ['/app/tarjetas', '/app/calendario', '/app']) revalidatePath(path);
  redirect('/app/tarjetas');
}
