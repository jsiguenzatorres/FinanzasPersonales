import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { HandCoins } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { listAttachments } from '@/lib/attachments/actions';
import { AttachmentsSection } from '@/components/attachments-section';
import { writeOffFamilyLoanAction, deleteFamilyLoanAction } from '@/lib/loans/actions';
import { ConfettiBurst } from '@/components/confetti-burst';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { debtOptionLabel } from '@/lib/debts/rules';
import { InstallmentSummary } from '@/components/installment-summary';
import { fetchPlanForTransaction, todayIso } from '@/lib/installments/queries';
import { todayIn } from '@flowfinance/shared/utils';
import { WhatsappButton } from '@/components/whatsapp-button';
import { getContact } from '@/lib/contacts/queries';
import { familyLoanMessage } from '@/lib/loans/whatsapp';

const DELIVERY_METHOD_LABELS: Record<string, string> = {
  cash: 'Efectivo',
  transfer: 'Transferencia',
  debit: 'Débito',
  credit_purchase: 'Compra con tarjeta',
  credit_cash_advance: 'Retiro de efectivo con tarjeta',
  bitcoin: 'Bitcoin',
  crypto: 'Criptomoneda',
};

const STATUS_LABELS: Record<string, string> = {
  active: 'Activo',
  paid: 'Pagado',
  written_off: 'Incobrable',
};

export default async function FamilyLoanDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ celebrate?: string }>;
}) {
  const { id } = await params;
  const { celebrate } = await searchParams;
  const supabase = await createSupabaseServerClient();

  const { data: loan } = await supabase.from('family_loans').select('*').eq('id', id).single();
  if (!loan) notFound();

  const [{ data: payments }, attachments, modeRows, { data: fundingDebt }, plan, contact, { data: profile }] = await Promise.all([
    supabase
      .from('family_loan_payments')
      .select('*')
      .eq('loan_id', id)
      .order('paid_at', { ascending: false }),
    listAttachments('family_loan', id),
    listCatalogRows(supabase, 'loan_delivery_mode'),
    loan.funded_by_debt_id
      ? supabase
          .from('debts')
          .select('id, name, creditor, credit_reference')
          .eq('id', loan.funded_by_debt_id)
          .is('deleted_at', null)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    // Si el préstamo se entregó con tarjeta a cuotas sin intereses, el plan cuelga de la misma compra.
    loan.transaction_id ? fetchPlanForTransaction(supabase, loan.transaction_id) : Promise.resolve(null),
    // El celular está en el contacto: el préstamo familiar no lo guarda.
    loan.contact_id ? getContact(supabase, loan.contact_id) : Promise.resolve(null),
    supabase.from('users').select('country').eq('id', loan.user_id).maybeSingle(),
  ]);
  const { data: planCard } = plan
    ? await supabase
        .from('credit_cards')
        .select('bank_name, card_name')
        .eq('id', plan.card_id)
        .maybeSingle()
    : { data: null };
  // Nombre que el usuario le puso a la modalidad; si el préstamo no tiene una del catálogo, el del valor interno.
  const deliveryName =
    modeRows.find((m) => m.id === loan.delivery_mode_id)?.label ??
    DELIVERY_METHOD_LABELS[loan.delivery_method] ??
    loan.delivery_method;

  const fmt = (n: number) => new Intl.NumberFormat('es-SV', { style: 'currency', currency: loan.currency }).format(n);
  const isOverdue = loan.status === 'active' && loan.agreed_payment_date && new Date(loan.agreed_payment_date) < new Date();

  return (
    <div className="mx-auto max-w-md space-y-6">
      <ConfettiBurst active={celebrate === '1'} />

      <Link href="/app/prestamos" className="text-sm text-muted-foreground hover:underline">
        ← Préstamos
      </Link>

      <Card className="animate-fade-in-up">
        <CardContent className="space-y-3 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ff-yellow/10">
              <HandCoins className="h-5 w-5 text-ff-yellow" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                {loan.person_name} {loan.relationship ? `· ${loan.relationship}` : ''}
              </p>
              <p className="font-mono text-2xl text-ff-yellow">{fmt(loan.balance)}</p>
              <p className="text-xs text-muted-foreground">de {fmt(loan.original_amount)} prestados</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm text-muted-foreground">
            <p>Entrega: {loan.delivery_date}</p>
            <p>Modalidad: {deliveryName}</p>
            <p>Estado: {STATUS_LABELS[loan.status] ?? loan.status}</p>
            {loan.category && <p>Categoría: {loan.category}</p>}
          </div>
          {plan && (
            <InstallmentSummary
              plan={plan}
              cardLabel={planCard ? `${planCard.bank_name} ${planCard.card_name}` : ''}
              currency={loan.currency}
              today={todayIso()}
            />
          )}
          {fundingDebt && (
            <p className="text-sm text-muted-foreground">
              Financiado con:{' '}
              <Link href={`/app/deudas/${fundingDebt.id}`} className="underline">
                {debtOptionLabel({
                  name: fundingDebt.name,
                  creditor: fundingDebt.creditor,
                  reference: fundingDebt.credit_reference,
                })}
              </Link>
            </p>
          )}
          {loan.agreed_payment_date && (
            <p className={`text-sm ${isOverdue ? 'text-ff-red' : 'text-muted-foreground'}`}>
              Pago acordado: {loan.agreed_payment_date}
              {isOverdue && ' — vencido'}
            </p>
          )}
          {loan.notes && <p className="text-sm text-muted-foreground">{loan.notes}</p>}

          {loan.status === 'active' && loan.balance > 0 && (
            <WhatsappButton
              message={familyLoanMessage({
                name: loan.person_name,
                balance: loan.balance,
                currency: loan.currency,
                dueDate: loan.agreed_payment_date,
                today: todayIn(null),
              })}
              phone={contact?.phone ?? null}
              country={profile?.country ?? null}
              phoneHref={
                contact ? `/app/configuracion/contactos/${contact.id}` : `/app/prestamos/${id}/editar`
              }
              addPhoneLabel={contact ? undefined : 'edita el préstamo y agrégala como contacto'}
            />
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {loan.status === 'active' && (
              <Button asChild size="sm">
                <Link href={`/app/prestamos/${id}/abono`}>Registrar abono</Link>
              </Button>
            )}
            {loan.status !== 'written_off' && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/app/prestamos/estado-de-cuenta/${id}`}>Estado de cuenta</Link>
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/prestamos/${id}/editar`}>Editar</Link>
            </Button>
            {loan.status === 'active' && (
              <form action={writeOffFamilyLoanAction}>
                <input type="hidden" name="loan_id" value={id} />
                <Button type="submit" variant="ghost" size="sm" className="text-ff-yellow">
                  Marcar incobrable
                </Button>
              </form>
            )}
            <form action={deleteFamilyLoanAction}>
              <input type="hidden" name="loan_id" value={id} />
              <Button type="submit" variant="ghost" size="sm" className="text-ff-red">
                Eliminar
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>

      {payments && payments.length > 0 && (
        <Card>
          <CardContent className="space-y-2 py-5">
            <p className="text-sm font-medium">Historial de abonos</p>
            {payments.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{p.paid_at}</span>
                <span className="font-mono text-ff-green">{fmt(p.amount)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="py-5">
          <AttachmentsSection entityType="family_loan" entityId={id} initialAttachments={attachments} />
        </CardContent>
      </Card>

      <Button asChild variant="outline" className="w-full">
        <Link href="/app/prestamos">Volver</Link>
      </Button>
    </div>
  );
}
