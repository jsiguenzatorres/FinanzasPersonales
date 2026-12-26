import Link from 'next/link';
import { getPlanLimits, hasPlus } from '@flowfinance/shared/config';
import { Button, Card, CardContent } from '@flowfinance/ui';
import { FINN_NAME_BY_PLAN } from '@flowfinance/finn/prompts/system';
import { AI_SETTINGS_PATH, readAiEnabled } from '@/lib/finn/permission';
import { readMonthUsage } from '@/lib/plans/usage';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { VoiceMessageForm } from '@/components/finn/voice-message-form';
import { AssistantMark } from '@/components/finn/assistant-mark';
import { SpeakButton } from '@/components/finn/speak-button';
import { RecordAssistant } from '@/components/finn/record-assistant';
import { loadRecordData } from '@/lib/finn/record/data';
import { KIND_LABELS, type RecordKind } from '@/lib/finn/record/flows';

const SUGGESTED_QUESTIONS = [
  '¿Cuánto llevo gastado este mes?',
  '¿Cómo va mi presupuesto?',
  '¿Cuál es mi patrimonio neto?',
  '¿Cuánto tengo en mis cuentas?',
];

export default async function FinnPage({
  searchParams,
}: {
  searchParams: Promise<{ conversation_id?: string; modo?: string; hecho?: string; n?: string }>;
}) {
  const { conversation_id: conversationId, modo, hecho, n } = await searchParams;
  const recording = modo === 'registrar';
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: profile }, aiEnabled, used] = await Promise.all([
    supabase.from('users').select('plan, plus_until, is_superadmin').eq('id', user!.id).single(),
    readAiEnabled(supabase, user!.id),
    readMonthUsage(supabase, user!.id),
  ]);
  const monthly = getPlanLimits(profile).limits.finnMessagesPerMonth;
  const left = profile?.is_superadmin ? null : Math.max(0, monthly - used.message);

  const role = FINN_NAME_BY_PLAN[hasPlus(profile) ? 'pro' : 'free'];

  let messages: Array<{ role: string; content: string | null }> = [];
  if (conversationId) {
    const { data } = await supabase
      .from('finn_messages')
      .select('role, content')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    messages = data ?? [];
  }

  const canSpeak = Boolean(process.env.GOOGLE_CLOUD_TTS_CREDENTIALS);
  const recordData = recording ? await loadRecordData(supabase, user!.id) : null;
  const saved = hecho && Object.hasOwn(KIND_LABELS, hecho) ? KIND_LABELS[hecho as RecordKind] : null;

  return (
    <div className="mx-auto flex h-[calc(100dvh-11.5rem)] max-w-2xl flex-col lg:h-[calc(100dvh-8rem)]">
      <div className="mb-4 flex items-center gap-3">
        <AssistantMark size={48} />
        <div>
          <h1 className="font-display text-2xl">MiCartera</h1>
          <p className="text-sm text-muted-foreground">
            {role ? `${role} · ` : ''}
            {recording ? 'Anota gastos, ingresos, préstamos y deudas' : 'Pregúntale sobre tus finanzas reales'}
          </p>
          {left !== null && (
            <Link href="/app/plan" className="text-xs text-ff-blue underline-offset-4 hover:underline">
              Te quedan {left} de {monthly} mensajes este mes
            </Link>
          )}
        </div>
      </div>

      <nav aria-label="Modo de MiCartera" className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-border p-1">
        {[
          { href: '/app/finn', label: 'Preguntar', active: !recording },
          { href: '/app/finn?modo=registrar', label: 'Registrar', active: recording },
        ].map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.active ? 'page' : undefined}
            className={`rounded-md py-1.5 text-center text-sm font-medium ${
              tab.active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-card'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {recordData ? (
        <RecordAssistant key={n ?? 'nuevo'} data={recordData} canUseAi={aiEnabled !== false} saved={saved} />
      ) : (
        <>
      <div className="flex-1 space-y-3 overflow-y-auto">
        {aiEnabled === false && (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
              <p className="text-muted-foreground">Apagaste la inteligencia artificial, así que MiCartera no puede responder.</p>
              <Button asChild size="sm">
                <Link href={AI_SETTINGS_PATH}>Ver la configuración</Link>
              </Button>
            </CardContent>
          </Card>
        )}
        {messages.length === 0 ? (
          aiEnabled !== false && (
          <Card className="animate-fade-in-up">
            <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
              <AssistantMark size={112} className="shadow-xl shadow-landing-ink/25" />
              <Link href="/app/perfil#icono" className="text-xs text-ff-blue underline-offset-4 hover:underline">
                Cambiar mi icono
              </Link>
              <p className="text-muted-foreground">¡Hola! Soy MiCartera. Pregúntame cosas como:</p>
              <div className="flex flex-wrap justify-center gap-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <span
                    key={q}
                    className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground"
                  >
                    {q}
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>
          )
        ) : (
          messages.map((m, i) => (
            <div
              key={i}
              className={`flex items-end gap-2 ${m.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {m.role === 'assistant' && (
                <AssistantMark size={28} still />
              )}
              <div className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-sm ${
                    m.role === 'user'
                      ? 'rounded-br-sm bg-primary text-primary-foreground'
                      : 'rounded-bl-sm border border-border bg-card'
                  }`}
                >
                  {m.content}
                </div>
                {m.role === 'assistant' && m.content && canSpeak && aiEnabled !== false && <SpeakButton text={m.content} />}
              </div>
            </div>
          ))
        )}
      </div>

      {aiEnabled !== false && <VoiceMessageForm conversationId={conversationId ?? null} />}
        </>
      )}
    </div>
  );
}
