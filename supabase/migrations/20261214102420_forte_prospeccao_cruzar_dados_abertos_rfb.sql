create function private.fc_prospeccao_importar_rfb(p_empresa uuid, p_fonte text, p_lote jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
 v_encontrados integer;
 v_evidencias integer;
 v_exclusoes integer;
 v_triagens integer;
begin
 if p_empresa is null or p_fonte is null
  or p_fonte !~ '^https://dados-abertos-rf-cnpj\.casadosdados\.com\.br/arquivos/[0-9]{4}-[0-9]{2}-[0-9]{2}/Estabelecimentos[0-9]\.zip$'
  or jsonb_typeof(p_lote) is distinct from 'array' or jsonb_array_length(p_lote) not between 1 and 200 then
  raise exception 'Identificação de fonte ou lote da Receita Federal inválido.' using errcode='22023';
 end if;

 with lote as (
  select x->>0 documento,x->>1 situacao,x->>2 cnae
  from jsonb_array_elements(p_lote) x
 ), dados as (
  select c.id,c.empresa_id,l.situacao,l.cnae
  from lote l join public.fc_clientes c on c.empresa_id=p_empresa and c.documento=l.documento
  where c.tipo_pessoa='JURIDICA'
 ), evidencias as (
  insert into public.fc_prospeccao_evidencias
   (empresa_id,cliente_id,campo,valor,fonte,confianca)
  select d.empresa_id,d.id,v.campo,v.valor,p_fonte,'ALTA'
  from dados d
  cross join lateral (
   values ('CNAE',case when d.cnae ~ '^[0-9]{7}$' then d.cnae end),
          ('SITUACAO_CADASTRAL',case d.situacao when '01' then 'NULA' when '02' then 'ATIVA'
            when '03' then 'SUSPENSA' when '04' then 'INAPTA' when '08' then 'BAIXADA' end)
  ) v(campo,valor)
  where v.valor is not null
  on conflict(empresa_id,cliente_id,campo,valor) do update
   set fonte=excluded.fonte,confianca=excluded.confianca,verificado_em=now()
   where fc_prospeccao_evidencias.confianca='MEDIA'
  returning 1
 )
 select (select count(*) from dados),(select count(*) from evidencias)
 into v_encontrados,v_evidencias;

 if v_encontrados<>jsonb_array_length(p_lote) then
  raise exception 'Parte do lote não pertence à empresa solicitada.' using errcode='22023';
 end if;

 insert into public.fc_prospeccao_exclusoes(empresa_id,escopo,chave,motivo)
 select p_empresa,'CNPJ',c.documento,
  'Receita Federal, atividade principal '||(x->>2)||'. Fonte: '||p_fonte
 from jsonb_array_elements(p_lote) x
 join public.fc_clientes c on c.empresa_id=p_empresa and c.documento=x->>0
 where x->>2 in ('2320600','4674500')
  and not exists (
   select 1 from public.fc_prospeccao_exclusoes e
   where e.empresa_id=c.empresa_id and e.ativo
    and ((e.escopo='CNPJ' and e.chave=c.documento) or (e.escopo='RAIZ' and e.chave=left(c.documento,8)))
  )
 on conflict(empresa_id,escopo,chave) do nothing;
 get diagnostics v_exclusoes = row_count;

 with lote as (
  select x->>0 documento,x->>1 situacao,x->>2 cnae,coalesce((x->>3)::boolean,false) atividade_secundaria_cimento
  from jsonb_array_elements(p_lote) x
 ), dados as (
  select t.cliente_id,t.classificacao,t.motivo,t.prioridade,l.situacao,l.atividade_secundaria_cimento,
   case
    when l.cnae in ('2330301','2330302','2330304','2330305','2330399') then 'A'
    when l.cnae in ('4679604','4679699','4744003','4744004','4744005','4744006','4744099') then 'B'
    when l.cnae in ('4110700','4120400') then 'C'
    when l.cnae in ('4672900','4744001') then 'D'
    when l.cnae like '01%' and t.prioridade='E' then 'E'
   end segmento
  from lote l
  join public.fc_clientes c on c.empresa_id=p_empresa and c.documento=l.documento
  join public.fc_prospeccao_triagem t on t.empresa_id=c.empresa_id and t.cliente_id=c.id
  where t.classificacao in ('POTENCIAL_A_VALIDAR','REVISAO_SEGMENTO','REVISAO_CONCORRENTE')
   and l.cnae not in ('2320600','4674500')
 ), resultado as (
  select d.cliente_id,
   case
    when d.situacao in ('01','03','04','08') then 'INATIVO'
    when d.atividade_secundaria_cimento then 'REVISAO_CONCORRENTE'
    when d.segmento is not null then 'POTENCIAL_A_VALIDAR'
    else d.classificacao
   end classificacao,
   case
    when d.situacao in ('01','03','04','08') then 'SITUACAO_NAO_ATIVA_RFB_'||d.situacao
    when d.atividade_secundaria_cimento then 'CNAE_SECUNDARIO_CIMENTO_RFB'
    when d.segmento is not null then 'CNAE_PRINCIPAL_RFB'
    else d.motivo
   end motivo,
   case
    when d.situacao in ('01','03','04','08') or d.atividade_secundaria_cimento then null
    else coalesce(d.segmento,d.prioridade)
   end prioridade
  from dados d
 )
 update public.fc_prospeccao_triagem t
 set classificacao=r.classificacao,motivo=r.motivo,prioridade=r.prioridade,revisado_em=now()
 from resultado r
 where t.empresa_id=p_empresa and t.cliente_id=r.cliente_id
  and (t.classificacao,t.motivo,t.prioridade) is distinct from (r.classificacao,r.motivo,r.prioridade);
 get diagnostics v_triagens = row_count;

 return jsonb_build_object('confirmados',v_encontrados,'evidencias',v_evidencias,
  'exclusoes',v_exclusoes,'triagens_atualizadas',v_triagens);
end;
$$;

revoke all on function private.fc_prospeccao_importar_rfb(uuid,text,jsonb) from public, anon, authenticated;
