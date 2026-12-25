'use client';

import { setActivityExpenseAction, setTaxFiledAction } from '@/lib/tax/actions';
import { SettingSwitch } from './settings/setting-switch';

/** Marca un gasto como necesario para ganar ingresos por cuenta propia. */
export function ActivityExpenseSwitch({ transactionId, enabled }: { transactionId: string; enabled: boolean }) {
  return (
    <SettingSwitch
      label="Es un gasto de mi actividad"
      description="Para la renta: lo necesario para ganar tus ingresos por cuenta propia. Guarda la factura."
      enabled={enabled}
      save={(on) => setActivityExpenseAction(transactionId, on)}
    />
  );
}

export function TaxFiledSwitch({ year, enabled }: { year: number; enabled: boolean }) {
  return (
    <SettingSwitch
      label={`Ya presenté mi declaración de ${year}`}
      description="Así dejamos de recordártelo."
      enabled={enabled}
      save={(on) => setTaxFiledAction(year, on)}
    />
  );
}
