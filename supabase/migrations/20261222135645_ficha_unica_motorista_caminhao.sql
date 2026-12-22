-- Grava o novo caminhão e o vínculo na mesma transação para um motorista existente.
create function public.fc_gravar_conjunto_do_motorista(
 p_motorista_id uuid,p_placa text,p_proprietario text,p_carretas text[],
 p_pix text,p_transportadora jsonb,p_capacidade_kg integer
)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 empresa uuid := public.fc_current_empresa_id();
 veiculo uuid;
begin
 if empresa is null or auth.uid() is null or not coalesce(public.fc_eh_admin(),false) then
  raise exception 'Cadastro restrito à administração.';
 end if;
 perform 1 from public.fc_motoristas m where m.id=p_motorista_id and m.empresa_id=empresa
  and coalesce(m.status_ia,'')<>'BLOQUEADO_EXCLUSAO' for update;
 if not found then raise exception 'Motorista não localizado na empresa ativa.'; end if;
 if exists(select 1 from public.fc_frota_vinculos l where l.empresa_id=empresa
  and l.motorista_operacional_id=p_motorista_id::text and l.fim_em is null) then
  raise exception 'Este motorista já tem um caminhão vinculado.';
 end if;
 veiculo := public.fc_gravar_ficha_veiculo(null,p_placa,p_proprietario,p_carretas,p_pix,p_transportadora,p_capacidade_kg);
 insert into public.fc_frota_vinculos(empresa_id,motorista_operacional_id,veiculo_id,
  transportadora_nome_snapshot,transportadora_cnpj_snapshot,vinculado_por)
 values(empresa,p_motorista_id::text,veiculo,nullif(trim(p_transportadora->>'nome'),''),
  nullif(trim(p_transportadora->>'cnpj'),''),auth.uid());
 return veiculo;
end;
$$;
revoke execute on function public.fc_gravar_conjunto_do_motorista(uuid,text,text,text[],text,jsonb,integer) from public,anon;
grant execute on function public.fc_gravar_conjunto_do_motorista(uuid,text,text,text[],text,jsonb,integer) to authenticated;

-- Mantém as assinaturas usadas pela interface e exige documento na criação da ficha unificada.
create or replace function public.fc_gravar_cadastro_conjunto(
 p_motorista jsonb,p_placa text,p_proprietario text,p_carretas text[],p_pix text
)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 empresa uuid := public.fc_current_empresa_id();
 motorista uuid;
 documento text := regexp_replace(coalesce(p_motorista->>'cpf',''),'[^0-9]','','g');
 pos integer;
 soma integer;
 digito integer;
begin
 if empresa is null or not coalesce(public.fc_eh_admin(),false) then
  raise exception 'Cadastro restrito à administração.';
 end if;
 if nullif(trim(p_motorista->>'nome'),'') is null or coalesce(p_motorista->>'whatsapp','') !~ '^[0-9]{10,13}$' then
  raise exception 'Informe nome e WhatsApp com DDD.';
 end if;
 if documento !~ '^[0-9]{11}$' or documento ~ '^([0-9])\1{10}$' then
  raise exception 'Informe um CPF válido para a ficha única do motorista.';
 end if;
 for pos in 10..11 loop
  select sum(substr(documento,i,1)::integer*(pos+1-i)) into soma from generate_series(1,pos-1) as g(i);
  digito := soma*10%11;
  if digito=10 then digito:=0; end if;
  if digito<>substr(documento,pos,1)::integer then
   raise exception 'Informe um CPF válido para a ficha única do motorista.';
  end if;
 end loop;
 insert into public.fc_motoristas(id,empresa_id,nome,whatsapp,cpf,cnh,categoria_cnh,endereco,status_ia,ativo)
 values(coalesce(nullif(p_motorista->>'id','')::uuid,gen_random_uuid()),empresa,trim(p_motorista->>'nome'),
  p_motorista->>'whatsapp',documento,p_motorista->>'cnh',p_motorista->>'categoria_cnh',p_motorista->>'endereco',
  'PENDENTE_CONFERENCIA_DOCUMENTAL',false)
 returning id into motorista;
 perform public.fc_gravar_conjunto_do_motorista(motorista,p_placa,p_proprietario,p_carretas,p_pix,null,null);
 return motorista;
end;
$$;
