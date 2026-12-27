import { isIsoDate } from '@flowfinance/shared/utils';
import { REPEAT_LABELS, dayFrom, firstFrom, type RepeatFreq, type Schedule } from './schedule';

export type ScheduleInput = {
  schedule: Schedule;
  next: string;
  end: string | null;
  auto: boolean;
};

/**
 * Lo elegido en el formulario. `current` es de dónde sale el día del mes si la persona no cambió la próxima fecha: un
 * pago del 31 propone el 28 de febrero, pero sigue siendo del 31.
 */
export function readScheduleForm(
  formData: FormData,
  today: string,
  current: { from: string; day?: number; next?: string; frequency?: RepeatFreq },
): { ok: true; input: ScheduleInput } | { ok: false; error: string } {
  const frequency = String(formData.get('frequency') ?? '');
  const next = String(formData.get('next_run_date') ?? '');
  const end = String(formData.get('end_date') ?? '') || null;
  if (!Object.hasOwn(REPEAT_LABELS, frequency))
    return { ok: false, error: 'Elige cada cuánto se repite.' };
  if (!isIsoDate(next)) return { ok: false, error: 'Elige la próxima fecha.' };
  const freq = frequency as RepeatFreq;
  const unchanged = current.next !== undefined && next === current.next;
  if (next < today && !unchanged)
    return { ok: false, error: 'La próxima fecha no puede haber pasado.' };
  if (end && (!isIsoDate(end) || end < next)) {
    return { ok: false, error: 'La fecha final debe ser igual o posterior a la próxima.' };
  }

  const kept: Schedule = { frequency: freq, day: current.day ?? dayFrom(current.from, freq) };
  const proposed =
    current.next === undefined
      ? firstFrom(current.from, kept, today)
      : freq === current.frequency
        ? current.next
        : null;
  return {
    ok: true,
    input: {
      schedule: next === proposed ? kept : { frequency: freq, day: dayFrom(next, freq) },
      next,
      end,
      auto: formData.get('mode') !== 'ask',
    },
  };
}
