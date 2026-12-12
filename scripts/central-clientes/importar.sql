\set ON_ERROR_STOP on
-- Execute em homologação com o CSV aprovado chamado FORTE_GESTAO_BASE_GERAL_CLIENTES.csv no diretório atual.
-- O script usa apenas tabelas temporárias e o cadastro normalizado existente.
begin;

create temporary table lote_clientes (
  empresa_id uuid, codigo text, tipo_pessoa text, documento text, razao_social text,
  nome_fantasia text, apelido text, inscricao_estadual text, situacao_cadastral text,
  regime_tributario text, telefone text, whatsapp text, email text, cep text,
  logradouro text, numero text, complemento text, bairro text, cidade text,
  uf text, condicao_pagamento text, observacoes text, status_ia text
) on commit drop;

\copy lote_clientes from 'FORTE_GESTAO_BASE_GERAL_CLIENTES.csv' with (format csv, header match, encoding 'UTF8', force_null *)

do $$
begin
  if not exists (select 1 from lote_clientes) then
    raise exception 'Lote vazio.';
  end if;
  if exists (
    select 1 from lote_clientes
    where empresa_id is null or documento is null or btrim(coalesce(razao_social, '')) = ''
       or tipo_pessoa is distinct from 'JURIDICA' or status_ia is distinct from 'PRE_CADASTRADO'
       or documento !~ '^[0-9]{14}$'
       or public.fc_cliente_endereco_erro(to_jsonb(lote_clientes)) <> ''
  ) then
    raise exception 'Lote contém ficha incompatível com o pré-cadastro.';
  end if;
  if (select count(distinct empresa_id) from lote_clientes) <> 1
     or exists (select 1 from lote_clientes group by empresa_id, documento having count(*) > 1) then
    raise exception 'Lote contém mais de uma empresa ou CNPJ repetido.';
  end if;
end $$;

-- A leitura do legado e a inclusão do lote são feitas com a ficha operacional da empresa bloqueada.
select state.empresa_id
from public.fc_app_state state
where state.empresa_id = (select empresa_id from lote_clientes limit 1)
for update;

with existentes_legado as materialized (
  select distinct regexp_replace(coalesce(cliente->>'documento', ''), '[^0-9]', '', 'g') as documento
  from public.fc_app_state state
  cross join lateral jsonb_array_elements(coalesce(state.estado->'clientes', '[]'::jsonb)) cliente
  where state.empresa_id = (select empresa_id from lote_clientes limit 1)
), inseridos as (
  insert into public.fc_clientes (
    empresa_id, codigo, tipo_pessoa, documento, razao_social, nome_fantasia, apelido,
    situacao_cadastral, regime_tributario, telefone, email, cep, logradouro, numero,
    complemento, bairro, cidade, uf, observacoes, status_ia
  )
  select empresa_id, codigo, tipo_pessoa, documento, razao_social, nome_fantasia, apelido,
    situacao_cadastral, regime_tributario, telefone, email, cep, logradouro, numero,
    complemento, bairro, cidade, uf, observacoes, status_ia
  from lote_clientes
  where not exists (select 1 from existentes_legado e where e.documento = lote_clientes.documento)
  on conflict (empresa_id, documento) do nothing
  returning id
)
select (select count(*) from lote_clientes) as total_csv,
  count(*) as novos,
  (select count(*) from lote_clientes) - count(*) as preservados
from inseridos;

\if :{?confirmar_importacao}
  \if :confirmar_importacao
    commit;
  \else
    rollback;
  \endif
\else
  rollback;
\endif
