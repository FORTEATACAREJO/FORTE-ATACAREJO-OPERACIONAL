CREATE OR REPLACE FUNCTION private.fc_salvar_estado_projetado(p_estado jsonb, p_versao bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare empresa uuid:=public.fc_current_empresa_id();a public.fc_app_state;candidate jsonb:=p_estado;can_finance boolean;k text;cash jsonb:='[]';cx jsonb;oldcx jsonb;t jsonb;oldtitle jsonb;receivables jsonb;customer jsonb;prior_customer jsonb;sale jsonb;linked numeric;limit_value numeric;used numeric;
begin
 if auth.uid() is null or not public.fc_pode_operar_base(empresa) or not private.access_app_allowed('vendas') then raise exception 'Acesso operacional não autorizado.' using errcode='42501';end if;
 if jsonb_typeof(candidate)<>'object' then raise exception 'Base operacional inválida.' using errcode='22023';end if;
 -- PostgreSQL rechecks the version predicate after a concurrent update.
 select * into a
 from public.fc_app_state
 where empresa_id=empresa and versao=p_versao
 for update;
 if not found and (
  p_versao is not null or exists(select 1 from public.fc_app_state where empresa_id=empresa)
 ) then
  raise exception 'A base foi atualizada. Atualize antes de gravar.' using errcode='PT409';
 end if;
 can_finance:=private.can_access_financeiro(empresa);
 -- Guard previously evaluated with current_user='authenticated'; explicit actor checks keep it enforced inside this bounded definer.
 if p_versao is not null and candidate->'motoristas' is distinct from a.estado->'motoristas' then raise exception 'Cadastro de motoristas é exclusivo do Forte Frete.' using errcode='42501';end if;
 if not can_finance then
  foreach k in array private.fc_finance_keys() loop
   if k='contasReceber' then continue;end if;
   if candidate->k is not null and candidate->k not in ('null'::jsonb,'[]'::jsonb) then raise exception 'Alteração financeira exige Master: %.',k using errcode='42501';end if;
   if a.estado ? k then candidate:=jsonb_set(candidate,array[k],a.estado->k);else candidate:=candidate-k;end if;
  end loop;
  -- Sales may add pending receivables; existing titles and all settlement history stay server-side.
  receivables:=coalesce(a.estado->'contasReceber','[]');
  for t in select value from jsonb_array_elements(coalesce(candidate->'contasReceber','[]')) loop
   select value into oldtitle from jsonb_array_elements(receivables) where value->>'id'=t->>'id';
   if oldtitle is not null then raise exception 'Recebível existente exige Master.' using errcode='42501';end if;
   if nullif(t->>'vendaId','') is null or not exists(select 1 from jsonb_array_elements(coalesce(candidate->'vendas','[]')||coalesce(candidate->'vendasBalcao','[]')) sale where sale->>'id'=t->>'vendaId') then raise exception 'Recebível sem venda vinculada.' using errcode='42501';end if;
   receivables:=receivables||jsonb_build_array(t);
  end loop;
  -- Validate the pending sales titles against canonical credit and sale amounts, without exposing the ledger.
  for sale in select value from jsonb_array_elements(coalesce(candidate->'vendas','[]')||coalesce(candidate->'vendasBalcao','[]')) loop
   if not exists(select 1 from jsonb_array_elements(coalesce(candidate->'contasReceber','[]')) nt where nt->>'vendaId'=sale->>'id') then continue;end if;
   select coalesce(sum((rt->>'valor')::numeric),0) into linked from jsonb_array_elements(receivables) rt where rt->>'vendaId'=sale->>'id';
   if linked>coalesce((sale->>'totalGeral')::numeric,(sale->>'total')::numeric,(sale->>'qtd')::numeric*(sale->>'precoUnitario')::numeric,0) then raise exception 'Recebíveis excedem o valor da venda.' using errcode='42501';end if;
   select value into customer from jsonb_array_elements(coalesce(candidate->'clientes','[]')) where value->>'id'=sale->>'clienteId';
   select value into prior_customer from jsonb_array_elements(coalesce(a.estado->'clientes','[]')) where value->>'id'=sale->>'clienteId';
   limit_value:=coalesce((prior_customer->>'limiteCredito')::numeric,0);
   select coalesce(sum(coalesce((rt->>'saldoAberto')::numeric,(rt->>'valor')::numeric,0)),0) into used from jsonb_array_elements(receivables) rt where rt->>'clienteId'=sale->>'clienteId' and upper(coalesce(rt->>'status','')) !~ '^(PAGO|LIQUIDADO|RECEBIDO|CANCELADO)';
   if used>limit_value then raise exception 'Venda excede o crédito disponível do cliente.' using errcode='42501';end if;
  end loop;
  for customer in select value from jsonb_array_elements(coalesce(candidate->'clientes','[]')) loop
   select value into prior_customer from jsonb_array_elements(coalesce(a.estado->'clientes','[]')) where value->>'id'=customer->>'id';
   if coalesce((customer->>'limiteCredito')::numeric,0)<>coalesce((prior_customer->>'limiteCredito')::numeric,0) then raise exception 'Limite de crédito exige Master.' using errcode='42501';end if;
  end loop;
  candidate:=jsonb_set(candidate,'{contasReceber}',receivables);
  for t in select value from jsonb_array_elements(coalesce(candidate->'documentos','[]')) where value->>'categoria'='COMPROVANTE FRETE' loop
   select value into oldtitle from jsonb_array_elements(coalesce(a.estado->'documentos','[]')) where value->>'id'=t->>'id';
   if oldtitle is null and (coalesce(t->>'validationStatus','RECEBIDO')<>'RECEBIDO' or t ? 'validadoFinanceiroPor') or oldtitle is not null and ((oldtitle ? 'validadoFinanceiroPor' and t is distinct from oldtitle) or (t->'validationStatus',t->'validadoFinanceiroPor',t->'storagePath',t->'hash',t->'cargaId',t->'categoria') is distinct from (oldtitle->'validationStatus',oldtitle->'validadoFinanceiroPor',oldtitle->'storagePath',oldtitle->'hash',oldtitle->'cargaId',oldtitle->'categoria')) then raise exception 'Autorização do comprovante de frete exige Master.' using errcode='42501';end if;
  end loop;
  for oldtitle in select value from jsonb_array_elements(coalesce(a.estado->'documentos','[]')) where value->>'categoria'='COMPROVANTE FRETE' and value ? 'validadoFinanceiroPor' loop
   if not exists(select 1 from jsonb_array_elements(coalesce(candidate->'documentos','[]')) doc where doc=oldtitle) then raise exception 'Comprovante financeiro autorizado não pode ser alterado ou removido por este perfil.' using errcode='42501';end if;
  end loop;
  -- Closed cash records remain immutable, including the hidden financial report.
  for cx in select value from jsonb_array_elements(coalesce(candidate->'caixasBalcao','[]')) loop
   select value into oldcx from jsonb_array_elements(coalesce(a.estado->'caixasBalcao','[]')) where value->>'id'=cx->>'id';
   if oldcx->>'status'='FECHADO' then
    if (cx-'resumoFinanceiro'-'resultadoFinanceiro') is distinct from (oldcx-'resumoFinanceiro'-'resultadoFinanceiro') then raise exception 'Caixa fechado é imutável.';end if;
    cx:=oldcx;
   end if;
   cash:=cash||jsonb_build_array(cx);
  end loop;
  candidate:=jsonb_set(candidate,'{caixasBalcao}',cash);
 end if;
 perform private.fc_validar_alteracao_financeira(coalesce(a.estado,'{}'),candidate,can_finance);
 if p_versao is null then
  insert into public.fc_app_state(empresa_id,estado,versao,updated_by) values(empresa,candidate,1,auth.uid()) returning * into a;
 else
  update public.fc_app_state set estado=candidate,versao=p_versao+1,updated_by=auth.uid() where empresa_id=empresa and versao=p_versao returning * into a;
  if not found then raise exception 'A base foi atualizada. Atualize antes de gravar.' using errcode='PT409';end if;
 end if;
 return jsonb_build_object('estado',private.fc_projetar_estado(a.estado,can_finance),'versao',a.versao);
end $function$;
