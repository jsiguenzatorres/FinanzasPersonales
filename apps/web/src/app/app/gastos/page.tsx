import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { CalendarClock, FileUp, Receipt, Trash2 } from 'lucide-react';
import {
  ownershipOf,
  scopedAmount,
  splitBalance,
  type DebtScope,
  todayIn,
} from '@flowfinance/shared/utils';
import { OwnershipBadge, OwnershipUnavailable, ScopeTabs } from '@/components/debts/ownership';
import { ExportButton } from '@/components/export-button';
import { ShowMore } from '@/components/show-more';
import { ExpensesReport } from '@/components/panel/expenses-report';
import { ViewTabs } from '@/components/view-tabs';
import { loadPanelData } from '@/lib/dashboard/panel/load';
import { SCOPE_LABELS, parseScope, scopeHref } from '@/lib/debts/scope';
import { planLabel, type PlanTerms } from '@/lib/installments/terms';
import { cutByDate, visibleCount } from '@/lib/lists/visible';
import { readAllPages } from '@/lib/read-all-pages';
import { tableWithTotals, totalKpis } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';
import { loadSavedViews } from '@/lib/saved-views/load';
import { textKey } from '@/lib/text-key';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { postDueRepeats } from '@/lib/repeats/post';
import { deleteExpenseAction } from '@/lib/expenses/actions';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';

