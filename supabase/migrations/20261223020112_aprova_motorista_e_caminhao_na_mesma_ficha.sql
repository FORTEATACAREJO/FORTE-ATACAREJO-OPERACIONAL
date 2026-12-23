create function private.fc_aprovar_caminhao_da_ficha()
returns trigger language plpgsql security definer set search_path=''
as $$
declare m jsonb; anterior jsonb; conjunto public.fc_veiculos;
begin
 for m in select item from jsonb_array_elements(coalesce(new.estado->'motoristas','[]'::jsonb)) item
  where item->>'statusCadastro'='APROVADO' and item->'ativo'='true'::jsonb
  and item->'documentosConferidos'='true'::jsonb and item->'elegivelParaCarga'='true'::jsonb
  and item->'ultimaRevisaoCadastro'->>'tipo'='APROVACAO_DOCUMENTAL'
 loop
  select item into anterior from jsonb_array_elements(coalesce(old.estado->'motoristas','[]'::jsonb)) item where item->>'id'=m->>'id';
  if m->'aprovacaoOperacional' is not distinct from anterior->'aprovacaoOperacional' then continue; end if;
  if auth.uid() is null or m->'aprovacaoOperacional'->>'responsavel' is distinct from auth.uid()::text
     or not coalesce(public.fc_eh_admin(),false) then
   continue;
  end if;
  begin
   select v.* into strict conjunto from public.fc_frota_vinculos l
   join public.fc_veiculos v on v.id=l.veiculo_id and v.empresa_id=l.empresa_id
   where l.empresa_id=new.empresa_id and l.fim_em is null
     and l.motorista_operacional_id in (m->>'id',m->>'freteMotoristaId') for update of v,l;
  exception when no_data_found or too_many_rows then
   raise exception 'Confira o caminhão na mesma ficha do motorista antes de aprovar.';
  end;
  if conjunto.placa is null or coalesce(conjunto.capacidade_kg,0)<=0 then
   raise exception 'Preencha a placa e a capacidade do caminhão na ficha antes de aprovar.';
  end if;
  if not conjunto.ativo then update public.fc_veiculos set ativo=true where id=conjunto.id; end if;
 end loop;
 return new;
end
$$;
revoke all on function private.fc_aprovar_caminhao_da_ficha() from public,anon,authenticated;
create trigger fc_aprovar_caminhao_da_ficha
 after update of estado on public.fc_app_state for each row
 when ((old.estado->'motoristas') is distinct from (new.estado->'motoristas'))
 execute function private.fc_aprovar_caminhao_da_ficha();

create function private.fc_completar_ficha_caminhao(p_motorista text,p_operacional text,p_dados jsonb,p_conjunto jsonb)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 empresa uuid:=public.fc_current_empresa_id();
 m jsonb;
 caminhao uuid;
 id_motorista text:=coalesce(p_operacional,p_motorista);
 capacidade integer:=(p_conjunto->>'capacidade')::integer;
begin
 if empresa is null or auth.uid() is null or not coalesce(public.fc_eh_admin(),false) then
  raise exception 'Somente a administração pode editar a ficha.' using errcode='42501';
 end if;
 perform private.fc_salvar_ficha_simples_motorista(p_motorista,p_operacional,p_dados,null,null,null);
 if exists(select 1 from public.fc_frota_vinculos where empresa_id=empresa and fim_em is null and motorista_operacional_id in (p_motorista,id_motorista)) then
  raise exception 'Esta ficha já tem um caminhão. Reabra a ficha antes de editar.';
 end if;
 select item into m from public.fc_app_state s cross join lateral jsonb_array_elements(s.estado->'motoristas') item
 where s.empresa_id=empresa and item->>'id'=id_motorista;
 if m->>'statusCadastro'='APROVADO' and m->'documentosConferidos'='true'::jsonb and coalesce(capacidade,0)<=0 then
  raise exception 'Informe a capacidade do caminhão para concluir a ficha.';
 end if;
 caminhao:=public.fc_gravar_ficha_veiculo(null,p_conjunto->>'placa',p_conjunto->>'proprietario',
  array(select jsonb_array_elements_text(p_conjunto->'carretas')),p_conjunto->>'pix',null,capacidade,p_conjunto->'responsavel');
 insert into public.fc_frota_vinculos(empresa_id,motorista_operacional_id,veiculo_id,vinculado_por)
 values(empresa,id_motorista,caminhao,auth.uid());
 if m->>'statusCadastro'='APROVADO' and m->'documentosConferidos'='true'::jsonb and m->'ativo'='true'::jsonb
    and m->'elegivelParaCarga'='true'::jsonb then
  update public.fc_veiculos set ativo=true where id=caminhao and empresa_id=empresa;
 end if;
 return caminhao;
end
$$;
create function public.fc_completar_ficha_caminhao(p_motorista text,p_operacional text,p_dados jsonb,p_conjunto jsonb)
returns uuid language sql security invoker set search_path=''
as $$ select private.fc_completar_ficha_caminhao(p_motorista,p_operacional,p_dados,p_conjunto) $$;
revoke all on function private.fc_completar_ficha_caminhao(text,text,jsonb,jsonb) from public,anon;
revoke all on function public.fc_completar_ficha_caminhao(text,text,jsonb,jsonb) from public,anon;
grant execute on function private.fc_completar_ficha_caminhao(text,text,jsonb,jsonb) to authenticated;
grant execute on function public.fc_completar_ficha_caminhao(text,text,jsonb,jsonb) to authenticated;
