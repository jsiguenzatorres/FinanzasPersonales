-- ===========================================================================
-- NovaCashtera — Pasivos manuales adquiridos para un familiar o amigo
-- ===========================================================================
-- Las tarjetas y los créditos ya se separan entre lo propio y lo de familiares
-- por su préstamo vinculado (docs/modules/mod-16-deudas-propias.md §5). Un pasivo
-- manual no tenía dónde decirlo y contaba siempre como propio.
--
-- Se agregan tres columnas OPCIONALES:
--   · person_name    para quién es; NULL = propio. Mismo texto que family_loans,
--                    así la misma persona se suma en todos los reportes.
--   · contact_id     contacto del directorio, si se eligió uno. Al borrarlo, el
--                    nombre se conserva.
--   · family_amount  la parte de esa persona; NULL = todo el pasivo.
--
-- Es aditiva: los pasivos que ya existen quedan como propios, no se modifica
-- ninguna fila y la versión actual de la app sigue funcionando. Hay que aplicarla
-- ANTES de publicar la versión que lee estas columnas. No cambia el patrimonio:
-- el pasivo sigue sumando completo.
-- ===========================================================================

alter table public.manual_liabilities
  add column person_name   text,
  add column contact_id    uuid references public.contacts(id) on delete set null,
  add column family_amount numeric(15,2),
  add constraint chk_ml_person_name check (
    person_name is null or char_length(btrim(person_name)) between 1 and 100
  ),
  -- Sin persona no hay contacto ni parte de familiar.
  add constraint chk_ml_family_person check (
    person_name is not null or (contact_id is null and family_amount is null)
  ),
  add constraint chk_ml_family_amount check (
    family_amount is null or (family_amount > 0 and family_amount <= amount)
  );

create index idx_ml_contact on public.manual_liabilities (contact_id) where contact_id is not null;

comment on column public.manual_liabilities.person_name is
  'Familiar o amigo para quien se adquirió; NULL = propio.';
comment on column public.manual_liabilities.contact_id is
  'Contacto del directorio, si se eligió uno. El nombre se copia a person_name.';
comment on column public.manual_liabilities.family_amount is
  'Parte del monto que corresponde a esa persona; NULL = todo.';

-- Guarda «mismo dueño» para contact_id (la función la descubre sola).
select public.install_same_owner_guards();
