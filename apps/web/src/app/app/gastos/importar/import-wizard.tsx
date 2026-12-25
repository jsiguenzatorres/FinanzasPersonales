'use client';

import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button, Card, CardContent, Label, cn } from '@flowfinance/ui';
import { CheckCircle2, FileUp } from 'lucide-react';
import { importMovementsAction, loadExistingAction } from '@/lib/import/actions';
import { decodeText, parseCsv } from '@/lib/import/csv';
import {
  MAX_ROWS,
  detectLayout,
  findDuplicates,
  looksLikeTransfer,
  merchantKey,
  readMovements,
  type ImportRow,
  type Layout,
  type TargetType,
} from '@/lib/import/movements';
import { shortDate } from '@/lib/reports/format';
import { UndoImport } from './recent-imports';

interface Target {
  type: TargetType;
  id: string;
  label: string;
  currency: string;
  isCredit: boolean;
}

interface Category {
  id: string;
  name: string;
  group: string;
}

const MAX_BYTES = 2 * 1024 * 1024;
const FIELD =
  'flex h-11 w-full rounded-md border border-border bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm';

export function ImportWizard({
  targets,
  categories,
  incomeTypes,
  known,
  today,
}: {
  targets: Target[];
  categories: Category[];
  incomeTypes: { id: string; label: string; behavior: string | null }[];
  /** Última categoría usada con cada comercio. */
  known: Record<string, string>;
  today: string;
}) {
  const router = useRouter();
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [targetId, setTargetId] = useState(targets[0]?.id ?? '');
  const [file, setFile] = useState<{ name: string; rows: string[][] } | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [error, setError] = useState('');
  /** Renglones que el usuario marcó o desmarcó a mano; los demás siguen la sugerencia. */
  const [choices, setChoices] = useState<Record<number, boolean>>({});
  const [chosenCategories, setChosenCategories] = useState<Record<string, string>>({});
  const [existing, setExisting] = useState<Awaited<ReturnType<typeof loadExistingAction>>>([]);
  const [checking, setChecking] = useState(false);
  const [keepBalance, setKeepBalance] = useState(true);
  const [incomeTypeId, setIncomeTypeId] = useState(
    (incomeTypes.find((type) => type.behavior === 'other') ?? incomeTypes[0])?.id ?? '',
  );
  const [done, setDone] = useState<{ reference: string; count: number } | null>(null);
  const [saving, startSaving] = useTransition();

  const target = targets.find((option) => option.id === targetId);
  const { movements, skipped } = useMemo(
    () =>
      file && layout ? readMovements(file.rows, layout, today) : { movements: [], skipped: 0 },
    [file, layout, today],
  );

  const dates = movements.map((row) => row.date).sort();
  const from = dates[0];
  const to = dates.at(-1);
  const targetType = target?.type;
  useEffect(() => {
    if (!targetType || !from || !to) return;
    let current = true;
    setChecking(true);
    loadExistingAction({ type: targetType, id: targetId }, from, to)
      .catch(() => null)
      .then((rows) => {
        if (!current) return;
        setExisting(rows);
        setChecking(false);
      });
    return () => {
      current = false;
    };
  }, [targetType, targetId, from, to]);

  const duplicates = useMemo(
    () => findDuplicates(movements, existing ?? []),
    [movements, existing],
  );

  const reasonToSkip = (row: ImportRow) =>
    duplicates.has(row.index)
      ? 'Ya registrado'
      : looksLikeTransfer(row.description)
        ? 'Parece un traslado'
        : null;
  // A una tarjeta de crédito solo entran compras: los pagos se registran desde Tarjetas.
  const allowed = (row: ImportRow) => row.direction === 'out' || !target?.isCredit;
  const isChosen = (row: ImportRow) =>
    allowed(row) && (choices[row.index] ?? reasonToSkip(row) === null);
  const chosen = movements.filter(isChosen);
  const categoryOf = (key: string) => chosenCategories[key] ?? known[key] ?? '';

  const out = movements.filter((row) => row.direction === 'out');
  const income = movements.filter((row) => row.direction === 'in');
  const money = (amount: number) =>
    new Intl.NumberFormat('es-SV', {
      style: 'currency',
      currency: target?.currency ?? 'USD',
    }).format(amount);
  const total = (rows: ImportRow[]) =>
    money(rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100);

  const applyLayout = (rows: string[][], next: Target | undefined) => {
    const detected = detectLayout(rows, next?.isCredit ? 'card' : 'account');
    setLayout(detected);
    setChoices({});
    setError(
      detected
        ? ''
        : 'No encontré fechas y montos en el archivo. Revisa que sea la lista de movimientos.',
    );
  };

  const openFile = async (picked: File) => {
    setFile(null);
    setLayout(null);
    if (picked.size > MAX_BYTES) {
      setError('El archivo pasa de 2 MB. Descarga un período más corto.');
      return;
    }
    const bytes = new Uint8Array(await picked.arrayBuffer());
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    const isOldExcel = bytes[0] === 0xd0 && bytes[1] === 0xcf;
    const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50;
    if (isZip || isOldExcel || isPdf) {
      setError(
        isPdf
          ? 'Es un PDF. Descarga los movimientos en formato CSV.'
          : 'Es un archivo de Excel. Ábrelo y guárdalo como CSV, y sube ese.',
      );
      return;
    }
    const rows = parseCsv(decodeText(bytes));
    setFile({ name: picked.name, rows });
    applyLayout(rows, target);
  };

  const save = () =>
    startSaving(async () => {
      setError('');
      const result = await importMovementsAction({
        target: { type: target!.type, id: target!.id },
        keepBalance,
        incomeTypeId: incomeTypeId || null,
        rows: chosen.map((row) => ({
          date: row.date,
          amount: row.amount,
          direction: row.direction,
          description: row.description,
          categoryId: (row.direction === 'out' && categoryOf(merchantKey(row.description))) || null,
        })),
      }).catch(() => ({
        ok: false as const,
        error:
          'Se perdió la conexión. Revisa en «Importaciones recientes» si los movimientos se guardaron antes de repetir.',
      }));
      if (result.ok) setDone(result);
      else setError(result.error);
      router.refresh();
    });

  const reset = () => {
    setDone(null);
    setFile(null);
    setLayout(null);
    setChoices({});
    setChosenCategories({});
  };

  if (targets.length === 0) {
    return (
      <Card>
        <CardContent className="space-y-3 py-10 text-center">
          <p className="text-muted-foreground">
            Primero agrega la cuenta o la tarjeta de donde vienen los movimientos.
          </p>
          <Button asChild>
            <Link href="/app/cuentas/nueva">Agregar cuenta</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (done) {
    return (
      <Card>
        <CardContent className="space-y-4 py-8 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-ff-green" aria-hidden="true" />
          <p role="status" className="font-medium">
            {done.count === 1
              ? 'Se importó 1 movimiento'
              : `Se importaron ${done.count} movimientos`}{' '}
            en {target?.label}.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild className="h-11">
              <Link href="/app/gastos">Ver gastos</Link>
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={reset}>
              Importar otro archivo
            </Button>
            <UndoImport reference={done.reference} onUndone={reset} />
          </div>
        </CardContent>
      </Card>
    );
  }

  const chosenIncome = chosen.some((row) => row.direction === 'in');
  const tooMany = chosen.length > MAX_ROWS;
  const listProps = { isChosen, reasonToSkip, money, setChoices };

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4 py-5">
          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-target`}>¿De qué cuenta o tarjeta son?</Label>
            <select
              id={`${uid}-target`}
              value={targetId}
              onChange={(e) => {
                setTargetId(e.target.value);
                if (file)
                  applyLayout(
                    file.rows,
                    targets.find((t) => t.id === e.target.value),
                  );
              }}
              className={FIELD}
            >
              {(['account', 'card'] as const).map((type) => {
                const options = targets.filter((option) => option.type === type);
                return options.length === 0 ? null : (
                  <optgroup key={type} label={type === 'account' ? 'Cuentas' : 'Tarjetas'}>
                    {options.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,.tsv,text/csv,text/plain"
            className="hidden"
            aria-label="Archivo CSV"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (picked) {
                openFile(picked).catch(() => setError('No se pudo leer el archivo.'));
              }
            }}
          />
          <Button
            type="button"
            variant={file ? 'outline' : 'default'}
            className="h-12 w-full"
            onClick={() => fileRef.current?.click()}
          >
            <FileUp className="mr-2 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{file ? `Cambiar ${file.name}` : 'Elegir archivo CSV'}</span>
          </Button>
          {file && layout && <LayoutFields file={file.rows} layout={layout} onChange={setLayout} />}
        </CardContent>
      </Card>

      {file && layout && (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {movements.length === 0
              ? 'No hay movimientos con esas columnas.'
              : checking
                ? 'Buscando movimientos repetidos…'
                : `${count(movements.length, 'movimiento leído', 'movimientos leídos')}${
                    skipped > 0
                      ? `; ${count(skipped, 'renglón', 'renglones')} sin fecha o monto, sin importar`
                      : ''
                  }.`}{' '}
          </p>
          {existing === null && !checking && (
            <p className="text-sm text-ff-yellow">
              No se pudo comprobar si alguno ya está registrado. Revísalo antes de importar.
            </p>
          )}

          {out.length > 0 && (
            <section className="space-y-2">
              <SectionTitle
                title={target?.isCredit ? 'Compras' : 'Gastos'}
                detail={total(out.filter(isChosen))}
              />
              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {groupByMerchant(out).map(([key, rows]) => (
                  <MerchantGroup
                    key={key}
                    rows={rows}
                    categories={categories}
                    category={categoryOf(key)}
                    onCategory={(id) => setChosenCategories((all) => ({ ...all, [key]: id }))}
                    {...listProps}
                  />
                ))}
              </div>
            </section>
          )}

          {income.length > 0 && target?.isCredit && (
            <p className="text-sm text-muted-foreground">
              {income.length === 1
                ? 'Un abono no se importa'
                : `${income.length} abonos no se importan`}
              : los pagos a la tarjeta se registran desde Tarjetas.
            </p>
          )}
          {income.length > 0 && !target?.isCredit && (
            <section className="space-y-2">
              <SectionTitle title="Ingresos" detail={total(income.filter(isChosen))} />
              <div className="rounded-xl border border-border bg-card">
                {chosenIncome && (
                  <div className="space-y-1.5 border-b border-border px-4 py-3">
                    <Label htmlFor={`${uid}-income`}>Tipo de ingreso</Label>
                    <select
                      id={`${uid}-income`}
                      value={incomeTypeId}
                      onChange={(e) => setIncomeTypeId(e.target.value)}
                      className={FIELD}
                    >
                      {incomeTypes.map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="px-4 py-1">
                  {income.map((row) => (
                    <MovementRow key={row.index} row={row} showDescription {...listProps} />
                  ))}
                </div>
              </div>
            </section>
          )}

          {movements.length > 0 && (
            <fieldset className="space-y-1">
              <legend className="mb-1 text-sm font-medium">
                El saldo que ves hoy en la app, ¿ya cuenta estos movimientos?
              </legend>
              {[
                { value: true, label: 'Sí, dejar el saldo como está' },
                { value: false, label: 'No, actualizar el saldo con ellos' },
              ].map((option) => (
                <label key={option.label} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="radio"
                    name={`${uid}-balance`}
                    checked={keepBalance === option.value}
                    onChange={() => setKeepBalance(option.value)}
                    className="h-5 w-5 accent-primary"
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>
          )}
        </>
      )}

      {tooMany && (
        <p className="text-sm text-ff-red">
          Se importan hasta {MAX_ROWS} movimientos a la vez. Descarga un período más corto.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-ff-red">
          {error}
        </p>
      )}
      {movements.length > 0 && (
        <Button
          type="button"
          className="h-12 w-full"
          disabled={saving || checking || chosen.length === 0 || tooMany}
          onClick={save}
        >
          {saving
            ? 'Importando…'
            : chosen.length === 1
              ? 'Importar 1 movimiento'
              : `Importar ${chosen.length} movimientos`}
        </Button>
      )}
    </div>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function groupByMerchant(rows: ImportRow[]): [string, ImportRow[]][] {
  const groups = new Map<string, ImportRow[]>();
  for (const row of rows) {
    const key = merchantKey(row.description);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].sort(([, a], [, b]) => b.length - a.length);
}

function SectionTitle({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-display text-lg">{title}</h2>
      <p className="font-mono text-sm text-muted-foreground">{detail}</p>
    </div>
  );
}

interface ListProps {
  isChosen: (row: ImportRow) => boolean;
  reasonToSkip: (row: ImportRow) => string | null;
  money: (amount: number) => string;
  setChoices: React.Dispatch<React.SetStateAction<Record<number, boolean>>>;
}

/** Un comercio con sus movimientos: la categoría se elige una vez para todos. */
function MerchantGroup({
  rows,
  categories,
  category,
  onCategory,
  ...list
}: {
  rows: ImportRow[];
  categories: Category[];
  category: string;
  onCategory: (id: string) => void;
} & ListProps) {
  const groups = [...new Set(categories.map((option) => option.group))];
  const name = rows[0]!.description;
  return (
    <div className="space-y-1 px-4 py-3">
      <p className="break-words font-medium">{name}</p>
      {rows.map((row) => (
        <MovementRow
          key={row.index}
          row={row}
          showDescription={row.description !== name}
          {...list}
        />
      ))}
      {rows.some(list.isChosen) && (
        <select
          aria-label={`Categoría de ${name}`}
          value={category}
          onChange={(e) => onCategory(e.target.value)}
          className={cn(FIELD, !category && 'text-muted-foreground')}
        >
          <option value="">Sin categoría</option>
          {groups.map((group) => (
            <optgroup key={group} label={group}>
              {categories
                .filter((option) => option.group === group)
                .map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      )}
    </div>
  );
}

function MovementRow({
  row,
  showDescription,
  isChosen,
  reasonToSkip,
  money,
  setChoices,
}: { row: ImportRow; showDescription: boolean } & ListProps) {
  const checked = isChosen(row);
  const reason = reasonToSkip(row);
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-sm">
      <input
        type="checkbox"
        checked={checked}
        onChange={() => setChoices((all) => ({ ...all, [row.index]: !checked }))}
        className="h-5 w-5 shrink-0 accent-primary"
      />
      <span className="min-w-0 flex-1">
        {showDescription && <span className="block break-words">{row.description}</span>}
        <span className="text-muted-foreground">{shortDate(row.date)}</span>
        {reason && <span className="ml-2 text-ff-yellow">{reason}</span>}
      </span>
      <span className={cn('shrink-0 font-mono', !checked && 'text-muted-foreground line-through')}>
        {money(row.amount)}
      </span>
    </label>
  );
}

/** Las columnas que se dedujeron, por si el banco usa un formato raro. */
function LayoutFields({
  file,
  layout,
  onChange,
}: {
  file: string[][];
  layout: Layout;
  onChange: (layout: Layout) => void;
}) {
  const uid = useId();
  const width = Math.max(...file.slice(0, 50).map((row) => row.length));
  const titles = layout.firstRow > 0 ? file[layout.firstRow - 1]! : [];
  const sample = file[layout.firstRow] ?? [];
  const columns = Array.from({ length: width }, (_, i) => ({
    value: String(i),
    label: titles[i] || (sample[i] ? `Columna ${i + 1} (${sample[i]})` : `Columna ${i + 1}`),
  }));
  const separate = layout.amount === null;

  const field = (
    label: string,
    value: string,
    options: { value: string; label: string }[],
    set: (value: string) => void,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`${uid}-${label}`}>{label}</Label>
      <select
        id={`${uid}-${label}`}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={FIELD}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <details className="rounded-md border border-border px-4">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
        ¿Algo salió mal? Ajusta las columnas
      </summary>
      <div className="grid gap-4 pb-4 pt-2 sm:grid-cols-2">
        {field('Fecha', String(layout.date), columns, (v) =>
          onChange({ ...layout, date: Number(v) }),
        )}
        {field(
          'Orden de la fecha',
          layout.dateOrder,
          [
            { value: 'dmy', label: 'Día / mes / año' },
            { value: 'mdy', label: 'Mes / día / año' },
          ],
          (v) => onChange({ ...layout, dateOrder: v === 'mdy' ? 'mdy' : 'dmy' }),
        )}
        {field('Descripción', String(layout.description), columns, (v) =>
          onChange({ ...layout, description: Number(v) }),
        )}
        {field(
          'Montos',
          separate ? 'separate' : 'single',
          [
            { value: 'single', label: 'En una sola columna' },
            { value: 'separate', label: 'Cargos y abonos aparte' },
          ],
          (v) =>
            onChange(
              v === 'separate'
                ? { ...layout, amount: null, debit: layout.amount ?? 0, credit: layout.amount ?? 0 }
                : { ...layout, amount: layout.debit ?? 0, debit: null, credit: null },
            ),
        )}
        {separate ? (
          <>
            {field('Cargos (sale dinero)', String(layout.debit), columns, (v) =>
              onChange({ ...layout, debit: Number(v) }),
            )}
            {field('Abonos (entra dinero)', String(layout.credit), columns, (v) =>
              onChange({ ...layout, credit: Number(v) }),
            )}
          </>
        ) : (
          <>
            {field('Monto', String(layout.amount), columns, (v) =>
              onChange({ ...layout, amount: Number(v) }),
            )}
            {field(
              'Un monto positivo es',
              layout.positiveIs,
              [
                { value: 'out', label: 'Gasto o compra' },
                { value: 'in', label: 'Ingreso o abono' },
              ],
              (v) => onChange({ ...layout, positiveIs: v === 'in' ? 'in' : 'out' }),
            )}
          </>
        )}
      </div>
    </details>
  );
}
