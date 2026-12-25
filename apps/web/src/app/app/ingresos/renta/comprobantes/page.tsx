import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Check } from 'lucide-react';
import { Card, CardContent } from '@flowfinance/ui';
import { AttachmentsSection } from '@/components/attachments-section';
import { ExportButton } from '@/components/export-button';
import { ReceiptUploadButton } from '@/components/receipt-upload-button';
import { listAttachments } from '@/lib/attachments/actions';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loadDeductibleExpenses } from '@/lib/tax/load';
import {
  TAX_YEAR_ENTITY,
  progressText,
  receiptGroups,
  receiptProgress,
  receiptsReport,
  taxYearEntityId,
} from '@/lib/tax/receipts';
import { money } from '@/lib/tax/report';
import { taxYearFrom } from '@/lib/tax/year';
import { PlusNotice } from '@/components/plus/plus-notice';
import { isPlusLocked } from '@/lib/plans/access';

const day = new Intl.DateTimeFormat('es-SV', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Los gastos deducibles de un año, con su factura o sin ella, y las constancias. */
export default async function TaxReceiptsPage({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { year } = taxYearFrom((await searchParams).anio);

  const { data: profile } = await supabase.from('users').select('country').eq('id', user.id).single();
  if ((profile?.country ?? 'SV') !== 'SV') redirect('/app/ingresos/renta');

  const [expenses, documents] = await Promise.all([
    loadDeductibleExpenses(supabase, user.id, year),
    listAttachments(TAX_YEAR_ENTITY, taxYearEntityId(year)),
  ]);
  const groups = receiptGroups(expenses);
  const locked = await isPlusLocked(supabase);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link href={`/app/ingresos/renta?anio=${year}`} className="text-sm text-muted-foreground hover:underline">
          ← Impuesto sobre la renta {year}
        </Link>
        <h1 className="mt-2 font-display text-2xl">Comprobantes de {year}</h1>
        <div className="mt-1 flex items-start justify-between gap-3">
          <p className="text-sm text-muted-foreground">{progressText(receiptProgress(expenses))}</p>
          {groups.length > 0 && <ExportButton report={receiptsReport(expenses, year)} />}
        </div>
      </div>

      {locked && <PlusNotice />}

      <Card>
        <CardContent className="py-5">
          <AttachmentsSection
            canAdd={!locked}
            entityType={TAX_YEAR_ENTITY}
            entityId={taxYearEntityId(year)}
            initialAttachments={documents}
            title="Documentos del año"
            description="Tu constancia de retención, la declaración presentada y otros papeles que no son de un gasto."
          />
        </CardContent>
      </Card>

      {groups.map((group) => (
        <Card key={group.kind}>
          <CardContent className="py-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-display text-lg">{group.label}</h2>
              <p className="shrink-0 font-mono text-sm">{money(group.total)}</p>
            </div>
            <ul className="mt-2 divide-y divide-border">
              {group.items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-3">
                  <Link href={`/app/gastos/${item.id}`} className="min-w-0 flex-1 hover:underline">
                    <span className="block truncate text-sm font-medium">{item.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {day.format(new Date(`${item.date}T00:00:00Z`))} · <span className="font-mono">{money(item.amount)}</span>
                    </span>
                  </Link>
                  {item.hasReceipt ? (
                    <span className="flex shrink-0 items-center gap-1 text-sm text-ff-green">
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Guardado
                    </span>
                  ) : locked ? (
                    <span className="shrink-0 text-sm text-muted-foreground">Sin comprobante</span>
                  ) : (
                    <ReceiptUploadButton transactionId={item.id} label={item.label} />
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}

      <div className="space-y-2 text-xs text-muted-foreground">
        <p>
          Aquí salen los gastos en dólares de las categorías Médico, Farmacia, Dentista y Colegiatura, y los que marques como «gasto de mi
          actividad» al abrirlos en Gastos.
        </p>
        <p>
          Con salarios de hasta $9,100 al año se aplica una deducción fija y no necesitas facturas de gastos. En los demás casos, guárdalas seis
          años: Hacienda puede pedirlas.
        </p>
      </div>
    </div>
  );
}
