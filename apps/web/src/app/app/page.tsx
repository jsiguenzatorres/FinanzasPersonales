import { Suspense } from 'react';
import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import {
  Wallet,
  CreditCard,
  HandCoins,
  Target,
  Bell,
  ChevronRight,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { AssistantMark } from '@/components/finn/assistant-mark';
import { ShareAppButton } from '@/components/invite/share-button';
import { INVITE_MESSAGE, inviteUrl } from '@/lib/invite/link';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { postDueRepeats } from '@/lib/repeats/post';
import { computeDashboardAlerts, type DashboardAlert } from '@/lib/dashboard/alerts';
import { postDueInterest } from '@/lib/installments/interest';
import { AnimatedNumber } from '@/components/animated-number';
import { AnimatedRing } from '@/components/animated-ring';
import { NetWorthSparkline } from '@/components/net-worth-sparkline';
import { ensureWeeklySnapshot } from '@/lib/net-worth/snapshot';
import { ModuleCard } from '@/components/module-card';
import { WelcomeGuide } from '@/components/welcome-guide';
import { DebtReport } from '@/components/debts/debt-report';
import { loadDebtOverview } from '@/lib/debts/overview';
import { PanelSection, PanelSkeleton } from '@/components/panel/panel-section';
import { todayIn } from '@flowfinance/shared/utils';
import { rolloverTotal } from '@/lib/budgets/rollover';
import { DailySummary } from '@/components/finn/daily-summary';

const ALERT_STYLES: Record<DashboardAlert['severity'], { bg: string; border: string; icon: string }> = {
  critical: { bg: 'bg-ff-red/10', border: 'border-ff-red/25', icon: 'text-ff-red' },
  warning: { bg: 'bg-ff-yellow/10', border: 'border-ff-yellow/25', icon: 'text-ff-yellow' },
  info: { bg: 'bg-card', border: 'border-border', icon: 'text-muted-foreground' },
};

export default async function AppHomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user!.id;

  const { data: profile } = await supabase
    .from('users')
    .select('display_name, country, currency_default, timezone, onboarding_done')
    .eq('id', userId)
    .single();

  const currency = profile?.currency_default ?? 'USD';
  const fmt = (n: number) => new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);

  const today = todayIn(profile?.timezone);
  const panelQuery = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([key, value]) =>
      [value ?? []].flat().map((v): [string, string] => [key, v]),
    ),
  ).toString();

  // El interés que el banco facturó en el último corte se registra ANTES de leer deudas y patrimonio.
  // Igual con los movimientos fijos que ya vencieron.
  await Promise.all([postDueInterest(supabase, today), postDueRepeats(supabase, today)]);

  // Un punto por semana en el historial de patrimonio.
  await ensureWeeklySnapshot(supabase, userId, today);

  const [
    alerts,
    { data: netWorth },
    { data: recentSnapshots },
    { data: liquidAccounts },
    { data: cardsDebt },
    { data: activeBudget },
    { data: activeLoans },
    { data: activeGoals },
  ] = await Promise.all([
    computeDashboardAlerts(supabase, userId, today, profile?.country),
    supabase.from('v_net_worth_current').select('net_worth').eq('user_id', userId).single(),
    supabase
      .from('net_worth_snapshots')
      .select('net_worth, snapshot_date')
      .eq('user_id', userId)
      .order('snapshot_date', { ascending: false })
      .limit(6),
    supabase
      .from('accounts')
      .select('balance')
      .eq('user_id', userId)
      .eq('is_archived', false)
      .in('type', ['checking', 'savings', 'cash', 'digital_wallet']),
    supabase
      .from('credit_cards')
      .select('current_balance')
      .eq('user_id', userId)
      .eq('status', 'active')
      .eq('card_type', 'credit'),
    supabase
      .from('budgets')
      .select('id, total_allocated')
      .eq('user_id', userId)
      .lte('period_start', today)
      .gte('period_end', today)
      .maybeSingle(),
    supabase.from('family_loans').select('balance').eq('user_id', userId).eq('status', 'active'),
    supabase
      .from('goals')
      .select('current_amount, target_amount')
      .eq('user_id', userId)
      .eq('status', 'active')
      .is('deleted_at', null),
  ]);

  const liquidBalance = (liquidAccounts ?? []).reduce((sum, a) => sum + a.balance, 0);
  const totalCardDebt = (cardsDebt ?? []).reduce((sum, c) => sum + c.current_balance, 0);
  const sparklinePoints = (recentSnapshots ?? [])
    .map((s) => ({ date: s.snapshot_date, value: s.net_worth ?? 0 }))
    .reverse();
  const lastSnapshot = recentSnapshots?.[0];
  const netWorthDelta = lastSnapshot ? (netWorth?.net_worth ?? 0) - (lastSnapshot.net_worth ?? 0) : null;
  const totalLoansPending = (activeLoans ?? []).reduce((sum, l) => sum + l.balance, 0);
  const goalsSaved = (activeGoals ?? []).reduce((sum, g) => sum + g.current_amount, 0);
  const goalsCount = (activeGoals ?? []).length;

  let budgetExecutionPct: number | null = null;
  if (activeBudget) {
    const { data: budgetCats } = await supabase
      .from('budget_categories')
      .select('spent_amount, rollover_amount')
      .eq('budget_id', activeBudget.id);
    const spent = (budgetCats ?? []).reduce((sum, c) => sum + c.spent_amount, 0);
    const limit = activeBudget.total_allocated + rolloverTotal(budgetCats ?? []);
    budgetExecutionPct = limit > 0 ? (spent / limit) * 100 : 0;
  }

  return (
    <div className="space-y-4">
      {/* ── Encabezado ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl">Hola, {profile?.display_name ?? user?.email}</h1>
          <p className="text-sm text-muted-foreground">
            {new Date().toLocaleDateString('es-SV', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <ShareAppButton url={inviteUrl()} message={INVITE_MESSAGE} />
        </div>
        <Link
          href="/app/finn"
          className="shrink-0 rounded-full transition-transform duration-150 hover:scale-105 active:scale-95"
          aria-label="Hablar con MiCartera"
        >
          <AssistantMark size={44} />
        </Link>
      </div>

      {profile && !profile.onboarding_done && (
        <Suspense fallback={null}>
          <WelcomeGuide userId={userId} />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <DailySummary userId={userId} today={today} currency={currency} />
      </Suspense>

      {/* ── Qué necesita tu atención hoy ────────────────────────────── */}
      {alerts.length > 0 && (
        <div className="animate-fade-in-up space-y-2" style={{ animationDelay: '0ms' }}>
          {alerts.map((alert, i) => {
            const style = ALERT_STYLES[alert.severity];
            return (
              <Link
                key={i}
                href={alert.actionHref}
                className={`group flex items-center justify-between rounded-xl border ${style.border} ${style.bg} px-4 py-3 transition-colors hover:bg-landing-terracotta/5 active:bg-landing-terracotta/10`}
              >
                <p className="flex items-center gap-2 text-sm">
                  <Bell className={`h-4 w-4 shrink-0 ${style.icon}`} aria-hidden="true" />
                  {alert.title}
                </p>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            );
          })}
        </div>
      )}

      {/* ── Héroe: patrimonio neto + anillo de presupuesto ──────────── */}
      <div className="grid gap-4 sm:grid-cols-[1.6fr_1fr]">
        <Card className="animate-fade-in-up" style={{ animationDelay: '60ms' }}>
          <CardContent className="py-6">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Patrimonio neto</p>
            <p
              className={`font-mono text-4xl ${(netWorth?.net_worth ?? 0) >= 0 ? 'text-ff-green' : 'text-ff-red'}`}
            >
              <AnimatedNumber value={netWorth?.net_worth ?? 0} format={{ kind: 'currency', currency }} />
            </p>
            {netWorthDelta !== null && (
              <div className="mt-2 flex items-center gap-2">
                <span
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                    netWorthDelta >= 0 ? 'bg-ff-green/10 text-ff-green' : 'bg-ff-red/10 text-ff-red'
                  }`}
                >
                  {netWorthDelta >= 0 ? (
                    <ArrowUp className="h-3 w-3 animate-arrow-bounce" aria-hidden="true" />
                  ) : (
                    <ArrowDown className="h-3 w-3" aria-hidden="true" />
                  )}
                  {fmt(Math.abs(netWorthDelta))}
                </span>
                <span className="text-xs text-muted-foreground">desde el último snapshot</span>
              </div>
            )}
            <NetWorthSparkline points={sparklinePoints} />
          </CardContent>
        </Card>

        <Card className="animate-fade-in-up" style={{ animationDelay: '100ms' }}>
          <CardContent className="flex h-full flex-col items-center justify-center py-6">
            {budgetExecutionPct !== null ? (
              <>
                <AnimatedRing percent={budgetExecutionPct} />
                <p className="mt-4 text-center text-xs text-muted-foreground">presupuesto ejecutado</p>
              </>
            ) : (
              <>
                <p className="text-center text-sm text-muted-foreground">Sin presupuesto activo</p>
                <Button asChild variant="outline" size="sm" className="mt-3">
                  <Link href="/app/presupuesto/nuevo">Crear presupuesto</Link>
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Panel: cifras, viñetas, gráficos y resumen con los mismos filtros ── */}
      <Suspense fallback={<PanelSkeleton />}>
        <PanelSection userId={userId} currency={currency} today={today} query={panelQuery} />
      </Suspense>

      {/* ── Lo que se debe: propio y de familiares o amigos ─────────── */}
      <Suspense fallback={null}>
        <DebtSection userId={userId} currency={currency} />
      </Suspense>

      <Suspense fallback={null}>
        <EarlyAccess userId={userId} />
      </Suspense>

      {/* ── Módulos (bento grid) ─────────────────────────────────────── */}
      <div
        className="grid animate-fade-in-up grid-cols-2 gap-3 sm:grid-cols-4"
        style={{ animationDelay: '270ms' }}
      >
        <ModuleCard
          href="/app/cuentas"
          icon={Wallet}
          tint="blue"
          label="Liquidez disponible"
          value={fmt(liquidBalance)}
          valueClass="text-ff-green"
        />
        <ModuleCard
          href="/app/tarjetas"
          icon={CreditCard}
          tint="red"
          label="Deuda en tarjetas"
          value={fmt(totalCardDebt)}
          valueClass={totalCardDebt > 0 ? 'text-ff-red' : 'text-ff-green'}
        />
        {totalLoansPending > 0 && (
          <ModuleCard
            href="/app/prestamos"
            icon={HandCoins}
            tint="yellow"
            label="Préstamos activos"
            value={fmt(totalLoansPending)}
            valueClass="text-ff-yellow"
          />
        )}
        {goalsCount > 0 && (
          <ModuleCard
            href="/app/metas"
            icon={Target}
            tint="green"
            label={`Metas activas (${goalsCount})`}
            value={`${fmt(goalsSaved)} de avance`}
            valueClass="text-ff-green"
          />
        )}
      </div>

      {/* ── CTA a MiCartera ───────────────────────────────────────────────── */}
      <Link
        href="/app/finn"
        className="animate-fade-in-up flex items-center justify-between rounded-xl bg-landing-forest px-5 py-4 transition-all duration-150 hover:opacity-90 active:scale-[0.99]"
        style={{ animationDelay: '320ms' }}
      >
        <div className="flex items-center gap-3">
          <AssistantMark size={44} />
          <div>
            <p className="text-sm font-medium text-landing-cream">¿Dudas sobre tus finanzas?</p>
            <p className="text-xs text-landing-cream/70">
              Pregúntale a MiCartera — conoce tus datos reales, no respuestas genéricas.
            </p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-landing-terracotta px-4 py-2 text-xs font-medium text-landing-cream">
          Hablar con MiCartera
        </span>
      </Link>
    </div>
  );
}

/** Invita a la encuesta del acceso anticipado hasta que se responda. */
async function EarlyAccess({ userId }: { userId: string }) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('plan_feedback').select('user_id').eq('user_id', userId).maybeSingle();
  if (data || error) return null;
  return (
    <Link
      href="/app/plan"
      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm"
    >
      <span>
        <span className="font-medium">Acceso anticipado.</span>{' '}
        <span className="text-muted-foreground">Cuéntanos si pagarías por Plus.</span>
      </span>
      <span className="shrink-0 text-ff-blue">Responder</span>
    </Link>
  );
}

/** Solo aparece si hay algo de familiares: sin eso, no hay nada que separar. */
async function DebtSection({ userId, currency }: { userId: string; currency: string }) {
  const supabase = await createSupabaseServerClient();
  const overview = await loadDebtOverview(supabase, userId, currency);
  return overview.total.family > 0 ? <DebtReport overview={overview} /> : null;
}
