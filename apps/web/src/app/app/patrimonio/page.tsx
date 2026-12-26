import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { LineChart, Wallet, TrendingDown, ArrowUp, ArrowDown } from 'lucide-react';
import { DebtReport } from '@/components/debts/debt-report';
import { ExportButton } from '@/components/export-button';
import { DEBT_KIND_META, loadDebtOverview } from '@/lib/debts/overview';
import type { Report, ReportRow } from '@/lib/reports/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { takeSnapshotAction } from '@/lib/net-worth/actions';
import { historyPoints } from '@/lib/net-worth/history';
import { ensureWeeklySnapshot } from '@/lib/net-worth/snapshot';
import { NetWorthHistory } from '@/components/net-worth-history';
import { todayIn } from '@flowfinance/shared/utils';
import { AnimatedNumber } from '@/components/animated-number';

interface AssetsBreakdown {
  cash: number;
  manual: number;
  investments: number;
  receivables: number;
}

interface LiabilitiesBreakdown {
  credit_cards: number;
  overdrafts: number;
  manual: number;
  personal_debts: number;
}

export default async function NetWorthPage() {
  const supabase = await createSupabaseServerClient();

  const { data: netWorth } = await supabase.from('v_net_worth_current').select('*').single();

  const today = todayIn(null);
  if (netWorth?.user_id) await ensureWeeklySnapshot(supabase, netWorth.user_id, today);

  // Un año de guardados semanales más los hechos a mano cabe de sobra.
  const { data: snapshots } = await supabase
    .from('net_worth_snapshots')
    .select('snapshot_date, total_assets, total_liabilities, net_worth, currency')
    .order('snapshot_date', { ascending: false })
    .limit(400);

  const currency = netWorth?.currency ?? 'USD';
  const fmt = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency }).format(n);

  const overview = netWorth?.user_id
    ? await loadDebtOverview(supabase, netWorth.user_id, currency)
    : null;

  const totalAssets = netWorth?.total_assets ?? 0;
  const totalLiabilities = netWorth?.total_liabilities ?? 0;
  const netWorthValue = netWorth?.net_worth ?? 0;

  const assetsBreakdown = (netWorth?.assets_breakdown as unknown as AssetsBreakdown | null) ?? {
    cash: 0,
    manual: 0,
    investments: 0,
    receivables: 0,
  };
  const liabilitiesBreakdown = (netWorth?.liabilities_breakdown as unknown as LiabilitiesBreakdown | null) ?? {
    credit_cards: 0,
    overdrafts: 0,
    manual: 0,
    personal_debts: 0,
  };

  const history = historyPoints(snapshots ?? [], today, currency);
  // El cambio se mide contra el último guardado de un día anterior.
  const previous = history.filter((point) => point.date < today).at(-1);
  const delta = previous ? netWorthValue - previous.net : null;

  const lines = (entries: [string, number][]): ReportRow[] =>
    entries.filter(([, value]) => value !== 0).map(([name, value]) => ({ level: 1, cells: [name, value] }));
  const report: Report = {
    title: 'Patrimonio neto',
    fileName: 'patrimonio',
    kpis: [
      { label: 'Patrimonio neto', value: netWorthValue, type: 'money', currency },
      { label: 'Activos', value: totalAssets, type: 'money', currency },
      { label: 'Pasivos', value: totalLiabilities, type: 'money', currency },
    ],
    tables: [
      {
        title: 'Activos y pasivos',
        currency,
        columns: [
          { label: 'Concepto', type: 'text' },
          { label: 'Monto', type: 'money' },
        ],
        rows: [
          { kind: 'group', cells: ['Activos', totalAssets] },
          ...lines([
            ['Efectivo y cuentas', assetsBreakdown.cash],
            ['Activos manuales', assetsBreakdown.manual],
            ['Inversiones', assetsBreakdown.investments],
            ['Préstamos por cobrar', assetsBreakdown.receivables],
          ]),
          { kind: 'group', cells: ['Pasivos', totalLiabilities] },
          ...lines([
            ['Tarjetas de crédito', liabilitiesBreakdown.credit_cards],
            ['Sobregiros', liabilitiesBreakdown.overdrafts],
            ['Pasivos manuales', liabilitiesBreakdown.manual],
            ['Créditos y préstamos', liabilitiesBreakdown.personal_debts],
          ]),
          { kind: 'total', cells: ['Patrimonio neto', netWorthValue] },
        ],
      },
      ...(history.length > 0
        ? [
            {
              title: 'Evolución de los últimos 12 meses',
              currency,
              columns: [
                { label: 'Fecha', type: 'text' as const },
                { label: 'Activos', type: 'money' as const },
                { label: 'Pasivos', type: 'money' as const },
                { label: 'Patrimonio neto', type: 'money' as const },
              ],
              rows: history.map((p) => ({ cells: [p.date, p.assets, p.liabilities, p.net] })),
            },
          ]
        : []),
      ...(overview && overview.total.family > 0
        ? [
            {
              title: 'De quién es lo que debes',
              currency,
              columns: [
                { label: 'Tipo de deuda', type: 'text' as const },
                { label: 'Propio', type: 'money' as const },
                { label: 'De familiares o amigos', type: 'money' as const },
                { label: 'Total', type: 'money' as const },
              ],
              rows: [
                ...overview.rows.map(({ kind, split }) => ({
                  cells: [DEBT_KIND_META[kind].label, split.own, split.family, split.total],
                })),
                {
                  kind: 'total' as const,
                  cells: ['Total', overview.total.own, overview.total.family, overview.total.total],
                },
              ],
            },
          ]
        : []),
    ],
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Patrimonio Neto</h1>
        <div className="flex shrink-0 items-center gap-2">
          <ExportButton report={report} />
          <form action={takeSnapshotAction}>
            <Button type="submit" variant="outline" size="sm" className="h-10">
              Guardar hoy
            </Button>
          </form>
        </div>
      </div>


      <Card className="animate-fade-in-up">
        <CardContent className="py-8 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-ff-green/10">
            <LineChart className={`h-5 w-5 ${netWorthValue >= 0 ? 'text-ff-green' : 'text-ff-red'}`} aria-hidden="true" />
          </div>
          <p className="text-sm text-muted-foreground">Patrimonio neto</p>
          <p className={`font-mono text-4xl ${netWorthValue >= 0 ? 'text-ff-green' : 'text-ff-red'}`}>
            <AnimatedNumber value={netWorthValue} format={{ kind: 'currency', currency }} />
          </p>
          {delta !== null && previous ? (
            <div className="mt-2 flex items-center justify-center gap-2">
              <span
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                  delta >= 0 ? 'bg-ff-green/10 text-ff-green' : 'bg-ff-red/10 text-ff-red'
                }`}
              >
                {delta >= 0 ? (
                  <ArrowUp className="h-3 w-3 animate-arrow-bounce" aria-hidden="true" />
                ) : (
                  <ArrowDown className="h-3 w-3" aria-hidden="true" />
                )}
                {fmt(Math.abs(delta))}
              </span>
              <span className="text-xs text-muted-foreground">
                desde el {previous.date}
              </span>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              La evolución aparece a partir del segundo día guardado
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="animate-fade-in-up border-t-[3px] border-t-ff-green" style={{ animationDelay: '60ms' }}>
          <CardContent className="py-5">
            <div className="mb-2 flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-ff-green/10">
                <Wallet className="h-4 w-4 text-ff-green" aria-hidden="true" />
              </div>
              <p className="text-sm text-muted-foreground">Activos</p>
            </div>
            <p className="font-mono text-xl text-ff-green">{fmt(totalAssets)}</p>
            <div className="mt-3 space-y-1 text-xs text-muted-foreground">
              <p>Efectivo / Cuentas: {fmt(assetsBreakdown.cash)}</p>
              <p>Activos manuales: {fmt(assetsBreakdown.manual)}</p>
              {assetsBreakdown.investments > 0 && <p>Inversiones: {fmt(assetsBreakdown.investments)}</p>}
              {assetsBreakdown.receivables > 0 && (
                <p>Préstamos por cobrar: {fmt(assetsBreakdown.receivables)}</p>
              )}
            </div>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link href="/app/patrimonio/activos">Gestionar activos manuales</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="animate-fade-in-up border-t-[3px] border-t-ff-red" style={{ animationDelay: '100ms' }}>
          <CardContent className="py-5">
            <div className="mb-2 flex items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-ff-red/10">
                <TrendingDown className="h-4 w-4 text-ff-red" aria-hidden="true" />
              </div>
              <p className="text-sm text-muted-foreground">Pasivos</p>
            </div>
            <p className="font-mono text-xl text-ff-red">{fmt(totalLiabilities)}</p>
            <div className="mt-3 space-y-1 text-xs text-muted-foreground">
              <p>Tarjetas de crédito: {fmt(liabilitiesBreakdown.credit_cards)}</p>
              <p>Sobregiros: {fmt(liabilitiesBreakdown.overdrafts)}</p>
              <p>Pasivos manuales: {fmt(liabilitiesBreakdown.manual)}</p>
              {liabilitiesBreakdown.personal_debts > 0 && (
                <p>Créditos y préstamos: {fmt(liabilitiesBreakdown.personal_debts)}</p>
              )}
            </div>
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link href="/app/patrimonio/pasivos">Gestionar pasivos manuales</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="animate-fade-in-up" style={{ animationDelay: '140ms' }}>
        <CardContent className="py-5">
          <h2 className="mb-3 font-display text-lg">Últimos 12 meses</h2>
          {history.length > 1 ? (
            <NetWorthHistory points={history} currency={currency} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Se guarda un punto por semana cuando abres la app. La gráfica aparece cuando haya dos.
            </p>
          )}
        </CardContent>
      </Card>

      {overview && (overview.total.family > 0 || !overview.complete) && (
        <section className="space-y-3">
          <h2 className="font-display text-lg">De quién es lo que debes</h2>
          <DebtReport overview={overview} />
        </section>
      )}
    </div>
  );
}
