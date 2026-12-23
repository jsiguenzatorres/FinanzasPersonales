import { z } from 'zod';

/**
 * Respuesta de la función SQL `portal_get_statement()` (migración
 * 20261223120100). La función devuelve un jsonb con campos fijos; aquí se valida
 * en el borde para que una respuesta inesperada se vea como "sin préstamos" y no
 * rompa la página ni muestre datos a medias.
 *
 * Los importes numeric llegan como número JSON, y las fechas como 'YYYY-MM-DD'.
 */

const familyPaymentSchema = z.object({
  id: z.string(),
  amount: z.number(),
  resulting_balance: z.number(),
  paid_at: z.string(),
});

const portfolioPaymentSchema = z.object({
  id: z.string(),
  amount: z.number(),
  balance_after: z.number(),
  payment_date: z.string(),
  installment_number: z.number().nullable(),
});

const familyLoanSchema = z.object({
  id: z.string(),
  lender_name: z.string(),
  original_amount: z.number(),
  balance: z.number(),
  currency: z.string(),
  delivery_date: z.string().nullable(),
  agreed_payment_date: z.string().nullable(),
  status: z.string(),
  payments: z.array(familyPaymentSchema),
});

const portfolioLoanSchema = z.object({
  id: z.string(),
  lender_name: z.string(),
  principal: z.number(),
  currency: z.string(),
  interest_rate_monthly: z.number(),
  interest_type: z.string(),
  term_months: z.number(),
  start_date: z.string().nullable(),
  payment_day: z.number(),
  monthly_payment: z.number().nullable(),
  total_to_collect: z.number().nullable(),
  balance_pending: z.number(),
  status: z.string(),
  payments: z.array(portfolioPaymentSchema),
});

const statementSchema = z.object({
  email: z.string().nullable(),
  family_loans: z.array(familyLoanSchema),
  portfolio_loans: z.array(portfolioLoanSchema),
});

export type PortalFamilyLoan = z.infer<typeof familyLoanSchema>;
export type PortalPortfolioLoan = z.infer<typeof portfolioLoanSchema>;
export type PortalStatement = z.infer<typeof statementSchema>;

export const EMPTY_PORTAL_STATEMENT: PortalStatement = {
  email: null,
  family_loans: [],
  portfolio_loans: [],
};

/** Convierte la respuesta cruda de la función en un estado de cuenta tipado. */
export function parsePortalStatement(raw: unknown): PortalStatement {
  const parsed = statementSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_PORTAL_STATEMENT;
}
