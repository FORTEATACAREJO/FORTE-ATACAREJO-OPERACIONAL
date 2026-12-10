create or replace function private.supplier_mail_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  worker_token text;
begin
  if not exists (select 1 from public.gmail_hub_config where id and empresa_id is not null) then
    return;
  end if;
  if not exists (
    select 1 from private.integration_credentials
    where provider = 'other' and reference = 'hostinger_pedidos' and not archived
      and (expires_at is null or expires_at > now())
  ) then
    return;
  end if;
  select decrypted_secret into worker_token
  from vault.decrypted_secrets
  where name = 'gmail_hub_worker_token';
  if worker_token is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://gtwecfyffjszghnvtlzr.supabase.co/functions/v1/order-communications/supplier-mail-tick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Forte-Worker', worker_token),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;
revoke all on function private.supplier_mail_tick() from public, anon, authenticated;
select cron.schedule('forte-email-pedidos-fornecedores', '* * * * *', 'select private.supplier_mail_tick()');
