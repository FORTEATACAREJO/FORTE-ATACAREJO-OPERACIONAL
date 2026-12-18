import {existingCiplanOrders} from '../../../supabase/functions/gmail-central/ciplan-portal.mjs';
import {resolveSupplierIntake} from '../../../supabase/functions/gmail-central/supplier-intake.mjs';
import {officialNumberConflict,officialNumberKey} from '../../../supabase/functions/orders-workflow/official-number.mjs';

export function implantationIntake(state){
 const portal=(state.ciplanPortalOrders||[]).map(entry=>({...entry,id:'ciplan:'+entry.numero,
  portal:true,fornecedorId:'f-ciplan',fornecedor:'CIPLAN',channel:'Gmail',recebidoEm:entry.receivedAt}));
 const source=[...portal,...(state.supplierIntake||[])];
 const seen=new Set();
 return source.filter(entry=>{
  const number=officialNumberKey(entry.numero);
  if(!number||!entry.fornecedorId||entry.cargaId||resolveSupplierIntake(state,entry)||officialNumberConflict(state,entry.numero))return false;
  if(seen.has(number))return false;
  seen.add(number);
  return true;
 }).map(entry=>entry.portal?{...entry,existing:existingCiplanOrders(state,entry)}:entry)
 .sort((a,b)=>String(b.recebidoEm||'').localeCompare(String(a.recebidoEm||'')));
}
