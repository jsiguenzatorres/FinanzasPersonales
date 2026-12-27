import Link from 'next/link';
import { Card, CardContent } from '@flowfinance/ui';
import {
  TrendingUp,
  RefreshCw,
  CreditCard,
  Repeat,
  TrendingDown,
  BadgePercent,
  HandCoins,
  Target,
  CalendarClock,
} from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import {
  getUpcomingCalendarEvents,
  scopeEvents,
  type CalendarEventType,
} from '@/lib/calendar/aggregate';
import { OwnershipBadge, ScopeTabs, SplitLine } from '@/components/debts/ownership';
import { SCOPE_LABELS, parseScope } from '@/lib/debts/scope';
import { ExportButton } from '@/components/export-button';
import type { Report } from '@/lib/reports/types';

const TYPE_LABELS: Record<CalendarEventType, string> = {
  income: 'Ingreso esperado',
  recurring: 'Movimiento fijo',
  card_payment: 'Pago de tarjeta',
  subscription: 'Suscripción',
  debt: 'Pago de deuda',
  loan_portfolio: 'Cuota de préstamo con interés',
  family_loan: 'Préstamo familiar',
  goal_deadline: 'Fecha límite de meta',
};

const TYPE_META: Record<CalendarEventType, { icon: typeof TrendingUp; tint: string; color: string }> = {
  income: { icon: TrendingUp, tint: 'bg-ff-green/10', color: 'text-ff-green' },
  recurring: { icon: RefreshCw, tint: 'bg-muted', color: 'text-muted-foreground' },
  card_payment: { icon: CreditCard, tint: 'bg-ff-red/10', color: 'text-ff-red' },
  subscription: { icon: Repeat, tint: 'bg-ff-yellow/10', color: 'text-ff-yellow' },
  debt: { icon: TrendingDown, tint: 'bg-ff-red/10', color: 'text-ff-red' },
  loan_portfolio: { icon: BadgePercent, tint: 'bg-ff-green/10', color: 'text-ff-green' },
  family_loan: { icon: HandCoins, tint: 'bg-ff-green/10', color: 'text-ff-green' },
  goal_deadline: { icon: Target, tint: 'bg-ff-blue/10', color: 'text-ff-blue' },
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ de?: string }>;
}) {
  const scope = parseScope((await searchParams).de);
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const allEvents = await getUpcomingCalendarEvents(supabase, user!.id);
  const hasFamily = allEvents.some((e) => e.type === 'family_loan' || (e.split?.family ?? 0) > 0);
  const events = scopeEvents(allEvents, scope);

  const byDate = new Map<string, typeof events>();
  for (const event of events) {
    (byDate.get(event.date) ?? byDate.set(event.date, []).get(event.date)!).push(event);
  }

  const report: Report = {
    title: 'Calendario financiero',
    fileName: 'calendario',
    subtitle: `Próximos 60 días${hasFamily ? ` · ${SCOPE_LABELS[scope]}` : ''}`,
    tables: [
      {
        title: 'Próximos pagos y cobros',
        currency: 'USD',
        columns: [
          { label: 'Fecha', type: 'date' },
          { label: 'Concepto', type: 'text' },
          { label: 'Tipo', type: 'text' },
          ...(hasFamily ? [{ label: 'Para', type: 'text' as const }] : []),
          { label: 'Monto', type: 'money' },
        ],
        // Sin total: mezcla lo que entra con lo que sale.
        rows: events.map((event) => ({
          currency: event.currency,
          cells: [
            event.date,
            event.title,
            TYPE_LABELS[event.type],
            ...(hasFamily ? [event.split?.people.map((p) => p.name).join(', ') ?? ''] : []),
            event.amount,
          ],
        })),
      },
    ],
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Calendario Financiero</h1>
          <p className="text-sm text-muted-foreground">Todo lo que se viene en los próximos 60 días</p>
        </div>
        {events.length > 0 && <ExportButton report={report} />}
      </div>

      {(hasFamily || scope !== 'all') && <ScopeTabs path="/app/calendario" scope={scope} />}

      {events.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-blue/10">
              <CalendarClock className="h-6 w-6 text-ff-blue" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">
              {scope === 'family'
                ? 'No hay pagos ni cobros de familiares o amigos en los próximos 60 días.'
                : 'No hay nada programado en los próximos 60 días — ingresos esperados, cobros, pagos de deuda y fechas límite de metas aparecerán aquí.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {Array.from(byDate.entries()).map(([date, dayEvents], groupIdx) => (
            <div
              key={date}
              className="animate-fade-in-up"
              style={{ animationDelay: `${Math.min(groupIdx * 50, 400)}ms` }}
            >
              <p className="mb-2 px-1 text-sm font-medium capitalize text-muted-foreground">
                {new Date(`${date}T00:00:00`).toLocaleDateString('es-SV', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
              </p>
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                {dayEvents.map((event, i) => {
                  const meta = TYPE_META[event.type];
                  const Icon = meta.icon;
                  return (
                    <Link
                      key={i}
                      href={event.href}
                      className={`flex items-center gap-3 px-4 py-3 transition-colors hover:bg-landing-terracotta/5 active:bg-landing-terracotta/10 ${
                        i > 0 ? 'border-t border-border' : ''
                      }`}
                    >
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${meta.tint}`}>
                        <Icon className={`h-4 w-4 ${meta.color}`} aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{event.title}</p>
                        <p className="text-xs text-muted-foreground">{TYPE_LABELS[event.type]}</p>
                        {event.split && event.split.family > 0 && (
                          <>
                            <OwnershipBadge split={event.split} />
                            {scope === 'all' && event.amount !== null && (
                              <SplitLine split={event.split} currency={event.currency} />
                            )}
                          </>
                        )}
                      </div>
                      {event.amount !== null && (
                        <p className={`shrink-0 font-mono text-sm ${meta.color}`}>
                          {new Intl.NumberFormat('es-SV', { style: 'currency', currency: event.currency }).format(
                            event.amount,
                          )}
                        </p>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
