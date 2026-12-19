alter table public.fc_driver_intake_submissions
 add column campos_incorporados text[] not null default '{}';

-- A resposta permanece na ficha para conferência documental. Só os campos
-- de contato entram no cadastro vigente por este fluxo.
create function private.fc_incorporar_contato_motorista()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  convite public.fc_driver_intake_links%rowtype;
  origem text;
  motorista text;
  telefone text;
  email_recebido text;
  endereco_recebido text;
  contatos jsonb;
  aplicados text[];
  alterou boolean := false;
begin
  select * into convite
  from public.fc_driver_intake_links
  where id = new.link_id
  for share;
  if not found or convite.revogado_em is not null
     or convite.expira_em <= clock_timestamp() then
    return new;
  end if;

  telefone := new.dados->>'whatsapp';
  if telefone is null or telefone !~ '^([0-9]{10,11}|55[0-9]{10,11})$' then
    telefone := null;
  end if;
  email_recebido := nullif(btrim(new.dados->>'email'), '');
  endereco_recebido := nullif(btrim(new.dados->>'endereco'), '');

  if convite.solicitacao is not null then
    if not coalesce((convite.solicitacao->'fields') ? 'whatsapp', false) then telefone := null; end if;
    if not coalesce((convite.solicitacao->'fields') ? 'email', false) then email_recebido := null; end if;
    if not coalesce((convite.solicitacao->'fields') ? 'endereco', false) then endereco_recebido := null; end if;
  end if;

  aplicados := array_remove(array[
    case when telefone is not null then 'whatsapp' end,
    case when email_recebido is not null then 'email' end,
    case when endereco_recebido is not null then 'endereco' end
  ], null);
  if cardinality(aplicados) = 0 then return new; end if;

  origem := split_part(convite.motorista_id, ':', 1);
  motorista := case when origem in ('frota','historico')
    then split_part(convite.motorista_id, ':', 2) else convite.motorista_id end;
  contatos := jsonb_strip_nulls(jsonb_build_object(
    'telefone', telefone, 'whatsapp', telefone, 'email', email_recebido,
    'endereco', endereco_recebido, 'enderecoInformado',
    case when endereco_recebido is not null then true end
  ));

  if origem = 'historico' then
    update public.forte_op_motoristas_pendentes h
    set whatsapp = coalesce(telefone,h.whatsapp), email = coalesce(email_recebido,h.email),
        endereco = coalesce(endereco_recebido,h.endereco), updated_at = now()
    where h.empresa_id = convite.empresa_id and h.source_id::text = motorista;
    alterou := found;
  else
    -- Bloqueia a linha antes de reconstruir apenas o motorista de destino.
    perform 1 from public.fc_app_state
    where empresa_id = convite.empresa_id for update;

    update public.fc_app_state s
    set estado = jsonb_set(s.estado, '{motoristas}', (
      select jsonb_agg(case when item->>'id' = motorista then item || contatos else item end order by ordinal)
      from jsonb_array_elements(s.estado->'motoristas') with ordinality as m(item, ordinal)
    )), versao = s.versao + 1
    where s.empresa_id = convite.empresa_id
      and (select count(*) from jsonb_array_elements(s.estado->'motoristas') item where item->>'id' = motorista) = 1
      and exists (select 1 from jsonb_array_elements(s.estado->'motoristas') item
                  where item->>'id' = motorista and not item @> contatos);
    alterou := found;

    update public.fc_motoristas f
    set whatsapp = coalesce(telefone,f.whatsapp), email = coalesce(email_recebido,f.email),
        endereco = coalesce(endereco_recebido,f.endereco)
    where f.empresa_id = convite.empresa_id and f.id::text = motorista
      and (f.whatsapp,f.email,f.endereco) is distinct from
          (coalesce(telefone,f.whatsapp),coalesce(email_recebido,f.email),coalesce(endereco_recebido,f.endereco));
    alterou := alterou or found;
  end if;

  if alterou then new.campos_incorporados := aplicados; end if;
  return new;
end;
$function$;

revoke all on function private.fc_incorporar_contato_motorista() from public, anon, authenticated;

create trigger fc_incorporar_contato_motorista
before update of status on public.fc_driver_intake_submissions
for each row
when (old.status = 'RESERVADO' and new.status = 'RECEBIDO')
execute function private.fc_incorporar_contato_motorista();
