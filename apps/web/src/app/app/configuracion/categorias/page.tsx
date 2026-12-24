import Link from 'next/link';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from '@flowfinance/ui';
import { ChevronLeft, Eye, EyeOff, Pencil, Tags } from 'lucide-react';
import { CATEGORY_NAME_MAX_LENGTH } from '@flowfinance/shared/schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { SubmitButton } from '@/components/submit-button';
import { RenameForMe } from './rename-for-me';
import { MONEY_CLASSES, MONEY_CLASS_LABELS } from '@/lib/categories/money-classes';
import {
  createCategoryAction,
  setCategoryVisibilityAction,
  updateCategoryAction,
} from '@/lib/categories/actions';

const SELECT_CLASS =
  'flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface CategoryRow {
  id: string;
  parent_id: string | null;
  name: string;
  icon: string | null;
  money_class: string;
  is_system: boolean;
  archived_at: string | null;
  sort_order: number;
  /** Solo si el usuario renombró esta categoría del sistema: el nombre original (`name` ya trae el suyo). */
  original_name: string | null;
}

function VisibilityButton({ id, hidden, label }: { id: string; hidden: boolean; label: string }) {
  return (
    <form action={setCategoryVisibilityAction}>
      <input type="hidden" name="category_id" value={id} />
      <input type="hidden" name="visible" value={hidden ? 'true' : 'false'} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        aria-label={`${hidden ? 'Mostrar' : 'Ocultar'} ${label}`}
        className="h-8 gap-1.5 px-2 text-muted-foreground"
      >
        {hidden ? <Eye className="h-4 w-4" aria-hidden="true" /> : <EyeOff className="h-4 w-4" aria-hidden="true" />}
        {hidden ? 'Mostrar' : 'Ocultar'}
      </Button>
    </form>
  );
}

/** Editar el nombre y el tipo de gasto de una categoría propia, sin salir de la lista (<details>, sin JavaScript). */
function EditCategory({ category }: { category: CategoryRow }) {
  return (
    <details className="group/edit">
      <summary
        aria-label={`Editar ${category.name}`}
        className="flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted [&::-webkit-details-marker]:hidden"
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
        Editar
      </summary>
      <form action={updateCategoryAction} className="mt-2 flex flex-wrap items-end gap-2 rounded-lg border border-border bg-muted/40 p-3">
        <input type="hidden" name="category_id" value={category.id} />
        <div className="min-w-40 flex-1 space-y-1">
          <Label htmlFor={`name-${category.id}`}>Nombre</Label>
          <Input
            id={`name-${category.id}`}
            name="name"
            required
            maxLength={CATEGORY_NAME_MAX_LENGTH}
            defaultValue={category.name}
          />
        </div>
        <div className="w-40 space-y-1">
          <Label htmlFor={`class-${category.id}`}>Tipo de gasto</Label>
          <select id={`class-${category.id}`} name="money_class" defaultValue={category.money_class} className={SELECT_CLASS}>
            {MONEY_CLASSES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <SubmitButton size="sm">Guardar</SubmitButton>
      </form>
    </details>
  );
}

function CategoryLine({ category, groupHidden }: { category: CategoryRow; groupHidden: boolean }) {
  const hidden = category.archived_at !== null || groupHidden;
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className={`truncate text-sm ${hidden ? 'text-muted-foreground line-through' : ''}`}>{category.name}</p>
          <p className="text-xs text-muted-foreground">
            {MONEY_CLASS_LABELS[category.money_class] ?? category.money_class}
            {category.is_system ? '' : ' · Propia'}
            {category.original_name ? ` · Original: ${category.original_name}` : ''}
            {hidden ? ' · Oculta' : ''}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {category.is_system ? (
            <RenameForMe id={category.id} name={category.name} originalName={category.original_name} />
          ) : (
            <EditCategory category={category} />
          )}
          <VisibilityButton id={category.id} hidden={hidden} label={category.name} />
        </div>
      </div>
    </li>
  );
}

