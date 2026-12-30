-- Etapa 0: remover apenas os grants diretos de anon das três RPCs de servidor.
-- Não muda as funções, seus dados, as views nem os grants de service_role.
begin;

revoke execute on function public.create_notification(uuid, varchar, varchar, text, varchar) from anon;
revoke execute on function public.refresh_ranking_views() from anon;
revoke execute on function public.check_auth_rate_limit(text, integer, integer) from anon;

-- Verificar permissões efetivas sem executar nenhuma RPC. Um grant herdado ou
-- a perda de acesso do serviço aborta a transação inteira.
do $$
declare
  target regprocedure;
begin
  foreach target in array array[
    'public.create_notification(uuid, varchar, varchar, text, varchar)'::regprocedure,
    'public.refresh_ranking_views()'::regprocedure,
    'public.check_auth_rate_limit(text, integer, integer)'::regprocedure
  ] loop
    if pg_catalog.has_function_privilege('anon', target, 'EXECUTE')
       or pg_catalog.has_function_privilege('authenticated', target, 'EXECUTE')
       or not pg_catalog.has_function_privilege('service_role', target, 'EXECUTE') then
      raise exception 'ACL efetivo inesperado para %', target;
    end if;
  end loop;
end;
$$;

commit;
