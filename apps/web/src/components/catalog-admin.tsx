import Link from 'next/link';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { ChevronLeft, Eye, EyeOff, Pencil, Plus } from 'lucide-react';
import { CATALOG_LABEL_MAX_LENGTH, INCOME_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { SubmitButton } from '@/components/submit-button';
import {
  createCatalogItemAction,
  renameCatalogItemAction,
  setCatalogItemArchivedAction,
} from '@/lib/catalogs/actions';
import { CATALOG_UI, type ManagedKind } from '@/lib/catalogs/config';
import type { CatalogRow } from '@/lib/catalogs/rules';

const SELECT_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

function behaviorText(kind: ManagedKind, behavior: string | null): string | null {
  if (kind !== 'income_type' || !behavior) return null;
  return INCOME_BEHAVIOR_LABELS[behavior as keyof typeof INCOME_BEHAVIOR_LABELS] ?? null;
}

function Line({ kind, row }: { kind: ManagedKind; row: CatalogRow }) {
  const hidden = row.archived_at !== null;
  const counts = behaviorText(kind, row.behavior);
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm ${hidden ? 'text-muted-foreground line-through' : ''}`}>
            {row.label}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.code ? 'Predefinido' : 'Propio'}
            {counts ? ` · Se cuenta como ${counts}` : ''}
            {hidden ? ' · Oculto' : ''}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <details className="group/edit">
            <summary
              aria-label={`Editar ${row.label}`}
              className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted [&::-webkit-details-marker]:hidden"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Editar
            </summary>
            <form
              action={renameCatalogItemAction}
              className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-border bg-muted/40 p-3"
            >
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="id" value={row.id} />
              <div className="min-w-40 flex-1 space-y-1">
                <Label htmlFor={`label-${row.id}`}>Nombre</Label>
                <Input
                  id={`label-${row.id}`}
                  name="label"
                  required
                  maxLength={CATALOG_LABEL_MAX_LENGTH}
                  defaultValue={row.label}
                />
              </div>
              <SubmitButton size="sm">Guardar</SubmitButton>
            </form>
          </details>
          <form action={setCatalogItemArchivedAction}>
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="id" value={row.id} />
            <input type="hidden" name="archived" value={hidden ? 'false' : 'true'} />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              aria-label={`${hidden ? 'Mostrar' : 'Ocultar'} ${row.label}`}
              className="h-8 gap-1.5 px-2 text-muted-foreground"
            >
              {hidden ? (
                <Eye className="h-4 w-4" aria-hidden="true" />
              ) : (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              )}
              {hidden ? 'Mostrar' : 'Ocultar'}
            </Button>
          </form>
        </div>
      </div>
    </li>
  );
}

/**
 * Pantalla de administración de un catálogo editable (Configuración → Bancos, Tipos de ingreso…): agregar, renombrar y
 * ocultar. Reutilizable: cada catálogo nuevo solo necesita su entrada en `CATALOG_UI` y una página que la use.
 * Ocultar no borra nada: lo ya registrado conserva su elemento y puede volver a mostrarse.
 */
export function CatalogAdmin({ kind, rows }: { kind: ManagedKind; rows: CatalogRow[] }) {
  const ui = CATALOG_UI[kind];
  const active = rows.filter((r) => !r.archived_at);
  const hidden = rows.filter((r) => r.archived_at);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/app/configuracion"
          className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Configuración
        </Link>
        <h1 className="font-display text-2xl">{ui.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {ui.description} Renombrar cambia el nombre también en lo que ya registraste. Ocultar no
          borra nada: lo anterior lo conserva y puedes volver a mostrarlo.
        </p>
      </div>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <Plus className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle>Agregar {ui.singular}</CardTitle>
          <CardDescription>
            {kind === 'income_type'
              ? 'Elige a cuál de los tipos internos se parece, para que tus reportes sigan cuadrando.'
              : 'Aparece de inmediato en tus cuentas y tarjetas.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createCatalogItemAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="kind" value={kind} />
            <div className="min-w-48 flex-1 space-y-1">
              <Label htmlFor="new-label">Nombre</Label>
              <Input
                id="new-label"
                name="label"
                required
                maxLength={CATALOG_LABEL_MAX_LENGTH}
                autoComplete="off"
                placeholder={kind === 'bank' ? 'Cooperativa Ejemplo' : 'Comisiones'}
              />
            </div>
            {kind === 'income_type' && (
              <div className="w-56 space-y-1">
                <Label htmlFor="new-behavior">Se cuenta como</Label>
                <select
                  id="new-behavior"
                  name="behavior"
                  defaultValue="other"
                  className={SELECT_CLASS}
                >
                  {Object.entries(INCOME_BEHAVIOR_LABELS).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <SubmitButton>Agregar</SubmitButton>
          </form>
        </CardContent>
      </Card>

      <Card className="animate-fade-in-up" style={{ animationDelay: '60ms' }}>
        <CardContent className="py-2">
          {active.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No hay elementos activos. Agrega uno arriba.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {active.map((row) => (
                <Line key={row.id} kind={kind} row={row} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {hidden.length > 0 && (
        <Card className="animate-fade-in-up" style={{ animationDelay: '100ms' }}>
          <CardHeader>
            <CardTitle className="text-base">Ocultos ({hidden.length})</CardTitle>
            <CardDescription>
              No se ofrecen en los formularios, pero lo ya registrado los conserva.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            <ul className="divide-y divide-border">
              {hidden.map((row) => (
                <Line key={row.id} kind={kind} row={row} />
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
