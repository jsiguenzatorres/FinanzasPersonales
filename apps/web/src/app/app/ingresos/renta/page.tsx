import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Button, Card, CardContent, cn } from '@flowfinance/ui';
import { SV_TAX_FIRST_YEAR, svDefaultTaxYear, todayIn } from '@flowfinance/shared/utils';
import { INCOME_TYPE_LABELS } from '@/lib/income/labels';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadTaxYear } from '@/lib/tax/load';
import { TAX_DISCLAIMER } from '@/lib/tax/report';
import { TaxEstimator } from './tax-estimator';

export default async function IncomeTaxPage({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase.from('users').select('country').eq('id', user.id).single();
  const today = todayIn(null);
  const currentYear = Number(today.slice(0, 4));
  const asked = Number((await searchParams).anio);
  const year = asked >= SV_TAX_FIRST_YEAR && asked <= currentYear ? asked : svDefaultTaxYear(today);
  const years = Array.from({ length: currentYear - SV_TAX_FIRST_YEAR + 1 }, (_, i) => currentYear - i);
  const supported = (profile?.country ?? 'SV') === 'SV';
  const data = supported
    ? await loadTaxYear(supabase, user.id, year, (type) => INCOME_TYPE_LABELS[type] ?? type)
    : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href="/app/ingresos" className="text-sm text-muted-foreground hover:underline">
          ← Ingresos
        </Link>
        <h1 className="mt-2 font-display text-2xl">Impuesto sobre la renta {year}</h1>
        <p className="text-sm text-muted-foreground">
          Cuánto pagarías o te devolverían en El Salvador, con lo que has registrado
          {year === currentYear ? ' hasta hoy' : ''}.
        </p>
      </div>

      {years.length > 1 && supported && (
        <nav aria-label="Año" className="flex gap-2">
          {years.map((option) => (
            <Link
              key={option}
              href={`/app/ingresos/renta?anio=${option}`}
              aria-current={option === year ? 'page' : undefined}
              className={cn(
                'flex min-h-10 items-center rounded-lg border border-border px-4 text-sm font-medium',
                option === year ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {option}
            </Link>
          ))}
        </nav>
      )}

      {!data ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            Por ahora esta estimación solo conoce las reglas de El Salvador.
          </CardContent>
        </Card>
      ) : data.groups.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-muted-foreground">No tienes ingresos cobrados en dólares en {year}.</p>
            <Button asChild size="sm">
              <Link href="/app/ingresos/nueva">+ Nuevo ingreso</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <TaxEstimator
          key={year}
          year={year}
          groups={data.groups}
          medical={data.medical}
          education={data.education}
          saved={data.adjustments}
        />
      )}

      {data && data.otherCurrencies > 0 && (
        <p className="text-sm text-muted-foreground">
          No se {data.otherCurrencies === 1 ? 'contó 1 ingreso' : `contaron ${data.otherCurrencies} ingresos`} en otra moneda.
        </p>
      )}
      {supported && <p className="text-xs text-muted-foreground">{TAX_DISCLAIMER}</p>}
    </div>
  );
}
