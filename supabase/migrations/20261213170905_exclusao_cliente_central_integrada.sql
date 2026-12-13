CREATE OR REPLACE FUNCTION public.fc_excluir_cliente_central(p_documento text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 emp uuid:=public.fc_current_empresa_id();
 doc text:=regexp_replace(coalesce(p_documento,''),'[^0-9]','','g');
 registro public.fc_clientes%rowtype;
 est public.fc_app_state%rowtype;
 ficha jsonb;
 fichas jsonb;
 tem_vinculo boolean:=false;
 tem_legado boolean:=false;
 nova_lista jsonb;
 acao text;
begin
 if auth.uid() is null or emp is null or not coalesce(public.fc_eh_admin(),false) or not coalesce(public.fc_usuario_ativo(),false) or not coalesce(private.access_app_allowed('vendas'),false) then
  raise exception 'Somente ADMIN/MASTER com acesso ao Gestão pode excluir clientes.' using errcode='42501';
 end if;
 if length(doc) not in (11,14) then raise exception 'Informe o documento da ficha selecionada.'; end if;
 select * into est from public.fc_app_state where empresa_id=emp for update;
 if not found then raise exception 'Base operacional indisponível. Nenhum cadastro foi alterado.';end if;
 select * into registro from public.fc_clientes where empresa_id=emp and documento=doc for update;
 fichas:=coalesce(est.estado->'clientes','[]'::jsonb);
 for ficha in select value from jsonb_array_elements(fichas) where regexp_replace(coalesce(value->>'documento',''),'[^0-9]','','g')=doc loop
  tem_legado:=true;
  if nullif(ficha->>'id','') is null or
    jsonb_path_exists(est.estado-'clientes'-'auditoria','$.** ? (@ == $id)',jsonb_build_object('id',ficha->>'id')) or
    coalesce(jsonb_array_length(coalesce(ficha->'obras','[]'::jsonb)),0)>0 or
    coalesce(jsonb_array_length(coalesce(ficha->'documentosCadastro','[]'::jsonb)),0)>0 or
    coalesce(jsonb_array_length(coalesce(ficha->'consultasCredito','[]'::jsonb)),0)>0
   then tem_vinculo:=true;end if;
 end loop;
 if registro.id is null and not tem_legado then raise exception 'Cadastro não encontrado. Atualize a lista.';end if;
 if registro.id is not null then
  tem_vinculo:=tem_vinculo or
   exists(select 1 from public.fc_cliente_obras where cliente_id=registro.id) or
   exists(select 1 from public.fc_documentos where cliente_id=registro.id) or
   exists(select 1 from public.fc_vendas where cliente_id=registro.id) or
   exists(select 1 from public.fc_orcamentos where cliente_id=registro.id) or
   exists(select 1 from public.fc_pallet_movimentos where cliente_id=registro.id) or
   exists(select 1 from public.fc_contas_receber where cliente_id=registro.id) or
   exists(select 1 from public.fc_recebimentos where cliente_id=registro.id);
  if tem_vinculo then
   update public.fc_clientes set ativo=false where id=registro.id and empresa_id=emp;
  else
   begin
    delete from public.fc_clientes where id=registro.id and empresa_id=emp;
   exception when foreign_key_violation then
    tem_vinculo:=true;
    update public.fc_clientes set ativo=false where id=registro.id and empresa_id=emp;
   end;
  end if;
  if exists(select 1 from public.fc_clientes where id=registro.id and empresa_id=emp and (not tem_vinculo or ativo)) then
   raise exception 'Servidor não confirmou a retirada do cadastro.';
  end if;
 end if;
 acao:=case when tem_vinculo then 'DESATIVADO' else 'EXCLUIDO' end;
 if tem_legado then
  select coalesce(jsonb_agg(case when regexp_replace(coalesce(v->>'documento',''),'[^0-9]','','g')=doc and tem_vinculo then v||jsonb_build_object('ativo',false) else v end order by ord),'[]'::jsonb)
   into nova_lista from jsonb_array_elements(fichas) with ordinality as t(v,ord)
   where tem_vinculo or regexp_replace(coalesce(v->>'documento',''),'[^0-9]','','g')<>doc;
  update public.fc_app_state set estado=jsonb_set(jsonb_set(est.estado,'{clientes}',nova_lista),'{auditoria}',coalesce(est.estado->'auditoria','[]'::jsonb)||jsonb_build_array(jsonb_build_object('id',gen_random_uuid()::text,'acao',acao||' NA CENTRAL DE CADASTROS','referencia',doc,'dataHora',clock_timestamp(),'usuarioId',auth.uid()))),versao=est.versao+1 where empresa_id=emp;
  if not found then raise exception 'Servidor não confirmou a atualização operacional.';end if;
 end if;
 return jsonb_build_object('acao',acao,'documento',doc,'operacional_atualizado',tem_legado);
end;
$function$;
revoke all on function public.fc_excluir_cliente_central(text) from public, anon;
grant execute on function public.fc_excluir_cliente_central(text) to authenticated;
