import Link from 'next/link';
import { todayIn } from '@flowfinance/shared/utils';
import { withAccountLabels } from '@/lib/accounts/account-code';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchHiddenCategoryIds } from '@/lib/categories/hidden';
import { applyCategoryNames, fetchCategoryNameOverrides } from '@/lib/categories/names';
import { withoutHidden } from '@/lib/categories/rules';
import { cardOptionLabel } from '@/lib/credit-cards/movement';
import { merchantKey } from '@/lib/import/movements';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { ImportWizard } from './import-wizard';
import { RecentImports, type RecentImport } from './recent-imports';

const PAGE = 1000;

export default async function ImportMovementsPage() {
  const supabase = await createSupabaseServerClient();
  const [
    { data: accounts },
    { data: cards },
    { data: categoryRows },
    { data: groups },
    hidden,
    names,
    incomeTypes,
    { data: history },
    { data: imported },
  ] = await Promise.all([
    supabase
      .from('accounts')
      .select('id, name, currency, account_number_mask')
      .eq('is_archived', false)
      .order('created_at'),
    supabase
      .from('credit_cards')
      .select('id, bank_name, card_name, currency, card_type')
      .eq('status', 'active')
      .order('created_at'),
    supabase
      .from('categories')
      .select('id, name, parent_id')
      .is('archived_at', null)
      .not('parent_id', 'is', null),
    supabase.from('categories').select('id, name').is('parent_id', null),
    fetchHiddenCategoryIds(supabase),
    fetchCategoryNameOverrides(supabase),
    fetchCatalogOptions(supabase, 'income_type'),
    supabase
      .from('transactions')
      .select('merchant_name, category_id')
      .not('merchant_name', 'is', null)
      .not('category_id', 'is', null)
      .is('deleted_at', null)
      .order('transaction_date', { ascending: false })
      .limit(PAGE),
    supabase
      .from('transactions')
      .select('reference, created_at')
      .eq('capture_source', 'csv_import')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(PAGE),
  ]);

  const groupNames = new Map(applyCategoryNames(groups ?? [], names).map((g) => [g.id, g.name]));
  const categories = applyCategoryNames(withoutHidden(categoryRows ?? [], hidden), names).map(
    (c) => ({
      id: c.id,
      name: c.name,
      group: (c.parent_id && groupNames.get(c.parent_id)) || 'Otros',
    }),
  );

  // La última categoría que el usuario le puso a cada comercio.
  const available = new Set(categories.map((c) => c.id));
  const known: Record<string, string> = {};
  for (const row of history ?? []) {
    if (available.has(row.category_id!))
      known[merchantKey(row.merchant_name!)] ??= row.category_id!;
  }

  const targets = [
    ...withAccountLabels(accounts).map((account) => ({
      type: 'account' as const,
      id: account.id,
      label: account.name,
      currency: account.currency,
      isCredit: false,
    })),
    ...(cards ?? []).map((card) => ({
      type: 'card' as const,
      id: card.id,
      label: cardOptionLabel(card),
      currency: card.currency,
      isCredit: card.card_type !== 'debit',
    })),
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/app/gastos" className="text-sm text-muted-foreground hover:underline">
          ← Gastos
        </Link>
        <h1 className="mt-2 font-display text-2xl">Importar movimientos</h1>
        <p className="text-sm text-muted-foreground">
          Descarga los movimientos en la página de tu banco como CSV y súbelos aquí. Los revisas
          antes de guardar.
        </p>
      </div>
      <ImportWizard
        targets={targets}
        categories={categories}
        incomeTypes={incomeTypes.map(({ id, label, behavior }) => ({ id, label, behavior }))}
        known={known}
        today={todayIn(null)}
      />
      <RecentImports imports={recentImports(imported ?? [])} />
    </div>
  );
}

function recentImports(rows: { reference: string | null; created_at: string }[]): RecentImport[] {
  const found = new Map<string, RecentImport>();
  for (const { reference, created_at } of rows) {
    if (!reference) continue;
    const current = found.get(reference);
    if (current) current.count += 1;
    else found.set(reference, { reference, createdAt: created_at, count: 1 });
  }
  const list = [...found.values()];
  // Con la página llena, a la más vieja le pueden faltar movimientos por contar.
  if (rows.length === PAGE && list.length > 1) list.pop();
  return list.slice(0, 3);
}
