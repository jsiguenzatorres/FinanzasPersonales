import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@flowfinance/ui';
import { Scale } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { undoAdjustmentAction } from '@/lib/accounts/reconcile-actions';
import { ADJUSTMENT_REFERENCE } from '@/lib/accounts/reconcile';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';
import { withoutHidden } from '@/lib/categories/rules';
import { ReconcileForm } from './reconcile-form';

export default async function ReconcileAccountPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: account } = await supabase
    .from('accounts')
    .select('id, name, currency, balance')
    .eq('id', id)
    .eq('is_archived', false)
    .maybeSingle();
  if (!account) notFound();

  const [{ data: adjustments }, { data: categoryRows }, hidden, names] = await Promise.all([
    supabase
      .from('transactions')
      .select('id, kind, amount, transaction_date, notes')
      .eq('account_id', id)
      .eq('reference', ADJUSTMENT_REFERENCE)
      .is('deleted_at', null)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('categories').select('id, name, parent_id').is('archived_at', null),
    fetchHiddenCategoryIds(supabase),
    fetchCategoryNameOverrides(supabase),
  ]);
  const renamed = applyCategoryNames(categoryRows ?? [], names);
  const groupName = new Map(renamed.map((c) => [c.id, c.name]));
  const categories = withoutHidden(renamed, hidden)
    .filter((c) => c.parent_id)
    .map((c) => ({ id: c.id, name: c.name, group: groupName.get(c.parent_id!) ?? 'Otros' }));

  const fmt = (n: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: account.currency }).format(n);

  return (
    <div className="mx-auto max-w-md space-y-6" data-show-amounts="">
      <Link href="/app/cuentas" className="text-sm text-muted-foreground hover:underline">
        ← Cuentas
      </Link>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <Scale className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle>Cuadrar saldo</CardTitle>
          <CardDescription>
            {account.name}: deja el saldo de la app igual al que tienes de verdad.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ReconcileForm
            key={account.balance}
            adjustmentId={randomUUID()}
            account={account}
            categories={categories}
          />
        </CardContent>
      </Card>

      {adjustments && adjustments.length > 0 && (
        <Card>
          <CardContent className="space-y-3 py-5">
            <p className="text-sm font-medium">Últimos ajustes</p>
            <ul className="space-y-3">
              {adjustments.map((a) => (
                <li key={a.id} className="flex items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono">
                      {a.kind === 'adjustment' ? '+' : '−'}
                      {fmt(a.amount)}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {a.transaction_date}
                      {a.notes ? ` · ${a.notes}` : ''}
                    </span>
                  </span>
                  <form action={undoAdjustmentAction}>
                    <input type="hidden" name="account_id" value={account.id} />
                    <input type="hidden" name="adjustment_id" value={a.id} />
                    <Button type="submit" variant="ghost" size="sm">
                      Deshacer
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Si después encuentras y registras el movimiento que faltaba, deshaz el ajuste para no
              contarlo dos veces.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
