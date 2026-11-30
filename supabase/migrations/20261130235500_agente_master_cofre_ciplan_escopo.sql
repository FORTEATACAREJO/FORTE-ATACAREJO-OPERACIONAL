do $$
begin
 if not exists (select 1 from pg_catalog.pg_roles where rolname='forte_agente_ciplan') then
  create role forte_agente_ciplan nologin noinherit;
 end if;
end $$;

create or replace function private.fc_agente_ciplan_credencial()
returns text
language sql
security definer
set search_path = ''
as $$
 select private.integration_vault_read('other','ciplan_caldas_novas');
$$;

revoke all on function private.fc_agente_ciplan_credencial() from public,anon,authenticated,service_role;
grant usage on schema private to forte_agente_ciplan;
grant execute on function private.fc_agente_ciplan_credencial() to forte_agente_ciplan;