import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { Wallet } from 'lucide-react';
import { ASSET_BEHAVIOR_LABELS } from '@flowfinance/shared/schemas';
import { CatalogSelect } from '@/components/catalog-select';
import { SubmitButton } from '@/components/submit-button';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { fetchCatalogLabels, typeLabel } from '@/lib/catalogs/labels';
import { createManualAssetAction, deleteManualAssetAction } from '@/lib/net-worth/actions';

export default async function ManualAssetsPage() {
  const supabase = await createSupabaseServerClient();

  const [{ data: assets }, { data: currencies }, assetTypes, assetTypeLabels] = await Promise.all([
    supabase
      .from('manual_assets')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    supabase.from('currencies').select('code').eq('is_active', true).order('code'),
    fetchCatalogOptions(supabase, 'asset_type'),
    fetchCatalogLabels(supabase, 'asset_type'),
  ]);

  return (
    <div className="mx-auto max-w-md space-y-6">
      <h1 className="font-display text-2xl">Activos manuales</h1>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-green/10">
            <Wallet className="h-5 w-5 text-ff-green" aria-hidden="true" />
          </div>
          <CardTitle className="text-base">Agregar activo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={createManualAssetAction} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" name="name" required placeholder="Toyota Corolla 2020" />
            </div>
            <CatalogSelect
              kind="asset_type"
              name="asset_type_id"
              label="Tipo"
              options={assetTypes}
              required
            />
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="value">Valor</Label>
                <Input id="value" name="value" type="number" step="0.01" min="0.01" required />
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

      {!assets || assets.length === 0 ? (
        <p className="text-center text-sm text-muted-foreground">Sin activos manuales registrados.</p>
      ) : (
        <div className="animate-fade-in-up overflow-hidden rounded-xl border border-border bg-card">
          {assets.map((a, i) => (
            <div
              key={a.id}
              className={`flex items-center justify-between px-4 py-3 ${i > 0 ? 'border-t border-border' : ''}`}
            >
              <div>
                <p className="font-medium">{a.name}</p>
                <p className="text-xs text-muted-foreground">
                  {typeLabel(assetTypeLabels, a.asset_type_id, a.type, ASSET_BEHAVIOR_LABELS)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <p className="font-mono text-ff-green">
                  {new Intl.NumberFormat('es-SV', {
                    style: 'currency',
                    currency: a.currency,
                  }).format(a.value)}
                </p>
                <form action={deleteManualAssetAction}>
                  <input type="hidden" name="asset_id" value={a.id} />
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
