'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const ANSWERS = ['yes', 'maybe', 'no'];

/** Respuesta a la encuesta del acceso anticipado: una por persona, y se puede cambiar. */
export async function savePlanFeedbackAction(formData: FormData) {
  const wouldPay = String(formData.get('would_pay') ?? '');
  const missed = String(formData.get('missed_feature') ?? '').trim().slice(0, 500);
  if (!ANSWERS.includes(wouldPay)) redirect('/app/plan?error=' + encodeURIComponent('Elige si pagarías por Plus.'));

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { error } = await supabase
    .from('plan_feedback')
    .upsert({ user_id: user.id, would_pay: wouldPay, missed_feature: missed || null }, { onConflict: 'user_id' });
  if (error) redirect('/app/plan?error=' + encodeURIComponent('No se pudo guardar tu respuesta. Intenta de nuevo.'));

  revalidatePath('/app');
  redirect('/app/plan?message=' + encodeURIComponent('¡Gracias! Tu respuesta nos ayuda a decidir.'));
}
