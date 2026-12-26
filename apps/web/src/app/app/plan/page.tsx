import { getPlanLimits, hasPlus, PLANS } from '@flowfinance/shared/config';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Label } from '@flowfinance/ui';
import { SubmitButton } from '@/components/submit-button';
import { PLUS_MODULES } from '@/lib/plans/features';
import { savePlanFeedbackAction } from '@/lib/plans/feedback';
import { readMonthUsage } from '@/lib/plans/usage';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { locksOn } from '@/lib/plans/access';
import { providersFor } from '@/lib/payments/access';
import { PaymentsSection } from './payments-section';

const ANSWERS = [
  { value: 'yes', label: 'Sí' },
  { value: 'maybe', label: 'Tal vez' },
  { value: 'no', label: 'No' },
];

export default async function PlanPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user!.id;

  const [{ data: profile }, used, { count: files }, { data: answer }, locks] = await Promise.all([
    supabase.from('users').select('plan, plus_until, is_superadmin').eq('id', userId).single(),
    readMonthUsage(supabase, userId),
    supabase.from('attachments').select('id', { count: 'exact', head: true }).eq('user_id', userId),
    supabase.from('plan_feedback').select('would_pay, missed_feature').eq('user_id', userId).maybeSingle(),
    locksOn(supabase),
  ]);

  const canPay = (await providersFor(profile?.is_superadmin === true)).length > 0;
  // Con el cobro a la vista ya no tiene sentido decir que no se cobra.
  const charging = locks || canPay;
  const plan = getPlanLimits(profile);
  // Con fecha solo si el Plus es pagado o regalado y sigue vigente; el que viene de `plan` no vence.
  const until =
    profile?.plus_until && profile.plan === 'free' && hasPlus(profile)
      ? new Date(profile.plus_until).toLocaleDateString('es-SV', { dateStyle: 'long', timeZone: 'America/El_Salvador' })
      : null;
  const { limits } = plan;
  const quotas = [
    { label: 'Mensajes a MiCartera', used: used.message, max: limits.finnMessagesPerMonth },
    { label: 'Recibos leídos con foto', used: used.receipt, max: limits.receiptsPerMonth },
    { label: 'Itinerarios de viaje', used: used.itinerary, max: limits.itinerariesPerMonth },
    { label: 'Ayudas con IA (sugerencias, voz, audio y análisis)', used: used.assist, max: limits.assistsPerMonth },
    { label: 'Archivos adjuntos', used: files ?? 0, max: limits.attachments.maxCount },
  ];

  return (
    <div className="space-y-6" data-show-amounts="">
      <h1 className="font-display text-2xl">Tu plan</h1>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle className="text-base">Plan {plan.displayName}</CardTitle>
          <CardDescription>
            {profile?.is_superadmin
              ? 'Cuenta de administrador: sin cupos.'
              : 'Los cupos de mensajes, recibos, itinerarios y ayudas se renuevan el día 1.'}
            {until && ` Tienes Plus hasta el ${until}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {quotas.map((q) => (
            <div key={q.label} className="space-y-1.5">
              <div className="flex justify-between gap-3 text-sm">
                <span>{q.label}</span>
                <span className="shrink-0 font-mono text-muted-foreground">
                  {q.used} de {q.max}
                </span>
              </div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-label={q.label}
                aria-valuenow={Math.min(q.used, q.max)}
                aria-valuemin={0}
                aria-valuemax={q.max}
              >
                <div
                  className={q.used >= q.max ? 'h-full bg-ff-yellow' : 'h-full bg-ff-blue'}
                  style={{ width: `${Math.min(100, (q.used / q.max) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <PaymentsSection supabase={supabase} userId={userId} canPay={canPay} />

      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle className="text-base">{charging ? 'Qué incluye Plus' : 'Acceso anticipado'}</CardTitle>
          <CardDescription>
            {charging ? 'Cuesta $' : 'Hoy no se cobra nada y todos los módulos están abiertos. Más adelante habrá un plan Plus de $'}
            {PLANS.plus.priceMonthlyUsd} al mes o ${PLANS.plus.priceAnnualUsd} al año, con IVA incluido.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>Plus {charging ? 'tiene' : 'tendrá'} cupos más grandes y estas funciones:</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {PLUS_MODULES.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <p className="text-muted-foreground">
            {locks
              ? 'En Gratis, lo que ya registraste de estas funciones se conserva y lo puedes ver y borrar.'
              : canPay
                ? 'Hoy todos los módulos están abiertos. Nada de lo que registres se borra.'
                : 'Te avisaremos 30 días antes de empezar a cobrar, y por usar la app desde ahora tendrás 3 meses de Plus sin costo. Nada de lo que registres se borra.'}
          </p>
        </CardContent>
      </Card>

      <Card className="animate-fade-in-up">
        <CardHeader>
          <CardTitle className="text-base">Ayúdanos a decidir</CardTitle>
          <CardDescription>
            {answer ? 'Ya respondiste; puedes cambiar tu respuesta.' : 'Son dos preguntas.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={savePlanFeedbackAction} className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">¿Pagarías ${PLANS.plus.priceMonthlyUsd} al mes por Plus?</legend>
              <div className="flex gap-2">
                {ANSWERS.map((a) => (
                  <label
                    key={a.value}
                    className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-ff-blue has-[:checked]:bg-ff-blue/10"
                  >
                    <input type="radio" name="would_pay" value={a.value} required defaultChecked={answer?.would_pay === a.value} />
                    {a.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="space-y-1.5">
              <Label htmlFor="missed_feature">¿Qué función echarías de menos si no la tuvieras?</Label>
              <textarea
                id="missed_feature"
                name="missed_feature"
                rows={3}
                maxLength={500}
                defaultValue={answer?.missed_feature ?? ''}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <SubmitButton>Enviar respuesta</SubmitButton>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
