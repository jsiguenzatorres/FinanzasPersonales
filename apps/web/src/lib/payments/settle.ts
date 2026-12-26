import type { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { receiptMail, sendPaymentMail, type SendPaymentMail } from './mail';

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export type Settlement = { ok: true; credited: boolean } | { ok: false; code: string };

/**
 * Único camino para que un pedido sume Plus: lo usan el aviso de Wompi y la aprobación de un administrador. `credited`
 * es falso si ese cobro ya estaba anotado. El comprobante sale después; si falla, el pago queda igual.
 */
export async function settleOrder(admin: Admin, orderId: string, reference: string, send: SendPaymentMail = sendPaymentMail): Promise<Settlement> {
  const { data: until, error } = await admin.rpc('settle_plan_order', { p_order_id: orderId, p_reference: reference });
  if (error) return { ok: false, code: error.code };
  if (!until) return { ok: true, credited: false };

  try {
    const { data: order } = await admin.from('plan_orders').select('user_id, provider, months, amount').eq('id', orderId).single();
    const { data: user } = order
      ? await admin.from('users').select('email, display_name').eq('id', order.user_id).single()
      : { data: null };
    if (order && user?.email) {
      await send({
        to: user.email,
        ...receiptMail({
          name: user.display_name,
          provider: order.provider,
          reference,
          months: order.months,
          amount: Number(order.amount),
          until,
          paidAt: new Date().toISOString(),
        }),
        idempotencyKey: `plus-receipt:${orderId}:${reference}`,
      });
    }
  } catch (failure) {
    console.error('[pagos] No se envió el comprobante:', failure instanceof Error ? failure.name : 'desconocido');
  }
  return { ok: true, credited: true };
}
