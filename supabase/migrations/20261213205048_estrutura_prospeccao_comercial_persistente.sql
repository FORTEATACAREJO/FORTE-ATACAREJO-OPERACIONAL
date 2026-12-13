create table if not exists public.fc_prospeccao_exclusoes (
 empresa_id uuid not null, escopo text not null check(escopo in ('CNPJ','RAIZ')), chave text not null,
 motivo text not null, ativo boolean not null default true, atualizado_em timestamptz not null default now(),
 atualizado_por uuid default auth.uid(), primary key(empresa_id,escopo,chave),
 check((escopo='CNPJ' and chave ~ '^[0-9]{14}$') or (escopo='RAIZ' and chave ~ '^[0-9]{8}$'))
);
create table if not exists public.fc_prospeccao_triagem (
 empresa_id uuid not null, cliente_id uuid not null, classificacao text not null check(classificacao in ('INATIVO','FORA_PERFIL','FORA_REGIAO','NAO_PROSPECTAR','REVISAO_CONCORRENTE','POTENCIAL_A_VALIDAR','REVISAO_SEGMENTO')),
 motivo text not null, prioridade text check(prioridade in ('A','B','C','D','E')),
 site_informado boolean not null, whatsapp_informado boolean not null, email_informado boolean not null,
 revisado_em timestamptz not null default now(), primary key(empresa_id,cliente_id)
);
create table if not exists public.fc_prospeccao_progresso (
 empresa_id uuid primary key, ultimo_id uuid, revisados bigint not null default 0 check(revisados>=0),
 varredura_terminada boolean not null default false, atualizado_em timestamptz not null default now()
);
create table if not exists public.fc_prospeccao_campanhas (
 empresa_id uuid not null, semana date not null check(extract(isodow from semana)=1),
 status text not null default 'RASCUNHO' check(status in ('RASCUNHO','CANCELADA')),
 criado_em timestamptz not null default now(), criado_por uuid default auth.uid(), primary key(empresa_id,semana)
);
do $$
declare tabela text;
begin
 foreach tabela in array array['fc_prospeccao_exclusoes','fc_prospeccao_triagem','fc_prospeccao_progresso','fc_prospeccao_campanhas'] loop
  execute format('alter table public.%I enable row level security',tabela);
  execute format('revoke all on public.%I from public, anon, authenticated',tabela);
  execute format('grant select, insert, update on public.%I to authenticated',tabela);
  execute format('create policy prospeccao_master_select on public.%I for select to authenticated using (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()) and (select public.fc_usuario_ativo()) and (select private.access_app_allowed(''vendas'')))',tabela);
  execute format('create policy prospeccao_master_insert on public.%I for insert to authenticated with check (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()) and (select public.fc_usuario_ativo()) and (select private.access_app_allowed(''vendas'')))',tabela);
  execute format('create policy prospeccao_master_update on public.%I for update to authenticated using (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()) and (select public.fc_usuario_ativo()) and (select private.access_app_allowed(''vendas''))) with check (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()) and (select public.fc_usuario_ativo()) and (select private.access_app_allowed(''vendas'')))',tabela);
 end loop;
end $$;
