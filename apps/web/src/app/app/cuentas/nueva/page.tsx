import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
} from '@flowfinance/ui';
import { Wallet } from 'lucide-react';
import { ACCOUNT_CODE_MAX_LENGTH } from '@flowfinance/shared/schemas';
import { createAccountAction } from '@/lib/accounts/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { fetchCatalogOptions } from '@/lib/catalogs/queries';
import { CatalogSelect } from '@/components/catalog-select';
import { SubmitButton } from '@/components/submit-button';

const ACCOUNT_TYPES = [
  { value: 'checking', label: 'Cuenta corriente' },
  { value: 'savings', label: 'Ahorro' },
  { value: 'cash', label: 'Efectivo' },
  { value: 'digital_wallet', label: 'Billetera digital' },
  { value: 'fx', label: 'Divisas' },
];

export default async function NewAccountPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: currencies }, banks] = await Promise.all([
    supabase.from('currencies').select('code, name').eq('is_active', true).order('code'),
    fetchCatalogOptions(supabase, 'bank'),
  ]);

  return (
    <div className="mx-auto max-w-md">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <Wallet className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle>Nueva cuenta</CardTitle>
          <CardDescription>Registra dónde guardas tu dinero</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={createAccountAction} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" name="name" required placeholder="BAC Corriente" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="type">Tipo</Label>
              <select
                id="type"
                name="type"
                required
                className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <CatalogSelect kind="bank" name="bank_id" label="Banco (opcional)" options={banks} emptyLabel="Sin banco" />
            <div className="space-y-1.5">
              <Label htmlFor="account_code">Código de cuenta (opcional)</Label>
              <Input
                id="account_code"
                name="account_code"
                maxLength={ACCOUNT_CODE_MAX_LENGTH}
                autoComplete="off"
                placeholder="000-000-000000-0"
              />
              <p className="text-xs text-muted-foreground">
                El número con el que el banco identifica la cuenta. Te ayuda a distinguir varias cuentas del mismo
                banco; en la lista solo se ven los últimos 4.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-4">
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
              <div className="space-y-1.5">
                <Label htmlFor="initial_balance">Saldo actual</Label>
                <Input
                  id="initial_balance"
                  name="initial_balance"
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  defaultValue="0"
                />
              </div>
            </div>
            <SubmitButton className="w-full">Crear cuenta</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
