import {decodeBytes,partsOf} from './domain.mjs';
import {phone} from '../orders-workflow/communications.mjs';
import {officialNumberKey} from '../orders-workflow/official-number.mjs';

const addresses=value=>String(value||'').toLowerCase().match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/g)||[];
const relevant=/\bpedido[s]?\b|\borde(?:m|ns)\b|\bcarregamento\b|\bplaca[s]?\b|nota fiscal|\bdanfe\b|\bcnpj\b|\bpalet|\bboleto\b|\.xml\b/i;
const ciplanSender='br_svc_relaysap@ciplan.com.br';
const blocked=['SENT','SPAM','TRASH','DRAFT'];

export function supplierContacts(state){
 return (state.fornecedores||[]).filter(f=>f.ativo!==false).map(f=>({
  id:f.id,nome:f.nome||f.razaoSocial||'Fornecedor',
  emails:[...new Set(addresses([f.emailPedidos,f.email,f.emailFiscal,f.emailPallets].filter(Boolean).join(' ')))],
  phones:[...new Set([f.whatsapp,f.telefone].map(phone).filter(Boolean))]
 }));
}

export function supplierIntakeQueries(contacts){
 const emails=[...new Set(contacts.flatMap(c=>c.emails))].filter(email=>email!==ciplanSender);
 const queries=[];
 for(let i=0;i<emails.length;i+=18){
  queries.push('{'+emails.slice(i,i+18).map(email=>'from:'+email).join(' ')+'} newer_than:7d -in:sent -in:spam -in:trash');
 }
 return queries;
}

function plainBody(payload){
 const bodies=[];
 function walk(part){
  if(!part?.filename&&part?.mimeType==='text/plain'&&part.body?.data?.length<=500000){
   bodies.push(new TextDecoder().decode(decodeBytes(part.body.data)));
  }
  for(const child of part?.parts||[])walk(child);
 }
 walk(payload);
 return bodies[0]||'';
}

function parseOrderLines(body){
 const matches=[...body.matchAll(/^\s*(\d{5,20})\s*[-–—:]\s*(\d{1,7})\s+(?:sacos?|unidades?)\b/gim)];
 if(matches.length)return [...new Map(matches.map(m=>[m[1],{numero:m[1],qtd:Number(m[2])}])).values()];
 const explicit=[...new Set([...body.matchAll(/\b(?:pedido|ordem\s+sap)\s*(?:n[ºo.°]+\s*[:#-]?\s*|[:#-]\s*)?(\d{5,20})\b/gi)].map(m=>m[1]))];
 return explicit.length===1?[{numero:explicit[0]}]:[];
}

function intakeEntries({id,channel,subject='',message='',at,supplier,contact}){
 const excerpt=String(message).split(/\r?\n\s*(?:De:|From:|Em .+ escreveu:|On .+ wrote:|Esta mensagem pode conter informa)/i)[0].trim().slice(0,1200);
 if(!relevant.test(subject+' '+excerpt))return [];
 const data={messageId:id,channel,recebidoEm:at,fornecedorId:supplier.id,fornecedor:supplier.nome,contact,subject:subject.slice(0,220),excerpt};
 const cnpj=excerpt.match(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/)?.[0]?.replace(/\D/g,'')||'';
 const lines=parseOrderLines(excerpt);
 const orders=/cancelad|cancelamento|n[aã]o\s+(?:foi|confirm)/i.test(excerpt)?[]:lines;
 return (orders.length?orders:[{}]).map(order=>({...data,...order,cnpjComprador:cnpj,id:channel+':'+id+':'+(order.numero||'retorno')}));
}

export function readSupplierIntakeMail(message,contacts){
 const at=Number(message.internalDate);
 if(!/^[a-f0-9]+$/i.test(message.id||'')||!Number.isFinite(at)||!at||(message.labelIds||[]).some(label=>blocked.includes(label)))return [];
 const headers=message.payload?.headers||[];
 const header=name=>headers.find(h=>h.name.toLowerCase()===name)?.value||'';
 const from=addresses(header('from'));
 if(from.length!==1||from[0]===ciplanSender)return [];
 const supplier=contacts.filter(entry=>entry.emails.includes(from[0]));
 const domain=from[0].split('@')[1];
 const auth=header('authentication-results');
 if(supplier.length!==1||!/^mx\.google\.com\s*;/i.test(auth)||
  !/\bdmarc=pass\b/i.test(auth)||auth.match(/\bheader\.from=([a-z0-9.-]+)(?:[;\s]|$)/i)?.[1]?.toLowerCase()!==domain)return [];
 const files=partsOf(message.payload).map(file=>file.filename).filter(Boolean).join(', ');
 const content=plainBody(message.payload)||message.snippet||'';
 return intakeEntries({id:message.id,channel:'Gmail',subject:header('subject'),message:files?'Anexos: '+files+'\n'+content:content,
  at:new Date(at).toISOString(),supplier:supplier[0],contact:from[0]});
}

export function supplierWhatsappIntake(inbox,contacts){
 const threads=new Map((inbox.whatsappInboxThreads||[]).map(thread=>[thread.id,phone(thread.phone)]));
 return (inbox.whatsappInboxMessages||[]).filter(m=>m.direction==='IN'&&m.id&&Number.isFinite(Date.parse(m.at))).flatMap(m=>{
  const from=threads.get(m.threadId);
  const supplier=from?contacts.filter(entry=>entry.phones.includes(from)):[];
  const message=m.filename?'Anexo: '+m.filename+'\n'+(m.text||''):m.text||'';
  return supplier.length===1?intakeEntries({id:m.id,channel:'WhatsApp',contact:from,message,at:m.at,supplier:supplier[0]}):[];
 });
}

export function supplierRecordedReturns(state,contacts){
 return (state.retornosFornecedor||[]).flatMap(row=>{
  if(!row.providerId||!Number.isFinite(Date.parse(row.receivedAt)))return [];
  const channel=row.channel==='EMAIL'?'E-mail':'WhatsApp';
  const order=(state.comprasFornecedor||[]).find(o=>o.id===row.compraFornecedorId);
  const matching=contacts.filter(entry=>order?entry.id===order.fornecedorId:
   channel==='E-mail'?entry.emails.includes(addresses(row.from)[0]):entry.phones.includes(phone(row.from)));
  if(matching.length!==1)return [];
  const from=channel==='E-mail'?addresses(row.from)[0]:phone(row.from);
  const label=(order?.numero||'')+' '+(row.subject||'');
  return intakeEntries({id:row.providerId,channel,contact:from,subject:label.trim(),
   message:row.text||'',at:row.receivedAt,supplier:matching[0]}).map(entry=>({...entry,cargaId:order?.cargaId}));
 });
}

export function resolveSupplierIntake(state,row){
 const refs=[...new Set([...(row.subject+' '+row.excerpt).matchAll(/\bOS[-\s]?(\d{3,12})\b/gi)].map(m=>'OS-'+m[1].padStart(6,'0')))];
 const number=officialNumberKey(row.numero);
 const exact=(state.comprasFornecedor||[]).filter(order=>order.fornecedorId===row.fornecedorId&&
  ((number&&officialNumberKey(order.numeroPedidoFornecedor)===number)||
   (refs.length===1&&refs[0]===order.numero&&(!number||!order.numeroPedidoFornecedor||officialNumberKey(order.numeroPedidoFornecedor)===number))));
 return exact.length===1?exact[0]:null;
}
