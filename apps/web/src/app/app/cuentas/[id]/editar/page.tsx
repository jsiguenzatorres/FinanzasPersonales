import Link from 'next/link';
import { notFound } from 'next/navigation';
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
import { editAccountAction } from '@/lib/accounts/actions';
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

export default async function EditAccountPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: account } = await supabase
    .from('accounts')
    .select('id, name, type, bank_id, account_number_mask, currency, balance')
    .eq('id', id)
    .single();

  if (!account) notFound();

  const banks = await fetchCatalogOptions(supabase, 'bank', account.bank_id);

  return (
    <div className="mx-auto max-w-md">
      <Card className="animate-fade-in-up">
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-[10px] bg-ff-blue/10">
            <Wallet className="h-5 w-5 text-ff-blue" aria-hidden="true" />
          </div>
          <CardTitle>Editar cuenta</CardTitle>
          <CardDescription>
            Moneda ({account.currency}) y saldo no son editables aquí — el saldo se calcula
            automáticamente de tus movimientos. Si no coincide con tu banco,{' '}
            <Link href={`/app/cuentas/${account.id}/cuadrar`} className="underline">
              cuádralo aquí
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form action={editAccountAction} className="space-y-4">
            <input type="hidden" name="account_id" value={account.id} />
            <div className="space-y-1.5">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" name="name" required defaultValue={account.name} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="type">Tipo</Label>
              <select
                id="type"
                name="type"
                required
                defaultValue={account.type}
                className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <CatalogSelect
              kind="bank"
              name="bank_id"
              label="Banco (opcional)"
              options={banks}
              defaultValue={account.bank_id}
              emptyLabel="Sin banco"
            />
            <div className="space-y-1.5">
              <Label htmlFor="account_code">Código de cuenta (opcional)</Label>
              <Input
                id="account_code"
                name="account_code"
                maxLength={ACCOUNT_CODE_MAX_LENGTH}
                autoComplete="off"
                placeholder="000-000-000000-0"
                defaultValue={account.account_number_mask ?? ''}
              />
              <p className="text-xs text-muted-foreground">
                El número con el que el banco identifica la cuenta. En la lista solo se ven los últimos 4.
              </p>
            </div>
            <SubmitButton className="w-full">Guardar cambios</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
