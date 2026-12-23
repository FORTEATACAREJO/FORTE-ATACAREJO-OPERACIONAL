alter table public.fc_veiculo_pix
 add column responsavel_documento text check (responsavel_documento ~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$'),
 add column responsavel_whatsapp text check (responsavel_whatsapp ~ '^[0-9]{10,15}$');

create function private.fc_completar_responsavel_frota(p_veiculo uuid, p_responsavel jsonb)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
 documento text := nullif(regexp_replace(upper(trim(p_responsavel->>'documento')), '[. /-]', '', 'g'), '');
 whatsapp text := nullif(regexp_replace(trim(p_responsavel->>'whatsapp'), '[(). +()-]', '', 'g'), '');
begin
 if documento is not null and documento !~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$' then
  raise exception 'Confira o CPF ou CNPJ do responsável.';
 end if;
 if whatsapp is not null and whatsapp !~ '^[0-9]{10,15}$' then
  raise exception 'Confira o WhatsApp do responsável com DDD.';
 end if;
 update public.fc_veiculo_pix set responsavel_documento=documento, responsavel_whatsapp=whatsapp
 where veiculo_id=p_veiculo;
 if not found then raise exception 'Dados do responsável não puderam ser gravados.'; end if;
 return p_veiculo;
end;
$$;

create function public.fc_gravar_ficha_veiculo(p_id uuid, p_placa text, p_proprietario text, p_carretas text[], p_pix text, p_transportadora jsonb, p_capacidade_kg integer, p_responsavel jsonb)
returns uuid language sql security invoker set search_path = ''
as $$
 select private.fc_completar_responsavel_frota(
  public.fc_gravar_ficha_veiculo(p_id,p_placa,p_proprietario,p_carretas,p_pix,p_transportadora,p_capacidade_kg),p_responsavel);
$$;

create function public.fc_gravar_conjunto_do_motorista(p_motorista_id uuid, p_placa text, p_proprietario text, p_carretas text[], p_pix text, p_transportadora jsonb, p_capacidade_kg integer, p_responsavel jsonb)
returns uuid language sql security invoker set search_path = ''
as $$
 select private.fc_completar_responsavel_frota(
  public.fc_gravar_conjunto_do_motorista(p_motorista_id,p_placa,p_proprietario,p_carretas,p_pix,p_transportadora,p_capacidade_kg),p_responsavel);
$$;

create function public.fc_gravar_cadastro_conjunto(p_motorista jsonb, p_placa text, p_proprietario text, p_carretas text[], p_pix text, p_capacidade_kg integer, p_responsavel jsonb)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare
 motorista uuid;
 veiculo uuid;
begin
 motorista := public.fc_gravar_cadastro_conjunto(p_motorista,p_placa,p_proprietario,p_carretas,p_pix,p_capacidade_kg);
 select v.id into strict veiculo from public.fc_veiculos v
 join public.fc_frota_vinculos l on l.veiculo_id=v.id and l.empresa_id=v.empresa_id
 where v.empresa_id=public.fc_current_empresa_id() and v.placa=p_placa
   and l.motorista_operacional_id=motorista::text and l.fim_em is null;
 perform private.fc_completar_responsavel_frota(veiculo,p_responsavel);
 return motorista;
end;
$$;

revoke all on function private.fc_completar_responsavel_frota(uuid,jsonb) from public,anon;
revoke all on function public.fc_gravar_ficha_veiculo(uuid,text,text,text[],text,jsonb,integer,jsonb) from public,anon;
revoke all on function public.fc_gravar_conjunto_do_motorista(uuid,text,text,text[],text,jsonb,integer,jsonb) from public,anon;
revoke all on function public.fc_gravar_cadastro_conjunto(jsonb,text,text,text[],text,integer,jsonb) from public,anon;
grant execute on function private.fc_completar_responsavel_frota(uuid,jsonb) to authenticated;
grant execute on function public.fc_gravar_ficha_veiculo(uuid,text,text,text[],text,jsonb,integer,jsonb) to authenticated;
grant execute on function public.fc_gravar_conjunto_do_motorista(uuid,text,text,text[],text,jsonb,integer,jsonb) to authenticated;
grant execute on function public.fc_gravar_cadastro_conjunto(jsonb,text,text,text[],text,integer,jsonb) to authenticated;
