set lock_timeout='3s';
alter policy access_standard_scope on public.fc_clientes using ((select private.access_app_allowed('vendas'))) with check ((select private.access_app_allowed('vendas')));
alter policy fc_select_empresa on public.fc_clientes using (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_usuario_ativo()));
alter policy fc_insert_empresa on public.fc_clientes with check (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_usuario_ativo()));
alter policy fc_update_empresa on public.fc_clientes using (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_usuario_ativo())) with check (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_usuario_ativo()));
alter policy fc_delete_admin on public.fc_clientes using (empresa_id=(select public.fc_current_empresa_id()) and (select public.fc_eh_admin()));
