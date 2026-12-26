/**
 * Medios de pago de Plus. Cada uno existe solo si sus variables están completas en el servidor; sin ellas la app no
 * muestra nada de cobro (docs/pagos.md §7). Para agregar otro: su configuración aquí, su módulo junto a `wompi.ts` y
 * su nombre en los `check` de `plan_orders` y `plan_payments`.
 */
import { PLANS } from '@flowfinance/shared/config';

type Env = Record<string, string | undefined>;

export type ProviderId = 'wompi' | 'transfer';

export const PERIODS = {
  mensual: { months: 1, amount: PLANS.plus.priceMonthlyUsd, label: '1 mes' },
  anual: { months: 12, amount: PLANS.plus.priceAnnualUsd, label: '1 año' },
} as const;

export type PeriodId = keyof typeof PERIODS;

export const periodId = (value: unknown): PeriodId => (value === 'anual' ? 'anual' : 'mensual');

/** Días que da la ley para retractarse (art. 13-A de la Ley de Protección al Consumidor). */
export const REFUND_DAYS = 8;

export const PROVIDER_NAMES: Record<string, string> = {
  wompi: 'Tarjeta (Wompi)',
  transfer: 'Transferencia',
  gift: 'Cortesía',
  paypal: 'PayPal',
  pagadito: 'Pagadito',
  n1co: 'n1co',
  bitcoin: 'Bitcoin',
};

export interface WompiConfig {
  appId: string;
  apiSecret: string;
  allowBitcoin: boolean;
}

export function wompiConfig(env: Env = process.env): WompiConfig | null {
  const appId = env.WOMPI_APP_ID?.trim();
  const apiSecret = env.WOMPI_API_SECRET?.trim();
  return appId && apiSecret ? { appId, apiSecret, allowBitcoin: env.WOMPI_ALLOW_BITCOIN?.trim() === 'true' } : null;
}

export interface TransferConfig {
  bank: string;
  account: string;
  holder: string;
  accountType: string | null;
  /** Celular ligado a la cuenta, para Transfer365. */
  phone: string | null;
}

export function transferConfig(env: Env = process.env): TransferConfig | null {
  const bank = env.TRANSFER_BANK?.trim();
  const account = env.TRANSFER_ACCOUNT?.trim();
  const holder = env.TRANSFER_HOLDER?.trim();
  if (!bank || !account || !holder) return null;
  return {
    bank,
    account,
    holder,
    accountType: env.TRANSFER_ACCOUNT_TYPE?.trim() || null,
    phone: env.TRANSFER_PHONE?.trim() || null,
  };
}

export function configuredProviders(env: Env = process.env): ProviderId[] {
  return [...(wompiConfig(env) ? (['wompi'] as const) : []), ...(transferConfig(env) ? (['transfer'] as const) : [])];
}

/** El comprobante sin espacios ni signos: el mismo número escrito de dos formas no sirve dos veces. */
export function normalizeReference(value: unknown): string | null {
  const reference = String(value ?? '')
    .toUpperCase()
    .replace(/[\s._/#-]/g, '');
  return /^[A-Z0-9]{3,80}$/.test(reference) ? reference : null;
}
