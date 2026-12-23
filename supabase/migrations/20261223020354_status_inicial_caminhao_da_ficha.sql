create function private.fc_status_inicial_caminhao_da_ficha()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 update public.fc_veiculos v set ativo=(
  coalesce(v.capacidade_kg,0)>0 and exists(
   select 1 from public.fc_app_state s cross join lateral jsonb_array_elements(coalesce(s.estado->'motoristas','[]'::jsonb)) m
   where s.empresa_id=new.empresa_id and new.motorista_operacional_id in (m->>'id',m->>'freteMotoristaId')
    and m->>'statusCadastro'='APROVADO' and m->'ativo'='true'::jsonb
    and m->'documentosConferidos'='true'::jsonb and m->'elegivelParaCarga'='true'::jsonb
  )
 )
 where v.id=new.veiculo_id and v.empresa_id=new.empresa_id
   and v.created_at=transaction_timestamp() and new.fim_em is null;
 return new;
end
$$;
revoke all on function private.fc_status_inicial_caminhao_da_ficha() from public,anon,authenticated;
create trigger fc_status_inicial_caminhao_da_ficha
after insert on public.fc_frota_vinculos for each row execute function private.fc_status_inicial_caminhao_da_ficha();
