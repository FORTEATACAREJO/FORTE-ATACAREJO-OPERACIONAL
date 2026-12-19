-- Exclui da operação preservando as referências das OSs e a trilha de auditoria.
create function private.fc_excluir_motorista(p_motorista_id text, p_historico boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  perfil public.fc_perfis;
  base public.fc_app_state;
  ficha public.fc_motoristas;
  operacional jsonb;
  fichas uuid[];
  ids text[] := array[p_motorista_id];
  cpf_normalizado text;
  momento timestamptz := now();
begin
  select * into perfil from public.fc_perfis where user_id = auth.uid();
  if perfil.user_id is null or not coalesce(perfil.ativo, false)
     or perfil.trocar_senha is true or perfil.status_aprovacao is distinct from 'APROVADO'
     or coalesce(perfil.perfil::text, '') not in ('MASTER', 'ADMINISTRADOR')
     or not coalesce(public.fc_operacao_autorizada(), false)
     or coalesce(private.access_role_for(perfil.user_id,'vendas')::text, '') not in ('MASTER', 'ADMINISTRADOR') then
    raise exception 'Somente Master ou Administrador pode excluir motoristas.' using errcode = '42501';
  end if;
  if nullif(btrim(p_motorista_id), '') is null or length(p_motorista_id) > 150 then
    raise exception 'Selecione o motorista.' using errcode = '22023';
  end if;

  -- A tela de recebimentos também bloqueia o link antes de gravar o estado.
  update public.fc_driver_intake_links
  set revogado_em = momento
  where empresa_id = perfil.empresa_id and revogado_em is null
    and motorista_id in (p_motorista_id, 'frota:' || p_motorista_id, 'historico:' || p_motorista_id);

  if p_historico then
    update public.forte_op_motoristas_pendentes h
    set situacao = 'CADASTRO_INATIVO',
        requisitos_pendentes = array_append(array_remove(coalesce(h.requisitos_pendentes, '{}'), 'EXCLUIDO_DO_CADASTRO'), 'EXCLUIDO_DO_CADASTRO'),
        revisado_por = perfil.user_id, revisado_em = momento, updated_at = momento
    where h.empresa_id = perfil.empresa_id and h.source_id::text = p_motorista_id;
    if not found then raise exception 'Motorista não localizado nesta empresa.' using errcode = '22023'; end if;
    return jsonb_build_object('ids', ids);
  end if;

  select * into base from public.fc_app_state where empresa_id = perfil.empresa_id for update;
  select item into operacional
  from jsonb_array_elements(coalesce(base.estado->'motoristas', '[]')) item
  where item->>'id' = p_motorista_id;
  cpf_normalizado := regexp_replace(coalesce(operacional->>'cpf', ''), '[^0-9]', '', 'g');
  select array_agg(f.id) into fichas
  from public.fc_motoristas f
  where f.empresa_id = perfil.empresa_id
    and (f.id::text = p_motorista_id or f.id::text = operacional->>'freteMotoristaId'
         or (length(cpf_normalizado) = 11 and cpf_normalizado = regexp_replace(coalesce(f.cpf, ''), '[^0-9]', '', 'g')));
  if cardinality(fichas) > 1 then
    raise exception 'Há mais de uma ficha relacionada. Concilie o cadastro antes de excluir.' using errcode = '22023';
  end if;
  select * into ficha from public.fc_motoristas
  where empresa_id = perfil.empresa_id and id = fichas[1] for update;

  if ficha.id is null and operacional is null then
    raise exception 'Motorista não localizado nesta empresa.' using errcode = '22023';
  end if;
  if ficha.id is not null and length(cpf_normalizado) = 11
     and length(regexp_replace(coalesce(ficha.cpf, ''), '[^0-9]', '', 'g')) = 11
     and cpf_normalizado <> regexp_replace(ficha.cpf, '[^0-9]', '', 'g') then
    raise exception 'Identidade divergente. Concilie as fichas antes de excluir.' using errcode = '22023';
  end if;
  if ficha.id is not null then
    ids := array_append(ids, ficha.id::text);
    cpf_normalizado := regexp_replace(coalesce(ficha.cpf, ''), '[^0-9]', '', 'g');
    if length(cpf_normalizado) = 11 and exists (
      select 1 from jsonb_array_elements(coalesce(base.estado->'motoristas', '[]')) item
      where (item->>'id' = ficha.id::text or item->>'freteMotoristaId' = ficha.id::text)
        and length(regexp_replace(coalesce(item->>'cpf', ''), '[^0-9]', '', 'g')) = 11
        and cpf_normalizado <> regexp_replace(item->>'cpf', '[^0-9]', '', 'g')
    ) then
      raise exception 'Identidade divergente. Concilie as fichas antes de excluir.' using errcode = '22023';
    end if;
    ids := ids || array(
      select item->>'id' from jsonb_array_elements(coalesce(base.estado->'motoristas', '[]')) item
      where item->>'id' is not null and
        (item->>'freteMotoristaId' = ficha.id::text
         or (length(cpf_normalizado) = 11 and cpf_normalizado = regexp_replace(coalesce(item->>'cpf', ''), '[^0-9]', '', 'g')))
    );
    update public.fc_motoristas
    set ativo = false, status_ia = 'BLOQUEADO_EXCLUSAO'
    where empresa_id = perfil.empresa_id and id = ficha.id
      and (ativo is distinct from false or status_ia is distinct from 'BLOQUEADO_EXCLUSAO');
  end if;

  update public.fc_app_state s
  set estado = jsonb_set(s.estado, '{motoristas}', (
    select jsonb_agg(case when item->>'id' = any(ids) and not (item ? 'excluidoEm')
      then item || jsonb_build_object('excluidoEm', momento, 'excluidoPor', perfil.user_id,
        'ativo', false, 'bloqueadoGestor', true, 'statusCadastro', 'INATIVO',
        'cadastroAdministrativoLiberado', false, 'elegivelParaCarga', false)
      else item end order by ordinal)
    from jsonb_array_elements(s.estado->'motoristas') with ordinality as m(item, ordinal)
  )), versao = s.versao + 1
  where s.empresa_id = perfil.empresa_id
    and exists (select 1 from jsonb_array_elements(s.estado->'motoristas') item
                where item->>'id' = any(ids) and not (item ? 'excluidoEm'));

  update public.fc_frota_vinculos
  set fim_em = greatest(momento, inicio_em), desvinculado_por = perfil.user_id
  where empresa_id = perfil.empresa_id and motorista_operacional_id = any(ids) and fim_em is null;

  update public.fc_driver_intake_links l
  set revogado_em = momento
  where l.empresa_id = perfil.empresa_id and l.revogado_em is null
    and exists (select 1 from unnest(ids) as id
                where l.motorista_id in (id, 'frota:' || id, 'historico:' || id));

  return jsonb_build_object('ids', ids);
end;
$function$;

revoke all on function private.fc_excluir_motorista(text, boolean) from public, anon, authenticated;
grant execute on function private.fc_excluir_motorista(text, boolean) to authenticated;

create function public.fc_excluir_motorista(p_motorista_id text, p_historico boolean default false)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.fc_excluir_motorista(p_motorista_id, p_historico)
$function$;

revoke all on function public.fc_excluir_motorista(text, boolean) from public, anon, authenticated;
grant execute on function public.fc_excluir_motorista(text, boolean) to authenticated;
