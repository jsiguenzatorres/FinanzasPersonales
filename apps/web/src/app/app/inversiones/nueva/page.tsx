import { redirect } from 'next/navigation';
import { PLUS_ONLY, isPlusLocked } from '@/lib/plans/access';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { InvestmentForm } from './investment-form';

export default async function NewInvestmentPage() {
  if (await isPlusLocked(await createSupabaseServerClient())) {
    redirect('/app/inversiones?error=' + encodeURIComponent(PLUS_ONLY));
  }

  return (
    <div className="mx-auto max-w-lg">
      <InvestmentForm />
    </div>
  );
}
