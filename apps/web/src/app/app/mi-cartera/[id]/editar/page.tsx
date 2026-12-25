import { notFound, redirect } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from '@flowfinance/ui';
import { BadgePercent } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { editLoanPortfolioAction } from '@/lib/loan-portfolio/actions';
import { BorrowerFields } from './borrower-fields';
import { PLUS_ONLY, isPlusLocked } from '@/lib/plans/access';

export default async function EditLoanPortfolioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  if (await isPlusLocked(supabase)) redirect(`/app/mi-cartera/${id}?error=` + encodeURIComponent(PLUS_ONLY));

  const { data: loan } = await supabase.from('loan_portfolio').select('*').eq('id', id).single();
  if (!loan) notFound();

  const [contacts, relationships] = await Promise.all([
    fetchContactOptions(supabase, 'debtor', loan.contact_id),
    fetchCatalogOptions(supabase, 'relationship'),
  ]);

  return (
    <div className="mx-auto max-w-lg">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-yellow/10">
            <BadgePercent className="h-5 w-5 text-ff-yellow" aria-hidden="true" />
          </div>
          <CardTitle>Editar préstamo</CardTitle>
          <CardDescription>
            Solo datos del deudor y estado — el monto, tasa y plazo no se pueden cambiar sin reestructurar
            (fuera de v1)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">

          <form action={editLoanPortfolioAction} className="space-y-4">
            <input type="hidden" name="loan_id" value={loan.id} />

            <BorrowerFields
              contacts={contacts}
              relationships={relationships}
              stored={{
                contactId: loan.contact_id,
                name: loan.borrower_name,
                phone: loan.borrower_phone,
                email: loan.borrower_email,
              }}
            />

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                name="reminders_enabled"
                defaultChecked={loan.reminders_enabled}
                className="h-4 w-4 rounded border-border"
              />
              Enviarle recordatorios de pago y su estado de cuenta mensual
            </label>

            <div className="space-y-1.5">
              <Label htmlFor="status">Estado</Label>
              <select
                id="status"
                name="status"
                defaultValue={loan.status}
                className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="active">Activo</option>
                <option value="paid">Pagado</option>
                <option value="defaulted">En mora</option>
                <option value="restructured">Reestructurado</option>
                <option value="written_off">Incobrable</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notes">Notas (opcional)</Label>
              <Input id="notes" name="notes" defaultValue={loan.notes ?? ''} />
            </div>

            <SubmitButton className="w-full">Guardar cambios</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
