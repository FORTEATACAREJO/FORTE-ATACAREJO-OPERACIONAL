import {phone} from './communications.mjs';

export const INTERNAL_OS_CANCELLED='INTERNAL_OS_CANCELLED';
export const BILLING_WHATSAPP='5564999862600';
const recipients=[
 ['FATURAMENTO','faturamento','Faturamento'],
 ['CONFERENCIA','fechamento','Conferência'],
];
const channels=['WHATSAPP','EMAIL'];

export function notificationEmail(value){
 const email=String(value??'').trim().toLowerCase();
 return email.length<=254&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)?email:'';
}
export function queueInternalCancellation(state,load,order){
 const event=load.cancelamento;
 const reference=order?.numero||load.numeroOS||load.codigo;
 state.comunicacoes??=[];
 for(const [role] of recipients)for(const canal of channels){
  const id=[INTERNAL_OS_CANCELLED,load.id,event.id,role,canal].join(':');
  if(state.comunicacoes.some(job=>job.id===id))continue;
  state.comunicacoes.push({id,key:id,kind:INTERNAL_OS_CANCELLED,audience:'INTERNO',canal,
   recipientRole:role,cancellationId:event.id,cargaId:load.id,compraFornecedorId:order?.id,
   unidadeId:load.unidadeId,reference,state:'QUEUED',createdAt:event.at,
   message:'OS '+reference+' cancelada. Suspenda a conferência e o faturamento desta OS e consulte o histórico no Forte Gestão.'});
 }
 return event.id;
}

export function internalCancellationTarget(state,job,config={}){
 const load=(state.cargas||[]).find(c=>c.id===job.cargaId);
 const order=(state.comprasFornecedor||[]).find(o=>o.id===load?.compraFornecedorId||load&&o.cargaId===load.id);
 const role=recipients.find(([id])=>id===job.recipientRole);
 if(!load||load.status!=='CANCELADA'||!load.cancelamento?.id||load.cancelamento.id!==job.cancellationId||
  !role||!channels.includes(job.canal)||job.id!==[INTERNAL_OS_CANCELLED,load.id,load.cancelamento.id,role[0],job.canal].join(':')){
  return {state:'CANCELLED',reason:'Anulação da OS indisponível.'};
 }

 const normalizer=job.canal==='EMAIL'?notificationEmail:phone;
 const suffix=job.canal==='EMAIL'?'email':'whatsapp';
 const destination=key=>normalizer(config[key+'_'+suffix]||(key==='faturamento'&&suffix==='whatsapp'?BILLING_WHATSAPP:''));
 const to=destination(role[1]);
 if(!to)return {state:'BLOCKED',reason:role[2]+' sem destinatário neste canal.'};
 const supplier=(state.fornecedores||[]).find(f=>f.id===(order?.fornecedorId||load.fornecedorId));
 const supplierSources=[supplier,order?.fornecedorSnapshot,load.fornecedorSnapshot];
 const supplierContacts=supplierSources.flatMap(source=>suffix==='email'?[source?.email,source?.emailPedidos]:[source?.telefone,source?.whatsapp]);
 if(supplierContacts.some(value=>normalizer(value)===to))return {state:'BLOCKED',reason:'O destinatário coincide com o fornecedor desta OS.'};
 if(role[0]==='CONFERENCIA'&&to===destination('faturamento'))return {state:'CANCELLED',reason:'Mesmo destinatário do faturamento neste canal.'};
 const reference=order?.numero||load.numeroOS||load.codigo;
 if(!reference)return {state:'BLOCKED',reason:'OS sem número para identificação.'};
 return {to,reference,recipientLabel:role[2],
  message:'OS '+reference+' cancelada. Suspenda a conferência e o faturamento desta OS e consulte o histórico no Forte Gestão.',
  subject:'OS '+reference+' cancelada — aviso interno'};
}
