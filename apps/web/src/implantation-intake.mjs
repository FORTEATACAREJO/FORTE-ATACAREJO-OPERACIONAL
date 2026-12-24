import {existingCiplanOrders} from '../../../supabase/functions/gmail-central/ciplan-portal.mjs';
import {resolveSupplierIntake} from '../../../supabase/functions/gmail-central/supplier-intake.mjs';
import {officialNumberConflict,officialNumberKey} from '../../../supabase/functions/orders-workflow/official-number.mjs';

const osCollator=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
export function compareOperationalOS(a,b){
 const get=item=>String(item.numeroOS||item.os||item.codigo||'').trim();
 const left=get(a),right=get(b);
 const numeric=value=>/^OS[-\s]*[0-9]+$/i.test(value);
 return Number(numeric(right))-Number(numeric(left))||osCollator.compare(left,right);
}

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
 .sort(compareOperationalOS);
}
