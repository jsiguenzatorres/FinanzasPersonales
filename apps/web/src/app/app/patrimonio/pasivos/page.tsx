import Link from 'next/link';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@flowfinance/ui';
import { TrendingDown } from 'lucide-react';
import { LIABILITY_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { ownershipOf, scopedAmount } from '@flowfinance/shared/utils';
import { ExportButton } from '@/components/export-button';
import { OwnershipBadge, OwnershipSummary, ScopeTabs } from '@/components/debts/ownership';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchCatalogLabels, typeLabel } from '@/lib/catalogs/labels';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { splitManualLiability, splitsByCurrency } from '@/lib/debts/ownership';
import { parseScope, SCOPE_LABELS } from '@/lib/debts/scope';
import { deleteManualLiabilityAction } from '@/lib/net-worth/actions';
import { tableWithTotals, totalKpis } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';
import { LiabilityForm } from './liability-form';

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(amount);

export default async function ManualLiabilitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string }>;
}) {
  const { de } = await searchParams;
  const supabase = await createSupabaseServerClient();

  const [
    { data: liabilities },
    { data: currencies },
    liabilityTypes,
    liabilityTypeLabels,
    contacts,
    relationships,
  ] = await Promise.all([
    supabase
      .from('manual_liabilities')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    supabase.from('currencies').select('code').eq('is_active', true).order('code'),
    fetchCatalogOptions(supabase, 'liability_type'),
    fetchCatalogLabels(supabase, 'liability_type'),
    fetchContactOptions(supabase, 'debtor'),
    fetchCatalogOptions(supabase, 'relationship'),
  ]);

  const rows = (liabilities ?? []).map((l) => ({ ...l, split: splitManualLiability(l) }));
  const hasFamily = rows.some((l) => l.split.family > 0);
  const scope = hasFamily ? parseScope(de) : 'all';
  // Un pasivo compartido aparece en las dos vistas, en cada una con su parte.
  const shown = rows.filter(
    (l) => scope === 'all' || ownershipOf(l.split) === 'mixed' || ownershipOf(l.split) === scope,
  );

  const buildReport = (): Report => {
    const table = tableWithTotals(
      {
        title: 'Pasivos manuales',
        columns: [
          { label: 'Pasivo', type: 'text' },
          { label: 'Tipo', type: 'text' },
          { label: 'Para', type: 'text' },
          { label: 'Propio', type: 'money' },
          { label: 'De familiares o amigos', type: 'money' },
          { label: 'Total', type: 'money' },
        ],
        rows: shown.map((l) => {
          const own = scope === 'family' ? 0 : l.split.own;
          const family = scope === 'own' ? 0 : l.split.family;
          return {
            currency: l.currency,
            cells: [
              l.name,
              typeLabel(
                liabilityTypeLabels,
                l.liability_type_id,
                l.type,
                LIABILITY_BEHAVIOR_LABELS,
              ),
              ownershipOf(l.split) === 'own'
                ? 'Propio'
                : l.split.people.map((person) => person.name).join(', '),
              own,
              family,
              scopedAmount(l.split, scope),
            ],
          };
        }),
      },
      [3, 4, 5],
    );
    return {
      title: 'Pasivos manuales',
      fileName: 'pasivos-manuales',
      subtitle: hasFamily
        ? scope === 'own'
          ? 'Propios'
          : SCOPE_LABELS[scope].replace('Todas', 'Todos')
        : undefined,
      kpis: totalKpis('Total', table, 5),
      tables: [table],
    };
  };

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl">Pasivos manuales</h1>
          {shown.length > 0 && <ExportButton report={buildReport()} />}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Lo que debes y no está en Tarjetas ni en Deudas, tuyo o adquirido para un familiar o
          amigo.
        </p>
      </div>

      {hasFamily && (
        <OwnershipSummary title="Total en pasivos manuales" groups={splitsByCurrency(rows)} />
      )}

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-red/10">
            <TrendingDown className="h-5 w-5 text-ff-red" aria-hidden="true" />
          </div>
          <CardTitle className="text-base">Agregar pasivo</CardTitle>
        </CardHeader>
        <CardContent>
          <LiabilityForm
            types={liabilityTypes}
            currencies={(currencies ?? []).map((c) => c.code)}
            contacts={contacts}
            relationships={relationships}
          />
        </CardContent>
      </Card>

      {hasFamily && <ScopeTabs path="/app/patrimonio/pasivos" scope={scope} masculine />}

      {shown.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">
          {scope === 'own' ? 'Sin pasivos propios.' : 'Sin pasivos manuales registrados.'}
        </p>
      ) : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {shown.map((l, i) => {
            const amount = scopedAmount(l.split, scope);
            return (
              <div
                key={l.id}
                className={`space-y-2 px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate font-medium">{l.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {typeLabel(
                        liabilityTypeLabels,
                        l.liability_type_id,
                        l.type,
                        LIABILITY_BEHAVIOR_LABELS,
                      )}
                    </p>
                    <OwnershipBadge split={l.split} />
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-ff-red">{money(amount, l.currency)}</p>
                    {ownershipOf(l.split) === 'mixed' && (
                      <p className="text-xs text-muted-foreground">
                        {scope === 'all'
                          ? `${money(l.split.family, l.currency)} de familiares`
                          : `parte de ${money(l.amount, l.currency)}`}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/app/patrimonio/pasivos/${l.id}/editar`}>Editar</Link>
                  </Button>
                  <form action={deleteManualLiabilityAction}>
                    <input type="hidden" name="liability_id" value={l.id} />
                    <Button type="submit" variant="ghost" size="sm">
                      Eliminar
                    </Button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
