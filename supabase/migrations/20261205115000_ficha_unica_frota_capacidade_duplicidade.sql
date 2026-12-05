-- Preserve records and historical links; prevent new collisions, never merge old ones.
create or replace function public.fc_ficha_confere_placas()
returns trigger language plpgsql security invoker set search_path='' as $$
declare placas text[];
begin
 if tg_op='UPDATE' then
  if new.placa is not distinct from old.placa and new.placas_carretas is not distinct from old.placas_carretas and new.empresa_id=old.empresa_id then return new; end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('frota-placas:'||new.empresa_id::text,0));
 select array_agg(regexp_replace(upper(p),'[^A-Z0-9]','','g')) into placas
 from unnest(array[new.placa]||coalesce(new.placas_carretas,'{}'::text[])) a(p)
 where nullif(trim(p),'') is not null;
 if cardinality(placas)<>(select count(distinct p) from unnest(placas) a(p)) then
  raise exception 'Não repita placas no mesmo conjunto.' using errcode='23505';
 end if;
 if exists(select 1 from public.fc_veiculos v where v.empresa_id=new.empresa_id and v.id is distinct from new.id
  and exists(select 1 from unnest(array[v.placa]||coalesce(v.placas_carretas,'{}'::text[])) a(p)
   where regexp_replace(upper(p),'[^A-Z0-9]','','g')=any(placas))) then
  raise exception 'Uma das placas já pertence a outro conjunto. Utilize a ficha existente.' using errcode='23505';
 end if;
 return new;
end; $$;
create trigger fc_ficha_placas_unicas before insert or update of placa,placas_carretas,empresa_id
on public.fc_veiculos for each row execute function public.fc_ficha_confere_placas();

create or replace function public.fc_ficha_confere_cpf()
returns trigger language plpgsql security invoker set search_path='' as $$
declare documento text:=regexp_replace(coalesce(new.cpf,''),'[^0-9]','','g');
begin
 if documento='' then return new; end if;
 if tg_op='UPDATE' then
  if documento=regexp_replace(coalesce(old.cpf,''),'[^0-9]','','g') and new.empresa_id=old.empresa_id then return new; end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('frota-cpf:'||new.empresa_id::text,0));
 if exists(select 1 from public.fc_motoristas m where m.empresa_id=new.empresa_id and m.id is distinct from new.id
  and regexp_replace(coalesce(m.cpf,''),'[^0-9]','','g')=documento)
 or exists(select 1 from public.fc_app_state s cross join lateral jsonb_array_elements(coalesce(s.estado->'motoristas','[]'::jsonb)) m
  where s.empresa_id=new.empresa_id and regexp_replace(coalesce(m->>'cpf',''),'[^0-9]','','g')=documento
  and coalesce(m->>'id','')<>new.id::text and coalesce(m->>'freteMotoristaId','')<>new.id::text) then
  raise exception 'CPF já cadastrado. Utilize a ficha existente.' using errcode='23505';
 end if;
 return new;
end; $$;
create trigger fc_ficha_cpf_unico before insert or update of cpf,empresa_id
on public.fc_motoristas for each row execute function public.fc_ficha_confere_cpf();

-- New overloads keep older clients functional, and save capacity atomically.
create function public.fc_gravar_ficha_veiculo(p_id uuid,p_placa text,p_proprietario text,p_carretas text[],p_pix text,p_transportadora jsonb,p_capacidade_kg integer)
returns uuid language plpgsql security invoker set search_path='' as $$
declare veiculo uuid;
begin
 if p_capacidade_kg is not null and p_capacidade_kg<=0 then raise exception 'Capacidade deve ser positiva.'; end if;
 veiculo:=public.fc_gravar_ficha_veiculo(p_id,p_placa,p_proprietario,p_carretas,p_pix,p_transportadora);
 if p_capacidade_kg is not null then
  update public.fc_veiculos set capacidade_kg=p_capacidade_kg,updated_at=now() where id=veiculo and empresa_id=public.fc_current_empresa_id();
  if not found then raise exception 'Capacidade não gravada.'; end if;
 end if;
 return veiculo;
end; $$;
revoke execute on function public.fc_gravar_ficha_veiculo(uuid,text,text,text[],text,jsonb,integer) from public,anon;
grant execute on function public.fc_gravar_ficha_veiculo(uuid,text,text,text[],text,jsonb,integer) to authenticated;
create function public.fc_gravar_cadastro_conjunto(p_motorista jsonb,p_placa text,p_proprietario text,p_carretas text[],p_pix text,p_capacidade_kg integer)
returns uuid language plpgsql security invoker set search_path='' as $$
declare motorista uuid;
begin
 if p_capacidade_kg is not null and p_capacidade_kg<=0 then raise exception 'Capacidade deve ser positiva.'; end if;
 motorista:=public.fc_gravar_cadastro_conjunto(p_motorista,p_placa,p_proprietario,p_carretas,p_pix);
 if p_capacidade_kg is not null then
  update public.fc_veiculos v set capacidade_kg=p_capacidade_kg,updated_at=now()
  where v.empresa_id=public.fc_current_empresa_id() and exists(select 1 from public.fc_frota_vinculos l
   where l.empresa_id=v.empresa_id and l.veiculo_id=v.id and l.motorista_operacional_id=motorista::text and l.fim_em is null);
  if not found then raise exception 'Capacidade não gravada.'; end if;
 end if;
 return motorista;
end; $$;
revoke execute on function public.fc_gravar_cadastro_conjunto(jsonb,text,text,text[],text,integer) from public,anon;
grant execute on function public.fc_gravar_cadastro_conjunto(jsonb,text,text,text[],text,integer) to authenticated;
