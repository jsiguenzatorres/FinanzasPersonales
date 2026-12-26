import Link from 'next/link';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@flowfinance/ui';
import { longDate } from '@/lib/payments/mail';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Donde Wompi devuelve a la persona. El pago lo confirma su aviso al servidor, no esta página. */
export default async function ThanksPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ data: order }, { data: profile }] = await Promise.all([
    supabase
      .from('plan_orders')
      .select('status')
      .eq('user_id', user!.id)
      .eq('provider', 'wompi')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from('users').select('plus_until').eq('id', user!.id).single(),
  ]);
  const paid = order?.status === 'paid';

  return (
    <div className="space-y-6">
      <h1 className="font-display text-2xl">{paid ? '¡Gracias!' : 'Estamos confirmando tu pago'}</h1>
      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle className="text-base">{paid ? 'Tu Plus está activo' : 'Puede tardar unos minutos'}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="text-muted-foreground">
            {paid && profile?.plus_until
              ? `Tienes Plus hasta el ${longDate(profile.plus_until)}. Te enviamos el comprobante por correo.`
              : 'Cuando Wompi nos confirme el pago, activamos Plus y te enviamos el comprobante por correo. Si no pagaste, no se te cobra nada.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {!paid && (
              <Button asChild variant="outline">
                <a href="/app/plan/gracias">Actualizar</a>
              </Button>
            )}
            <Button asChild>
              <Link href="/app/plan">Ir a Tu plan</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
