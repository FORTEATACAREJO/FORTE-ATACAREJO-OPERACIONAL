do $migration$
declare ddl text;
begin
 ddl:=pg_get_functiondef('private.fc_guardar_cadastros_sem_duplicidade()'::regprocedure);
 if strpos(ddl,'if oldx is null and doc='''' then')=0 then raise exception 'Regra de duplicidade inesperada'; end if;
 execute replace(ddl,'if oldx is null and doc='''' then','if oldx is null and doc='''' and collection<>''clientes'' then');
 ddl:=pg_get_functiondef('public.fc_cliente_endereco_erro(jsonb)'::regprocedure);
 ddl:=replace(ddl,'public.fc_cliente_endereco_erro','private.fc_cliente_dados_opcionais_erro');
 ddl:=replace(ddl,' if length(d) not in',' if d<>'''' then' || chr(10) || ' if length(d) not in');
 ddl:=replace(ddl,' end loop;',' end loop;' || chr(10) || ' end if;');
 ddl:=replace(ddl,'if length(z)<>8 or z=''00000000'' then','if z<>'''' and (length(z)<>8 or z=''00000000'') then');
 ddl:=replace(ddl,'if not(u=any(','if u<>'''' and not(u=any(');
 execute ddl;
 ddl:=pg_get_functiondef('private.fc_guardar_endereco_clientes()'::regprocedure);
 ddl:=replace(ddl,'e:=public.fc_cliente_endereco_erro(x);','if nullif(btrim(x->>''nome''),'''') is null then raise exception ''Informe o nome do cliente.'' using errcode=''23514''; end if; e:=private.fc_cliente_dados_opcionais_erro(x);');
 execute ddl;
end
$migration$;
revoke all on function private.fc_cliente_dados_opcionais_erro(jsonb) from public,anon;
grant execute on function private.fc_cliente_dados_opcionais_erro(jsonb) to authenticated,service_role;