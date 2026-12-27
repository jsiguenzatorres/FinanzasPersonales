import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { TrendingUp } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { listAttachments } from '@/lib/attachments/actions';
import { RepeatLink } from '@/components/repeat-link';
import { AttachmentsSection } from '@/components/attachments-section';
import { listCatalogRows } from '@/lib/catalogs/queries';
import { readDeductions } from '@/lib/income/deductions';
import { INCOME_TYPE_LABELS } from '@/lib/income/labels';

export default async function IncomeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const { data: income } = await supabase
    .from('income_entries')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .single();

  if (!income) notFound();

  const typeRows = await listCatalogRows(supabase, 'income_type');
  const typeName =
    typeRows.find((t) => t.id === income.income_type_id)?.label ??
    INCOME_TYPE_LABELS[income.type] ??
    income.type;

  const attachments = await listAttachments('income_entry', id);

  const money = new Intl.NumberFormat('es-SV', { style: 'currency', currency: income.currency });
  const amountFmt = money.format(income.net_amount);
  const deductions = readDeductions(income.deductions);

  return (
    <div className="mx-auto max-w-md space-y-6">
      <Link href="/app/ingresos" className="text-sm text-muted-foreground hover:underline">
        ← Ingresos
      </Link>

      <Card className="animate-fade-in-up">
        <CardContent className="space-y-3 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ff-green/10">
              <TrendingUp className="h-5 w-5 text-ff-green" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">{income.source_name}</p>
              <p className="font-mono text-2xl text-ff-green">{amountFmt}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-sm text-muted-foreground">
            <p>Fecha: {income.income_date}</p>
            <p>Tipo: {typeName}</p>
          </div>
          {deductions.length > 0 && (
            <dl className="divide-y divide-border border-y border-border text-sm">
              {[{ name: 'Salario bruto', amount: income.gross_amount }, ...deductions].map((line) => (
                <div key={line.name} className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{line.name}</dt>
                  <dd className="font-mono">{money.format(line.amount)}</dd>
                </div>
              ))}
            </dl>
          )}
          {!income.is_collected && <p className="text-sm text-ff-yellow">Pendiente de cobro</p>}
          {income.notes && <p className="text-sm text-muted-foreground">{income.notes}</p>}
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/ingresos/${id}/editar`}>Editar</Link>
            </Button>
            <RepeatLink movement="ingreso" id={id} repeats={!!income.recurring_id} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="py-5">
          <AttachmentsSection
            entityType="income_entry"
            entityId={id}
            initialAttachments={attachments}
          />
        </CardContent>
      </Card>

      <Button asChild variant="outline" className="w-full">
        <Link href="/app/ingresos">Volver</Link>
      </Button>
    </div>
  );
}
