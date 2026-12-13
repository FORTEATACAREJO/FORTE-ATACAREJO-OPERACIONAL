create table public.fc_prospeccao_cotacoes (
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null,
 documento text not null check(documento ~ '^[0-9]{14}$'),
 canal text not null check(canal in ('SITE','EMAIL','WHATSAPP','EQUIPE_COMERCIAL')),
 dados jsonb not null check(jsonb_typeof(dados)='object' and octet_length(dados::text)<=20000),
 status text not null default 'RECEBIDA_A_VALIDAR' check(status in ('RECEBIDA_A_VALIDAR','QUALIFICADA','COTACAO_EM_PREPARACAO','PROPOSTA_ENVIADA','NEGOCIACAO','CONQUISTADA','PERDIDA')),
 criado_em timestamptz not null default now(),
 criado_por uuid not null default auth.uid(),
 atualizado_em timestamptz not null default now()
);
create index fc_prospeccao_cotacoes_empresa_data_idx on public.fc_prospeccao_cotacoes(empresa_id,criado_em desc);
alter table public.fc_prospeccao_cotacoes enable row level security;
revoke all on public.fc_prospeccao_cotacoes from public,anon,authenticated;
grant select,insert,update on public.fc_prospeccao_cotacoes to authenticated;
create policy prospeccao_master_select on public.fc_prospeccao_cotacoes for select to authenticated using (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()) and (select public.fc_usuario_ativo()) and (select private.access_app_allowed('vendas')));
create policy prospeccao_master_insert on public.fc_prospeccao_cotacoes for insert to authenticated with check (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()) and (select public.fc_usuario_ativo()) and (select private.access_app_allowed('vendas')) and criado_por=(select auth.uid()) and status='RECEBIDA_A_VALIDAR');
create policy prospeccao_master_update on public.fc_prospeccao_cotacoes for update to authenticated using (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()) and (select public.fc_usuario_ativo()) and (select private.access_app_allowed('vendas'))) with check (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()) and (select public.fc_usuario_ativo()) and (select private.access_app_allowed('vendas')));
