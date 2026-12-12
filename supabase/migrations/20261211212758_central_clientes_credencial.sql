create or replace function public.fc_autorizar_central_fiscal(p_token text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select (s.decrypted_secret::jsonb ->> 'empresa')::uuid
  from vault.decrypted_secrets s
  where s.name = 'forte_central_fiscal_credencial'
    and length(p_token) between 32 and 128
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8')), 'hex')
      = s.decrypted_secret::jsonb ->> 'sha256'
$$;

revoke all on function public.fc_autorizar_central_fiscal(text) from public, anon, authenticated;
grant execute on function public.fc_autorizar_central_fiscal(text) to service_role;
