-- ===========================================================================
-- NovaCashtera — Guardas «mismo dueño» para las referencias nuevas
-- ===========================================================================
-- 20261223120300 hace que una fila no pueda apuntar a datos de otro usuario
-- (la llave foránea solo comprueba que el padre exista). Este paquete agrega
-- referencias nuevas hacia tablas personales:
--
--   catalog_items  ← contacts.relationship_id, accounts.bank_id, credit_cards.bank_id,
--                    family_loans.category_id / delivery_mode_id, income_entries.income_type_id
--   contacts       ← family_loans.contact_id, loan_portfolio.contact_id, debts.contact_id
--   accounts       ← credit_cards.debit_account_id
--   credit_cards   ← cc_installment_plans.card_id
--   debts          ← family_loans.funded_by_debt_id
--
-- Se amplía la lista de tablas personales con catalog_items y contacts y se
-- reinstalan las guardas (la función las descubre en el catálogo y es idempotente).
-- La prueba pgTAP de aislamiento falla si una FK hacia una tabla personal queda
-- sin guarda, así que esta migración es obligatoria para que el paquete pase el CI.
-- ===========================================================================

create or replace function public.same_owner_parent_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['accounts', 'credit_cards', 'loan_portfolio', 'family_loans',
               'debts', 'investments', 'subscriptions',
               'catalog_items', 'contacts'];
$$;

select public.install_same_owner_guards();
