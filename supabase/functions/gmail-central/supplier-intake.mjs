import {decodeBytes,partsOf} from './domain.mjs';
import {phone} from '../orders-workflow/communications.mjs';
import {officialNumberKey} from '../orders-workflow/official-number.mjs';

const addresses=value=>String(value||'').toLowerCase().match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/g)||[];
const relevant=/\bpedido[s]?\b|\borde(?:m|ns)\b|\bcarregamento\b|\bplaca[s]?\b|nota fiscal|\bdanfe\b|\bcnpj\b|\bpalet|\bboleto\b|\.xml\b/i;
const ciplanSender='br_svc_relaysap@ciplan.com.br';
const blocked=['SENT','SPAM','TRASH','DRAFT'];
export const VOTORANTIM_INTAKE_START=Date.parse('2027-12-18T12:10:00-03:00');
export const intakePlate=value=>String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');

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
 const explicit=[...new Set([...body.matchAll(/\b(?:pedido|ordem\s+sap)(?:\s+de\s+compra)?\s*(?:n[ºo.°]+\s*[:#-]?\s*|[:#-]\s*)?(\d{5,20})\b/gi)].map(m=>m[1]))];
 return explicit.length===1?[{numero:explicit[0]}]:[];
}

export function votorantimPurchaseDetails(message){
 const normalized=String(message||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
 const items=[...normalized.matchAll(/Item\s+\d+\s+Quantidade\s*:\s*(\d+)(?:[.,]0{3})?\s+S\d+\.?\s+Descricao\s+do\s+Produto\s*:\s*(.+?)\s*\.\s*Condicao\s+de\s+Pagamento\s*:\s*(\d+)\s+DDL\b/gi)]
  .map(match=>({qtd:Number(match[1]),produto:match[2].trim().slice(0,140),prazo:Number(match[3])}))
  .filter(item=>item.qtd>0&&item.qtd<=100000&&item.produto&&item.prazo>0);
 const dates=normalized.match(/gerado em (\d{2})\.(\d{2})\.(\d{4})/i);
 const orig=normalized.match(/Entrega por:\s*(.+?)\.\s*Incoterms:\s*(CIF|FOB)\b/i);
 if(!items.length)return {};
 const days=[...new Set(items.map(item=>item.prazo))];
 return {itensRecebidos:items,qtd:items.reduce((sum,item)=>sum+item.qtd,0),
  prazoRecebido:days.length===1?days[0]:null,
  origemRecebida:orig?.[1]?.slice(0,100)||'',freteRecebido:orig?.[2]?.toUpperCase()||'',
  dataPedidoRecebida:dates?dates[3]+'-'+dates[2]+'-'+dates[1]:''};
}

function intakeEntries({id,channel,subject='',message='',at,supplier,contact}){
 const excerpt=String(message).split(/\r?\n\s*(?:De:|From:|Em .+ escreveu:|On .+ wrote:|Esta mensagem pode conter informa)/i)[0].trim().slice(0,1200);
 if(!relevant.test(subject+' '+excerpt))return [];
 const data={messageId:id,channel,recebidoEm:at,fornecedorId:supplier.id,fornecedor:supplier.nome,contact,subject:subject.slice(0,220),excerpt};
 const cnpj=excerpt.match(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/)?.[0]?.replace(/\D/g,'')||'';
 const lines=parseOrderLines(excerpt);
 if(!lines.length)lines.push(...parseOrderLines(subject));
 const orders=/cancelad|cancelamento|n[aã]o\s+(?:foi|confirm)/i.test(subject+' '+excerpt)?[]:lines;
 const details=orders.length===1&&contact==='vc-crc-votorantimcimentos@vcimentos.com'?votorantimPurchaseDetails(message):{};
 return (orders.length?orders:[{}]).map(order=>({...data,...order,...details,cnpjComprador:cnpj,id:channel+':'+id+':'+(order.numero||'retorno')}));
}

export function votorantimIntakeContact(message,contacts,sender){
 const text=(plainBody(message.payload)||message.snippet||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const itau=/\bitau\b/i.test(text),tocantins=/\btocantins\b/i.test(text);
 if(itau===tocantins)return [];
 const id=itau?'f-voto-i':'f-voto-t';
 return contacts.filter(contact=>contact.id===id).map(contact=>({...contact,emails:[...contact.emails,sender]}));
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

export function readBuyerTransport(orders,messages,centralEmail){
 const found=new Map();
 for(const message of messages){
  const from=addresses(message.payload?.headers?.find(h=>h.name.toLowerCase()==='from')?.value);
  if(!message.labelIds?.includes('SENT')||from.length!==1||from[0]!==centralEmail)continue;
  const text=plainBody(message.payload).split(/\r?\n\s*(?:De:|From:|Em .+ escreveu:|On .+ wrote:|>)/i)[0];
  for(const line of text.split(/\r?\n/)){
   const match=line.match(/^\s*(\d{1,20})\s*(?:[-:–]\s*)?placa\s*[:\s]*([a-z]{3}[ -]?\d[a-z0-9]\d{2})\b\s*[-:–]?\s*(.*)$/i);
   if(!match)continue;
   const exact=orders.filter(order=>order.numero===match[1]);
   const candidates=exact.length?exact:orders.filter(order=>order.qtd===Number(match[1]));
   if(candidates.length!==1)continue;
   const order=candidates[0];
   if(Number(message.internalDate)<Date.parse(order.recebidoEm))continue;
   const tail=match[3].trim();
   const contact=tail.match(/\b(?:whatsapp|telefone|celular|tel\.?)[:\s]*([+\d() -]{10,})/i);
   const transport={placa:intakePlate(match[2]),motoristaInformado:(contact?tail.slice(0,contact.index):tail).trim().slice(0,100),
    telefoneInformado:phone(contact?.[1]),mensagemMotoristaId:message.id};
   const previous=found.get(order.id);
   if(!previous)found.set(order.id,transport);
   else if(previous.placa!==transport.placa||previous.motoristaInformado!==transport.motoristaInformado)found.set(order.id,{});
  }
 }
 return orders.map(order=>({...order,...found.get(order.id)}));
}

export function matchIntakeDriver(entry,fleet,drivers){
 const links= fleet.filter(row=>row.placa===entry.placa);
 if(!entry.placa||links.length!==1)return {};
 const driver=drivers.find(d=>d.id===links[0].motoristaId);
 const words=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z]+/g)||[];
 const expected=words(entry.motoristaInformado),registered=words(driver?.nome);
 if(!driver||expected.length&&!expected.every(word=>registered.includes(word))||
  entry.telefoneInformado&&entry.telefoneInformado!==phone(driver.whatsapp||driver.telefone))return {};
 return {motoristaRecebidoId:driver.id,motoristaRecebidoNome:driver.nome,veiculoRecebidoId:links[0].veiculoId};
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

export function pendingIntakeOrders(state){
 return (state.supplierIntake||[]).filter(entry=>entry.os&&entry.numero&&!resolveSupplierIntake(state,entry));
}
