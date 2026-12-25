'use client';

import { setMonthlyMailAction, type MailSwitch as Target } from '@/lib/monthly/actions';
import { SettingSwitch } from './setting-switch';

/** Interruptor de un envío mensual. */
export function MailSwitch({
  target,
  ...props
}: { target: Target } & Omit<React.ComponentProps<typeof SettingSwitch>, 'save'>) {
  return <SettingSwitch {...props} save={(enabled) => setMonthlyMailAction(target, enabled)} />;
}
