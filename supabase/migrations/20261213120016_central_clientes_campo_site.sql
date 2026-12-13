set lock_timeout = '3s';
alter table public.fc_clientes add column if not exists site text;
comment on column public.fc_clientes.site is 'Site informado ou validado da empresa; nulo quando desconhecido.';
