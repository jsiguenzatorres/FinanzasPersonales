import Link from 'next/link';
import { Button, Card, CardContent } from '@flowfinance/ui';
import {
  Landmark,
  PiggyBank,
  Banknote,
  CreditCard,
  TrendingUp,
  Smartphone,
  ArrowLeftRight,
  Layers,
  Wallet,
} from 'lucide-react';
import { ExportButton } from '@/components/export-button';
import { tableWithTotals, totalKpis } from '@/lib/reports/rows';
import type { Report } from '@/lib/reports/types';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { postDueRepeats } from '@/lib/repeats/post';
import { todayIn } from '@flowfinance/shared/utils';
import { archiveAccountAction, deleteAccountAction } from '@/lib/accounts/actions';
import { maskAccountCode } from '@/lib/accounts/account-code';
import { AnimatedNumber } from '@/components/animated-number';

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  checking: 'Cuenta corriente',
  savings: 'Ahorro',
  cash: 'Efectivo',
  credit_card: 'Tarjeta de crédito',
  investment: 'Inversión',
  digital_wallet: 'Billetera digital',
  fx: 'Divisas',
  virtual: 'Bolsillo virtual',
};

const ACCOUNT_TYPE_META: Record<string, { icon: typeof Landmark; tint: string; iconColor: string }> = {
  checking: { icon: Landmark, tint: 'bg-ff-blue/10', iconColor: 'text-ff-blue' },
  savings: { icon: PiggyBank, tint: 'bg-ff-green/10', iconColor: 'text-ff-green' },
  cash: { icon: Banknote, tint: 'bg-ff-green/10', iconColor: 'text-ff-green' },
  credit_card: { icon: CreditCard, tint: 'bg-ff-red/10', iconColor: 'text-ff-red' },
  investment: { icon: TrendingUp, tint: 'bg-ff-purple/10', iconColor: 'text-ff-purple' },
  digital_wallet: { icon: Smartphone, tint: 'bg-ff-blue/10', iconColor: 'text-ff-blue' },
  fx: { icon: ArrowLeftRight, tint: 'bg-ff-orange/10', iconColor: 'text-ff-orange' },
  virtual: { icon: Layers, tint: 'bg-ff-purple/10', iconColor: 'text-ff-purple' },
};

export default async function AccountsPage() {
  const supabase = await createSupabaseServerClient();
  await postDueRepeats(supabase, todayIn(null));
  const { data: accounts } = await supabase
    .from('accounts')
    .select('*')
    .eq('is_archived', false)
    .order('created_at', { ascending: true });

  const buildReport = (rows: NonNullable<typeof accounts>): Report => {
    const table = tableWithTotals(
      {
        title: 'Cuentas',
        columns: [
          { label: 'Cuenta', type: 'text' },
          { label: 'Tipo', type: 'text' },
          { label: 'Banco', type: 'text' },
          { label: 'Código', type: 'text' },
          { label: 'Saldo', type: 'money' },
        ],
        rows: rows.map((a) => ({
          currency: a.currency,
          cells: [
            a.name,
            ACCOUNT_TYPE_LABELS[a.type] ?? a.type,
            a.bank_name,
            maskAccountCode(a.account_number_mask),
            a.balance,
          ],
        })),
      },
      [4],
    );
    return {
      title: 'Cuentas',
      fileName: 'cuentas',
      kpis: totalKpis('Saldo total', table, 4),
      tables: [table],
    };
  };
  const report = accounts?.length ? buildReport(accounts) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Cuentas</h1>
        <div className="flex shrink-0 gap-2">
          {report && <ExportButton report={report} />}
          <Button asChild>
            <Link href="/app/cuentas/nueva">+ Nueva cuenta</Link>
          </Button>
        </div>
      </div>


      {!accounts || accounts.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full animate-empty-breathe bg-ff-blue/10">
              <Wallet className="h-6 w-6 text-ff-blue" aria-hidden="true" />
            </div>
            <p className="text-muted-foreground">
              Aún no tienes cuentas. Crea la primera para empezar a registrar tus finanzas.
            </p>
            <Button asChild size="sm" className="mt-1">
              <Link href="/app/cuentas/nueva">+ Nueva cuenta</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((account, i) => {
            const meta = ACCOUNT_TYPE_META[account.type] ?? ACCOUNT_TYPE_META.checking!;
            const Icon = meta.icon;
            const isNegative = account.balance < 0;
            const codigo = maskAccountCode(account.account_number_mask);
            return (
              <Card
                key={account.id}
                className="animate-fade-in-up transition-all duration-200 hover:-translate-y-0.5 hover:border-landing-terracotta/50"
                style={{ animationDelay: `${Math.min(i * 40, 400)}ms` }}
              >
                <CardContent className="space-y-3 py-5">
                  <div className="flex items-center gap-3">
                    <div
                      className={`relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[10px] ${meta.tint}`}
                    >
                      <Icon className={`h-5 w-5 ${meta.iconColor}`} aria-hidden="true" />
                      {(account.type === 'savings' || account.type === 'cash') && (
                        <span className="animate-coin-drop absolute top-0.5 h-1.5 w-1.5 rounded-full bg-landing-gold" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{account.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {ACCOUNT_TYPE_LABELS[account.type] ?? account.type}
                        {account.bank_name ? ` · ${account.bank_name}` : ''}
                        {codigo ? ` · ${codigo}` : ''}
                      </p>
                    </div>
                  </div>

                  <p className={`font-mono text-xl ${isNegative ? 'text-ff-red' : 'text-ff-green'}`}>
                    <AnimatedNumber value={account.balance} format={{ kind: 'currency', currency: account.currency }} />
                  </p>

                  <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/app/cuentas/${account.id}/cuadrar`}>Cuadrar saldo</Link>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/app/cuentas/${account.id}/conciliar`}>Conciliar</Link>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/app/cuentas/${account.id}/editar`}>Editar</Link>
                    </Button>
                    <form action={archiveAccountAction}>
                      <input type="hidden" name="account_id" value={account.id} />
                      <Button type="submit" variant="ghost" size="sm">
                        Archivar
                      </Button>
                    </form>
                    <form action={deleteAccountAction}>
                      <input type="hidden" name="account_id" value={account.id} />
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
    </div>
  );
}
