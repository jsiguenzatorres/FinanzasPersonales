import { Button, Input, Label } from '@flowfinance/ui';
import { Pencil, RotateCcw } from 'lucide-react';
import { CATEGORY_NAME_MAX_LENGTH } from '@flowfinance/shared/schemas';
import { SubmitButton } from '@/components/submit-button';
import { renameCategoryForMeAction, restoreCategoryNameAction } from '@/lib/categories/actions';

/**
 * Renombrar una categoría PREDEFINIDA solo para el usuario (sin JavaScript, con <details>). Las predefinidas son de
 * todos, así que el cambio se guarda aparte (`user_category_overrides`) y solo lo ve quien lo hizo. Si ya la renombró,
 * ofrece volver al nombre original.
 */
export function RenameForMe({
  id,
  name,
  originalName,
}: {
  id: string;
  /** El nombre que el usuario ve ahora (el suyo, si ya la renombró). */
  name: string;
  /** El nombre original, solo si el usuario la renombró. */
  originalName: string | null;
}) {
  return (
    <details className="group/edit">
      <summary
        aria-label={`Renombrar ${name}`}
        className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted [&::-webkit-details-marker]:hidden"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        Renombrar
      </summary>
      <div className="mt-2 space-y-2 rounded-lg border border-border bg-muted/40 p-3">
        <form action={renameCategoryForMeAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="category_id" value={id} />
          <div className="min-w-40 flex-1 space-y-1">
            <Label htmlFor={`rename-${id}`}>Nombre que tú ves</Label>
            <Input
              id={`rename-${id}`}
              name="name"
              required
              maxLength={CATEGORY_NAME_MAX_LENGTH}
              defaultValue={name}
            />
          </div>
          <SubmitButton size="sm">Guardar</SubmitButton>
        </form>
        <p className="text-xs text-muted-foreground">
          Es una categoría predefinida: el nombre nuevo lo ves solo tú, y tus gastos anteriores
          conservan su categoría.
        </p>
        {originalName && (
          <form action={restoreCategoryNameAction}>
            <input type="hidden" name="category_id" value={id} />
            <Button
              type="submit"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2 text-muted-foreground"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Volver a «{originalName}»
            </Button>
          </form>
        )}
      </div>
    </details>
  );
}
