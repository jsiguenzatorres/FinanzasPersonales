import { notFound } from 'next/navigation';
import { DebtForm } from '../../nueva/debt-form';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export default async function EditDebtPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const { data: debt } = await supabase.from('debts').select('*').eq('id', id).single();
  if (!debt) notFound();

  const [contacts, relationships, debtTypes] = await Promise.all([
    fetchContactOptions(supabase, 'creditor', debt.contact_id),
    fetchCatalogOptions(supabase, 'relationship'),
    fetchCatalogOptions(supabase, 'liability_type', debt.liability_type_id),
  ]);

  return (
    <div className="mx-auto max-w-lg">
      <DebtForm
        contacts={contacts}
        relationships={relationships}
        debtTypes={debtTypes}
        initialValues={{
          contact_id: debt.contact_id ?? '',
          id: debt.id,
          name: debt.name,
          creditor: debt.creditor,
          liability_type_id: debt.liability_type_id ?? '',
          original_amount: String(debt.original_amount),
          current_balance: String(debt.current_balance),
          currency: debt.currency,
          interest_rate_annual: String(debt.interest_rate_annual),
          term_months: debt.term_months ? String(debt.term_months) : '',
          monthly_payment: debt.monthly_payment ? String(debt.monthly_payment) : '',
          start_date: debt.start_date,
          next_payment_date: debt.next_payment_date ?? '',
          next_payment_amount: debt.next_payment_amount ? String(debt.next_payment_amount) : '',
          notes: debt.notes ?? '',
          status: debt.status,
          credit_reference: debt.credit_reference ?? '',
        }}
      />
    </div>
  );
}
