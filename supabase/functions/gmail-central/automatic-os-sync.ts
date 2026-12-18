import {getDocumentProxy,extractText} from 'npm:unpdf@1.8.1';
import {decodeBytes,partsOf} from './domain.mjs';
import {attachFiscalTransport,customerSales,matchCustomerAttachment,openOS,supplierDocumentPlan} from './automatic-os-documents.mjs';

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

export async function autoSupplierDocuments(db:any,empresa:string){
 const state=checked(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
 const open=(state.cargas||[]).filter(openOS);
 if(!open.length)return 0;
 const query=()=>db.from('gmail_hub_sources').select(sources).eq('empresa_id',empresa).eq('allowed',true).eq('kind','XML_NFE');
 const recent=checked(await query().order('gmail_date',{ascending:false}).limit(175));
 const already=new Set(open.map((item:any)=>item.id));
 const previousIds=[...new Set<string>((state.documentos||[]).filter((doc:any)=>already.has(doc.cargaId)&&doc.categoria==='XML NF'&&doc.gmailSourceId).map((doc:any)=>doc.gmailSourceId))].slice(0,200);
 const older=previousIds.length?checked(await query().in('id',previousIds)):[];
 const xml=[...new Map([...recent,...older].map((source:any)=>[source.id,source])).values()] as any[];
 const dossiers=[...new Set<string>(xml.map(source=>source.dossier_id).filter(Boolean))];
 if(!dossiers.length)return 0;
 const cached:any[]=[];
 for(let i=0;i<dossiers.length;i+=35)cached.push(...checked(await db.from('gmail_hub_sources').select(sources).eq('empresa_id',empresa)
  .eq('allowed',true).in('dossier_id',dossiers.slice(i,i+35)).in('kind',['XML_NFE','DANFE','BOLETO'])));
 const plans=open.map((load:any)=>supplierDocumentPlan(state,load,xml,cached));
 const relevant=[...new Set<string>(plans.flatMap((plan:any)=>plan.documents.map(({source}:any)=>source.file_id)))];
 const files=new Map<string,any>();
 for(let i=0;i<relevant.length;i+=50){
  for(const file of checked(await db.from('gmail_hub_files').select('id,hash,storage_path').eq('empresa_id',empresa).in('id',relevant.slice(i,i+50))))files.set(file.id,file);
 }
 const plates=[...new Set<string>(plans.map((plan:any)=>plan.transport?.placa).filter(Boolean))];
 const fleet:any[]=[];
 if(plates.length){
  const vehicles=checked(await db.from('fc_veiculos').select('id,placa,placas_carretas,capacidade_kg').eq('empresa_id',empresa).eq('ativo',true).in('placa',plates));
  if(vehicles.length){
   const byId=new Map(vehicles.map((v:any)=>[v.id,v]));
   const links=checked(await db.from('fc_frota_vinculos').select('id,veiculo_id,motorista_operacional_id').eq('empresa_id',empresa).is('fim_em',null).in('veiculo_id',vehicles.map((v:any)=>v.id)));
   for(const link of links)fleet.push({...byId.get(link.veiculo_id) as any,linkId:link.id,motoristaId:String(link.motorista_operacional_id)});
  }
 }
 return updateOS(db,empresa,current=>{
  let count=0;
  const docs=current.documentos??=[];
  const used=new Set(docs.flatMap((doc:any)=>[doc.hash,doc.gmailSourceId].filter(Boolean)));
  for(const load of (current.cargas||[]).filter(openOS)){
   const plan=supplierDocumentPlan(current,load,xml,cached);
   for(const {source,categoria} of plan.documents){
    const file=files.get(source.file_id);
    if(!file?.hash||!file.storage_path||used.has(file.hash)||used.has(source.id))continue;
    docs.push(documentRow(load,categoria,{filename:source.filename,hash:file.hash,storageBucket:'forte-gmail-central',storagePath:file.storage_path,
     gmailSourceId:source.id,receivedAt:source.gmail_date||new Date().toISOString(),
     ...(categoria==='XML NF'?{emitidaEm:source.metadata?.issued_at,numeroNotaFiscal:source.metadata?.number}:{}),
     ...(categoria==='BOLETO FORNECEDOR'?{vencimento:source.metadata?.due}:{} )}));
    used.add(file.hash);used.add(source.id);count++;
   }
   if(plan.transport&&docs.some((doc:any)=>doc.cargaId===load.id&&doc.gmailSourceId===plan.transport.sourceId)&&
      attachFiscalTransport(current,load,plan.transport,fleet,new Date().toISOString()))count++;
  }
  return count;
 });
}

export async function autoCustomerDocuments(db:any,empresa:string,mailbox:string,request:(path:string)=>Promise<any>,from:number){
 const state=checked(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
 const sales=customerSales(state);
 if(!sales.length)return {imported:0,incomplete:false};
 const previous=new Set((state.documentos||[]).filter((d:any)=>d.gmailMailbox===mailbox&&d.gmailMessageId&&d.gmailPartId!=null)
  .map((d:any)=>d.gmailMessageId+':'+d.gmailPartId));
 const deadline=Date.now()+26000;
 const q=new URLSearchParams({q:'after:'+Math.floor(from/1000)+' has:attachment -in:trash -in:spam -in:drafts',maxResults:'30'});
 const candidates:any[]=[];
 let incomplete=false,pageToken='';
 for(let page=0;page<4;page++){
  if(pageToken)q.set('pageToken',pageToken);
  const data=await request('/messages?'+q);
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
     if(!raw||!matchCustomerAttachment(sales,raw,reference,received))continue;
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
  const sales=customerSales(current),docs=current.documentos??=[];
  let count=0;
  for(const candidate of candidates){
   if(docs.some((doc:any)=>doc.hash===candidate.hash))continue;
   const match=matchCustomerAttachment(sales,candidate.raw,candidate.reference,candidate.received);
   if(!match||docs.some((doc:any)=>doc.identidadeGmail===match.doc.identity))continue;
   const load=current.cargas.find((row:any)=>row.id===match.sale.cargaId);
   docs.push(documentRow(load,match.doc.categoria,{vendaId:match.sale.vendaId,clienteId:match.sale.clienteId,filename:candidate.filename,
    storageBucket:'forte-vendas-dossies',storagePath:candidate.path,hash:candidate.hash,gmailMailbox:mailbox,gmailMessageId:candidate.messageId,
    gmailPartId:candidate.partId,identidadeGmail:match.doc.identity,receivedAt:new Date(candidate.received).toISOString(),
    valorCentavos:match.doc.valorCentavos,vencimento:match.doc.vencimento}));
   count++;
  }
  return count;
 });
 return {imported,incomplete:incomplete||Boolean(pageToken)};
}
