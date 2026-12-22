-- A troca conserva o veículo e só é concluída se o próximo motorista puder assumir.
create function public.fc_assumir_caminhao(
 p_veiculo_id uuid,p_motorista_atual text,p_motorista_id uuid,p_novo_motorista jsonb
)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 empresa uuid := public.fc_current_empresa_id();
 caminhao public.fc_veiculos;
 vinculo public.fc_frota_vinculos;
 proximo uuid;
 documento text;
 pos integer;
 soma integer;
 digito integer;
 momento timestamptz := now();
begin
 if empresa is null or auth.uid() is null or not coalesce(public.fc_eh_admin(),false) then
  raise exception 'Cadastro restrito à administração.' using errcode='42501';
 end if;
 if (p_motorista_id is null)=(p_novo_motorista is null) then
  raise exception 'Informe um motorista cadastrado ou preencha os dados do novo motorista.';
 end if;
 select * into caminhao from public.fc_veiculos where id=p_veiculo_id and empresa_id=empresa for update;
 if not found then raise exception 'Caminhão não localizado nesta empresa.'; end if;
 select * into vinculo from public.fc_frota_vinculos where empresa_id=empresa and veiculo_id=p_veiculo_id and fim_em is null;
 if vinculo.motorista_operacional_id is distinct from p_motorista_atual then
  raise exception 'O motorista do caminhão mudou. Atualize a ficha antes de salvar.';
 end if;
 if p_motorista_id is not null then
  select id into proximo from public.fc_motoristas
  where id=p_motorista_id and empresa_id=empresa and coalesce(status_ia,'')<>'BLOQUEADO_EXCLUSAO'
  for update;
  if not found then raise exception 'Motorista não localizado nesta empresa.'; end if;
  if exists(select 1 from public.fc_frota_vinculos where empresa_id=empresa
   and motorista_operacional_id=proximo::text and fim_em is null) then
   raise exception 'Este motorista já está em uma ficha com caminhão.';
  end if;
 else
  documento:=regexp_replace(coalesce(p_novo_motorista->>'cpf',''),'[^0-9]','','g');
  if nullif(trim(p_novo_motorista->>'nome'),'') is null or coalesce(p_novo_motorista->>'whatsapp','') !~ '^[0-9]{10,13}$' then
   raise exception 'Informe nome e WhatsApp com DDD.';
  end if;
  if documento !~ '^[0-9]{11}$' or documento ~ '^([0-9])\1{10}$' then
   raise exception 'Informe um CPF válido para a ficha única do motorista.';
  end if;
  for pos in 10..11 loop
   select sum(substr(documento,i,1)::integer*(pos+1-i)) into soma from generate_series(1,pos-1) as g(i);
   digito:=soma*10%11;
   if digito=10 then digito:=0; end if;
   if digito<>substr(documento,pos,1)::integer then raise exception 'Informe um CPF válido para a ficha única do motorista.'; end if;
  end loop;
  insert into public.fc_motoristas(empresa_id,nome,whatsapp,cpf,cnh,categoria_cnh,endereco,status_ia,ativo)
  values(empresa,trim(p_novo_motorista->>'nome'),p_novo_motorista->>'whatsapp',documento,p_novo_motorista->>'cnh',
   p_novo_motorista->>'categoria_cnh',p_novo_motorista->>'endereco','PENDENTE_CONFERENCIA_DOCUMENTAL',false)
  returning id into proximo;
 end if;

 if p_motorista_atual is not null then
  perform public.fc_excluir_motorista(p_motorista_atual,false);
  if exists(select 1 from public.fc_frota_vinculos where id=vinculo.id and fim_em is null) then
   raise exception 'Não foi possível encerrar o vínculo do motorista anterior.';
  end if;
 end if;
 insert into public.fc_frota_vinculos(empresa_id,motorista_operacional_id,veiculo_id,
  transportadora_nome_snapshot,transportadora_cnpj_snapshot,inicio_em,vinculado_por)
 values(empresa,proximo::text,p_veiculo_id,caminhao.transportadora_nome,caminhao.transportadora_cnpj,
  greatest(momento,coalesce(vinculo.inicio_em,momento)),auth.uid());
 return proximo;
end;
$$;
revoke execute on function public.fc_assumir_caminhao(uuid,text,uuid,jsonb) from public,anon;
grant execute on function public.fc_assumir_caminhao(uuid,text,uuid,jsonb) to authenticated;
