-- O e-mail da própria conta vem do Supabase Auth. Não apagar nem alterar dados
-- de profiles e não mudar as políticas RLS, as escritas ou os grants do servidor.
-- Aplicar só depois que Web e Mobile deixarem de consultar profiles.*.
begin;

-- Um grant de SELECT sobre a tabela prevalece sobre os grants de coluna.
revoke select on table public.profiles from public, anon, authenticated;
revoke select (email) on table public.profiles from public, anon, authenticated;

grant select (
  id, name, avatar_url, bio, created_at, updated_at,
  app_tour_version, app_tour_status, app_tour_step, app_tour_updated_at
) on table public.profiles to anon, authenticated;

-- Abortar o rollout se houver um grant herdado de e-mail, se o acesso do
-- backend ao e-mail sumir ou se uma coluna existente deixar de ser legível.
do $$
begin
  if pg_catalog.has_column_privilege('anon', 'public.profiles', 'email', 'SELECT')
     or pg_catalog.has_column_privilege('authenticated', 'public.profiles', 'email', 'SELECT')
     or not pg_catalog.has_column_privilege('service_role', 'public.profiles', 'email', 'SELECT') then
    raise exception 'Permissões inesperadas em public.profiles.email';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_attribute a
    where a.attrelid = 'public.profiles'::regclass and a.attnum > 0
      and not a.attisdropped and a.attname <> 'email'
      and (
        not pg_catalog.has_column_privilege('anon', a.attrelid, a.attnum, 'SELECT')
        or not pg_catalog.has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT')
      )
  ) then
    raise exception 'Uma coluna não sigilosa de public.profiles perdeu SELECT';
  end if;
end;
$$;

commit;
