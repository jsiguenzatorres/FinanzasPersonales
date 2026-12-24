import { notFound } from 'next/navigation';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { HandCoins } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { CatalogSelect } from '@/components/catalog-select';
import { DebtSelect } from '@/components/debt-select';
import { editFamilyLoanAction } from '@/lib/loans/actions';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchDebtOptions } from '@/lib/debts/queries';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { LoanDebtorFields } from './debtor-fields';

export default async function EditFamilyLoanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: loan } = await supabase.from('family_loans').select('*').eq('id', id).single();

  if (!loan) notFound();

  const [categories, debts, contacts, relationships, { data: currencies }] = await Promise.all([
    fetchCatalogOptions(supabase, 'loan_category', loan.category_id),
    fetchDebtOptions(supabase, loan.funded_by_debt_id),
    fetchContactOptions(supabase, 'debtor', loan.contact_id),
    fetchCatalogOptions(supabase, 'relationship'),
    supabase.from('currencies').select('code').eq('is_active', true).order('code'),
  ]);

  return (
    <div className="mx-auto max-w-md">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-yellow/10">
            <HandCoins className="h-5 w-5 text-ff-yellow" aria-hidden="true" />
          </div>
          <CardTitle>Editar préstamo</CardTitle>
          <CardDescription>
            El monto, moneda y modalidad de entrega no son editables — reflejan un movimiento real ya
            registrado.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={editFamilyLoanAction} className="space-y-4">
            <input type="hidden" name="loan_id" value={loan.id} />
            <LoanDebtorFields
              contacts={contacts}
              relationships={relationships}
              stored={{
                contactId: loan.contact_id,
                name: loan.person_name,
                relationship: loan.relationship,
                email: loan.person_email,
                remindersEnabled: loan.reminders_enabled,
              }}
            />
            <CatalogSelect
              kind="loan_category"
              name="category_id"
              label="Categoría de destino"
              options={categories}
              defaultValue={loan.category_id}
              emptyLabel="Sin categoría"
            />
            <DebtSelect
              name="funded_by_debt_id"
              label="Crédito con el que lo financiaste"
              debts={debts}
              currencies={currencies ?? []}
              defaultValue={loan.funded_by_debt_id}
            />
            <div className="space-y-1.5">
              <Label htmlFor="agreed_payment_date">Fecha de pago acordada</Label>
              <Input
                id="agreed_payment_date"
                name="agreed_payment_date"
                type="date"
                defaultValue={loan.agreed_payment_date ?? ''}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="notes">Notas</Label>
              <Input id="notes" name="notes" defaultValue={loan.notes ?? ''} />
            </div>
            <SubmitButton className="w-full">Guardar cambios</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
