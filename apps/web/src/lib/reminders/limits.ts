/**
 * Tope de recordatorios por titular y por corrida del cron (una vez al día).
 *
 * Los correos salen desde el dominio verificado de la plataforma hacia
 * direcciones que escribe cada titular. Sin tope, una sola cuenta con cientos de
 * "préstamos" podría usar el dominio para enviar correo masivo y arruinar la
 * reputación de envío de todos. 25 al día sobra para un uso personal normal.
 *
 * Lo que no se envía por el tope NO se registra en `notifications`, así que
 * vuelve a evaluarse en la corrida siguiente.
 */
export const MAX_REMINDERS_PER_LENDER_PER_RUN = 25;

export interface SendBudget {
  /** Reserva un envío para este titular. false = ya llegó a su tope. */
  tryTake(userId: string): boolean;
}

export function createSendBudget(limitPerUser: number = MAX_REMINDERS_PER_LENDER_PER_RUN): SendBudget {
  const used = new Map<string, number>();
  return {
    tryTake(userId) {
      const count = used.get(userId) ?? 0;
      if (count >= limitPerUser) return false;
      used.set(userId, count + 1);
      return true;
    },
  };
}
