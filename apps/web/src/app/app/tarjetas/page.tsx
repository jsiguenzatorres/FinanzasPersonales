import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { CreditCard as CreditCardIcon } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { postDueRepeats } from '@/lib/repeats/post';
import { archiveCreditCardAction, deleteCreditCardAction } from '@/lib/credit-cards/actions';
import { cancelInstallmentPlanAction } from '@/lib/installments/actions';
import { fetchActivePlans, groupPlansByCard, todayIso } from '@/lib/installments/queries';
import { postDueInterest } from '@/lib/installments/interest';
import { loadCurrentDue } from '@/lib/credit-cards/statement';
import {
  dueNow,
  ownershipOf,
  pendingToBill,
  planInterest,
  planProgress,
  scopedAmount,
} from '@flowfinance/shared/utils';
import {
  OwnershipBadge,
  OwnershipSummary,
  ScopeTabs,
  SplitBar,
  SplitLine,
} from '@/components/debts/ownership';
import { loadDebtOwnership, splitsByCurrency } from '@/lib/debts/ownership';
import { SCOPE_LABELS, parseScope } from '@/lib/debts/scope';
import { planLabel } from '@/lib/installments/terms';
import { ExportButton } from '@/components/export-button';
import { tableWithTotals, totalKpis } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';
import { AnimatedNumber } from '@/components/animated-number';
import { CARD_TYPE_LABELS } from '@flowfinance/shared/schemas';
import { accountSelectLabel } from '@/lib/accounts/account-code';

function utilizationColor(pct: number): string {
  if (pct < 30) return 'text-ff-green';
  if (pct < 60) return 'text-ff-yellow';
  return 'text-ff-red';
}

