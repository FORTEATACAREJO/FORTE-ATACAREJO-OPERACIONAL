alter table public.gmail_hub_config add column if not exists supplier_refresh_secret_id uuid;
alter table public.gmail_hub_config add column if not exists supplier_last_sync timestamptz;
alter table public.gmail_hub_oauth add column if not exists mailbox text;

create or replace function public.gmail_hub_supplier_refresh(p_empresa uuid,p_value text default null)
 returns text language plpgsql security definer set search_path='' as $$
declare secret_id uuid;
begin
 select supplier_refresh_secret_id into secret_id from public.gmail_hub_config
  where id and empresa_id=p_empresa for update;
 if not found then raise exception 'Configuração da empresa não localizada'; end if;
 if p_value is null then
  return (select decrypted_secret from vault.decrypted_secrets where id=secret_id);
 end if;
 if length(p_value)<10 then raise exception 'Credencial inválida'; end if;
 if secret_id is null then
  select vault.create_secret(p_value,'gmail_hub_refresh_fiscal_votorantim') into secret_id;
  update public.gmail_hub_config set supplier_refresh_secret_id=secret_id where id and empresa_id=p_empresa;
 else
  perform vault.update_secret(secret_id,p_value);
 end if;
 return null;
end;
$$;
revoke all on function public.gmail_hub_supplier_refresh(uuid,text) from public,anon,authenticated;
grant execute on function public.gmail_hub_supplier_refresh(uuid,text) to service_role;
