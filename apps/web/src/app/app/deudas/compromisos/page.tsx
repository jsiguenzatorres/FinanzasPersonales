import Link from 'next/link';
import { CommitmentsReport } from '@/components/commitments/commitments-report';
import { InterestReport } from '@/components/commitments/interest-report';
import { OwnershipUnavailable } from '@/components/debts/ownership';
import { ViewTabs } from '@/components/view-tabs';
import { loadCommitments, loadInterest } from '@/lib/commitments/load';
import { todayIn } from '@/lib/dashboard/panel/load';
import { postDueInterest } from '@/lib/installments/interest';
import { todayIso } from '@/lib/installments/queries';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const TABS = [
  { value: 'cuotas', label: 'Cuotas por mes', href: '/app/deudas/compromisos' },
  {
    value: 'intereses',
    label: 'Costo de intereses',
    href: '/app/deudas/compromisos?ver=intereses',
  },
];

export default async function CommitmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const interest = (await searchParams).ver === 'intereses';
  const supabase = await createSupabaseServerClient();
  const today = todayIn(null);
  // El interés que el banco facturó en el último corte se registra antes de sumarlo.
  if (interest) await postDueInterest(supabase, todayIso());

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/app/deudas" className="text-sm text-muted-foreground hover:underline">
          ← Deudas
        </Link>
        <h1 className="mt-2 font-display text-2xl">Lo que viene por pagar</h1>
      </div>
      <ViewTabs tabs={TABS} current={interest ? 'intereses' : 'cuotas'} />
      {interest ? <Interest today={today} /> : <Commitments today={today} />}
    </div>
  );
}

async function Commitments({ today }: { today: string }) {
  const { groups, complete } = await loadCommitments(await createSupabaseServerClient(), today);
  return (
    <>
      {!complete && <OwnershipUnavailable />}
      {groups.length > 0 ? (
        <CommitmentsReport groups={groups} today={today} />
      ) : (
        <p className="rounded-xl border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          No tienes compras a cuotas ni créditos con mensualidad pendiente.
        </p>
      )}
    </>
  );
}

async function Interest({ today }: { today: string }) {
  const data = await loadInterest(await createSupabaseServerClient(), today);
  return (
    <>
      {!data.complete && <OwnershipUnavailable />}
      <InterestReport data={data} today={today} />
    </>
  );
}
