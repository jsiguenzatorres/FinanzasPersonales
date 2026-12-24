import Link from 'next/link';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { TrendingDown } from 'lucide-react';
import { LIABILITY_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { CatalogSelect } from '@/components/catalog-select';
import { SubmitButton } from '@/components/submit-button';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchCatalogLabels, typeLabel } from '@/lib/catalogs/labels';
import { createManualLiabilityAction, deleteManualLiabilityAction } from '@/lib/net-worth/actions';

export default async function ManualLiabilitiesPage() {
  const supabase = await createSupabaseServerClient();

  const [{ data: liabilities }, { data: currencies }, liabilityTypes, liabilityTypeLabels] = await Promise.all([
    supabase
      .from('manual_liabilities')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    supabase.from('currencies').select('code').eq('is_active', true).order('code'),
    fetchCatalogOptions(supabase, 'liability_type'),
    fetchCatalogLabels(supabase, 'liability_type'),
  ]);

  return (
    <div className="mx-auto max-w-md space-y-6">
      <div>
        <h1 className="font-display text-2xl">Pasivos manuales</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Cuentan como deuda propia. Si lo adquiriste para un familiar o amigo, regístralo en{' '}
          <Link href="/app/deudas/nueva" className="underline">
            Deudas
          </Link>{' '}
          y vincula su préstamo: así lo verás aparte.
        </p>
      </div>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-red/10">
            <TrendingDown className="h-5 w-5 text-ff-red" aria-hidden="true" />
          </div>
          <CardTitle className="text-base">Agregar pasivo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={createManualLiabilityAction} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" name="name" required placeholder="Préstamo BBVA auto" />
            </div>
            <CatalogSelect
              kind="liability_type"
              name="liability_type_id"
              label="Tipo"
              options={liabilityTypes}
              required
            />
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="amount">Monto</Label>
                <Input id="amount" name="amount" type="number" step="0.01" min="0.01" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="currency">Moneda</Label>
                <select
                  id="currency"
                  name="currency"
                  required
                  defaultValue="USD"
                  className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(currencies ?? []).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <SubmitButton className="w-full">Agregar</SubmitButton>
          </form>
        </CardContent>
      </Card>

      {!liabilities || liabilities.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">Sin pasivos manuales registrados.</p>
      ) : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {liabilities.map((l, i) => (
            <div
              key={l.id}
              className={`flex items-center justify-between px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}
            >
              <div>
                <p className="font-medium">{l.name}</p>
                <p className="text-xs text-muted-foreground">
                  {typeLabel(liabilityTypeLabels, l.liability_type_id, l.type, LIABILITY_BEHAVIOR_LABELS)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <p className="font-mono text-ff-red">
                  {new Intl.NumberFormat('es-SV', {
                    style: 'currency',
                    currency: l.currency,
                  }).format(l.amount)}
                </p>
                <form action={deleteManualLiabilityAction}>
                  <input type="hidden" name="liability_id" value={l.id} />
                  <Button type="submit" variant="ghost" size="sm">
                    Eliminar
                  </Button>
                </form>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
