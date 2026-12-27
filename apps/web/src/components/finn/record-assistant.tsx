'use client';

import { useActionState, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Card, CardContent, Input } from '@flowfinance/ui';
import { AssistantMark } from '@/components/finn/assistant-mark';
import { MicButton } from '@/components/finn/mic-button';
import { useVoiceNote } from '@/components/finn/use-voice-note';
import { SubmitButton } from '@/components/submit-button';
import { saveRecordAction, understandRecordAction } from '@/lib/finn/record/actions';
import {
  applyAnswer,
  blockedReason,
  checkAnswer,
  DATE_KEY,
  KIND_LABELS,
  missingRequired,
  nextStep,
  startAnswers,
  stepsFor,
  summarize,
  toFields,
  type Answers,
  type RecordData,
  type RecordKind,
} from '@/lib/finn/record/flows';

const KINDS = Object.keys(KIND_LABELS) as RecordKind[];

const chip =
  'rounded-full border border-border bg-card px-3 py-1.5 text-sm transition-colors hover:border-primary disabled:opacity-50';

function Bubble({ mine, children }: { mine?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
      {!mine && <AssistantMark size={28} still />}
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm ${
          mine
            ? 'rounded-br-sm bg-primary text-primary-foreground'
            : 'rounded-bl-sm border border-border bg-card'
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/** La cifra va en su propia etiqueta: con los montos ocultos se difumina ella y el nombre se lee. */
function ChoiceLabel({ text }: { text: string }) {
  const [name, ...detail] = text.split(' — ');
  if (detail.length === 0) return <>{name}</>;
  return (
    <>
      {name} — <span>{detail.join(' — ')}</span>
    </>
  );
}

export function RecordAssistant({
  data,
  canUseAi,
  saved,
}: {
  data: RecordData;
  canUseAi: boolean;
  /** Lo que se acaba de guardar, para decirlo antes de empezar otro. */
  saved: string | null;
}) {
  const [saveState, save] = useActionState(saveRecordAction, null);
  const [kind, setKind] = useState<RecordKind | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [sentence, setSentence] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const voice = useVoiceNote((text) => setSentence((prev) => (prev ? `${prev} ${text}` : text)));

  const step = !kind
    ? null
    : editing
      ? (stepsFor(kind, answers, data).find((s) => s.key === editing) ?? null)
      : reviewing && missingRequired(kind, answers, data).length === 0
        ? null
        : nextStep(kind, answers, data);
  const blocked = kind ? blockedReason(kind, data) : null;
  const rows = kind ? summarize(kind, answers, data) : [];

  useEffect(() => {
    if (kind) endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [kind, step?.key, reviewing]);

  function reset() {
    setKind(null);
    setAnswers({});
    setEditing(null);
    setReviewing(false);
    setSaid(null);
    setTyped('');
    setError(null);
  }

  function start(next: RecordKind, initial: Answers = {}) {
    setKind(next);
    setAnswers(startAnswers(next, data, initial));
    setEditing(null);
    setReviewing(false);
    setTyped('');
    setError(null);
  }

  function answer(value: string) {
    if (!kind || !step) return;
    const checked = checkAnswer(kind, step, value, answers, data);
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setAnswers(applyAnswer(kind, answers, step.key, checked.value, data));
    setEditing(null);
    setTyped('');
    setError(null);
  }

  async function understand(e: FormEvent) {
    e.preventDefault();
    const text = sentence.trim();
    if (!text) return;
    setThinking(true);
    setError(null);
    try {
      const result = await understandRecordAction(text);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaid(text);
      setSentence('');
      start(result.kind, result.answers);
    } catch {
      setError('No pude entenderlo ahora. Toca uno de los botones para registrarlo.');
    } finally {
      setThinking(false);
    }
  }

  /** La fecha ya viene con hoy: se cambia desde el resumen. */
  const dateKey = kind ? DATE_KEY[kind] : '';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto">
        {saved && !kind && (
          <p
            role="status"
            className="rounded-md border border-ff-green/40 bg-ff-green/10 px-3 py-2 text-sm"
          >
            Guardado: {saved.toLowerCase()}. ¿Anotamos otro?
          </p>
        )}
        <Bubble>
          ¿Qué anotamos? Toca un botón{canUseAi ? ', o dímelo con tus palabras o con tu voz.' : '.'}
        </Bubble>
        {!kind && (
          <div className="flex flex-wrap gap-2 pl-9">
            {KINDS.map((k) => (
              <button key={k} type="button" className={chip} onClick={() => start(k)}>
                {KIND_LABELS[k]}
              </button>
            ))}
          </div>
        )}

        {kind && (
          <>
            <Bubble mine>{said ?? KIND_LABELS[kind]}</Bubble>
            {blocked ? (
              <Bubble>{blocked}</Bubble>
            ) : (
              <>
                {rows.length > 0 && (
                  <Card data-show-amounts="">
                    <CardContent className="py-3">
                      <p className="mb-1 text-xs text-muted-foreground">
                        {KIND_LABELS[kind]} — toca un dato para cambiarlo
                      </p>
                      <dl>
                        {rows.map((r) => (
                          <button
                            key={r.key}
                            type="button"
                            disabled={kind === 'interest_payment' && r.key === 'amount'}
                            onClick={() => {
                              setEditing(r.key);
                              setTyped('');
                              setError(null);
                            }}
                            className="flex w-full items-baseline justify-between gap-3 border-b border-border/60 py-1.5 text-left text-sm last:border-0 enabled:hover:text-primary"
                          >
                            <dt className="text-muted-foreground">{r.label}</dt>
                            <dd className="text-right font-medium">
                              {r.key === dateKey && answers[dateKey] === data.today
                                ? 'Hoy'
                                : r.value}
                            </dd>
                          </button>
                        ))}
                      </dl>
                    </CardContent>
                  </Card>
                )}

                {step ? (
                  <>
                    <Bubble>
                      {step.question}
                      {step.optional && <span className="text-muted-foreground"> (opcional)</span>}
                    </Bubble>
                    <div className="space-y-2 pl-9">
                      {step.choices && step.choices.length > 0 && (
                        <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto">
                          {step.choices.map((c) => (
                            <button
                              key={c.value}
                              type="button"
                              className={chip}
                              onClick={() => answer(c.value)}
                            >
                              <ChoiceLabel text={c.label} />
                            </button>
                          ))}
                        </div>
                      )}
                      {step.input !== 'choice' && (
                        <form
                          className="flex gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            answer(typed);
                          }}
                        >
                          <Input
                            key={step.key}
                            autoFocus
                            aria-label={step.label}
                            type={step.input === 'date' ? 'date' : 'text'}
                            inputMode={
                              step.input === 'money' || step.input === 'number'
                                ? 'decimal'
                                : step.input === 'email'
                                  ? 'email'
                                  : undefined
                            }
                            placeholder={
                              step.input === 'person' ? 'O escribe otro nombre' : undefined
                            }
                            value={typed}
                            onChange={(e) => setTyped(e.target.value)}
                          />
                          <Button type="submit">Listo</Button>
                        </form>
                      )}
                      {step.optional && !editing && (
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => answer('')}
                          >
                            Saltar
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setReviewing(true)}
                          >
                            Ya está, revisar
                          </Button>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <Bubble>Revisa los datos. No guardo nada hasta que confirmes.</Bubble>
                    <form action={save} className="pl-9">
                      <input type="hidden" name="record_kind" value={kind} />
                      {Object.entries(toFields(kind, answers, data)).map(([name, value]) => (
                        <input key={name} type="hidden" name={name} value={value} />
                      ))}
                      <SubmitButton>Confirmar y guardar</SubmitButton>
                      {saveState && (
                        <p role="alert" className="mt-2 text-sm text-ff-red">
                          {saveState.error}
                        </p>
                      )}
                    </form>
                  </>
                )}
              </>
            )}
            <button
              type="button"
              onClick={reset}
              className="pl-9 text-xs text-muted-foreground underline"
            >
              Empezar de nuevo
            </button>
          </>
        )}
        {error && (
          <p role="alert" className="pl-9 text-sm text-ff-red">
            {error}
          </p>
        )}
        <div ref={endRef} />
      </div>

      {canUseAi && !kind && (
        <div className="mt-4 space-y-2">
          <form onSubmit={understand} className="flex gap-2">
            <Input
              aria-label="Dime qué quieres registrar"
              value={sentence}
              onChange={(e) => setSentence(e.target.value)}
              placeholder={voice.isRecording ? 'Escuchando...' : 'Ej.: gasté 12 en almuerzo'}
              disabled={voice.isRecording || thinking}
              maxLength={500}
              className="flex-1"
            />
            <MicButton
              isRecording={voice.isRecording}
              isProcessing={voice.isProcessing}
              onClick={voice.toggleRecording}
            />
            <Button
              type="submit"
              disabled={thinking || voice.isRecording || voice.isProcessing || !sentence.trim()}
            >
              {thinking ? 'Leyendo…' : 'Enviar'}
            </Button>
          </form>
          <p className="text-xs text-muted-foreground">
            {voice.isProcessing
              ? 'Transcribiendo tu nota de voz...'
              : 'Decírmelo con tus palabras gasta un mensaje del mes, y la nota de voz, además, 1 ayuda con IA. Con los botones no gasta.'}
          </p>
          {voice.voiceError && <p className="text-xs text-ff-red">{voice.voiceError}</p>}
        </div>
      )}
    </div>
  );
}
