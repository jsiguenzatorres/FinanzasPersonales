import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CardForm } from '../card-form';

export default async function NewCreditCardPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: currencies }, { data: accounts }] = await Promise.all([
    supabase.from('currencies').select('code').eq('is_active', true).order('code'),
    // Una tarjeta de débito se asocia a una cuenta bancaria (no a efectivo, inversiones ni a otra tarjeta).
    supabase
      .from('accounts')
      .select('id, name, currency')
      .eq('is_archived', false)
      .in('type', ['checking', 'savings'])
      .order('created_at', { ascending: true }),
  ]);

  return (
    <CardForm currencies={(currencies ?? []).map((c) => c.code)} debitAccounts={accounts ?? []} />
  );
}
