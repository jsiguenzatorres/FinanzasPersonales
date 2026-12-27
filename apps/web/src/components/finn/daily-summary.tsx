import Link from 'next/link';
import { BellRing } from 'lucide-react';
import { Card, CardContent } from '@flowfinance/ui';
import { AssistantMark } from '@/components/finn/assistant-mark';
import { thisDeviceId } from '@/lib/push/device';
import { pushConfig } from '@/lib/push/send';
import { loadDailySummary } from '@/lib/finn/daily/load';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Sale solo en Inicio porque no gasta nada: no usa inteligencia artificial ni el servicio de voz. */
export async function DailySummary({
  userId,
  today,
  currency,
}: {
  userId: string;
  today: string;
  currency: string;
}) {
  const supabase = await createSupabaseServerClient();
  const lines = await loadDailySummary(supabase, userId, today, currency);
  if (!lines) return null;
  const offerNotices = pushConfig() !== null && (await thisDeviceId()) === null;

  return (
    <Card className="animate-fade-in-up">
      <CardContent className="py-4">
        <h2 className="mb-1 flex items-center gap-2 text-sm font-medium">
          <AssistantMark size={28} still />
          Tu resumen de hoy
        </h2>
        <ul>
          {lines.map((line) => (
            <li key={line.key}>
              <Link href={line.href} className="block rounded-md py-1.5 text-sm hover:text-primary">
                {line.parts.map((part, i) =>
                  typeof part === 'string' ? (
                    part
                  ) : (
                    <span key={i} className="font-mono font-medium">
                      {part.amount}
                    </span>
                  ),
                )}
              </Link>
            </li>
          ))}
        </ul>
        {offerNotices && (
          <Link
            href="/app/configuracion/avisos"
            className="mt-1 flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-primary"
          >
            <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
            Avísame en el teléfono antes de cada pago
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