export default async function CreditCardsPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string }>;
}) {
  const scope = parseScope((await searchParams).de);
  const supabase = await createSupabaseServerClient();
  // El interés que el banco facturó en el último corte se registra ANTES de leer los saldos.
  await Promise.all([
    postDueInterest(supabase, todayIso()),
    postDueRepeats(supabase, todayIso()),
  ]);
  const { data: cards } = await supabase
    .from('credit_cards')
    .select('*')
    .eq('status', 'active')
    .order('created_at', { ascending: true });

  // El saldo de una tarjeta de débito es el de su cuenta: se lee de ahí, no se guarda en la tarjeta.
  const debitAccountIds = (cards ?? [])
    .map((c) => c.debit_account_id)
    .filter((id): id is string => !!id);
  const { data: debitAccounts } =
    debitAccountIds.length > 0
      ? await supabase
          .from('accounts')
          .select('id, name, balance, currency, account_number_mask')
          .in('id', debitAccountIds)
      : {
          data: [] as {
            id: string;
            name: string;
            balance: number;
            currency: string;
            account_number_mask: string | null;
          }[],
        };
  const debitAccountById = new Map(
    (debitAccounts ?? []).map((a) => [a.id, { ...a, name: accountSelectLabel(a) }]),
  );

  // Compras a cuotas (con o sin intereses): el saldo incluye lo que el banco aún no factura.
  const today = todayIso();
  const creditCards = (cards ?? []).filter((c) => c.card_type !== 'debit');
  const [plans, ownership, currentDue] = await Promise.all([
    fetchActivePlans(
      supabase,
      creditCards.map((c) => c.id),
    ),
    loadDebtOwnership(supabase, today),
    loadCurrentDue(
      supabase,
      creditCards.map((c) => c.id),
      today,
    ),
  ]);
  const splits = new Map(creditCards.map((c) => [c.id, ownership.card(c)]));
  const totals = splitsByCurrency(
    creditCards.map((c) => ({ currency: c.currency, split: splits.get(c.id)! })),
  );
  const hasFamily = totals.some(({ split }) => split.family > 0);
  const matches = (split: ReturnType<typeof ownership.card>) =>
    scope === 'all' || ownershipOf(split) === 'mixed' || ownershipOf(split) === scope;
  // La tarjeta de débito gasta dinero propio: no se ve entre lo de familiares.
  const shownCards = (cards ?? []).filter((c) =>
    c.card_type === 'debit' ? scope !== 'family' : matches(splits.get(c.id)!),
  );
  const plansByCard = groupPlansByCard(plans);
  const cardById = new Map((cards ?? []).map((c) => [c.id, c]));
  const money = (n: number, currency: string) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);
  const longDate = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-SV', {
      timeZone: 'UTC',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  const openPlans = plans
    .map((plan) => ({ plan, progress: planProgress(plan, today) }))
    .filter(({ progress }) => !progress.completed)
    .map((item) => ({ ...item, split: ownership.plan(item.plan, item.progress.pending_amount) }))
    .filter(({ split }) => matches(split));

  const buildReport = (): Report => {
    const cardsTable = tableWithTotals(
      {
        title: 'Tarjetas de crédito',
        columns: [
          { label: 'Tarjeta', type: 'text' },
          { label: 'Corte', type: 'text' },
          { label: 'Pago', type: 'text' },
          { label: '% utilizado', type: 'percent' },
          { label: 'Disponible', type: 'money' },
          { label: 'Exigible ahora', type: 'money' },
          { label: 'Saldo', type: 'money' },
        ],
        rows: shownCards
          .filter((c) => c.card_type !== 'debit')
          .map((c) => ({
            currency: c.currency,
            cells: [
              `${c.bank_name} ${c.card_name}`,
              `Día ${c.cut_day}`,
              `Día ${c.payment_due_day}`,
              c.utilization_pct ?? 0,
              c.available_credit ?? 0,
              dueNow(c.current_balance, plansByCard.get(c.id) ?? [], today),
              scopedAmount(splits.get(c.id)!, scope),
            ],
          })),
      },
      [4, 5, 6],
    );
    const plansTable = tableWithTotals(
      {
        title: 'Compras a cuotas',
        currency: cardsTable.currency,
        columns: [
          { label: 'Compra', type: 'text' },
          { label: 'Tarjeta', type: 'text' },
          { label: 'Forma de pago', type: 'text' },
          { label: 'Facturadas', type: 'text' },
          { label: 'Próxima cuota', type: 'date' },
          { label: 'Cuota', type: 'money' },
          { label: 'Por facturar', type: 'money' },
        ],
        rows: openPlans.map(({ plan, progress, split }) => {
          const card = cardById.get(plan.card_id);
          return {
            currency: card?.currency,
            cells: [
              plan.description,
              card ? `${card.bank_name} ${card.card_name}` : '',
              planLabel(plan),
              `${progress.billed} de ${plan.installments_count}`,
              progress.next_billing_date,
              plan.installment_amount,
              scopedAmount(split, scope),
            ],
          };
        }),
      },
      [5, 6],
    );
    return {
      title: 'Tarjetas',
      fileName: 'tarjetas',
      subtitle: hasFamily ? SCOPE_LABELS[scope] : undefined,
      kpis: [
        ...totalKpis('Saldo en tarjetas', cardsTable, 6),
        ...totalKpis('Por facturar en cuotas', plansTable, 6),
      ],
      tables: [cardsTable, plansTable].filter((t) => t.rows.length > 0),
    };
  };
  const report = shownCards.some((c) => c.card_type !== 'debit') ? buildReport() : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Tarjetas</h1>
        <div className="flex shrink-0 gap-2">
          {report && <ExportButton report={report} />}
          <Button asChild>
            <Link href="/app/tarjetas/nueva">+ Nueva tarjeta</Link>
          </Button>
        </div>
      </div>
      {cards && cards.length > 0 && (
        <Link
          href="/app/presupuesto/limites"
          className="!mt-2 inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-4"
        >
          Límite de gasto por tarjeta
        </Link>
      )}

      {(hasFamily || scope !== 'all' || !ownership.complete) && (
        <>
          <OwnershipSummary
            title="Deuda en tarjetas"
            groups={totals}
            complete={ownership.complete}
          />
          <ScopeTabs path="/app/tarjetas" scope={scope} />
        </>
      )}

      {!cards || cards.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="animate-empty-breathe flex h-12 w-12 items-center justify-center rounded-full bg-ff-red/10">
              <CreditCardIcon className="h-6 w-6 text-ff-red" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">Aún no tienes tarjetas registradas.</p>
            <Button asChild size="sm" className="mt-1">
              <Link href="/app/tarjetas/nueva">+ Nueva tarjeta</Link>
            </Button>
          </CardContent>
        </Card>
      ) : shownCards.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {scope === 'family'
            ? 'No debes nada en tarjetas por compras para familiares o amigos.'
            : 'No tienes deuda propia en tarjetas.'}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shownCards.map((card, i) => {
            const isDebit = card.card_type === 'debit';
            const debitAccount = card.debit_account_id
              ? debitAccountById.get(card.debit_account_id)
              : undefined;
            const utilization = card.utilization_pct ?? 0;
            const cardPlans = plansByCard.get(card.id) ?? [];
            const pending = isDebit ? 0 : pendingToBill(cardPlans, today);
            const due = dueNow(card.current_balance, cardPlans, today);
            const statement = isDebit ? undefined : currentDue.get(card.id);
            const split = splits.get(card.id);
            const dueSplit = split && ownership.cardDue(card, due, today);
            return (
              <Card
                key={card.id}
                className="animate-fade-in-up transition-all duration-200 hover:-translate-y-0.5 hover:border-landing-terracotta/50"
                style={{ animationDelay: `${Math.min(i * 40, 400)}ms` }}
              >
                <CardContent className="space-y-3 py-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-ff-red/10">
                      <CreditCardIcon className="h-5 w-5 text-ff-red" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {card.bank_name} {card.card_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        <span className="mr-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide">
                          {CARD_TYPE_LABELS[isDebit ? 'debit' : 'credit']}
                        </span>
                        {card.card_brand ?? 'Tarjeta'}
                        {card.card_number_mask ? ` · ****${card.card_number_mask}` : ''}
                      </p>
                    </div>
                  </div>

                  {isDebit ? (
                    <>
                      <p className="font-mono text-xl text-ff-green">
                        {debitAccount ? (
                          <AnimatedNumber
                            value={debitAccount.balance}
                            format={{ kind: 'currency', currency: debitAccount.currency }}
                          />
                        ) : (
                          '—'
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Saldo de la cuenta {debitAccount?.name ?? 'asociada'} · cada compra sale de
                        ahí
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-mono text-xl text-ff-red">
                        <AnimatedNumber
                          value={split ? scopedAmount(split, scope) : card.current_balance}
                          format={{ kind: 'currency', currency: card.currency }}
                        />
                      </p>
                      {split && ownershipOf(split) !== 'own' && (
                        <div className="space-y-1.5">
                          <OwnershipBadge split={split} />
                          <SplitBar split={split} className="h-1.5" />
                          <SplitLine split={split} currency={card.currency} />
                          {dueSplit && dueSplit.family > 0 && due !== card.current_balance && (
                            <p className="text-xs text-muted-foreground">
                              Del próximo pago, de familiares:{' '}
                              <span className="font-mono text-foreground">
                                {money(dueSplit.family, card.currency)}
                              </span>
                            </p>
                          )}
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full transition-all duration-700 ${utilization < 30 ? 'bg-ff-green' : utilization < 60 ? 'bg-ff-yellow' : 'bg-ff-red'}`}
                            style={{ width: `${Math.min(utilization, 100)}%` }}
                          />
                        </div>
                        <p className={`text-xs ${utilizationColor(utilization)}`}>
                          {utilization.toFixed(1)}% utilizado · disponible{' '}
                          {new Intl.NumberFormat('es-SV', {
                            style: 'currency',
                            currency: card.currency,
                          }).format(card.available_credit ?? 0)}
                        </p>
                      </div>

                      <p className="text-xs text-muted-foreground">
                        Corte día {card.cut_day} · Pago día {card.payment_due_day}
                      </p>
                      {statement && (
                        <p className="rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
                          {statement.total > 0 ? (
                            <>
                              Paga{' '}
                              <span className="font-mono text-foreground">
                                {money(statement.total, card.currency)}
                              </span>{' '}
                              a más tardar el {longDate(statement.statement.due_date)} para no generar
                              intereses
                            </>
                          ) : (
                            'Último estado de cuenta pagado'
                          )}
                        </p>
                      )}
                      {pending > 0 && (
                        <p className="rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
                          Exigible ahora{' '}
                          <span className="font-mono text-foreground">
                            {money(due, card.currency)}
                          </span>{' '}
                          · por facturar en cuotas{' '}
                          <span className="font-mono text-foreground">
                            {money(pending, card.currency)}
                          </span>
                        </p>
                      )}
                    </>
                  )}

                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    {!isDebit && (
                      <>
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/app/tarjetas/${card.id}/pago`}>Registrar pago</Link>
                        </Button>
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/app/tarjetas/${card.id}/estado`}>Estado de cuenta</Link>
                        </Button>
                      </>
                    )}
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/app/tarjetas/${card.id}/editar`}>Editar</Link>
                    </Button>
                    <form action={archiveCreditCardAction}>
                      <input type="hidden" name="card_id" value={card.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        Archivar
                      </Button>
                    </form>
                    <form action={deleteCreditCardAction}>
                      <input type="hidden" name="card_id" value={card.id} />
                      <Button type="submit" variant="ghost" size="sm" className="text-ff-red">
                        Eliminar
                      </Button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {openPlans.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-display text-lg">Compras a cuotas</h2>
            <p className="text-xs text-muted-foreground">
              El banco reserva el total en tu cupo, pero solo cobra cada cuota en su corte. Lo que
              falta por facturar no cuenta en lo que debes pagar ahora. En las cuotas con intereses,
              el interés de cada cuota se suma a tu deuda cuando el banco la factura.
            </p>
            <Link
              href="/app/deudas/compromisos"
              className="mt-1 inline-flex min-h-10 items-center text-sm font-medium underline underline-offset-4"
            >
              Ver cuánto pagarás cada mes
            </Link>
          </div>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {openPlans.map(({ plan, progress, split }, i) => {
              const card = cardById.get(plan.card_id);
              const currency = card?.currency ?? 'USD';
              return (
                <div
                  key={plan.id}
                  className={`flex flex-wrap items-center gap-3 px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}
                >
                  <div className="min-w-0 flex-1 basis-full sm:basis-0">
                    <p className="truncate font-medium">{plan.description}</p>
                    <OwnershipBadge split={split} />
                    <p className="text-xs text-muted-foreground">
                      {card ? `${card.bank_name} ${card.card_name} · ` : ''}
                      {plan.installments_count} cuotas de {money(plan.installment_amount, currency)}{' '}
                      {plan.interest_rate_annual > 0
                        ? `al ${plan.interest_rate_annual} % anual`
                        : 'a tasa cero'}{' '}
                      · {progress.billed} de {plan.installments_count} facturadas
                    </p>
                    {plan.interest_rate_annual > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Intereses: {money(planInterest(plan, today).billed, currency)} facturados ·{' '}
                        {money(planInterest(plan, today).pending, currency)} por facturar
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Próxima cuota:{' '}
                      {progress.next_billing_date ? longDate(progress.next_billing_date) : '—'}
                      {progress.next_amount !== null
                        ? ` (${money(progress.next_amount, currency)})`
                        : ''}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono text-sm">
                      {money(scopedAmount(split, scope), currency)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {plan.interest_rate_annual > 0 ? 'de capital por facturar' : 'por facturar'}
                    </p>
                  </div>
                  {(plan.interest_rate_annual === 0 || progress.billed === 0) && (
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/app/tarjetas/planes/${plan.id}/editar`}>Editar cuotas</Link>
                    </Button>
                  )}
                  <form action={cancelInstallmentPlanAction}>
                    <input type="hidden" name="plan_id" value={plan.id} />
                    <Button type="submit" variant="ghost" size="sm" className="text-ff-red">
                      Cancelar cuotas
                    </Button>
                  </form>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
