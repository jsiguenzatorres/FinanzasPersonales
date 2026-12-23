-- ===========================================================================
-- NovaCashtera — Préstamo familiar financiado con un crédito propio (MOD-13 ↔ MOD-16)
-- ===========================================================================
-- Caso real: pido un crédito (a un banco, a un amigo, al propietario…) y con ese
-- dinero presto a un familiar. Hoy no hay forma de unir las dos cosas ni de
-- anotar el número de referencia del crédito.
--
--   · debts.credit_reference: número o referencia del crédito (opcional).
--   · family_loans.funded_by_debt_id: la deuda propia con la que se financió el
--     préstamo (opcional; si se borra la deuda, el préstamo se conserva).
--
-- «A quién le pedimos prestado» es el acreedor de esa deuda (debts.creditor, y
-- debts.contact_id si está en el directorio de contactos, migración 20261224100100).
-- ===========================================================================

alter table public.debts
  add column credit_reference text
    check (credit_reference is null or char_length(credit_reference) <= 60);

alter table public.family_loans
  add column funded_by_debt_id uuid references public.debts(id) on delete set null;

create index idx_family_loans_funded_by_debt
  on public.family_loans (funded_by_debt_id)
  where funded_by_debt_id is not null;

comment on column public.debts.credit_reference is
  'Número o referencia del crédito (la que da el banco, la cooperativa o el prestamista).';
comment on column public.family_loans.funded_by_debt_id is
  'Deuda propia (debts) con cuyo dinero se prestó. Opcional.';
