import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { Receipt } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { listAttachments } from '@/lib/attachments/actions';
import { AttachmentsSection } from '@/components/attachments-section';
import { ReceiptPhotoButton } from '@/components/receipt-photo-button';
import { RepeatLink } from '@/components/repeat-link';
import { ActivityExpenseSwitch } from '@/components/tax-switches';
import { InstallmentSummary } from '@/components/installment-summary';
import { fetchPlanForTransaction, todayIso } from '@/lib/installments/queries';
import { withCategoryNames } from '@/lib/categories/names';
import { isPlusLocked } from '@/lib/plans/access';

export default async function ExpenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const { data: expense } = await supabase
    .from('transactions')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .single();

  if (!expense) notFound();

  const [{ data: categoryRow }, attachments, { data: linkedLoan }, plan, { data: profile }, session] = await Promise.all([
    expense.category_id
      ? supabase.from('categories').select('id, name').eq('id', expense.category_id).single()
      : Promise.resolve({ data: null as { id: string; name: string } | null }),
    listAttachments('transaction', id),
    supabase
      .from('family_loans')
      .select('id, person_name, linked_amount')
      .eq('transaction_id', id)
      .maybeSingle(),
    fetchPlanForTransaction(supabase, id),
    supabase.from('users').select('country').eq('id', expense.user_id).maybeSingle(),
    supabase.auth.getUser(),
  ]);
  const { user } = session.data;
  // El nombre que el usuario le puso a la categoría (si es del sistema y la renombró).
  const [category] = categoryRow ? await withCategoryNames(supabase, [categoryRow]) : [];
  const { data: planCard } = plan
    ? await supabase
        .from('credit_cards')
        .select('bank_name, card_name')
        .eq('id', plan.card_id)
        .maybeSingle()
    : { data: null };

  // En un espacio compartido se ven gastos de otras personas: solo su dueño los marca y abre su recibo.
  const isMine = expense.user_id === user?.id;
  // La renta que la app conoce es la de El Salvador, en dólares.
  const canBeDeducted = isMine && (profile?.country ?? 'SV') === 'SV' && expense.currency === 'USD';

  const amountFmt = new Intl.NumberFormat('es-SV', {
    style: 'currency',
    currency: expense.currency,
  }).format(expense.amount);

  return (
    <div className="mx-auto max-w-md space-y-6">
      <Link href="/app/gastos" className="text-sm text-muted-foreground hover:underline">
        ← Gastos
      </Link>

      <Card className="animate-fade-in-up">
        <CardContent className="space-y-3 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ff-red/10">
              <Receipt className="h-5 w-5 text-ff-red" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                {expense.merchant_name || expense.description || 'Gasto'}
              </p>
              <p className="font-mono text-2xl text-ff-red">-{amountFmt}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm text-muted-foreground">
            <p>Fecha: {expense.transaction_date}</p>
            <p>Categoría: {category?.name ?? 'Sin categoría'}</p>
          </div>
          {expense.description && expense.merchant_name && (
            <p className="text-sm">{expense.description}</p>
          )}
          {expense.notes && <p className="text-sm text-muted-foreground">{expense.notes}</p>}

          {plan && (
            <InstallmentSummary
              plan={plan}
              cardLabel={planCard ? `${planCard.bank_name} ${planCard.card_name}` : ''}
              currency={expense.currency}
              today={todayIso()}
            />
          )}

          {linkedLoan ? (
            <p className="rounded-md border border-ff-yellow/30 bg-ff-yellow/10 px-3 py-2 text-xs text-ff-yellow">
              {linkedLoan.linked_amount
                ? `${new Intl.NumberFormat('es-SV', { style: 'currency', currency: expense.currency }).format(linkedLoan.linked_amount)} de este gasto`
                : 'Este gasto completo'}{' '}
              es un préstamo a {linkedLoan.person_name} —{' '}
              <Link href={`/app/prestamos/${linkedLoan.id}`} className="underline">
                ver préstamo
              </Link>
            </p>
          ) : (
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/prestamos/nuevo?existing_transaction_id=${id}`}>Vincular a préstamo</Link>
            </Button>
          )}

          <Button asChild variant="outline" size="sm">
            <Link href={`/app/gastos/${id}/editar`}>Editar</Link>
          </Button>
          {isMine && !plan && ['expense', 'cc_charge'].includes(expense.kind) && (
            <RepeatLink movement="gasto" id={id} repeats={!!expense.recurring_id} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 py-5">
          {isMine && expense.receipt_url && <ReceiptPhotoButton transactionId={id} />}
          <AttachmentsSection entityType="transaction" entityId={id} initialAttachments={attachments} />
        </CardContent>
      </Card>

      {canBeDeducted && (expense.is_tax_deductible || !(await isPlusLocked(supabase))) && (
        <Card>
          <CardContent className="py-2">
            <ActivityExpenseSwitch transactionId={id} enabled={expense.is_tax_deductible} />
          </CardContent>
        </Card>
      )}

      <Button asChild variant="outline" className="w-full">
        <Link href="/app/gastos">Volver</Link>
      </Button>
    </div>
  );
}
