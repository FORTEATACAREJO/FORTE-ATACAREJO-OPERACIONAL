alter table public.ft_internal_recipients_history
  alter column faturamento_whatsapp drop not null,
  alter column fechamento_whatsapp drop not null,
  add column faturamento_email text,
  add column fechamento_email text;
