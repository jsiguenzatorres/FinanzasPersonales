'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, Card, CardContent, Input, Label } from '@flowfinance/ui';
import { SubmitButton } from '@/components/submit-button';
import { parseBalance } from '@/lib/accounts/reconcile';
import { compareStatement, matchStatement, type LedgerRow } from '@/lib/accounts/statement';
import { reconcileStatementAction } from '@/lib/accounts/statement-actions';
import { decodeText, parseCsv } from '@/lib/import/csv';
import { detectLayout, readMovements, type ImportRow } from '@/lib/import/movements';
import { shortDate } from '@/lib/reports/format';

const MAX_BYTES = 2 * 1024 * 1024;

export function StatementForm({
  account,
  from,
  to,
  today,
  appBalance,
  candidates,
  done,
}: {
  account: { id: string; currency: string };
  from: string;
  to: string;
  today: string;
  appBalance: number;
  candidates: LedgerRow[];
  done: LedgerRow[];
}) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [bank, setBank] = useState('');
  const [file, setFile] = useState<{ found: number; missing: ImportRow[] } | string | null>(null);

  const money = (amount: number) =>
    new Intl.NumberFormat('es-SV', { style: 'currency', currency: account.currency }).format(amount);
  const signed = (amount: number) => `${amount > 0 ? '+' : ''}${money(amount)}`;

  const real = parseBalance(bank);
  const result = real === null ? null : compareStatement(appBalance, candidates, ticked, real);
  const ready = result?.difference === 0 && ticked.size > 0;

  const toggle = (id: string) => {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    setTicked(next);
  };

  /** El archivo se lee en el teléfono o computadora: no se sube ni se guarda. */
  async function readFile(chosen: File | undefined) {
    if (!chosen) return setFile(null);
    if (chosen.size > MAX_BYTES) return setFile('El archivo es muy grande.');
    const rows = parseCsv(decodeText(new Uint8Array(await chosen.arrayBuffer())));
    const layout = detectLayout(rows, 'account');
    const movements = layout
      ? readMovements(rows, layout, today).movements.filter((m) => m.date >= from && m.date <= to)
      : [];
    if (movements.length === 0) {
      return setFile(
        'No encontré movimientos de esas fechas en el archivo. Debe ser el CSV que descargas del banco.',
      );
    }
    const { matched, missing } = matchStatement(movements, [...done, ...candidates]);
    const found = candidates.filter((row) => matched.has(row.id));
    setTicked(new Set(found.map((row) => row.id)));
    setFile({ found: found.length, missing });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-4 py-5">
          <div className="space-y-2">
            <Label htmlFor="bank">Saldo según el banco al {shortDate(to)}</Label>
            <Input
              id="bank"
              inputMode="decimal"
              placeholder="0.00"
              value={bank}
              onChange={(e) => setBank(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="file">Archivo del banco (CSV, opcional): marca solo lo que coincide</Label>
            <input
              id="file"
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={(e) => readFile(e.target.files?.[0]).catch(() => setFile('No se pudo leer.'))}
              className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-2 file:text-foreground"
            />
          </div>
          {typeof file === 'string' && (
            <p role="alert" className="text-sm text-ff-red">
              {file}
            </p>
          )}
          {file && typeof file !== 'string' && (
            <div role="status" className="space-y-2 text-sm">
              <p>
                Marqué {file.found} que coinciden.
                {file.missing.length > 0 &&
                  ` ${file.missing.length === 1 ? '1 está' : `${file.missing.length} están`} en el banco y no en la app:`}
              </p>
              {file.missing.length > 0 && (
                <>
                  <ul className="max-h-48 space-y-1 overflow-y-auto">
                    {file.missing.map((m) => (
                      <li key={m.index} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">
                          {shortDate(m.date)} · {m.description}
                        </span>
                        <span className="font-mono">
                          {signed(m.direction === 'in' ? m.amount : -m.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <Link href="/app/gastos/importar" className="text-primary underline">
                    Importarlos o anotarlos
                  </Link>
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="py-4">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm font-medium">Marca lo que aparece en tu estado de cuenta</p>
            {candidates.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setTicked(
                    ticked.size === candidates.length
                      ? new Set()
                      : new Set(candidates.map((row) => row.id)),
                  )
                }
              >
                {ticked.size === candidates.length ? 'Quitar marcas' : 'Marcar todos'}
              </Button>
            )}
          </div>
          {candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No hay movimientos sin conciliar en esas fechas.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {candidates.map((row) => (
                <li key={row.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={ticked.has(row.id)}
                      onChange={() => toggle(row.id)}
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{row.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {shortDate(row.date)}
                      </span>
                    </span>
                    <span className={`font-mono ${row.delta > 0 ? 'text-ff-green' : ''}`}>
                      {signed(row.delta)}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2 py-5 text-sm" aria-live="polite">
          <p className="flex justify-between gap-3">
            <span className="text-muted-foreground">Saldo en la app al {shortDate(to)}</span>
            <span className="font-mono">{money(appBalance)}</span>
          </p>
          {result && (
            <>
              <p className="flex justify-between gap-3">
                <span className="text-muted-foreground">Sin lo que no marcaste</span>
                <span className="font-mono">{money(result.expected)}</span>
              </p>
              <p className="flex justify-between gap-3 font-medium">
                <span>Diferencia con el banco</span>
                <span className={`font-mono ${result.difference === 0 ? 'text-ff-green' : ''}`}>
                  {signed(result.difference)}
                </span>
              </p>
              {result.difference !== 0 && (
                <p className="text-muted-foreground">
                  Revisa las marcas o anota lo que falta. Si no lo encuentras,{' '}
                  <Link href={`/app/cuentas/${account.id}/cuadrar`} className="underline">
                    cuadra el saldo
                  </Link>
                  .
                </p>
              )}
            </>
          )}
          <form action={reconcileStatementAction} className="pt-2">
            <input type="hidden" name="account_id" value={account.id} />
            <input type="hidden" name="from" value={from} />
            <input type="hidden" name="to" value={to} />
            <input type="hidden" name="bank_balance" value={bank} />
            {[...ticked].map((id) => (
              <input key={id} type="hidden" name="tx" value={id} />
            ))}
            <SubmitButton disabled={!ready} className="w-full">
              Conciliar lo marcado
            </SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
