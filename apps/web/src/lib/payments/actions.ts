'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { alertError } from '@/lib/alerts/send';
import { needsSecondStep } from '@/lib/auth/second-step';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { providersFor } from './access';
import { normalizeReference, PERIODS, periodId, REFUND_DAYS, wompiConfig } from './config';
import { alertPayments } from './mail';
import { createPaymentLink } from './wompi';

/** Intentos con tarjeta por persona y hora: cada uno crea un enlace en Wompi. */
const MAX_ATTEMPTS_PER_HOUR = 5;

const payPage = (period: string, error: string) =>
  `/app/plan/pagar?periodo=${period}&error=${encodeURIComponent(error)}`;
const planPage = (key: 'message' | 'error', text: string) => `/app/plan?${key}=${encodeURIComponent(text)}`;

async function currentUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  // Estas acciones escriben con la llave del servidor, que no pasa por la regla del segundo paso de la base.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (needsSecondStep(user, session?.access_token)) redirect('/verificar?next=%2Fapp%2Fplan');
  const { data: profile } = await supabase.from('users').select('is_superadmin').eq('id', user.id).single();
  return { userId: user.id, providers: await providersFor(profile?.is_superadmin === true) };
}

export async function payWithCardAction(formData: FormData) {
  const period = periodId(formData.get('periodo'));
  const { userId, providers } = await currentUser();
  const config = wompiConfig();
  const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '');
  if (!providers.includes('wompi') || !config || !base) redirect(payPage(period, 'El pago con tarjeta no está disponible.'));

  const admin = createSupabaseAdminClient();
  const { count } = await admin
    .from('plan_orders')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('provider', 'wompi')
    .gt('created_at', new Date(Date.now() - 3_600_000).toISOString());
  if ((count ?? 0) >= MAX_ATTEMPTS_PER_HOUR) redirect(payPage(period, 'Demasiados intentos. Prueba de nuevo en una hora.'));

  const { months, amount, label } = PERIODS[period];
  const { data: order } = await admin
    .from('plan_orders')
    .insert({ user_id: userId, provider: 'wompi', months, amount })
    .select('id')
    .single();
  if (!order) redirect(payPage(period, 'No se pudo iniciar el pago. Intenta de nuevo.'));

  let url: string | null = null;
  try {
    url = await createPaymentLink(config, {
      orderId: order.id,
      amount,
      productName: `NovaCashtera Plus, ${label}`,
      returnUrl: `${base}/app/plan/gracias`,
      webhookUrl: `${base}/api/pagos/wompi`,
    });
  } catch (error) {
    console.error('[pagos] No se creó el enlace:', error instanceof Error ? error.message : 'desconocido');
    await alertError(error, { route: '/app/plan/pagar', method: 'POST' });
    await admin.from('plan_orders').update({ status: 'rejected', note: 'No se pudo crear el enlace de pago.' }).eq('id', order.id);
  }
  if (!url) redirect(payPage(period, 'No pudimos conectar con Wompi. No se te ha cobrado nada.'));
  redirect(url);
}

export async function declareTransferAction(formData: FormData) {
  const period = periodId(formData.get('periodo'));
  const { userId, providers } = await currentUser();
  if (!providers.includes('transfer')) redirect(payPage(period, 'El pago por transferencia no está disponible.'));
  const reference = normalizeReference(formData.get('comprobante'));
  if (!reference) redirect(payPage(period, 'Escribe el número de comprobante: letras y números, sin símbolos raros.'));

  const admin = createSupabaseAdminClient();
  const { data: waiting } = await admin
    .from('plan_orders')
    .select('id')
    .eq('user_id', userId)
    .eq('provider', 'transfer')
    .eq('status', 'pending')
    .limit(1);
  if (waiting?.length) redirect(planPage('error', 'Ya tienes una transferencia en revisión.'));

  const { months, amount } = PERIODS[period];
  const { error } = await admin
    .from('plan_orders')
    .insert({ user_id: userId, provider: 'transfer', months, amount, claimed_reference: reference });
  if (error?.code === '23505') redirect(planPage('error', 'Ya tienes una transferencia en revisión.'));
  if (error) redirect(payPage(period, 'No se pudo enviar. Intenta de nuevo.'));

  await alertPayments('Transferencia por revisar', `Hay una transferencia de $${amount}, comprobante ${reference}.`);
  revalidatePath('/app/plan');
  redirect(planPage('message', 'Recibido. Activaremos tu Plus cuando veamos el depósito y te enviaremos el comprobante.'));
}

export async function requestRefundAction(formData: FormData) {
  const { userId } = await currentUser();
  const since = new Date(Date.now() - REFUND_DAYS * 86_400_000).toISOString();
  const admin = createSupabaseAdminClient();
  const { data: requested } = await admin
    .from('plan_payments')
    .update({ refund_requested_at: new Date().toISOString() })
    .eq('id', String(formData.get('payment_id') ?? ''))
    .eq('user_id', userId)
    .neq('provider', 'gift')
    .is('refunded_at', null)
    .is('refund_requested_at', null)
    .gte('created_at', since)
    .select('id, amount, reference');
  const payment = requested?.[0];
  if (!payment) redirect(planPage('error', `Ese pago ya no admite devolución desde aquí (${REFUND_DAYS} días).`));

  await alertPayments('Piden una devolución', `Devolución pedida de un pago de $${payment.amount}, referencia ${payment.reference}. Plazo para devolver: 15 días.`);
  revalidatePath('/app/plan');
  redirect(planPage('message', 'Recibimos tu solicitud. Te devolveremos el dinero en un máximo de 15 días.'));
}
