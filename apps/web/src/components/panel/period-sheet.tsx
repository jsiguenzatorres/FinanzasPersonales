'use client';

import { useState } from 'react';
import {
  isIsoDate,
  periodOf,
  type PeriodSelection,
  type TimeGrain,
} from '@flowfinance/shared/utils';
import { Button, Input, Label } from '@flowfinance/ui';
import { PERIOD_UNITS } from '@/lib/dashboard/panel/state';
import { Sheet } from './sheet';

const UNIT_NOW: Record<(typeof PERIOD_UNITS)[number], string> = {
  week: 'Esta semana',
  month: 'Este mes',
  bimester: 'Este bimestre',
  quarter: 'Este trimestre',
  fourmonth: 'Este cuatrimestre',
  semester: 'Este semestre',
  year: 'Este año',
};

/** Elegir fechas: volver a hoy con un toque o escribir un rango propio. */
export function PeriodSheet({
  period,
  today,
  onClose,
  onChange,
}: {
  period: PeriodSelection;
  today: string;
  onClose: () => void;
  onChange: (period: PeriodSelection) => void;
}) {
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const valid = isIsoDate(from) && isIsoDate(to) && from <= to;

  const choose = (next: PeriodSelection) => {
    onChange(next);
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Fechas"
      footer={
        <Button
          type="button"
          className="h-11 flex-1"
          disabled={!valid}
          onClick={() => choose({ unit: 'custom', from, to })}
        >
          Ver estas fechas
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        {PERIOD_UNITS.map((unit: TimeGrain) => (
          <button
            key={unit}
            type="button"
            onClick={() => choose(periodOf(today, unit))}
            className="h-11 rounded-lg border border-border px-3 text-left text-sm hover:bg-muted"
          >
            {UNIT_NOW[unit as (typeof PERIOD_UNITS)[number]]}
          </button>
        ))}
      </div>
      <div className="mt-5 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="panel-from">Desde</Label>
          <Input
            id="panel-from"
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="h-11 text-base"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="panel-to">Hasta</Label>
          <Input
            id="panel-to"
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className="h-11 text-base"
          />
        </div>
        {!valid && (
          <p className="text-sm text-ff-red sm:col-span-2">
            La fecha inicial debe ser anterior a la final.
          </p>
        )}
      </div>
    </Sheet>
  );
}
