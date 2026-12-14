create table public.fc_prospeccao_evidencias (
 empresa_id uuid not null,
 cliente_id uuid not null references public.fc_clientes(id) on delete cascade,
 campo text not null check (campo in (
  'SITE','WHATSAPP_COMERCIAL','WHATSAPP_COMPRAS','EMAIL_COMERCIAL','EMAIL_COMPRAS',
  'RESPONSAVEL_COMPRAS','SITUACAO_CADASTRAL','CNAE'
 )),
 valor text not null check (length(btrim(valor)) between 1 and 254),
 fonte text not null check (fonte ~ '^https://' and length(fonte)<=1000),
 verificado_em timestamptz not null default now(),
 confianca text not null check (confianca in ('MEDIA','ALTA')),
 aplicado_na_central boolean not null default false,
 primary key(empresa_id,cliente_id,campo,valor)
);
alter table public.fc_prospeccao_evidencias enable row level security;
revoke all on public.fc_prospeccao_evidencias from public, anon, authenticated;
grant select on public.fc_prospeccao_evidencias to authenticated;
create policy prospeccao_master_consulta_evidencias on public.fc_prospeccao_evidencias
 for select to authenticated using (
  empresa_id=(select public.fc_current_empresa_id())
  and (select public.fc_eh_admin())
  and (select public.fc_usuario_ativo())
  and (select private.access_app_allowed('vendas'))
 );

create or replace function public.fc_prospeccao_indicadores(p_empresa uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
 with permitida as (
  select p_empresa as empresa_id
  where p_empresa=public.fc_current_empresa_id()
    and (select public.fc_eh_admin())
    and (select public.fc_usuario_ativo())
    and (select private.access_app_allowed('vendas'))
 ), contagens as (
  select count(*) as total, count(t.cliente_id) as revisados,
   count(*) filter(where t.classificacao='POTENCIAL_A_VALIDAR') as potenciais,
   count(*) filter(where t.classificacao='REVISAO_CONCORRENTE') as concorrentes_a_validar,
   count(*) filter(where t.classificacao='REVISAO_SEGMENTO') as segmentos_a_validar,
   count(*) filter(where t.classificacao='NAO_PROSPECTAR' and t.motivo='EXCLUSAO_CONFIRMADA') as excluidos
  from permitida p
  join public.fc_clientes c using(empresa_id)
  left join public.fc_prospeccao_triagem t on t.empresa_id=c.empresa_id and t.cliente_id=c.id
 ), evidencia as (
  select count(distinct e.cliente_id) as enriquecidos,
   count(distinct e.cliente_id) filter(where e.campo='SITE' and e.confianca='ALTA') as sites_confirmados,
   count(distinct e.cliente_id) filter(where e.campo in ('WHATSAPP_COMERCIAL','WHATSAPP_COMPRAS') and e.confianca='ALTA') as whatsapps_confirmados,
   count(distinct e.cliente_id) filter(where e.campo in ('EMAIL_COMERCIAL','EMAIL_COMPRAS') and e.aplicado_na_central) as emails_atualizados
  from permitida p join public.fc_prospeccao_evidencias e using(empresa_id)
 )
 select to_jsonb(c) || to_jsonb(e) || jsonb_build_object('pendentes',c.total-c.revisados)
 from contagens c cross join evidencia e where exists (select 1 from permitida);
$$;

-- Um plano por junção para a conciliação de chaves aleatórias ao final da varredura.
alter function private.fc_prospeccao_rotina() set enable_nestloop = off;
