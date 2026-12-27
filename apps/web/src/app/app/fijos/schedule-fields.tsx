'use client';

import { useState } from 'react';
import { Input, Label } from '@flowfinance/ui';
import {
  REPEAT_FREQS,
  REPEAT_LABELS,
  dayFrom,
  firstFrom,
  fortnightDays,
  type RepeatFreq,
} from '@/lib/repeats/schedule';

/** Cada cuánto, desde cuándo, hasta cuándo y si se anota solo. Lo lee `readScheduleForm`. */
export function ScheduleFields({
  from,
  today,
  current,
}: {
  /** Fecha del movimiento que se va a repetir: de ella se propone la siguiente. */
  from: string;
  today: string;
  current?: { frequency: RepeatFreq; next: string; end: string | null; auto: boolean };
}) {
  const propose = (frequency: RepeatFreq) =>
    firstFrom(from, { frequency, day: dayFrom(from, frequency) }, today);
  const [frequency, setFrequency] = useState<RepeatFreq>(current?.frequency ?? 'monthly');
  const [next, setNext] = useState(current?.next ?? propose('monthly'));
  const [touched, setTouched] = useState(!!current);
  const [first, second] = fortnightDays(next ? dayFrom(next, 'semimonthly') : 15);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="frequency">Se repite</Label>
          <select
            id="frequency"
            name="frequency"
            value={frequency}
            onChange={(e) => {
              const value = e.target.value as RepeatFreq;
              setFrequency(value);
              if (!touched) setNext(propose(value));
            }}
            className="flex h-10 w-full rounded-md border border-border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {REPEAT_FREQS.map((value) => (
              <option key={value} value={value}>
                {REPEAT_LABELS[value]}
              </option>
            ))}
          </select>
          {frequency === 'semimonthly' && (
            <p className="text-xs text-muted-foreground">
              Los días {first} y {second === 31 ? 'el último' : second} de cada mes.
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="next_run_date">Próxima vez</Label>
          <Input
            id="next_run_date"
            name="next_run_date"
            type="date"
            required
            min={current && current.next < today ? current.next : today}
            value={next}
            onChange={(e) => {
              setNext(e.target.value);
              setTouched(true);
            }}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="end_date">Termina el (opcional)</Label>
        <Input
          id="end_date"
          name="end_date"
          type="date"
          min={next || today}
          defaultValue={current?.end ?? ''}
        />
      </div>

      <fieldset className="space-y-2 text-sm">
        <legend className="mb-2 font-medium">Cuando llegue la fecha</legend>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="mode"
            value="auto"
            defaultChecked={current?.auto ?? true}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          Anotarlo solo, con el mismo monto (alquiler, salario…)
        </label>
        <label className="flex items-start gap-2">
          <input
            type="radio"
            name="mode"
            value="ask"
            defaultChecked={!(current?.auto ?? true)}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          Preguntarme antes, porque el monto cambia (luz, agua…)
        </label>
      </fieldset>
    </>
  );
}
