import {warehouseInvoiceCosts} from '../orders-workflow/warehouse-invoice-cost.mjs';
import {loadDistributionItems,validatePlannedDistribution} from '../orders-workflow/load-sale-products.mjs';
import {isCsnPalletInvoice} from '../orders-workflow/domain.mjs';
import {getDocumentProxy,extractText} from 'npm:unpdf@1.8.1';
import {decodeBytes,partsOf} from './domain.mjs';
import {attachFiscalTransport,customerSales,matchCustomerAttachment,openOS,reservationFiscalDriver,reservationInvoiceFields,supplierDocumentPlan} from './automatic-os-documents.mjs';

import {ciplanPortalBuyer} from './ciplan-portal.mjs';
import {loadSupplierInvoiceSources} from './supplier-invoice-preview.mjs';
import {intakePlate,resolveSupplierIntake} from './supplier-intake.mjs';
import {officialNumberConflict,officialNumberKey} from '../orders-workflow/official-number.mjs';
import {buyerAllowedForSupplier} from '../orders-workflow/votorantim-buyer.mjs';
import {paymentDays} from '../orders-workflow/supplier-payment-terms.mjs';

const sources='id,file_id,dossier_id,kind,allowed,metadata,filename,gmail_date';
const checked=(result:any)=>{if(result.error)throw Error(result.error.message);return result.data;};
const hashOf=async(bytes:Uint8Array)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
 .map(n=>n.toString(16).padStart(2,'0')).join('');
const documentRow=(load:any,categoria:string,fields:any)=>({id:crypto.randomUUID(),cargaId:load.id,compraFornecedorId:load.compraFornecedorId||'',
 categoria,tipo:categoria,validationStatus:'RECEBIDO',identificacaoConfirmada:false,usuario:'GMAIL CENTRAL',
 origem:'GMAIL — VÍNCULO AUTOMÁTICO',...fields});

async function updateOS(db:any,empresa:string,apply:(state:any)=>number){
 for(let attempt=0;attempt<3;attempt++){
  const row=checked(await db.from('fc_app_state').select('estado,versao').eq('empresa_id',empresa).single());
  const count=apply(row.estado);
  if(!count)return 0;
  const saved=checked(await db.from('fc_app_state').update({estado:row.estado,versao:row.versao+1})
   .eq('empresa_id',empresa).eq('versao',row.versao).select('versao'));
  if(saved.length===1)return count;
 }
 throw Error('OS atualizada em paralelo. A importação será repetida.');
}

async function fiscalFleet(db:any,empresa:string,plates:string[]){
 if(!plates.length)return [];
 const vehicles=checked(await db.from('fc_veiculos').select('id,placa,placas_carretas,capacidade_kg').eq('empresa_id',empresa).eq('ativo',true).in('placa',plates));
 if(!vehicles.length)return [];
 const byId=new Map(vehicles.map((vehicle:any)=>[vehicle.id,vehicle]));
 const links=checked(await db.from('fc_frota_vinculos').select('id,veiculo_id,motorista_operacional_id').eq('empresa_id',empresa).is('fim_em',null).in('veiculo_id',vehicles.map((vehicle:any)=>vehicle.id)));
 return links.map((link:any)=>({...byId.get(link.veiculo_id) as any,linkId:link.id,motoristaId:String(link.motorista_operacional_id)}));
}

