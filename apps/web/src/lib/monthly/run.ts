import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@flowfinance/shared/types';
import type { SendMail } from './mail';

export type Admin = SupabaseClient<Database>;

/** Lo que comparten los dos envíos mensuales. */
export interface MonthlyRun {
  admin: Admin;
  now: Date;
  send: SendMail;
  /** Falso cuando se acaba el tiempo de esta corrida: lo que falte sale en la siguiente. */
  hasTime(): boolean;
  /** Espera entre correos: el proveedor limita cuántos acepta por segundo. */
  pause(): Promise<void>;
}

export interface MonthlyResult {
  sent: number;
  failed: number;
  /** Quedó algo para la próxima corrida. */
  pending: boolean;
}

/** Deja constancia del envío, igual que los recordatorios de cobro. */
export async function logMail(
  admin: Admin,
  mail: {
    userId: string;
    type: 'debtor_statement' | 'monthly_report';
    entityId: string;
    title: string;
    period: string;
    error: string | null;
  },
): Promise<void> {
  const at = new Date().toISOString();
  await admin.from('notifications').insert({
    user_id: mail.userId,
    channel: 'email',
    severity: 'info',
    status: mail.error ? 'failed' : 'sent',
    title: mail.title,
    body: `Mes ${mail.period}.`,
    related_entity_id: mail.entityId,
    related_entity_type: mail.type,
    scheduled_for: at,
    sent_at: mail.error ? null : at,
    failed_reason: mail.error,
    metadata: { period: mail.period },
  });
}