export default async function CategoriesSettingsPage() {
  const supabase = await createSupabaseServerClient();

  const [{ data: rows }, { data: hiddenRows }, { data: renamedRows }] = await Promise.all([
    supabase
      .from('categories')
      .select('id, parent_id, name, icon, money_class, is_system, archived_at, sort_order')
      .order('sort_order')
      .order('name'),
    supabase.from('user_hidden_categories').select('category_id'),
    supabase.from('user_category_overrides').select('category_id, name'),
  ]);

  const hiddenSystem = new Set((hiddenRows ?? []).map((r) => r.category_id));
  // Los nombres que el usuario le puso a las categorías del sistema: se muestran ellos y se guarda el original aparte.
  const renamed = new Map((renamedRows ?? []).map((r) => [r.category_id, r.name]));
  // Una categoría del sistema se oculta con una fila aparte; una propia, archivándola. Aquí las dos se ven igual.
  const categories: CategoryRow[] = (rows ?? []).map((c) => {
    const own = c.is_system ? renamed.get(c.id) : undefined;
    return {
      ...c,
      name: own ?? c.name,
      original_name: own === undefined ? null : c.name,
      archived_at: c.is_system && hiddenSystem.has(c.id) ? 'oculta' : c.archived_at,
    };
  });

  const groups = categories.filter((c) => !c.parent_id);
  const childrenOf = (id: string) => categories.filter((c) => c.parent_id === id);
  const hiddenCount = categories.filter((c) => c.archived_at !== null).length;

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
        <h1 className="font-display text-2xl">Categorías de gasto</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Agrega las tuyas, renombra las que quieras (las predefinidas cambian solo para ti) y oculta las que no usas.
          Ni renombrar ni ocultar borran nada: tus gastos anteriores conservan su categoría y puedes volver atrás cuando
          quieras.
        </p>
      </div>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <Tags className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle className="text-base">Agregar categoría</CardTitle>
          <CardDescription>
            Elige el grupo donde va. Si no encaja en ninguno, crea un grupo nuevo (después agrégale categorías para poder
            usarlo).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={createCategoryAction} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="new-name">Nombre</Label>
              <Input id="new-name" name="name" required maxLength={CATEGORY_NAME_MAX_LENGTH} placeholder="Gas propano" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-parent">Dentro del grupo</Label>
              <select id="new-parent" name="parent_id" defaultValue="" className={SELECT_CLASS}>
                <option value="">— Grupo nuevo —</option>
                {groups
                  .filter((g) => g.archived_at === null)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.icon ? `${g.icon} ` : ''}
                      {g.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-class">Tipo de gasto</Label>
              <select id="new-class" name="money_class" defaultValue="need" className={SELECT_CLASS}>
                {MONEY_CLASSES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="new-icon">Ícono (solo para grupos nuevos, opcional)</Label>
              <Input id="new-icon" name="icon" maxLength={16} placeholder="🐶" className="max-w-24" autoComplete="off" />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton>Agregar</SubmitButton>
            </div>
          </form>
        </CardContent>
      </Card>

      {hiddenCount > 0 && (
        <p className="text-sm text-muted-foreground">
          {hiddenCount} {hiddenCount === 1 ? 'categoría oculta' : 'categorías ocultas'}: no aparecen al registrar gastos,
          presupuestos ni suscripciones.
        </p>
      )}

      <div className="space-y-4">
        {groups.map((group, i) => {
          const groupHidden = group.archived_at !== null;
          const children = childrenOf(group.id);
          return (
            <Card
              key={group.id}
              className="animate-fade-in-up"
              style={{ animationDelay: `${Math.min(i * 40, 400)}ms` }}
            >
              <CardContent className="py-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border pb-3">
                  <span className="text-xl" aria-hidden="true">
                    {group.icon ?? '📁'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`font-medium ${groupHidden ? 'text-muted-foreground line-through' : ''}`}>{group.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {children.length} {children.length === 1 ? 'categoría' : 'categorías'}
                      {group.is_system ? '' : ' · Grupo propio'}
                      {group.original_name ? ` · Original: ${group.original_name}` : ''}
                      {groupHidden ? ' · Oculto' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {group.is_system ? (
                      <RenameForMe id={group.id} name={group.name} originalName={group.original_name} />
                    ) : (
                      <EditCategory category={group} />
                    )}
                    <VisibilityButton id={group.id} hidden={groupHidden} label={group.name} />
                  </div>
                </div>
                {children.length > 0 && (
                  <ul className="divide-y divide-border">
                    {children.map((child) => (
                      <CategoryLine key={child.id} category={child} groupHidden={groupHidden} />
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Button asChild variant="outline" size="sm">
        <Link href="/app/configuracion">Volver a Configuración</Link>
      </Button>
    </div>
  );
}
