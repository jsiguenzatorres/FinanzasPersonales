import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from '@flowfinance/ui';
import { SubmitButton } from '@/components/submit-button';
import { legalInfo } from '@/lib/legal/info';
import { providersFor } from '@/lib/payments/access';
import { declareTransferAction, payWithCardAction } from '@/lib/payments/actions';
import { PERIODS, periodId, REFUND_DAYS, transferConfig, type PeriodId } from '@/lib/payments/config';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function PayPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const period = periodId((await searchParams).periodo);
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from('users').select('is_superadmin').eq('id', user!.id).single();
  const providers = await providersFor(profile?.is_superadmin === true);
  if (providers.length === 0) redirect('/app/plan');

  const { amount, label } = PERIODS[period];
  const total = `$${amount.toFixed(2)}`;
  const transfer = providers.includes('transfer') ? transferConfig() : null;
  const bankRows = transfer && [
    ['Banco', transfer.bank],
    ['Cuenta', [transfer.accountType, transfer.account].filter(Boolean).join(' ')],
    ['A nombre de', transfer.holder],
    ...(transfer.phone ? [['Celular para Transfer365', transfer.phone]] : []),
    ['Monto', total],
    ['Concepto', user!.email ?? ''],
  ];

  return (
    <div className="space-y-6" data-show-amounts="">
      <h1 className="font-display text-2xl">Pagar Plus</h1>

      <div className="flex gap-2">
        {(Object.keys(PERIODS) as PeriodId[]).map((id) => (
          <Link
            key={id}
            href={`/app/plan/pagar?periodo=${id}`}
            aria-current={id === period ? 'true' : undefined}
            className={`flex-1 rounded-lg border px-3 py-2 text-center text-sm ${
              id === period ? 'border-ff-blue bg-ff-blue/10 font-medium' : 'border-border text-muted-foreground'
            }`}
          >
            {PERIODS[id].label} · ${PERIODS[id].amount.toFixed(2)}
          </Link>
        ))}
      </div>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle className="text-base">Tu pedido</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex justify-between gap-3">
            <span>NovaCashtera Plus, {label}</span>
            <span className="font-mono">{total}</span>
          </div>
          <div className="flex justify-between gap-3 border-t border-border pt-2 font-medium">
            <span>Total a pagar</span>
            <span className="font-mono">{total}</span>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Se suma al tiempo de Plus que ya tengas. No se renueva solo.</li>
            <li>Paga únicamente con una tarjeta o cuenta a tu nombre.</li>
            <li>Puedes pedir la devolución dentro de los {REFUND_DAYS} días, desde Tu plan.</li>
            <li>Te enviamos el comprobante por correo.</li>
            {legalInfo() && (
              <li>
                Al pagar aceptas los{' '}
                <Link href="/terminos" className="underline">
                  términos de uso
                </Link>
                .
              </li>
            )}
          </ul>
        </CardContent>
      </Card>

      {providers.includes('wompi') && (
        <Card className="animate-fade-in-up">
          <CardHeader>
            <CardTitle className="text-base">Con tarjeta</CardTitle>
            <CardDescription>
              Te llevamos a Wompi, de Banco Agrícola. Nosotros no vemos ni guardamos los datos de tu tarjeta.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={payWithCardAction}>
              <input type="hidden" name="periodo" value={period} />
              <SubmitButton className="w-full">Pagar {total} con tarjeta</SubmitButton>
            </form>
          </CardContent>
        </Card>
      )}

      {bankRows && (
        <Card className="animate-fade-in-up">
          <CardHeader>
            <CardTitle className="text-base">Por transferencia</CardTitle>
            <CardDescription>
              Transfiere con estos datos y escribe el número de comprobante. Activamos Plus cuando veamos el depósito.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-1.5 text-sm">
              {bankRows.map(([name, value]) => (
                <div key={name} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd className="min-w-0 break-words text-right font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <form action={declareTransferAction} className="space-y-3">
              <input type="hidden" name="periodo" value={period} />
              <div className="space-y-1.5">
                <Label htmlFor="comprobante">Número de comprobante</Label>
                <Input id="comprobante" name="comprobante" required minLength={3} maxLength={80} autoComplete="off" />
              </div>
              <SubmitButton variant="outline" className="w-full">
                Ya transferí
              </SubmitButton>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
