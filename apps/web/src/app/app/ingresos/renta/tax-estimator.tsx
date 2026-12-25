'use client';

import { useState, useTransition } from 'react';
import { Button, Card, CardContent, Input, Label, cn } from '@flowfinance/ui';
import { ExportButton } from '@/components/export-button';
import { saveTaxAdjustmentsAction } from '@/lib/tax/actions';
import type { TaxAdjustments } from '@/lib/tax/adjustments';
import { defaultsFor, estimateFrom, type DeductionKind, type IncomeGroup, type TaxFields } from '@/lib/tax/annual';
import { filingText, money, outcomeOf, taxLines, taxReport } from '@/lib/tax/report';

const TONES = { pay: 'text-ff-red', refund: 'text-ff-green', even: 'text-foreground' } as const;

/** La estimación se recalcula al marcar ingresos o corregir montos; las correcciones se guardan por año. */
export function TaxEstimator({
  year,
  groups,
  spending,
  saved,
}: {
  year: number;
  groups: IncomeGroup[];
  spending: Record<DeductionKind, number>;
  saved: TaxAdjustments;
}) {
  const [included, setIncluded] = useState(
    () => new Set(groups.filter((g) => saved.included[g.key] ?? g.taxable).map((g) => g.key)),
  );
  /** Solo lo que el usuario escribió; lo demás sale de sus registros. */
  const [typed, setTyped] = useState<Partial<Record<keyof TaxFields, string>>>(() =>
    Object.fromEntries(Object.entries(saved.amounts).map(([field, amount]) => [field, String(amount)])),
  );
  const [isSaving, startSaving] = useTransition();
  const [status, setStatus] = useState<'clean' | 'changed' | 'saved' | { error: string }>('clean');

  const chosen = groups.filter((g) => included.has(g.key));
  const defaults: TaxFields = { ...defaultsFor(chosen), ...spending };
  const valueOf = (field: keyof TaxFields) =>
    typed[field] === undefined ? defaults[field] : Math.max(0, Number(typed[field]) || 0);

  const estimate = estimateFrom(chosen, {
    exempt: valueOf('exempt'),
    costs: valueOf('costs'),
    medical: valueOf('medical'),
    education: valueOf('education'),
    withheld: valueOf('withheld'),
  });
  const outcome = outcomeOf(estimate.balance);
  const hasSalary = chosen.some((g) => g.isSalary);
  const hasOther = chosen.some((g) => !g.isSalary);
  const personalApplies = estimate.fixedDeduction === 0;

  const toggle = (key: string) => {
    setStatus('changed');
    setIncluded((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };

  /** `undefined` quita la corrección: el monto vuelve a salir de los registros. */
  const correct = (name: keyof TaxFields, value: string | undefined) => {
    setStatus('changed');
    setTyped((current) => ({ ...current, [name]: value }));
  };

  const save = () =>
    startSaving(async () => {
      const amounts: TaxAdjustments['amounts'] = {};
      for (const name of Object.keys(typed) as (keyof TaxFields)[]) {
        if (typed[name] !== undefined) amounts[name] = valueOf(name);
      }
      const changed = groups.filter((g) => included.has(g.key) !== g.taxable);
      const result = await saveTaxAdjustmentsAction(year, {
        amounts,
        included: Object.fromEntries(changed.map((g) => [g.key, included.has(g.key)])),
      }).catch(() => ({ ok: false as const, error: 'No se pudieron guardar los cambios. Revisa tu conexión.' }));
      setStatus(result.ok ? 'saved' : { error: result.error });
    });

  const field = (name: keyof TaxFields, label: string, help: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`tax-${name}`}>{label}</Label>
      <Input
        id={`tax-${name}`}
        type="number"
        inputMode="decimal"
        min="0"
        step="0.01"
        value={typed[name] ?? String(defaults[name])}
        onChange={(e) => correct(name, e.target.value)}
        aria-describedby={`tax-${name}-help`}
      />
      <p id={`tax-${name}-help`} className="text-xs text-muted-foreground">
        {help}
      </p>
      {typed[name] !== undefined && (
        <button
          type="button"
          onClick={() => correct(name, undefined)}
          className="min-h-9 text-left text-xs font-medium text-ff-blue hover:underline"
        >
          Volver a lo calculado: {money(defaults[name])}
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4 py-5">
          <div className="flex items-start justify-between gap-3">
            <div aria-live="polite">
              <p className="text-sm text-muted-foreground">{outcome.label}</p>
              <p className={cn('font-mono text-3xl', TONES[outcome.tone])}>{money(outcome.amount)}</p>
            </div>
            <ExportButton report={() => taxReport(estimate, year, chosen.map((g) => g.label))} />
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-muted-foreground">Impuesto del año</dt>
              <dd className="font-mono">{money(estimate.tax)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ya retenido</dt>
              <dd className="font-mono">{money(estimate.withheld)}</dd>
            </div>
          </dl>
          <p className="text-sm">{filingText(estimate, year)}</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 py-5">
          <fieldset>
            <legend>
              <h2 className="font-display text-lg">Qué ingresos cuentan</h2>
            </legend>
            <p className="mt-1 text-sm text-muted-foreground">
              Marca los que pagan renta. No la pagan los abonos de un préstamo que hiciste (solo sus intereses), las herencias ni lo que te
              dan tus padres, abuelos, hijos, nietos o cónyuge.
            </p>
            <ul className="mt-3 divide-y divide-border">
              {groups.map((group) => (
                <li key={group.key}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
                    <input
                      type="checkbox"
                      className="h-5 w-5 shrink-0 accent-primary"
                      checked={included.has(group.key)}
                      onChange={() => toggle(group.key)}
                    />
                    <span className="min-w-0 flex-1 truncate">{group.label}</span>
                    <span className="shrink-0 font-mono text-sm">{money(group.gross)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          {chosen.some((g) => g.missingDeductions) && (
            <p className="rounded-xl border border-ff-yellow/25 bg-ff-yellow/10 px-4 py-3 text-sm text-ff-yellow">
              Hay meses de salario sin ISSS, AFP ni renta descontados. Si anotaste lo que recibiste en lugar del salario completo, corrige
              esos ingresos: el resultado cambia.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-4 py-5">
          <div>
            <h2 className="font-display text-lg">Revisa estos montos</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Salen de tus registros. Si corriges uno, guárdalo para que siga así la próxima vez.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {field('withheld', 'Renta que ya te retuvieron', 'Está en tu constancia de retención. Si tus salarios no traen el detalle, se calcula: lo descontado menos ISSS y AFP.')}
            {hasSalary && field('exempt', 'Ingresos exentos', 'Aguinaldo hasta $1,500 y quincena 25, si los tienes registrados con ese nombre.')}
            {hasOther && field('costs', 'Gastos de tu actividad', 'Los gastos que marcaste como de tu actividad. Para marcar uno, ábrelo en Gastos.')}
            {personalApplies && field('medical', 'Gastos médicos', 'Se descuentan hasta $800: tuyos, de tu cónyuge, tus padres o tus hijos menores de 25.')}
            {personalApplies && field('education', 'Colegiatura', 'Se descuentan hasta $800: tu estudio o el de tus hijos de hasta 25 años.')}
          </div>
          {personalApplies ? (
            <p className="text-xs text-muted-foreground">Guarda las facturas seis años: Hacienda puede pedirlas.</p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Con salarios de hasta $9,100 al año se aplica una deducción fija de $1,600, sin facturas. Por eso no se piden gastos médicos ni
              colegiatura.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={save} disabled={isSaving || status === 'clean' || status === 'saved'}>
              {isSaving ? 'Guardando…' : 'Guardar cambios'}
            </Button>
            <p role="status" className={cn('text-sm', typeof status === 'object' ? 'text-ff-red' : 'text-muted-foreground')}>
              {typeof status === 'object'
                ? status.error
                : status === 'saved'
                  ? `Guardado para ${year}.`
                  : status === 'changed'
                    ? 'Tienes cambios sin guardar, también en los ingresos que marcaste.'
                    : ''}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="py-5">
          <h2 className="font-display text-lg">Cómo se calcula</h2>
          <dl className="mt-3 divide-y divide-border text-sm">
            {taxLines(estimate).map((line) => (
              <div key={line.label} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt>
                  {line.label}
                  {line.help && <span className="block text-xs text-muted-foreground">{line.help}</span>}
                </dt>
                <dd className="shrink-0 font-mono">{money(line.amount)}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-4 py-2.5 font-medium">
              <dt>Renta imponible</dt>
              <dd className="shrink-0 font-mono">{money(estimate.taxable)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">
            Sobre ese monto se aplica la tabla de la ley: hasta $6,600 no se paga; después, 10 %, 20 % o 30 % según el tramo.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
