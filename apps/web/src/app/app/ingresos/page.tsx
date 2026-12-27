import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { TrendingUp, Trash2, Clock } from 'lucide-react';
import { ExportButton } from '@/components/export-button';
import { ShowMore } from '@/components/show-more';
import { cutByDate, visibleCount } from '@/lib/lists/visible';
import { readAllPages } from '@/lib/read-all-pages';
import type { Database } from '@flowfinance/shared/types';
import { tableWithTotals, totalKpis } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { postDueRepeats } from '@/lib/repeats/post';
import { todayIn } from '@flowfinance/shared/utils';
import { deleteIncomeAction } from '@/lib/income/actions';
import { INCOME_TYPE_LABELS } from '@/lib/income/labels';
import { listCatalogRows } from '@/lib/catalogs/queries';

type IncomeRow = Database['public']['Tables']['income_entries']['Row'];

export default async function IncomePage({
  searchParams,
}: {
  searchParams: Promise<{ n?: string | string[] }>;
}) {
  const { n } = await searchParams;
  const supabase = await createSupabaseServerClient();
  await postDueRepeats(supabase, todayIn(null));
  const [incomes, typeRows] = await Promise.all([
    readAllPages<IncomeRow>((from, to) =>
      supabase
        .from('income_entries')
        .select('*')
        .is('deleted_at', null)
        .order('income_date', { ascending: false })
        .order('id')
        .range(from, to),
    ),
    listCatalogRows(supabase, 'income_type'),
  ]);
  // Nombre que el usuario le puso al tipo; si el ingreso no tiene tipo del catálogo, el nombre del valor interno.
  const typeLabel = new Map(typeRows.map((t) => [t.id, t.label]));

  const typeOf = (income: { income_type_id: string | null; type: string }) =>
    (income.income_type_id ? typeLabel.get(income.income_type_id) : undefined) ??
    INCOME_TYPE_LABELS[income.type] ??
    income.type;

  const buildReport = (rows: IncomeRow[]): Report => {
    const table = tableWithTotals(
      {
        title: 'Ingresos',
        columns: [
          { label: 'Fecha', type: 'date' },
          { label: 'Origen', type: 'text' },
          { label: 'Tipo', type: 'text' },
          { label: 'Estado', type: 'text' },
          { label: 'Monto', type: 'money' },
        ],
        rows: rows.map((i) => ({
          currency: i.currency,
          cells: [
            i.income_date,
            i.source_name,
            typeOf(i),
            i.is_collected ? 'Cobrado' : 'Pendiente',
            i.net_amount,
          ],
        })),
      },
      [4],
    );
    return {
      title: 'Ingresos',
      fileName: 'ingresos',
      subtitle: 'Todas las fechas',
      kpis: totalKpis('Total de ingresos', table, 4),
      tables: [table],
    };
  };
  const visible = cutByDate(incomes, visibleCount(n), (i) => i.income_date);
  const report = incomes.length ? buildReport(incomes) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Ingresos</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/app/ingresos/renta">Impuesto</Link>
          </Button>
          {report && <ExportButton report={report} />}
          <Button asChild>
            <Link href="/app/ingresos/nueva">+ Nuevo ingreso</Link>
          </Button>
        </div>
      </div>

      {incomes.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-green/10">
              <TrendingUp className="h-6 w-6 text-ff-green" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">Aún no tienes ingresos registrados.</p>
            <Button asChild size="sm" className="mt-1">
              <Link href="/app/ingresos/nueva">+ Nuevo ingreso</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {visible.map((income, i) => {
            const initial = income.source_name.charAt(0).toUpperCase();
            return (
              <div
                key={income.id}
                className={`group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-landing-terracotta/5 ${
                  i > 0 ? 'border-t border-border' : ''
                }`}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ff-green/10 font-mono text-xs text-ff-green">
                  {initial}
                </div>
                <Link href={`/app/ingresos/${income.id}`} className="min-w-0 flex-1">
                  <p className="truncate font-medium hover:underline">{income.source_name}</p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {typeOf(income)} · {income.income_date}
                    {!income.is_collected && (
                      <span className="flex items-center gap-1 rounded-full bg-ff-yellow/10 px-2 py-0.5 text-ff-yellow">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        Pendiente
                      </span>
                    )}
                  </p>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  <p className="font-mono text-lg text-ff-green">
                    {new Intl.NumberFormat('es-SV', {
                      style: 'currency',
                      currency: income.currency,
                    }).format(income.net_amount)}
                  </p>
                  <form action={deleteIncomeAction}>
                    <input type="hidden" name="income_id" value={income.id} />
                    <button
                      type="submit"
                      className="rounded-md p-1.5 text-muted-foreground opacity-0 transition-all duration-150 hover:text-ff-red active:scale-90 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                      aria-label="Eliminar ingreso"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <ShowMore shown={visible.length} total={incomes.length} path="/app/ingresos" />
    </div>
  );
}
