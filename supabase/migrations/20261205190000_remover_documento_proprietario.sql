-- A ficha operacional preserva CPF do motorista, nome do proprietário e Pix.
-- Cada remoção exige coluna vazia e nenhuma dependência externa.
do $$
declare
  tabela text;
  preenchido boolean;
begin
  foreach tabela in array array['fc_motoristas', 'fc_veiculos', 'forte_op_motoristas_pendentes'] loop
    if exists (select 1 from information_schema.columns c
               where c.table_schema = 'public' and c.table_name = tabela
                 and c.column_name = 'proprietario_documento') then
      execute format('lock table public.%I in access exclusive mode nowait', tabela);
      execute format('select exists(select 1 from public.%I where nullif(btrim(proprietario_documento), '''') is not null)', tabela) into preenchido;
      if preenchido then
        raise exception 'Revisão necessária: documento do proprietário preenchido em %', tabela;
      end if;
      execute format('alter table public.%I drop column proprietario_documento restrict', tabela);
    end if;
  end loop;
end;
$$;