export async function autoSupplierDocuments(db:any,empresa:string,cargaId?:string,{onlyPallets=false}={}){
 const state=checked(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
 const eligible=(load:any)=>cargaId?load.id===cargaId&&load.status!=='CANCELADA':openOS(load);
 const open=(state.cargas||[]).filter(eligible);
 if(!open.length)return 0;
 const query=()=>db.from('gmail_hub_sources').select(sources).eq('empresa_id',empresa).eq('allowed',true).eq('kind','XML_NFE');
 const recent=checked(await query().order('gmail_date',{ascending:false}).limit(175));
 const already=new Set(open.map((item:any)=>item.id));
 const previousIds=[...new Set<string>((state.documentos||[]).filter((doc:any)=>already.has(doc.cargaId)&&doc.categoria==='XML NF'&&doc.gmailSourceId).map((doc:any)=>doc.gmailSourceId))].slice(0,200);
 const scopedOrder=cargaId&&(state.comprasFornecedor||[]).find((order:any)=>order.id===open[0]?.compraFornecedorId||order.cargaId===cargaId);
 const number=cargaId&&(open[0]?.numeroPedidoFornecedor||scopedOrder?.numeroPedidoFornecedor);
 const referenced=number?await loadSupplierInvoiceSources(db,empresa,number).catch(()=>[]):[];
 const attached=[...new Set<string>([...previousIds,...referenced.map(source=>source.id)])].slice(0,300);
 const older=attached.length?checked(await query().in('id',attached)):[];
 const xml=[...new Map([...recent,...older].map((source:any)=>[source.id,source])).values()] as any[];
 const dossiers=[...new Set<string>(xml.map(source=>source.dossier_id).filter(Boolean))];
 if(!dossiers.length)return 0;
 const cached:any[]=[];
 for(let i=0;i<dossiers.length;i+=35)cached.push(...checked(await db.from('gmail_hub_sources').select(sources).eq('empresa_id',empresa)
  .eq('allowed',true).in('dossier_id',dossiers.slice(i,i+35)).in('kind',['XML_NFE','DANFE','BOLETO'])));
 const plans=open.map((load:any)=>supplierDocumentPlan(state,load,xml,cached,{allowClosed:Boolean(cargaId)}));
 const relevant=[...new Set<string>(plans.flatMap((plan:any)=>plan.documents.filter(({categoria}:any)=>!onlyPallets||categoria==='NF PALLETS').map(({source}:any)=>source.file_id)))];
 const files=new Map<string,any>();
 for(let i=0;i<relevant.length;i+=50){
  for(const file of checked(await db.from('gmail_hub_files').select('id,hash,storage_path').eq('empresa_id',empresa).in('id',relevant.slice(i,i+50))))files.set(file.id,file);
 }
 const plates=[...new Set<string>(plans.map((plan:any)=>plan.transport?.placa).filter(Boolean))];
 const fleet=await fiscalFleet(db,empresa,plates);
 return updateOS(db,empresa,current=>{
  let count=0;
  const docs=current.documentos??=[];
  const used=new Set(docs.flatMap((doc:any)=>[doc.hash,doc.gmailSourceId].filter(Boolean)));
  for(const load of (current.cargas||[]).filter(eligible)){
   const plan=supplierDocumentPlan(current,load,xml,cached,{allowClosed:Boolean(cargaId)});
   for(const {source,categoria} of plan.documents){
    if(onlyPallets&&categoria!=='NF PALLETS')continue;
    const file=files.get(source.file_id);
    if(!file?.hash||!file.storage_path||used.has(file.hash)||used.has(source.id))continue;
    docs.push(documentRow(load,categoria,{filename:source.filename,hash:file.hash,storageBucket:'forte-gmail-central',storagePath:file.storage_path,
     gmailSourceId:source.id,receivedAt:source.gmail_date||new Date().toISOString(),
     ...(['XML NF','NF PALLETS'].includes(categoria)?{emitidaEm:source.metadata?.issued_at,numeroNotaFiscal:source.metadata?.number,chaveNfe:source.metadata?.key}:{}),
     ...(categoria==='BOLETO FORNECEDOR'?{vencimento:source.metadata?.due}:{} )}));
    if(categoria==='NF PALLETS')load.nfPalletsAplica=true;
    used.add(file.hash);used.add(source.id);count++;
   }
   if(plan.transport&&docs.some((doc:any)=>doc.cargaId===load.id&&doc.gmailSourceId===plan.transport.sourceId)&&
      attachFiscalTransport(current,load,plan.transport,fleet,new Date().toISOString()))count++;
  }
  return count;
 });
}

import {CSN_FISCAL_BRANCH} from './intake.mjs';

const digits=(value:any)=>String(value||'').replace(/\D/g,'');
const osKey=(value:any)=>/^OS[-\s]?(\d+)$/i.exec(String(value||'').trim())?.[1].replace(/^0+(?=\d)/,'')||'';
const invalidInvoice=/^(CHAVE_INVALIDA|CNPJ_INVALIDO|CNPJ_DESTINATARIO_NAO_CADASTRADO|IDENTIDADE_XML_DIVERGENTE|PROTOCOLO_AUTORIZACAO_DIVERGENTE|PRODUTOS_QUANTIDADES_OU_CODIGOS_INVALIDOS|VALORES_PRODUTOS_DIVERGENTES|DUPLICATAS_DIVERGENTES)$/;

function invoicesForReservation(state:any,entry:any,cached:any[]){
 const supplier=(state.fornecedores||[]).find((f:any)=>f.id===entry.fornecedorId&&f.ativo!==false);
 const issuer=digits(supplier?.cnpj), number=officialNumberKey(entry.numero);
 if(issuer.length!==14||!number)return [];
 const units=entry.portal?[ciplanPortalBuyer(state)]:state.unidades||[];
 const buyers=new Set(units.filter((u:any)=>u&&u.ativo!==false&&buyerAllowedForSupplier(entry.fornecedorId,u)&&
  (!entry.cnpjComprador||digits(entry.cnpjComprador)===digits(u.cnpj))).map((u:any)=>digits(u.cnpj)).filter((cnpj:string)=>cnpj.length===14));
 const matches=cached.filter(source=>{
  const m=source.metadata||{};
  const refs=[...new Set((m.supplier_order_references||[]).map(officialNumberKey).filter(Boolean))];
  const internal=[...new Set((m.customer_order_references||[]).map(osKey).filter(Boolean))];
  return source.kind==='XML_NFE'&&source.allowed===true&&source.dossier_id&&/^\d{44}$/.test(m.key||'')&&/^\d{1,9}$/.test(String(m.number||''))&&
   m.protocol?.status==='100'&&(digits(m.issuer_cnpj)===issuer||entry.fornecedorId==='f-csn'&&m.issuer_cnpj===CSN_FISCAL_BRANCH)&&buyers.has(digits(m.recipient_cnpj))&&
   refs.length===1&&refs[0]===number&&(!internal.length||internal.length===1&&internal[0]===osKey(entry.os))&&
   !(m.issues||[]).some((issue:string)=>invalidInvoice.test(issue))&&
   !(state.documentos||[]).some((doc:any)=>doc.gmailSourceId===source.id);
 });
 const unique=new Map(matches.map(source=>[source.metadata.key,source]));
 const invoices=[...unique.values()];
 if(invoices.length<=1)return invoices;
 const shipments=new Set(invoices.map(source=>source.metadata.csn_shipment));
 const buyersInNotes=new Set(invoices.map(source=>source.metadata.recipient_cnpj));
 return entry.fornecedorId==='f-csn'&&buyersInNotes.size===1&&shipments.size===invoices.length&&
  invoices.every(source=>source.metadata.issuer_cnpj===CSN_FISCAL_BRANCH&&/^\d{3}$/.test(source.metadata.csn_shipment||''))
  ?invoices.sort((left,right)=>left.metadata.csn_shipment.localeCompare(right.metadata.csn_shipment)):[];
}

export async function reservationInvoiceSources(db:any,empresa:string,state:any,entry:any){
 const cached=await loadSupplierInvoiceSources(db,empresa,entry.numero);
 return invoicesForReservation(state,entry,cached);
}

export function reservationRecords(state:any){
 return [
  ...(state.ciplanPortalOrders||[]).map((record:any)=>({record,entry:{...record,id:'ciplan:'+record.numero,fornecedorId:'f-ciplan',portal:true}})),
  ...(state.supplierIntake||[]).map((record:any)=>({record,entry:record}))
 ];
}

async function attachReservedFreightReceipt(db:any,empresa:string,state:any,load:any,receipt:any){
 if(!receipt?.sourceId||!receipt.motoristaId)return;
 const docs=state.documentos??=[];
 if(docs.some((doc:any)=>doc.gmailSourceId===receipt.sourceId))return;
 const source=checked(await db.from('gmail_hub_sources').select('id,file_id,filename,gmail_date')
  .eq('empresa_id',empresa).eq('id',receipt.sourceId).single());
 const file=checked(await db.from('gmail_hub_files').select('hash,storage_path')
  .eq('empresa_id',empresa).eq('id',source.file_id).single());
 if(!/^[0-9a-f]{64}$/i.test(file?.hash||'')||!file?.storage_path)throw Error('Comprovante de frete reservado indisponível.');
 if(docs.some((doc:any)=>doc.hash===file.hash))return;
 const bytes=checked(await db.storage.from('forte-gmail-central').download(file.storage_path));
 const path=empresa+'/freight-receipts/'+file.hash+'.pdf';
 checked(await db.storage.from('forte-vendas-dossies').upload(path,bytes,{contentType:'application/pdf',upsert:true}));
 docs.push(documentRow(load,'COMPROVANTE FRETE',{filename:source.filename,hash:file.hash,
  storageBucket:'forte-vendas-dossies',storagePath:path,gmailSourceId:source.id,motoristaId:receipt.motoristaId,
  valorCentavos:receipt.valorCentavos,recebedorInformado:receipt.recebedor,receivedAt:source.gmail_date,
  origem:'GMAIL — COMPROVANTE CONFIRMADO NA IMPLANTAÇÃO'}));
}

export async function attachReservedFiscalDocuments(db:any,empresa:string,before:any,after:any,request:any,loadId:string){
 const match=reservationRecords(before).find(({entry})=>
  request.ciplanPortalNumber?entry.portal&&entry.numero===request.ciplanPortalNumber:
   !entry.portal&&entry.id===request.intakeId);
 const load=(after.cargas||[]).find((row:any)=>row.id===loadId);
 if(!match||!load||!openOS(load))return;
 const {entry}=match;
 const expectedNumbers=[...(entry.fiscalGmail?.numbers||[]),...(entry.fiscalGmail?.palletNumbers||[])];
 if(!expectedNumbers.length){
  await attachReservedFreightReceipt(db,empresa,after,load,entry.freightReceiptGmail);
  return;
 }
 const invoices=await reservationInvoiceSources(db,empresa,before,entry);
 const order=(after.comprasFornecedor||[]).find((row:any)=>row.id===load.compraFornecedorId);
 const buyer=digits(order?.cnpjComprador||load.cnpjComprador);
 const scoped=invoices.filter(source=>digits(source.metadata.recipient_cnpj)===buyer);
 if(expectedNumbers.some((number:string)=>!scoped.some(source=>source.metadata.number===number)))
  throw Error('Confira a unidade compradora e as notas fiscais vinculadas antes de gravar a OS.');
 const docs=after.documentos??=[];
 const used=new Set(docs.flatMap((doc:any)=>[doc.hash,doc.gmailSourceId].filter(Boolean)));
 for(const invoice of scoped){
  const candidates=checked(await db.from('gmail_hub_sources').select(sources).eq('empresa_id',empresa)
   .eq('dossier_id',invoice.dossier_id).eq('allowed',true).in('kind',['XML_NFE','DANFE']));
  for(const source of candidates.filter((row:any)=>row.metadata?.key===invoice.metadata.key&&
    (row.kind==='DANFE'||row.id===invoice.id))){
   if(used.has(source.id))continue;
   const file=checked(await db.from('gmail_hub_files').select('hash,storage_path').eq('empresa_id',empresa).eq('id',source.file_id).single());
   if(!file?.hash||!file.storage_path||used.has(file.hash))continue;
   const categoria=isCsnPalletInvoice(invoice.metadata)?'NF PALLETS':source.kind==='XML_NFE'?'XML NF':'PDF NF';
   if(categoria==='NF PALLETS'){load.nfPalletsAplica=true;if(order)order.nfPalletsAplica=true;}
   docs.push(documentRow(load,categoria,{filename:source.filename,hash:file.hash,storageBucket:'forte-gmail-central',
    storagePath:file.storage_path,gmailSourceId:source.id,receivedAt:source.gmail_date||new Date().toISOString(),
    emitidaEm:invoice.metadata.issued_at,numeroNotaFiscal:invoice.metadata.number,chaveNfe:invoice.metadata.key}));
   used.add(file.hash);
   used.add(source.id);
  }
  if(!docs.some((doc:any)=>doc.cargaId===load.id&&doc.categoria===(isCsnPalletInvoice(invoice.metadata)?'NF PALLETS':'XML NF')&&doc.gmailSourceId===invoice.id))
   throw Error('O XML da NF-e '+invoice.metadata.number+' ainda não pôde ser anexado. Use Buscar NF de paletes no Gmail na Implantação ou confira os documentos de compra.');
 }
 const purchases=scoped.filter(source=>!isCsnPalletInvoice(source.metadata));
 const products=(after.produtos||[]).filter((product:any)=>(order?.itens||load.itens||[]).some((item:any)=>item.produtoId===product.id));
 const supplier=(after.fornecedores||[]).find((item:any)=>item.id===(order?.fornecedorId||load.fornecedorId));
 const fiscal=warehouseInvoiceCosts(purchases,{buyer:{cnpj:buyer},supplier,products});
 if(fiscal?.itens.length&&!fiscal.unmatched.length){
  load.nfQuantidadesPorProduto=fiscal.itens.map(({produtoId,produto,qtd})=>({produtoId,produto,qtd}));
  validatePlannedDistribution(load.distribuicaoPlanejada||[],loadDistributionItems(after,load),load.clientesDestinoIds||[]);
 }
 const {payment,totalFiscalCentavos}=reservationInvoiceFields(purchases);
 if(order&&payment&&JSON.stringify(paymentDays(order.pagamento))===JSON.stringify(paymentDays(payment.term))){
  const {dataBasePagamento,vencimentosPagamento}=payment;
  Object.assign(order,{dataBasePagamento,vencimentosPagamento});
  Object.assign(load,{dataBasePagamento,vencimentosPagamento:structuredClone(vencimentosPagamento)});
 }
 const expected=entry.fiscalGmail?.driver;
 const observed=entry.fiscalGmail?.plate;
 if(expected?.requiresReview&&expected.plannedId&&observed&&scoped.length&&!load.motoristaId){
  const fleet=await fiscalFleet(db,empresa,[observed]);
  const driver=reservationFiscalDriver(after,entry,observed,fleet);
  if(driver?.requiresReview&&driver.plannedId===expected.plannedId){
   load.motoristaPrevisto={motoristaId:driver.plannedId,nome:driver.name,placa:driver.plate};
  }
 }
 await attachReservedFreightReceipt(db,empresa,after,load,entry.freightReceiptGmail);
 return totalFiscalCentavos;
}

export async function implantationFiscalCards(db:any,empresa:string,reservationId?:string){
 const state=checked(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
 const reservations=reservationRecords(state).map(({entry})=>entry).filter(entry=>(!reservationId||entry.id===reservationId)&&entry.os&&entry.numero&&entry.fornecedorId&&!entry.cargaId&&
  !resolveSupplierIntake(state,entry)&&!officialNumberConflict(state,entry.numero));
 const unique=[...new Map(reservations.slice().reverse().map(entry=>[officialNumberKey(entry.numero),entry])).values()];
 const cards=[];
 for(let i=0;i<unique.length;i+=6){
  const batch=await Promise.all(unique.slice(i,i+6).map(async entry=>{
   const invoices=await reservationInvoiceSources(db,empresa,state,entry);
   return invoices.length?{entry,invoices}:null;
  }));
  cards.push(...batch.filter(Boolean));
 }
 const dossiers=[...new Set(cards.flatMap(card=>card.invoices.map((invoice:any)=>invoice.dossier_id)))];
 const danfes:any[]=[];
 for(let i=0;i<dossiers.length;i+=35)danfes.push(...checked(await db.from('gmail_hub_sources').select('id,dossier_id,metadata')
  .eq('empresa_id',empresa).eq('allowed',true).eq('kind','DANFE').in('dossier_id',dossiers.slice(i,i+35))));
 const details=cards.map(({entry,invoices})=>{
  const fiscalDocuments=invoices.map((invoice:any)=>{
   const matches=danfes.filter(doc=>doc.dossier_id===invoice.dossier_id&&doc.metadata?.key===invoice.metadata.key);
   return {invoice,danfe:matches[0],plates:[invoice.metadata.vehicle_plate,...matches.map(doc=>doc.metadata?.vehicle_plate)]};
  });
  const observed=[...new Set<string>(fiscalDocuments.flatMap((doc:any)=>doc.plates)
   .map(intakePlate).filter((plate:string)=>/^[A-Z]{3}\d[A-Z\d]\d{2}$/.test(plate)))];
  return {entry,fiscalDocuments,plate:observed.length===1?observed[0]:''};
 });
 const plates=[...new Set(details.map(card=>card.plate).filter(Boolean))];
 const fleet=await fiscalFleet(db,empresa,plates);
 const byReservation=new Map(details.map(detail=>[detail.entry.id,detail]));
 const summaries=Object.fromEntries(details.map(({entry,fiscalDocuments,plate})=>{
  const driver=reservationFiscalDriver(state,entry,plate,fleet);
  const invoices=fiscalDocuments.map(({invoice}:any)=>invoice);
  const purchases=invoices.filter(source=>!isCsnPalletInvoice(source.metadata));
  const pallets=invoices.filter(source=>isCsnPalletInvoice(source.metadata));
  return [entry.id,{...reservationInvoiceFields(purchases),numbers:purchases.map(invoice=>invoice.metadata.number),
   ...(pallets.length?{palletNumbers:pallets.map(invoice=>invoice.metadata.number)}:{}),
   documents:fiscalDocuments.map(({invoice,danfe}:any)=>({number:invoice.metadata.number,id:danfe?.id||invoice.id,
    kind:danfe?'DANFE':'XML',...(isCsnPalletInvoice(invoice.metadata)?{category:'NF PALLETS'}:{})})),plate,
   ...(driver?{driver}:{})}];
 }));
 await updateOS(db,empresa,current=>{
  let linked=0;
  for(const {entry,record} of reservationRecords(current)){
   const detail=byReservation.get(entry.id);
   if(!detail||entry.os!==detail.entry.os||entry.numero!==detail.entry.numero||entry.fornecedorId!==detail.entry.fornecedorId||
    entry.cargaId||resolveSupplierIntake(current,entry)||officialNumberConflict(current,entry.numero))continue;
   const confirmed=invoicesForReservation(current,entry,detail.fiscalDocuments.map(({invoice}:any)=>invoice));
   if(confirmed.length!==detail.fiscalDocuments.length)continue;
   const summary=summaries[entry.id];
   if(JSON.stringify(record.fiscalGmail)===JSON.stringify(summary))continue;
   record.fiscalGmail=summary;
   linked++;
  }
  return linked;
 });
 return summaries;
}

export async function autoCustomerDocuments(db:any,empresa:string,mailbox:string,request:(path:string)=>Promise<any>,from:number,target?:{cargaId:string,queries:string[]}){
 const state=checked(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
 const sales=customerSales(state,{allowClosed:Boolean(target)});
 if(!sales.some(sale=>!target||sale.cargaId===target.cargaId))return {imported:0,incomplete:false};
 const previous=new Set((state.documentos||[]).filter((d:any)=>d.gmailMailbox===mailbox&&d.gmailMessageId&&d.gmailPartId!=null)
  .map((d:any)=>d.gmailMessageId+':'+d.gmailPartId));
 const deadline=Date.now()+26000;
 const q=new URLSearchParams({q:'after:'+Math.floor(from/1000)+' has:attachment -in:trash -in:spam -in:drafts',maxResults:'30'});
 const candidates:any[]=[];
 let incomplete=false,pageToken='';
 const pages=target?await Promise.all(target.queries.map(query=>
  request('/messages?'+new URLSearchParams({q:query,maxResults:'15'})))):null;
 const targeted=pages?[...new Map(pages.flatMap(page=>page.messages||[]).map(message=>[message.id,message])).values()]:null;
 if(targeted)incomplete=targeted.length>35||pages!.some(page=>page.nextPageToken);
 for(let page=0;page<(targeted?1:4);page++){
  if(pageToken)q.set('pageToken',pageToken);
  const data=targeted?{messages:targeted.slice(0,35)}:await request('/messages?'+q);
  pageToken=data.nextPageToken||'';
  for(const message of data.messages||[]){
   if(Date.now()>deadline){incomplete=true;break;}
   try{
    const full=await request('/messages/'+encodeURIComponent(message.id)+'?format=full');
    const received=Number(full.internalDate);
    if(!Number.isFinite(received)||received<from||full.labelIds?.some((s:string)=>['DRAFT','TRASH','SPAM'].includes(s)))continue;
    const subject=String((full.payload?.headers||[]).find((h:any)=>h.name.toLowerCase()==='subject')?.value||'');
    for(const part of partsOf(full.payload)){
     if(part.partId==null||previous.has(message.id+':'+part.partId)||!part.body?.size||Number(part.body.size)>5*1024*1024||!/\.pdf$/i.test(part.filename))continue;
     const data=part.body.attachmentId?await request('/messages/'+encodeURIComponent(message.id)+'/attachments/'+encodeURIComponent(part.body.attachmentId)):part.body;
     if(!data?.data||data.data.length>7000000)continue;
     const bytes=decodeBytes(data.data);
     if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')continue;
     const pdf=await getDocumentProxy(bytes,{isEvalSupported:false});
     let raw='';
     try{if(pdf.numPages<=25)raw=(await extractText(pdf,{mergePages:true})).text;}finally{await pdf.loadingTask.destroy();}
     const reference=subject+' '+part.filename;
     const matched=raw&&matchCustomerAttachment(sales,raw,reference,received,{includePayments:Boolean(target)});
     if(!matched||target&&matched.sale.cargaId!==target.cargaId)continue;
     const hash=await hashOf(bytes);
     if((state.documentos||[]).some((doc:any)=>doc.hash===hash))continue;
     const path=empresa+'/gmail-clientes/'+hash+'.pdf';
     checked(await db.storage.from('forte-vendas-dossies').upload(path,bytes,{contentType:'application/pdf',upsert:true}));
     candidates.push({raw,reference,received,filename:part.filename,hash,path,messageId:message.id,partId:part.partId});
    }
   }catch{incomplete=true;}
  }
  if(!pageToken||Date.now()>deadline)break;
 }
 const imported=await updateOS(db,empresa,current=>{
  const sales=customerSales(current,{allowClosed:Boolean(target)}),docs=current.documentos??=[];
  let count=0;
  for(const candidate of candidates){
   if(docs.some((doc:any)=>doc.hash===candidate.hash))continue;
   const match=matchCustomerAttachment(sales,candidate.raw,candidate.reference,candidate.received,{includePayments:Boolean(target)});
   if(!match||target&&match.sale.cargaId!==target.cargaId||docs.some((doc:any)=>doc.identidadeGmail===match.doc.identity))continue;
   const load=current.cargas.find((row:any)=>row.id===match.sale.cargaId);
   docs.push(documentRow(load,match.doc.categoria,{vendaId:match.sale.vendaId,clienteId:match.sale.clienteId,filename:candidate.filename,
    storageBucket:'forte-vendas-dossies',storagePath:candidate.path,hash:candidate.hash,gmailMailbox:mailbox,gmailMessageId:candidate.messageId,
    gmailPartId:candidate.partId,identidadeGmail:match.doc.identity,receivedAt:new Date(candidate.received).toISOString(),
    valorCentavos:match.doc.valorCentavos,vencimento:match.doc.vencimento,
    ...(match.doc.referenciaOS?{referenciaOSBoleto:match.doc.referenciaOS}:{})}));
   count++;
  }
  return count;
 });
 return {imported,incomplete:incomplete||Boolean(pageToken)};
}
