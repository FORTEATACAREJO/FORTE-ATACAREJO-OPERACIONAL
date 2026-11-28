alter policy legal_acceptance_gate on storage.objects
using (
 case
 when bucket_id = 'forte-vendas-financeiro' then
   coalesce((public.access_current_module('financeiro')->>'allowed')::boolean,false)
   and public.access_current_module('financeiro')->>'role' = 'MASTER'
 when bucket_id in ('fc-documentos','forte-vendas-dossies') then
   coalesce((public.access_current_module('vendas')->>'allowed')::boolean,false)
   or coalesce((public.access_current_module('financeiro')->>'allowed')::boolean,false)
 else true end
)
with check (
 case
 when bucket_id = 'forte-vendas-financeiro' then
   coalesce((public.access_current_module('financeiro')->>'allowed')::boolean,false)
   and public.access_current_module('financeiro')->>'role' = 'MASTER'
 when bucket_id in ('fc-documentos','forte-vendas-dossies') then
   coalesce((public.access_current_module('vendas')->>'allowed')::boolean,false)
   or coalesce((public.access_current_module('financeiro')->>'allowed')::boolean,false)
 else true end
);
