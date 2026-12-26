import type { Database } from '@flowfinance/shared/types';

type Table = keyof Database['public']['Tables'];

/**
 * Lo que entra en la descarga «Mis datos» y por qué columna se reconoce al dueño. RLS ya limita la lectura, pero en
 * los espacios compartidos también deja ver lo de otras personas, y eso no es parte de los datos propios.
 * `tables.test.ts` falla si una tabla nueva no está aquí ni en `NOT_PERSONAL`.
 */
export const MY_DATA = {
  users: 'id',
  user_settings: 'user_id',
  accounts: 'user_id',
  credit_cards: 'user_id',
  cc_statements: 'user_id',
  cc_installment_plans: 'user_id',
  cc_installment_interest_postings: 'user_id',
  transactions: 'user_id',
  income_entries: 'user_id',
  // Con las del sistema: sin ellas, los movimientos traerían solo el código de su categoría.
  categories: 'user_id',
  user_category_overrides: 'user_id',
  user_hidden_categories: 'user_id',
  catalog_items: 'user_id',
  budgets: 'user_id',
  // Sin columna de dueño: RLS solo deja leer las de presupuestos propios.
  budget_categories: null,
  spending_limits: 'user_id',
  recurrings: 'user_id',
  subscriptions: 'user_id',
  debts: 'user_id',
  debt_payments: 'user_id',
  family_loans: 'user_id',
  family_loan_payments: 'user_id',
  loan_portfolio: 'user_id',
  loan_payments: 'user_id',
  contacts: 'user_id',
  goals: 'user_id',
  goal_contributions: 'user_id',
  investments: 'user_id',
  investment_transactions: 'user_id',
  manual_assets: 'user_id',
  manual_liabilities: 'user_id',
  net_worth_snapshots: 'user_id',
  trips: 'user_id',
  trip_expenses: 'user_id',
  collab_spaces: 'owner_id',
  collab_members: 'user_id',
  attachments: 'user_id',
  finn_conversations: 'user_id',
  finn_messages: 'user_id',
  finn_insights: 'user_id',
  notifications: 'user_id',
  alert_rules: 'user_id',
  statement_recipients: 'user_id',
  saved_views: 'user_id',
  simulations: 'user_id',
  tax_records: 'user_id',
  flow_scores: 'user_id',
  streaks: 'user_id',
  user_achievements: 'user_id',
  devices: 'user_id',
  billing_customers: 'user_id',
  billing_subscriptions: 'user_id',
  ai_usage: 'user_id',
  plan_orders: 'user_id',
  plan_payments: 'user_id',
  plan_feedback: 'user_id',
  legal_acceptances: 'user_id',
  audit_log: 'user_id',
} as const satisfies Partial<Record<Table, 'id' | 'user_id' | 'owner_id' | null>>;

/** Tablas iguales para todos, o de uso interno que la sesión del usuario no puede leer. */
export const NOT_PERSONAL = [
  'achievements',
  'currencies',
  'fx_rates',
  'billing_events',
  'app_flags',
] as const satisfies readonly Table[];

/** Tablas donde también van las filas del sistema (sin dueño), porque las propias apuntan a ellas. */
export const WITH_SYSTEM_ROWS: ReadonlySet<string> = new Set(['categories']);

/** Tablas sin columna `id`: tienen pocas filas por usuario y caben en una sola lectura. */
export const WITHOUT_ID: ReadonlySet<string> = new Set([
  'billing_customers',
  'plan_feedback',
  'user_category_overrides',
  'user_hidden_categories',
  'user_settings',
]);
