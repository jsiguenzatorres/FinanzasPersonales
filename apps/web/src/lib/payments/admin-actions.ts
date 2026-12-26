'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireSuperadmin } from '@/lib/admin/guard';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { normalizeReference } from './config';
import { rejectedMail, sendPaymentMail } from './mail';
import { settleOrder } from './settle';

function back(key: 'message' | 'error', text: string): never {
  revalidatePath('/app/admin/pagos');
  redirect(`/app/admin/pagos?${key}=${encodeURIComponent(text)}`);
}

/** Aprueba una transferencia, o un cobro con tarjeta cuyo aviso no llegó, con el número con que consta. */
export async function approveOrderAction(formData: FormData) {
  await requireSuperadmin();
  const reference = normalizeReference(formData.get('reference'));
  const id = String(formData.get('order_id') ?? '');
  if (!reference) back('error', 'Escribe el número de comprobante o de transacción.');

  const admin = createSupabaseAdminClient();
  const { data: order } = await admin.from('plan_orders').select('provider').eq('id', id).maybeSingle();
  if (!order) back('error', 'Ese pedido ya no existe.');
  // El número de transacción de Wompi se guarda como él lo manda, para no anotarlo dos veces si el aviso llega tarde.
  const result = await settleOrder(admin, id, order.provider === 'wompi' ? String(formData.get('reference')).trim() : reference);
  if (!result.ok) {
    back(
      'error',
      result.code === '23505'
        ? 'Ese número ya está anotado en otra cuenta.'
        : result.code === '55000'
          ? 'Ese pedido ya estaba resuelto.'
          : 'No se pudo aprobar. Intenta de nuevo.',
    );
  }
  if (!result.credited) back('error', 'Ese número ya estaba anotado para esta persona: no se sumó nada.');
  back('message', 'Pago anotado. Le enviamos el comprobante.');
}

export async function rejectOrderAction(formData: FormData) {
  await requireSuperadmin();
  const reason = String(formData.get('reason') ?? '').trim().slice(0, 300) || 'No encontramos el depósito.';
  const admin = createSupabaseAdminClient();
  const { data: rejected } = await admin
    .from('plan_orders')
    .update({ status: 'rejected', note: reason, resolved_at: new Date().toISOString() })
    .eq('id', String(formData.get('order_id') ?? ''))
    .eq('status', 'pending')
    .select('user_id, provider, amount');
  const order = rejected?.[0];
  if (!order) back('error', 'Ese pedido ya estaba resuelto.');

  if (order.provider === 'transfer') {
    const { data: user } = await admin.from('users').select('email, display_name').eq('id', order.user_id).maybeSingle();
    if (user?.email) {
      await sendPaymentMail({ to: user.email, ...rejectedMail({ name: user.display_name, amount: Number(order.amount), reason }) });
    }
  }
  back('message', 'Pedido rechazado.');
}

/** Se usa después de haber devuelto el dinero: quita el tiempo que ese pago dio. */
export async function markRefundedAction(formData: FormData) {
  await requireSuperadmin();
  const { error } = await createSupabaseAdminClient().rpc('refund_plan_payment', {
    p_payment_id: String(formData.get('payment_id') ?? ''),
  });
  if (error) back('error', 'No se pudo anotar la devolución.');
  back('message', 'Devolución anotada.');
}
