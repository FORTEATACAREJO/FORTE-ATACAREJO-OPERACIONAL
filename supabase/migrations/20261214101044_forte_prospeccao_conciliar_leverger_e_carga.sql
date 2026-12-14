-- Variante encontrada no cadastro. A sede de referência é a mesma.
insert into public.fc_prospeccao_areas(uf,municipio,polo,distancia_km,no_raio)
select uf,'SANTO ANTONIO DE LEVERGER',polo,distancia_km,no_raio
from public.fc_prospeccao_areas where uf='MT' and municipio='SANTO ANTONIO DO LEVERGER'
on conflict(uf,municipio) do nothing;

with localidade as (
 select c.empresa_id,c.id,a.polo,a.distancia_km,
  regexp_replace(translate(upper(concat_ws(' ',c.razao_social,c.nome_fantasia)),
   'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','AAAAAEEEEIIIIOOOOOUUUUC'),'[^A-Z0-9]+',' ','g') nome
 from public.fc_clientes c
 join public.fc_prospeccao_areas a on a.uf=c.uf::text and a.municipio='SANTO ANTONIO DE LEVERGER'
 where c.cidade ilike 'Santo Antônio de Leverger'
), segmentos as (
 select l.*,case
  when l.nome ~ '\m(PRE MOLDADOS?|PRE FABRICADOS?|CONCRETEIRA|CONCRETO USINADO|BLOCOS DE CONCRETO|ARTEFATOS DE CONCRETO|ARTEFATOS DE CIMENTO)\M' then 'A'
  when l.nome ~ '\m(MATERIAIS (DE|PARA) CONSTRUCAO|MATERIAL (DE|PARA) CONSTRUCAO|HOME CENTER)\M' then 'B'
  when l.nome ~ '\m(CONSTRUTORA|CONSTRUCOES|INCORPORADORA|INCORPORACOES|ENGENHARIA)\M' then 'C'
  when l.nome ~ '\m(FERRAGISTA|FERRAGENS|DEPOSITO DE MATERIAIS)\M' then 'D'
  when l.nome ~ '\m(FAZENDA|AGROPECUARIA|SILOS)\M' then 'E'
 end as prioridade
 from localidade l
)
update public.fc_prospeccao_triagem t
set regiao_polo=s.polo,distancia_km=s.distancia_km,
 classificacao=case when t.motivo='MUNICIPIO_A_VALIDAR' and s.prioridade is not null then 'POTENCIAL_A_VALIDAR' else t.classificacao end,
 motivo=case when t.motivo='MUNICIPIO_A_VALIDAR' then case when s.prioridade is null then 'ATIVIDADE_NAO_CONFIRMADA' else 'SEGMENTO_INFERIDO_NOME' end else t.motivo end,
 prioridade=case when t.motivo='MUNICIPIO_A_VALIDAR' then s.prioridade else t.prioridade end
from segmentos s
where t.empresa_id=s.empresa_id and t.cliente_id=s.id and t.regiao_polo is null;

create or replace function private.fc_prospeccao_rotina()
returns void
language plpgsql security invoker
set search_path = ''
set enable_nestloop = off
as $$
declare
 empresa record;
 resultado jsonb;
 inicio timestamptz := clock_timestamp();
begin
 for empresa in
  select p.empresa_id,p.varredura_terminada from public.fc_prospeccao_progresso p order by p.atualizado_em
 loop
  if empresa.varredura_terminada and not exists (
   select 1 from public.fc_clientes c
   where c.empresa_id=empresa.empresa_id
     and not exists (select 1 from public.fc_prospeccao_triagem t where t.empresa_id=c.empresa_id and t.cliente_id=c.id)
  ) then continue;
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('forte-prospeccao:'||empresa.empresa_id::text,0)) then
   continue;
  end if;
  for lote in 1..100 loop
   resultado := public.fc_prospeccao_processar_lote(empresa.empresa_id);
   exit when (resultado->>'lote')::int < 200 or clock_timestamp()-inicio >= interval '2 seconds';
  end loop;
  exit when clock_timestamp()-inicio >= interval '2 seconds';
 end loop;
end $$;

select cron.schedule('forte-prospeccao-triagem', '*/5 * * * *', 'select private.fc_prospeccao_rotina()');
