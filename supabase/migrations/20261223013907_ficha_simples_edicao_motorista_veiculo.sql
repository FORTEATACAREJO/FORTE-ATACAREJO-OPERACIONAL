create function private.fc_salvar_ficha_simples_motorista(
 p_motorista text,p_operacional text,p_dados jsonb,p_veiculo uuid,p_conjunto jsonb,p_veiculo_atualizado timestamptz
) returns void language plpgsql security definer set search_path=''
as $$
#variable_conflict use_variable
declare
 empresa uuid:=public.fc_current_empresa_id();
 cadastro public.fc_motoristas;
 estado public.fc_app_state;
 veiculo public.fc_veiculos;
 operacional jsonb;
 pos integer;
 nome text;
 cpf text;
 cnh text;
 celular text;
 mudaram_documentos boolean:=false;
begin
 if empresa is null or auth.uid() is null or not coalesce(public.fc_eh_admin(),false) then
  raise exception 'Somente a administração pode editar esta ficha.' using errcode='42501';
 end if;
 if jsonb_typeof(p_dados) is distinct from 'object' or p_dados-array['nome','cpf','cnh','whatsapp']<>'{}'::jsonb then
  raise exception 'Confira os dados do motorista.';
 end if;
 select * into estado from public.fc_app_state s where s.empresa_id=empresa for update;
 select * into cadastro from public.fc_motoristas m where m.empresa_id=empresa and m.id::text=p_motorista for update;
 if p_operacional is not null then
  select v,i::integer-1 into operacional,pos
  from jsonb_array_elements(estado.estado->'motoristas') with ordinality x(v,i)
  where v->>'id'=p_operacional and nullif(v->>'excluidoEm','') is null;
  if operacional is null or not coalesce(
   p_operacional=p_motorista or (cadastro.id is not null and (
    operacional->>'freteMotoristaId'=p_motorista or p_operacional='frete-'||p_motorista
    or (regexp_replace(coalesce(cadastro.cpf,''),'[^0-9]','','g') ~ '^[0-9]{11}$'
      and regexp_replace(cadastro.cpf,'[^0-9]','','g')=regexp_replace(coalesce(operacional->>'cpf',''),'[^0-9]','','g')))),false) then
   raise exception 'A ficha do motorista mudou. Abra novamente.';
  end if;
 end if;
 if (cadastro.id is null and operacional is null)
    or coalesce(cadastro.status_ia,'')='BLOQUEADO_EXCLUSAO'
    or coalesce(operacional->>'statusCadastro','')='INATIVO'
    or operacional->'bloqueadoGestor'='true'::jsonb then
  raise exception 'Motorista indisponível para edição.';
 end if;

 if p_dados<>'{}'::jsonb then
  nome:=nullif(trim(p_dados->>'nome'),'');
  cpf:=nullif(regexp_replace(p_dados->>'cpf','[^0-9]','','g'),'');
  cnh:=nullif(regexp_replace(p_dados->>'cnh','[^0-9]','','g'),'');
  celular:=nullif(regexp_replace(p_dados->>'whatsapp','[^0-9]','','g'),'');
  if (p_dados?'nome' and (nome is null or length(nome)>160))
     or (p_dados?'whatsapp' and celular is not null and celular !~ '^[0-9]{10,15}$')
     or (p_dados?'cnh' and cnh is not null and (cnh !~ '^[0-9]{11}$' or cnh ~ '^0+$')) then
   raise exception 'Confira o nome, o WhatsApp e o número da CNH.';
  end if;
  if p_dados?'cpf' then
   if cpf is null or cpf !~ '^[0-9]{11}$' or cpf ~ '^([0-9])\1{10}$'
      or substr(cpf,10,1)::int<>(select (sum(substr(cpf,i,1)::int*(11-i))*10%11)%10 from generate_series(1,9) i)
      or substr(cpf,11,1)::int<>(select (sum(substr(cpf,i,1)::int*(12-i))*10%11)%10 from generate_series(1,10) i) then
    raise exception 'Informe um CPF válido.';
   end if;
   if exists(select 1 from public.fc_motoristas m where m.empresa_id=empresa and m.id is distinct from cadastro.id
                and regexp_replace(coalesce(m.cpf,''),'[^0-9]','','g')=cpf)
      or exists(select 1 from jsonb_array_elements(estado.estado->'motoristas') x(v)
                where (v->>'id') is distinct from p_operacional and nullif(v->>'excluidoEm','') is null
                 and regexp_replace(coalesce(v->>'cpf',''),'[^0-9]','','g')=cpf) then
    raise exception 'CPF já cadastrado em outra ficha.';
   end if;
  end if;
  mudaram_documentos:=p_dados?'cpf' or p_dados?'cnh';
  if cadastro.id is not null then
   update public.fc_motoristas m set
    nome=coalesce(nome_da_ficha.nome,m.nome),
    cpf=case when p_dados?'cpf' then nome_da_ficha.cpf else m.cpf end,
    cnh=case when p_dados?'cnh' then nome_da_ficha.cnh else m.cnh end,
    whatsapp=case when p_dados?'whatsapp' then celular else m.whatsapp end,
    status_ia=case when mudaram_documentos then 'PENDENTE_CONFERENCIA_DOCUMENTAL' else m.status_ia end,
    ativo=case when mudaram_documentos then false else m.ativo end
   from (select nome,cpf,cnh) nome_da_ficha
   where m.id=cadastro.id and m.empresa_id=empresa;
  end if;
  if operacional is not null then
   if p_dados?'nome' then operacional:=operacional||jsonb_build_object('nome',nome); end if;
   if p_dados?'cpf' then operacional:=operacional||jsonb_build_object('cpf',cpf); end if;
   if p_dados?'cnh' then operacional:=operacional||jsonb_build_object('cnhNumero',coalesce(cnh,''),'cnh',coalesce(cnh,'')); end if;
   if p_dados?'whatsapp' then operacional:=operacional||jsonb_build_object('telefone',coalesce(celular,''),'whatsapp',coalesce(celular,'')); end if;
   if mudaram_documentos then
    operacional:=operacional||jsonb_build_object('statusCadastro','PENDENTE_DOCUMENTOS','documentosConferidos',false,
     'elegivelParaCarga',false,'ativo',false,'aprovacaoOperacional',null,
     'ultimaRevisaoCadastro',jsonb_build_object('responsavel',auth.uid(),'em',now(),'tipo','RASCUNHO'));
   end if;
   update public.fc_app_state a set estado=jsonb_set(a.estado,array['motoristas',pos::text],operacional,false),
    versao=a.versao+1 where a.empresa_id=empresa;
  end if;
 end if;

 if p_veiculo is not null then
  select v.* into veiculo from public.fc_veiculos v join public.fc_frota_vinculos l on l.veiculo_id=v.id and l.empresa_id=v.empresa_id
   where v.id=p_veiculo and v.empresa_id=empresa and l.fim_em is null
   and l.motorista_operacional_id in (p_motorista,p_operacional) for update of v,l;
  if not found or veiculo.updated_at is distinct from p_veiculo_atualizado then
   raise exception 'O veículo mudou. Reabra a ficha antes de salvar.';
  end if;
  perform public.fc_gravar_ficha_veiculo(p_veiculo,p_conjunto->>'placa',p_conjunto->>'proprietario',
   array(select jsonb_array_elements_text(p_conjunto->'carretas')),p_conjunto->>'pix',
   null,(p_conjunto->>'capacidade')::integer,p_conjunto->'responsavel');
 end if;
end;
$$;

create function public.fc_salvar_ficha_simples_motorista(
 p_motorista text,p_operacional text,p_dados jsonb,p_veiculo uuid,p_conjunto jsonb,p_veiculo_atualizado timestamptz
) returns void language sql security invoker set search_path=''
as $$ select private.fc_salvar_ficha_simples_motorista(p_motorista,p_operacional,p_dados,p_veiculo,p_conjunto,p_veiculo_atualizado) $$;

revoke all on function private.fc_salvar_ficha_simples_motorista(text,text,jsonb,uuid,jsonb,timestamptz) from public,anon;
revoke all on function public.fc_salvar_ficha_simples_motorista(text,text,jsonb,uuid,jsonb,timestamptz) from public,anon;
grant execute on function private.fc_salvar_ficha_simples_motorista(text,text,jsonb,uuid,jsonb,timestamptz) to authenticated;
grant execute on function public.fc_salvar_ficha_simples_motorista(text,text,jsonb,uuid,jsonb,timestamptz) to authenticated;
