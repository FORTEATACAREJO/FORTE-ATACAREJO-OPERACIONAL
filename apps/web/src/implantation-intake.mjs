import {existingCiplanOrders} from '../../../supabase/functions/gmail-central/ciplan-portal.mjs';
import {resolveSupplierIntake} from '../../../supabase/functions/gmail-central/supplier-intake.mjs';
import {officialNumberKey} from '../../../supabase/functions/orders-workflow/official-number.mjs';

export function implantationIntake(state){
 const portal=(state.ciplanPortalOrders||[]).map(entry=>({...entry,id:'ciplan:'+entry.numero,
  portal:true,fornecedorId:'f-ciplan',fornecedor:'CIPLAN',channel:'Gmail',recebidoEm:entry.receivedAt}));
 const source=[...portal,...(state.supplierIntake||[])];
 const seen=new Set();
 return source.filter(entry=>{
  const number=officialNumberKey(entry.numero);
  if(!number||!entry.fornecedorId||entry.cargaId||resolveSupplierIntake(state,entry))return false;
  const key=entry.fornecedorId+':'+number;
  if(seen.has(key))return false;
  seen.add(key);
  return true;
 }).map(entry=>entry.portal?{...entry,existing:existingCiplanOrders(state,entry)}:entry)
 .sort((a,b)=>String(b.recebidoEm||'').localeCompare(String(a.recebidoEm||'')));
}
