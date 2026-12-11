-- The existing CIPLAN worker may request an OTP, but gets no Gmail OAuth token.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'forte_ciplan_otp_bridge') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'),
      'forte_ciplan_otp_bridge');
  end if;
end $$;

create table if not exists public.ciplan_otp_attempt (
  account text primary key check (account = '242489'),
  attempt_id uuid not null,
  started_at timestamptz not null,
  expires_at timestamptz not null,
  consumed boolean not null default false
);
alter table public.ciplan_otp_attempt enable row level security;
revoke all on public.ciplan_otp_attempt from public, anon, authenticated;
grant select, update on public.ciplan_otp_attempt to service_role;

create or replace function private.fc_ciplan_otp_bridge_key()
returns text language sql security definer set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = 'forte_ciplan_otp_bridge';
$$;
revoke all on function private.fc_ciplan_otp_bridge_key()
  from public, anon, authenticated, service_role;
grant execute on function private.fc_ciplan_otp_bridge_key() to forte_agente_ciplan, service_role;

create or replace function public.fc_ciplan_otp_bridge_key()
returns text language sql set search_path = ''
as $$ select private.fc_ciplan_otp_bridge_key(); $$;
revoke all on function public.fc_ciplan_otp_bridge_key() from public, anon, authenticated;
grant execute on function public.fc_ciplan_otp_bridge_key() to service_role;

create or replace function public.fc_ciplan_otp_begin(p_attempt uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare saved uuid;
begin
  insert into public.ciplan_otp_attempt as previous
    (account, attempt_id, started_at, expires_at, consumed)
  values ('242489', p_attempt, statement_timestamp(), statement_timestamp() + interval '90 seconds', false)
  on conflict (account) do update
    set attempt_id = excluded.attempt_id, started_at = excluded.started_at,
        expires_at = excluded.expires_at, consumed = false
    where previous.expires_at <= statement_timestamp()
      and previous.attempt_id <> excluded.attempt_id
  returning attempt_id into saved;
  return saved is not null;
end $$;
revoke all on function public.fc_ciplan_otp_begin(uuid) from public, anon, authenticated;
grant execute on function public.fc_ciplan_otp_begin(uuid) to service_role;
