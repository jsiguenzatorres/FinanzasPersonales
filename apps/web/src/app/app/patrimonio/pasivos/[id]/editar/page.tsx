import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@flowfinance/ui';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchContactOptions } from '@/lib/contacts/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { LiabilityForm } from '../../liability-form';

export default async function EditManualLiabilityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();

  const { data: liability } = await supabase
    .from('manual_liabilities')
    .select('*')
    .eq('id', id)
    .eq('is_active', true)
    .maybeSingle();
  if (!liability) notFound();

  const [types, contacts, relationships, { data: currencies }] = await Promise.all([
    fetchCatalogOptions(supabase, 'liability_type', liability.liability_type_id),
    fetchContactOptions(supabase, 'debtor', liability.contact_id),
    fetchCatalogOptions(supabase, 'relationship'),
    supabase.from('currencies').select('code').eq('is_active', true).order('code'),
  ]);

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Link href="/app/patrimonio/pasivos" className="text-sm text-muted-foreground">
        ← Pasivos manuales
      </Link>
      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle className="text-base">Editar pasivo</CardTitle>
        </CardHeader>
        <CardContent>
          <LiabilityForm
            types={types}
            currencies={(currencies ?? []).map((c) => c.code)}
            contacts={contacts}
            relationships={relationships}
            initial={liability}
          />
        </CardContent>
      </Card>
    </div>
  );
}
