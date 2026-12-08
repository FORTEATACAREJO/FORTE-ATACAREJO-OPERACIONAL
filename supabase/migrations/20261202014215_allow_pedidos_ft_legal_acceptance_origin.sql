-- Migration applied and verified in the operational database.
-- Permit only the official Pedidos FT host for the existing vendas module.
create or replace function public.forte_legal_accept(p_user uuid,p_app text,p_version text,p_hash text,p_confirmed boolean,p_source text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare t public.forte_legal_term_versions;e public.forte_legal_acceptance_events;
begin
 if p_confirmed is distinct from true or not private.legal_supported(p_app) then raise exception 'Confirme a ciência e o compromisso neste módulo.';end if;
 select * into strict t from public.forte_legal_term_versions where active for share;
 if p_version is distinct from t.version or p_hash is distinct from t.content_sha256 then raise exception 'O termo foi atualizado. Leia a versão vigente antes de confirmar.' using errcode='40001';end if;
 if (case when p_app='financeiro' then p_source in ('https://forte-vendas.onrender.com','https://forte-vendas-app.onrender.com','https://forte-financeiro.onrender.com') when p_app='venda-externa' then p_source='https://forte-venda-externa.onrender.com' when p_app='vendas' then p_source in ('https://forte-vendas.onrender.com','https://forte-vendas-app.onrender.com','https://pedidos-ft.onrender.com') else false end) is distinct from true then raise exception 'Origem inválida.';end if;
 insert into public.forte_legal_acceptance_events(user_id,module_key,term_version,content_sha256,evidence_source) values(p_user,private.legal_module(p_app),t.version,t.content_sha256,p_source) on conflict(user_id,module_key,term_version) do nothing;
 select * into strict e from public.forte_legal_acceptance_events where user_id=p_user and module_key=private.legal_module(p_app) and term_version=t.version;
 return to_jsonb(e)||jsonb_build_object('accepted_at',to_char(e.accepted_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
end;$$;
