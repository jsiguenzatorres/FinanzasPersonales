import Link from 'next/link';
import { Card, CardContent } from '@flowfinance/ui';
import { SettingSwitch } from '@/components/settings/setting-switch';
import { readAiEnabled } from '@/lib/finn/permission';
import { setAiEnabledAction } from '@/lib/finn/settings';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/** Igual que la sección 4 de docs/legal/politica-privacidad.md: si cambia una, cambia la otra. */
const SENT: { feature: string; data: string }[] = [
  {
    feature: 'Chat con MiCartera',
    data: 'Tu pregunta y los datos necesarios para responderla: saldos, tarjetas, presupuesto y movimientos.',
  },
  { feature: 'Notas de voz y respuestas en audio', data: 'El audio que grabas y el texto que pides escuchar.' },
  { feature: 'Leer un recibo', data: 'La foto.' },
  { feature: 'Sugerir una categoría o un tipo de ingreso', data: 'El comercio, la descripción y el monto.' },
  { feature: 'Detectar suscripciones', data: 'Comercios, montos y fechas de tus gastos repetidos.' },
  { feature: 'Itinerario de viaje', data: 'Destino, fechas, viajeros, presupuesto y preferencias.' },
];

export default async function AiSettingsPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const enabled = await readAiEnabled(supabase, user!.id);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/app/configuracion" className="text-sm text-muted-foreground hover:underline">
          ← Configuración
        </Link>
        <h1 className="mt-2 font-display text-2xl">Inteligencia artificial</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          MiCartera usa servicios de otras empresas para leer recibos, responder y sugerir. Solo recibe datos cuando usas una de
          estas funciones.
        </p>
      </div>

      <Card>
        <CardContent className="py-2">
          {enabled === null ? (
            <p className="py-3 text-sm text-muted-foreground">No se pudo cargar esta opción. Recarga la página.</p>
          ) : (
            <SettingSwitch
              save={setAiEnabledAction}
              enabled={enabled}
              label="Usar inteligencia artificial"
              description="Si la apagas, no se envía ningún dato tuyo a la IA. Lo demás funciona igual: registras a mano y las categorías se sugieren según tu historial."
            />
          )}
        </CardContent>
      </Card>

      <section className="space-y-3">
        <h2 className="font-display text-lg">Qué se envía</h2>
        <Card>
          <CardContent className="py-2">
            <dl className="divide-y divide-border">
              {SENT.map(({ feature, data }) => (
                <div key={feature} className="py-3">
                  <dt className="font-medium">{feature}</dt>
                  <dd className="text-sm text-muted-foreground">{data}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
