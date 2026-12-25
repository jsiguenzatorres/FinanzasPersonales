-- ===========================================================================
-- Aceptación de la política de privacidad y los términos (D.L. 144, arts. 24, 26 y 27)
-- ===========================================================================
-- Aditiva: una tabla nueva. Ningún dato existente cambia.

create table public.legal_acceptances (
  id                          uuid primary key default gen_random_uuid(),
  user_id                     uuid not null references public.users(id) on delete cascade,
  version                     text not null check (char_length(version) between 1 and 40),
  ai_consent                  boolean not null,
  accepted_at                 timestamptz not null default now(),
  unique (user_id, version)
);

alter table public.legal_acceptances enable row level security;

create policy "legal_acceptances_owner_read" on public.legal_acceptances
  for select to authenticated using (auth.uid() = user_id);

create policy "legal_acceptances_owner_add" on public.legal_acceptances
  for insert to authenticated with check (auth.uid() = user_id);

-- Es la prueba del consentimiento: no se cambia ni se borra, y la fecha la pone la base.
revoke insert, update, delete, truncate on public.legal_acceptances from anon, authenticated;
grant insert (user_id, version, ai_consent) on public.legal_acceptances to authenticated;

select public.install_second_step_policies();
select public.install_same_owner_guards();
