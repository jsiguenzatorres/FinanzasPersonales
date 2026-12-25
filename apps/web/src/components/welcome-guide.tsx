import Link from 'next/link';
import { Button, Card, CardContent, cn } from '@flowfinance/ui';
import { Check, ChevronRight, X } from 'lucide-react';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { hideWelcomeGuideAction } from '@/lib/welcome/actions';

/** Primeros pasos en el inicio: desaparece sola al completarlos, o cuando el usuario la oculta. */
export async function WelcomeGuide({ userId }: { userId: string }) {
  const supabase = await createSupabaseServerClient();
  const count = { count: 'exact', head: true } as const;
  const results = await Promise.all([
    supabase.from('accounts').select('id', count).eq('user_id', userId).eq('is_archived', false),
    supabase
      .from('income_entries')
      .select('id', count)
      .eq('user_id', userId)
      .is('deleted_at', null),
    supabase
      .from('transactions')
      .select('id', count)
      .eq('user_id', userId)
      .in('kind', ['expense', 'cc_charge'])
      .is('deleted_at', null),
    supabase.from('budgets').select('id', count).eq('user_id', userId),
  ]);
  // Si no se pudo leer algo, mejor no pedirle a alguien que haga lo que quizá ya hizo.
  if (results.some((result) => result.error)) return null;

  const steps = [
    {
      title: 'Agrega una cuenta',
      help: 'Tu cuenta de banco o el efectivo, con su saldo de hoy.',
      href: '/app/cuentas/nueva',
    },
    {
      title: 'Registra un ingreso',
      help: 'Tu salario o lo último que cobraste.',
      href: '/app/ingresos/nueva',
    },
    {
      title: 'Registra un gasto',
      help: 'Escríbelo, toma foto del recibo o importa los del banco.',
      href: '/app/gastos/nuevo',
    },
    {
      title: 'Crea tu presupuesto',
      help: 'Decide cuánto gastar este mes y recibe un aviso antes de pasarte.',
      href: '/app/presupuesto/nuevo',
    },
  ].map((step, i) => ({ ...step, done: (results[i]!.count ?? 0) > 0 }));

  const done = steps.filter((step) => step.done).length;
  if (done === steps.length) return null;
  const next = steps.findIndex((step) => !step.done);

  return (
    <Card>
      <CardContent className="py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg">Primeros pasos</h2>
            <p className="text-sm text-muted-foreground">
              {done} de {steps.length} listos
            </p>
          </div>
          <form action={hideWelcomeGuideAction}>
            <Button
              type="submit"
              variant="ghost"
              className="-mr-2 -mt-1 h-11 w-11 p-0"
              aria-label="Ocultar los primeros pasos"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          </form>
        </div>
        <ol className="mt-2 divide-y divide-border">
          {steps.map((step, i) =>
            step.done ? (
              <li key={step.href} className="flex min-h-11 items-center gap-3 py-2 text-sm">
                <StepMark done />
                <span className="text-muted-foreground">
                  {step.title}
                  <span className="sr-only"> (listo)</span>
                </span>
              </li>
            ) : (
              <li key={step.href}>
                <Link href={step.href} className="flex min-h-11 items-center gap-3 py-2 text-sm">
                  <StepMark number={i + 1} current={i === next} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{step.title}</span>
                    <span className="block text-muted-foreground">{step.help}</span>
                  </span>
                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ),
          )}
        </ol>
      </CardContent>
    </Card>
  );
}

function StepMark({
  done,
  number,
  current,
}: {
  done?: boolean;
  number?: number;
  current?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm',
        done
          ? 'bg-ff-green/10 text-ff-green'
          : current
            ? 'bg-primary text-primary-foreground'
            : 'border border-border text-muted-foreground',
      )}
    >
      {done ? <Check className="h-4 w-4" /> : number}
    </span>
  );
}
