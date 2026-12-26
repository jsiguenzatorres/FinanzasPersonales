import { NextResponse } from 'next/server';
import { alertPayments } from '@/lib/payments/mail';
import { settleOrder } from '@/lib/payments/settle';
import { wompiConfig } from '@/lib/payments/config';
import { parseNotice, validSignature } from '@/lib/payments/wompi';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 64 * 1024;

const ignored = (reason: string) => {
  console.warn('[pagos] Aviso de Wompi sin abonar:', reason);
  return NextResponse.json({ ignored: reason });
};

/** Aviso de pago de Wompi. 200 = atendido o descartado a propósito; 500 = que lo vuelva a intentar. */
export async function POST(request: Request) {
  const config = wompiConfig();
  if (!config) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > MAX_BYTES) return NextResponse.json({ error: 'Too large' }, { status: 413 });

  const signature = request.headers.get('wompi_hash');
  if (!signature) {
    // nginx descarta las cabeceras con guion bajo si no lleva `underscores_in_headers on` (docs/pagos.md §7).
    console.error('[pagos] Llegó un aviso sin la cabecera wompi_hash: revisar nginx.');
    return NextResponse.json({ error: 'Falta la cabecera' }, { status: 401 });
  }
  if (!validSignature(raw, signature, config.apiSecret)) {
    return NextResponse.json({ error: 'Firma no válida' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw.toString('utf8'));
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
  const notice = parseNotice(body);
  if (!notice) return ignored('no es de un pedido de la app');
  if (!notice.approved) return ignored('transacción no aprobada');

  const admin = createSupabaseAdminClient();
  const { data: order, error } = await admin
    .from('plan_orders')
    .select('id, user_id, provider, amount')
    .eq('id', notice.orderId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: 'Retry' }, { status: 500 });
  if (!order || order.provider !== 'wompi') {
    // Pagó y ya no está el pedido (por ejemplo, borró la cuenta): hay dinero que devolver.
    if (notice.live) {
      await alertPayments('Cobro sin pedido', `La transacción ${notice.transactionId} está aprobada en Wompi y no tiene pedido.`);
    }
    return ignored('pedido desconocido');
  }

  if (Math.abs(Number(order.amount) - notice.amount) > 0.005) {
    await alertPayments('Monto distinto al del pedido', `Pedido ${order.id}: revisa la transacción ${notice.transactionId} en Wompi.`);
    return ignored('monto distinto al del pedido');
  }

  // En el modo de desarrollo no hay dinero: solo sirve para que un administrador pruebe.
  if (!notice.live) {
    const { data: owner } = await admin.from('users').select('is_superadmin').eq('id', order.user_id).maybeSingle();
    if (!owner?.is_superadmin) return ignored('transacción de prueba');
  }

  const result = await settleOrder(admin, order.id, notice.transactionId);
  if (!result.ok && result.code === '55000') {
    // El pedido ya estaba pagado con otro número: aprobado a mano, o un segundo cobro real. Lo decide una persona.
    await alertPayments(
      'Cobro de un pedido ya pagado',
      `Pedido ${order.id}: llegó la transacción ${notice.transactionId}. Si es un segundo cobro en Wompi, devuélvelo.`,
    );
    return ignored('pedido ya pagado');
  }
  if (!result.ok) {
    console.error('[pagos] No se pudo abonar el pedido', order.id, result.code);
    await alertPayments('No se pudo abonar un pago', `Pedido ${order.id}: la transacción ${notice.transactionId} está aprobada en Wompi.`);
    return NextResponse.json({ error: 'Retry' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, credited: result.credited });
}
