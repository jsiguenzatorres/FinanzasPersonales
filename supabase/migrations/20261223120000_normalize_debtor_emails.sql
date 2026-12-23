-- ===========================================================================
-- FlowFinance — Correos de deudores siempre en minúsculas y sin espacios
-- ===========================================================================
-- family_loans.person_email y loan_portfolio.borrower_email son texto libre
-- que escribe el titular. El portal del deudor y el cron de recordatorios los
-- comparan con el correo de la sesión (que Supabase Auth guarda en minúsculas):
-- si el titular escribió "Maria@Gmail.com" o dejó un espacio al final, el
-- deudor no veía nada en el portal.
--
-- Se normaliza en la base (trigger) y no solo en la app, para que ninguna vía
-- de escritura —acción del servidor, API REST o script— deje valores sin
-- normalizar. La comparación del portal (20261223120100) depende de esto.
-- ===========================================================================

create or replace function public.normalize_debtor_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'family_loans' then
    new.person_email := nullif(lower(btrim(new.person_email)), '');
  elsif tg_table_name = 'loan_portfolio' then
    new.borrower_email := nullif(lower(btrim(new.borrower_email)), '');
  end if;
  return new;
end;
$$;

comment on function public.normalize_debtor_email() is
  'Trigger BEFORE INSERT/UPDATE en family_loans y loan_portfolio: deja el correo del deudor en minúsculas, sin espacios, y NULL si queda vacío.';

create trigger trg_family_loans_normalize_email
  before insert or update of person_email on public.family_loans
  for each row execute function public.normalize_debtor_email();

create trigger trg_loan_portfolio_normalize_email
  before insert or update of borrower_email on public.loan_portfolio
  for each row execute function public.normalize_debtor_email();

-- Corrige lo que ya existe. Solo toca filas que cambian de verdad.
update public.family_loans
   set person_email = nullif(lower(btrim(person_email)), '')
 where person_email is not null
   and person_email is distinct from nullif(lower(btrim(person_email)), '');

update public.loan_portfolio
   set borrower_email = nullif(lower(btrim(borrower_email)), '')
 where borrower_email is not null
   and borrower_email is distinct from nullif(lower(btrim(borrower_email)), '');

-- La función del portal busca por correo: sin índice recorrería las tablas enteras.
create index if not exists idx_family_loans_person_email
  on public.family_loans (person_email)
  where person_email is not null;

create index if not exists idx_loan_portfolio_borrower_email
  on public.loan_portfolio (borrower_email)
  where borrower_email is not null and deleted_at is null;
