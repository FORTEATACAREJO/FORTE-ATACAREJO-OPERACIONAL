CREATE OR REPLACE FUNCTION public.fc_prospeccao_processar_lote(p_empresa uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_progresso public.fc_prospeccao_progresso%rowtype;
 v_quantidade integer;
 v_ultimo uuid;
begin
 if p_empresa is null or not (
 (current_user='postgres' and auth.uid() is null) or
 (auth.uid() is not null and p_empresa=public.fc_current_empresa_id() and coalesce(public.fc_eh_admin(),false) and coalesce(public.fc_usuario_ativo(),false) and coalesce(private.access_app_allowed('vendas'),false))
 ) then raise exception 'Acesso comercial não autorizado.' using errcode='42501'; end if;
 if not pg_try_advisory_xact_lock(hashtextextended('forte-prospeccao:'||p_empresa::text,0)) then raise exception 'Outro lote em execução. Tente novamente.';end if;
 insert into public.fc_prospeccao_progresso(empresa_id) values(p_empresa) on conflict do nothing;
 select * into v_progresso from public.fc_prospeccao_progresso where empresa_id=p_empresa for update;
 if v_progresso.varredura_terminada then
 return jsonb_build_object('lote',0,'revisados',v_progresso.revisados,'varredura_terminada',true,'conciliacao_necessaria',true);
 end if;
 with lote as materialized (
 select c.id,c.empresa_id,c.ativo,c.tipo_pessoa,c.documento,c.uf,
 regexp_replace(translate(upper(coalesce(c.cidade,'')),'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','AAAAAEEEEIIIIOOOOOUUUUC'),'[^A-Z0-9]+',' ','g') cidade,
 regexp_replace(translate(upper(concat_ws(' ',c.razao_social,c.nome_fantasia)),'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','AAAAAEEEEIIIIOOOOOUUUUC'),'[^A-Z0-9]+',' ','g') nome,
 nullif(btrim(c.site),'') is not null site, nullif(btrim(c.whatsapp),'') is not null whatsapp,nullif(btrim(c.email),'') is not null email
 from public.fc_clientes c where c.empresa_id=p_empresa and (v_progresso.ultimo_id is null or c.id>v_progresso.ultimo_id) order by c.id limit 200
 ), motivos as (
 select l.*,case
 when not coalesce(l.ativo,false) then 'CADASTRO_INATIVO'
 when l.tipo_pessoa is distinct from 'JURIDICA' or coalesce(l.documento,'') !~ '^[0-9]{14}$' then 'NAO_PESSOA_JURIDICA'
 when exists(select 1 from public.fc_prospeccao_exclusoes e where e.empresa_id=p_empresa and e.ativo and ((e.escopo='CNPJ' and e.chave=l.documento) or (e.escopo='RAIZ' and e.chave=left(l.documento,8)))) then 'EXCLUSAO_CONFIRMADA'
 when l.uf='GO' and ((btrim(l.cidade)='CALDAS NOVAS' and l.nome ~ '\mHEROI DISTRIBUIDORA\M') or (btrim(l.cidade)='CATALAO' and l.nome ~ '\mELO MATERIAIS\M')) then 'EXCLUSAO_NOMINAL_MASTER'
 when l.uf is null or l.uf not in ('GO','MT') then 'UF_NAO_AUTORIZADA_NESTA_ETAPA'
 when l.nome ~ '\m(CIPLAN|VOTORANTIM CIMENTOS|CIMENTOS? TOCANTINS|CSN CIMENTOS|CIMENTO NACIONAL|CIMENTOS? CAMPEAO|CIMENTO LIZ|LIZ CIMENTOS)\M' or (l.nome ~ '\m(DISTRIBUIDORA|DISTRIBUIDOR|DISTRIBUICAO|ATACADISTA|ATACADO|FABRICACAO|FABRICA)\M' and l.nome ~ '\mCIMENTOS?\M') then 'INDICIO_CONCORRENTE'
 else 'CLASSIFICAR_SEGMENTO' end motivo_base,
 case
 when l.nome ~ '\m(PRE MOLDADOS?|PRE FABRICADOS?|CONCRETEIRA|CONCRETO USINADO|BLOCOS DE CONCRETO|ARTEFATOS DE CONCRETO|ARTEFATOS DE CIMENTO)\M' then 'A'
 when l.nome ~ '\m(MATERIAIS (DE|PARA) CONSTRUCAO|MATERIAL (DE|PARA) CONSTRUCAO|HOME CENTER)\M' then 'B'
 when l.nome ~ '\m(CONSTRUTORA|CONSTRUCOES|INCORPORADORA|INCORPORACOES|ENGENHARIA)\M' then 'C'
 when l.nome ~ '\m(FERRAGISTA|FERRAGENS|DEPOSITO DE MATERIAIS)\M' then 'D'
 when l.nome ~ '\m(FAZENDA|AGROPECUARIA|SILOS)\M' then 'E'
 else null end prioridade_base from lote l
 ), gravados as (
 insert into public.fc_prospeccao_triagem(empresa_id,cliente_id,classificacao,motivo,prioridade,site_informado,whatsapp_informado,email_informado)
 select empresa_id,id,case motivo_base
 when 'CADASTRO_INATIVO' then 'INATIVO' when 'NAO_PESSOA_JURIDICA' then 'FORA_PERFIL'
 when 'EXCLUSAO_CONFIRMADA' then 'NAO_PROSPECTAR' when 'EXCLUSAO_NOMINAL_MASTER' then 'NAO_PROSPECTAR'
 when 'UF_NAO_AUTORIZADA_NESTA_ETAPA' then 'FORA_REGIAO' when 'INDICIO_CONCORRENTE' then 'REVISAO_CONCORRENTE'
 else case when prioridade_base is not null then 'POTENCIAL_A_VALIDAR' else 'REVISAO_SEGMENTO' end end,
 case when motivo_base='CLASSIFICAR_SEGMENTO' then case when prioridade_base is null then 'ATIVIDADE_NAO_CONFIRMADA' else 'SEGMENTO_INFERIDO_NOME' end else motivo_base end,
 case when motivo_base='CLASSIFICAR_SEGMENTO' then prioridade_base else null end,site,whatsapp,email from motivos
 on conflict(empresa_id,cliente_id) do update set classificacao=excluded.classificacao,motivo=excluded.motivo,prioridade=excluded.prioridade,site_informado=excluded.site_informado,whatsapp_informado=excluded.whatsapp_informado,email_informado=excluded.email_informado,revisado_em=now()
 returning cliente_id
 ) select count(*)::integer,max(cliente_id::text)::uuid into v_quantidade,v_ultimo from gravados;
 update public.fc_prospeccao_progresso set ultimo_id=coalesce(v_ultimo,ultimo_id),revisados=revisados+v_quantidade,varredura_terminada=(v_quantidade<200),atualizado_em=now() where empresa_id=p_empresa returning * into v_progresso;
 return jsonb_build_object('lote',v_quantidade,'revisados',v_progresso.revisados,'varredura_terminada',v_progresso.varredura_terminada,'conciliacao_necessaria',true);
end $function$;
revoke all on function public.fc_prospeccao_processar_lote(uuid) from public,anon,authenticated;
grant execute on function public.fc_prospeccao_processar_lote(uuid) to authenticated;