interface ExpenseRow {
  id: string;
  kind: string;
  amount: number;
  currency: string;
  merchant_name: string | null;
  description: string | null;
  transaction_date: string;
  category_id: string | null;
  card_id: string | null;
  account_id: string | null;
}

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const scope = parseScope(params.de);
  const supabase = await createSupabaseServerClient();
  await postDueRepeats(supabase, todayIn(null));
  const tabs = [
    { value: 'lista', label: 'Lista', href: scopeHref('/app/gastos', scope) },
    {
      value: 'resumen',
      label: 'Por fuente y categoría',
      href: scopeHref('/app/gastos?ver=resumen', scope),
    },
  ];
  if (params.ver === 'resumen') {
    return (
      <div className="space-y-6">
        <ExpensesHeader />
        <ViewTabs tabs={tabs} current="resumen" />
        <GroupedExpenses scope={scope} params={params} />
      </div>
    );
  }

  const [
    allExpenses,
    { data: categories },
    names,
    loans,
    { data: cards },
    { data: accounts },
    plans,
  ] = await Promise.all([
    readAllPages<ExpenseRow>((from, to) =>
      supabase
        .from('transactions')
        .select('id, kind, amount, currency, merchant_name, description, transaction_date, category_id, card_id, account_id')
        .in('kind', ['expense', 'cc_charge'])
        .is('deleted_at', null)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to),
    ),
    supabase.from('categories').select('id, name'),
    fetchCategoryNameOverrides(supabase),
    // Sin los préstamos se muestra la lista igual, con un aviso de que no se pudo separar lo de familiares.
    readAllPages<{ person_name: string; transaction_id: string | null; linked_amount: number | null }>((from, to) =>
      supabase
        .from('family_loans')
        .select('person_name, transaction_id, linked_amount')
        .not('transaction_id', 'is', null)
        .order('id')
        .range(from, to),
    ).catch(() => null),
    supabase.from('credit_cards').select('id, card_name'),
    supabase.from('accounts').select('id, name'),
    readAllPages<PlanTerms & { transaction_id: string | null }>((from, to) =>
      supabase
        .from('cc_installment_plans')
        .select('transaction_id, installments_count, interest_rate_annual')
        .neq('status', 'cancelled')
        .not('transaction_id', 'is', null)
        .order('id')
        .range(from, to),
    ).catch(() => []),
  ]);
  const cardNames = new Map((cards ?? []).map((c) => [c.id, c.card_name]));
  const accountNames = new Map((accounts ?? []).map((a) => [a.id, a.name]));
  const planByExpense = new Map(plans.map((p) => [p.transaction_id, p]));
  /** Con qué se pagó: la tarjeta o la cuenta. */
  const sourceOf = (e: { kind: string; card_id: string | null; account_id: string | null }) =>
    (e.card_id ? cardNames.get(e.card_id) : e.account_id ? accountNames.get(e.account_id) : null) ??
    (e.kind === 'cc_charge' ? 'Tarjeta de crédito' : null);

  // De quién es cada gasto: lo vinculado a un préstamo es de esa persona, en todo o en parte.
  const loansByExpense = new Map<string, NonNullable<typeof loans>>();
  for (const loan of loans ?? []) {
    const linked = loansByExpense.get(loan.transaction_id!);
    if (linked) linked.push(loan);
    else loansByExpense.set(loan.transaction_id!, [loan]);
  }
  const splits = new Map(
    allExpenses.map((e) => [
      e.id,
      splitBalance(
        e.amount,
        (loansByExpense.get(e.id) ?? []).map((loan) => ({
          key: textKey('p', loan.person_name),
          name: loan.person_name,
          amount: loan.linked_amount ?? e.amount,
        })),
      ),
    ]),
  );
  const hasFamily = [...splits.values()].some((split) => split.family > 0);
  const expenses = allExpenses.filter((e) => {
    const owner = ownershipOf(splits.get(e.id)!);
    return scope === 'all' || owner === 'mixed' || owner === scope;
  });

  const categoryMap = new Map(applyCategoryNames(categories ?? [], names).map((c) => [c.id, c.name]));

  const categoryOf = (id: string | null) =>
    id ? (categoryMap.get(id) ?? 'Categoría archivada') : 'Sin categoría';

  const buildReport = (): Report => {
    const table = tableWithTotals(
      {
        title: 'Gastos',
        columns: [
          { label: 'Fecha', type: 'date' },
          { label: 'Gasto', type: 'text' },
          { label: 'Categoría', type: 'text' },
          { label: 'Fuente utilizada', type: 'text' },
          { label: 'Forma de pago', type: 'text' },
          ...(hasFamily ? [{ label: 'Para', type: 'text' as const }] : []),
          { label: 'Monto', type: 'money' },
        ],
        rows: expenses.map((e) => {
          const split = splits.get(e.id)!;
          const plan = planByExpense.get(e.id);
          return {
            currency: e.currency,
            cells: [
              e.transaction_date,
              e.merchant_name || e.description || 'Gasto',
              categoryOf(e.category_id),
              sourceOf(e) ?? 'Sin cuenta',
              plan ? planLabel(plan) : 'Un solo pago',
              ...(hasFamily
                ? [split.family > 0 ? split.people.map((p) => p.name).join(', ') : 'Propio']
                : []),
              scopedAmount(split, scope),
            ],
          };
        }),
      },
      [hasFamily ? 6 : 5],
    );
    return {
      title: 'Gastos',
      fileName: 'gastos',
      subtitle: `Todas las fechas${hasFamily ? ` · ${SCOPE_LABELS[scope].replace(/as$/, 'os')}` : ''}`,
      kpis: [
        ...totalKpis('Total de gastos', table, hasFamily ? 6 : 5),
        { label: 'Movimientos', value: expenses.length, type: 'count' },
      ],
      tables: [table],
    };
  };

  const visible = cutByDate(expenses, visibleCount(params.n), (e) => e.transaction_date);
  const grouped: Record<string, typeof expenses> = {};
  for (const e of visible) {
    (grouped[e.transaction_date] ??= []).push(e);
  }

  return (
    <div className="space-y-6">
      <ExpensesHeader>
        {expenses.length > 0 && <ExportButton report={buildReport()} />}
      </ExpensesHeader>
      <ViewTabs tabs={tabs} current="lista" />

      {(hasFamily || scope !== 'all') && <ScopeTabs path="/app/gastos" scope={scope} masculine />}
      {!loans && <OwnershipUnavailable />}

      {expenses.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-red/10">
              <Receipt className="h-6 w-6 text-ff-red" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">{scope === 'family'
                ? 'No tienes gastos hechos para familiares o amigos.'
                : 'Aún no tienes gastos registrados.'}</p>
            <Button asChild size="sm" className="mt-1">
              <Link href="/app/gastos/nuevo">+ Nuevo gasto</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {Object.entries(grouped).map(([date, items], groupIdx) => {
            const dayTotal = items.reduce(
              (sum, i) => sum + scopedAmount(splits.get(i.id)!, scope),
              0,
            );
            return (
              <div
                key={date}
                className="animate-fade-in-up"
                style={{ animationDelay: `${Math.min(groupIdx * 60, 400)}ms` }}
              >
                <div className="mb-2 flex items-center justify-between px-1 text-sm text-muted-foreground">
                  <span className="capitalize">
                    {new Date(date + 'T00:00:00').toLocaleDateString('es-SV', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                    })}
                  </span>
                  <span className="font-mono text-ff-red">
                    -
                    {new Intl.NumberFormat('es-SV', {
                      style: 'currency',
                      currency: items[0]?.currency ?? 'USD',
                    }).format(dayTotal)}
                  </span>
                </div>
                <div className="overflow-hidden rounded-xl border border-border bg-card">
                  {items.map((expense, i) => {
                    const label = expense.merchant_name || expense.description || 'Gasto';
                    const initial = label.charAt(0).toUpperCase();
                    const plan = planByExpense.get(expense.id);
                    const source = sourceOf(expense);
                    return (
                      <div
                        key={expense.id}
                        className={`group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-landing-terracotta/5 ${
                          i > 0 ? 'border-t border-border' : ''
                        }`}
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ff-red/10 font-mono text-xs text-ff-red">
                          {initial}
                        </div>
                        <Link href={`/app/gastos/${expense.id}`} className="min-w-0 flex-1">
                          <p className="truncate font-medium hover:underline">{label}</p>
                          <p className="text-xs text-muted-foreground">
                            {categoryOf(expense.category_id)}
                            {source ? ` · ${source}` : ''}
                          </p>
                          {plan && (
                            <span className="mr-1.5 mt-1 inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                              <CalendarClock className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {planLabel(plan)}
                            </span>
                          )}
                          <OwnershipBadge split={splits.get(expense.id)!} />
                        </Link>
                        <div className="flex shrink-0 items-center gap-2">
                          <p className="font-mono text-ff-red">
                            -
                            {new Intl.NumberFormat('es-SV', {
                              style: 'currency',
                              currency: expense.currency,
                            }).format(scopedAmount(splits.get(expense.id)!, scope))}
                          </p>
                          <form action={deleteExpenseAction}>
                            <input type="hidden" name="transaction_id" value={expense.id} />
                            <button
                              type="submit"
                              className="rounded-md p-1.5 text-muted-foreground opacity-0 transition-all duration-150 hover:text-ff-red active:scale-90 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                              aria-label="Eliminar gasto"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </form>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <ShowMore shown={visible.length} total={expenses.length} path={scopeHref('/app/gastos', scope)} />
        </div>
      )}
    </div>
  );
}

function ExpensesHeader({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-display text-2xl">Gastos</h1>
      <div className="flex shrink-0 gap-2">
        {children}
        <Button asChild variant="outline" className="h-10 w-10 p-0 sm:w-auto sm:px-4">
          <Link href="/app/gastos/importar" aria-label="Importar movimientos desde CSV">
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:ml-2 sm:inline">Importar</span>
          </Link>
        </Button>
        <Button asChild>
          <Link href="/app/gastos/nuevo">+ Nuevo gasto</Link>
        </Button>
      </div>
    </div>
  );
}

/** Carga los mismos movimientos que el panel del inicio, así las cifras coinciden. */
async function GroupedExpenses({
  scope,
  params,
}: {
  scope: DebtScope;
  params: Record<string, string | string[] | undefined>;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = await supabase
    .from('users')
    .select('currency_default, timezone')
    .eq('id', user!.id)
    .single();
  const currency = profile?.currency_default ?? 'USD';
  const today = todayIn(profile?.timezone);
  const year = Number(today.slice(0, 4));
  const from = `${year - 1}-01-01`;
  const [data, views] = await Promise.all([
    loadPanelData(supabase, user!.id, currency, { from, to: `${year}-12-31` }).catch(() => null),
    loadSavedViews(supabase, user!.id, 'expenses'),
  ]);
  if (!data) {
    return (
      <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
        No se pudo cargar el resumen de gastos. Recarga la página para intentarlo de nuevo.
      </p>
    );
  }
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) =>
      [value ?? []].flat().map((v): [string, string] => [key, v]),
    ),
  );
  return (
    <ExpensesReport
      initialData={data}
      loadedFrom={from}
      currency={currency}
      today={today}
      initialQuery={query.toString()}
      scope={scope}
      views={views}
    />
  );
}
