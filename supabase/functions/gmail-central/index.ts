import {customerSales} from './automatic-os-documents.mjs';
import {signCiplanPortalOrder} from './ciplan-portal-evidence.mjs';
import { supplierNumberInReturn } from '../orders-workflow/communications.mjs';
import {classifyPalletDocument} from './pallets.mjs';
import {createClient} from 'npm:@supabase/supabase-js@2.57.4';
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@5.9.6';
import {XMLParser,XMLValidator} from 'npm:fast-xml-parser@5.11.2';
import {getDocumentProxy,extractText} from 'npm:unpdf@1.8.1';
import {parseNfe,parsePdfText,supplierDecision,matchDossier,validatePush,pushReady,validCnpj,CSN_FISCAL_BRANCH} from './intake.mjs';
import {CENTRAL_EMAIL,partsOf,decodeBytes,describeDocument,historyMessages} from './domain.mjs';
import {parseCiplan,safeCandidates} from './supplier-confirmation.mjs';
import {ciplanMailQuery,pendingCiplanOrder,readCiplanPortalMail} from './ciplan-portal.mjs';
import {applyWorkflow,nextOS,supplierProducts} from '../orders-workflow/domain.mjs';
import {buyerAllowedForSupplier} from '../orders-workflow/votorantim-buyer.mjs';
import {discoverSupplierInvoice,supplierInvoiceReferences,loadSupplierInvoiceSources} from './supplier-invoice-preview.mjs';
import {applyPalletReturn,palletDecision} from '../orders-workflow/pallet-return.mjs';
import {orderDocumentQueries,selectSearchMessages} from './order-document-search.mjs';
import {classifyCustomerPdf,customerDocumentQueries,customerDocumentScope} from './customer-documents.mjs';
import {intakePlate,matchIntakeDriver,readBuyerTransport,readSupplierIntakeMail,resolveSupplierIntake,supplierContacts,supplierIntakeQueries,supplierRecordedReturns,supplierWhatsappIntake,votorantimIntakeContact} from './supplier-intake.mjs';
import {autoSupplierDocuments,autoCustomerDocuments,implantationFiscalCards,reservationRecords} from './automatic-os-sync.ts';
import {officialNumberKey,officialNumberConflict} from '../orders-workflow/official-number.mjs';
const CUSTOMER_MAILBOX='entradasforteatacarejo@gmail.com';
const VOTORANTIM_SENDER='vc-crc-votorantimcimentos@vcimentos.com';
const env=(s:string)=>Deno.env.get(s)||'',url=env('SUPABASE_URL'),callback=url+'/functions/v1/gmail-central/callback',pushURL=url+'/functions/v1/gmail-central/push';
const origins:Record<string,{project:string,app:string}>={'https://pedidos-ft.onrender.com':{project:'gtwecfyffjszghnvtlzr',app:'vendas'},'https://forte-vendas.onrender.com':{project:'gtwecfyffjszghnvtlzr',app:'vendas'},'https://forte-vendas-app.onrender.com':{project:'gtwecfyffjszghnvtlzr',app:'vendas'},'https://forte-fiscal.onrender.com':{project:'xmfpvvmvdkepmnvtdoio',app:'fiscal'},'https://forte-financeiro.onrender.com':{project:'gtwecfyffjszghnvtlzr',app:'financeiro'},'https://forte-frete.onrender.com':{project:'nkynfboqwfxhhxcsrawl',app:'frete'}};
const db=createClient(url,env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}}),jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const ok=(r:any)=>{if(r.error)throw Error('Falha ao registrar a integração: '+r.error.code);return r.data;};
const config=async()=>ok(await db.from('gmail_hub_config').select('*').eq('id',true).maybeSingle());
const secrets=async()=>ok(await db.rpc('gmail_hub_secrets_read'))||{};
const patch=async(p:any)=>ok(await db.from('gmail_hub_config').update({...p,updated_at:new Date().toISOString()}).eq('id',true));
async function token(c:any){const s=await secrets();if(!s.refresh_token)throw Error('AUTORIZACAO_SERVIDOR_PENDENTE');const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.client_id,client_secret:s.client_secret||env('GOOGLE_CLIENT_SECRET'),refresh_token:s.refresh_token,grant_type:'refresh_token'}),signal:AbortSignal.timeout(15000)});const j=await r.json();if(!r.ok||!j.access_token)throw Error(j.error==='invalid_grant'?'REAUTORIZACAO_GOOGLE_NECESSARIA':'GOOGLE_TOKEN_RECUSADO');return j.access_token;}
async function api(t:string,path:string,body?:any){const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+t,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});if(!r.ok){const e:any=Error('GMAIL_API_'+r.status);e.status=r.status;throw e;}return r.json();}
async function enqueue(ids:string[]){if(ids.length)ok(await db.from('gmail_hub_messages').upsert(ids.map(id=>({email:CENTRAL_EMAIL,message_id:id})),{onConflict:'email,message_id',ignoreDuplicates:true}));}
// Automatic release only from an authenticated, exact supplier address and one explicit OS.
async function linkPalletEmail(empresa:string,full:any){
 if(!full.id||!full.internalDate||!full.labelIds?.includes('INBOX')||full.labelIds?.some((v:string)=>['SENT','SPAM','TRASH','DRAFT'].includes(v)))return;
 const hs=full.payload?.headers||[],header=(n:string)=>String(hs.find((v:any)=>String(v.name).toLowerCase()===n)?.value||'');
 const addresses=header('from').match(/[-\w.+]+@[-\w.]+/g)||[];
 if(addresses.length!==1)return;
 const sender=addresses[0].toLowerCase(),domain=sender.split('@')[1],authentication=header('authentication-results');
 if(!/^mx\.google\.com\s*;/i.test(authentication)||!/\bdmarc=pass\b/i.test(authentication)||!/\bdkim=pass\b/i.test(authentication))return;
 const aligned=authentication.match(/\bheader\.from=([a-z0-9.-]+)(?:[;\s]|$)/i)?.[1]?.toLowerCase();
 if(aligned!==domain)return;
 const bodies:string[]=[];
 function walk(part:any){if(!part)return;if(!part.filename&&part.mimeType==='text/plain'&&part.body?.data&&part.body.data.length<=500000)bodies.push(new TextDecoder().decode(decodeBytes(part.body.data)));for(const child of part.parts||[])walk(child);}
 walk(full.payload);if(bodies.length!==1||!palletDecision(bodies[0]))return;
 const body=bodies[0],refs=[...new Set([...(header('subject')+'\n'+body).matchAll(/\bOS[-\s]?(\d{3,12})\b/gi)].map(m=>'OS-'+m[1].padStart(6,'0')))];
 if(refs.length!==1)return;
 const at=new Date(Number(full.internalDate)).toISOString();
 for(let attempt=0;attempt<3;attempt++){
  const row=ok(await db.from('fc_app_state').select('estado,versao').eq('empresa_id',empresa).single()),state=row.estado;
  const orders=(state.comprasFornecedor||[]).filter((o:any)=>o.numero===refs[0]&&Date.parse(o.criadaEm)<=Date.parse(at));
  if(orders.length!==1)return;const order=orders[0],supplier=(state.fornecedores||[]).find((f:any)=>f.id===order.fornecedorId);
  const allowed=String(supplier?.emailPedidos||supplier?.email||'').trim().toLowerCase();
  if(!allowed||allowed!==sender)return;
  const sent=(state.comunicacoes||[]).some((j:any)=>j.compraFornecedorId===order.id&&j.audience==='FORNECEDOR'&&j.canal==='EMAIL'&&String(j.to||'').trim().toLowerCase()===sender&&['SENT','DELIVERED','READ'].includes(j.state));
  if(!sent)return;
  const load=(state.cargas||[]).find((l:any)=>l.id===order.cargaId&&l.compraFornecedorId===order.id);
  if(!applyPalletReturn(state,order,load,{text:body,providerId:full.id,channel:'EMAIL',at}))return;
  const saved=await db.from('fc_app_state').update({estado:state,versao:row.versao+1}).eq('empresa_id',empresa).eq('versao',row.versao).select('versao');
  if(!saved.error&&saved.data?.length===1)return;
  if(saved.error||attempt===2)throw Error('Não foi possível gravar o retorno de paletes; será reprocessado.');
 }
}
async function stageCiplanOrders(empresa:string,confirmations:any[]){
 if(!confirmations.length)return 0;
 for(let attempt=0;attempt<3;attempt++){
  const row=ok(await db.from('fc_app_state').select('estado,versao').eq('empresa_id',empresa).single());
  let count=0;
  for(const confirmation of confirmations){
   if(!pendingCiplanOrder(row.estado,confirmation,nextOS))continue;
   const staged=row.estado.ciplanPortalOrders.at(-1);
   staged.signature=await signCiplanPortalOrder(env('SUPABASE_SERVICE_ROLE_KEY'),empresa,staged);
   count++;
  }
  if(!count)return 0;
  const saved=ok(await db.from('fc_app_state').update({estado:row.estado,versao:row.versao+1})
   .eq('empresa_id',empresa).eq('versao',row.versao).select('versao'));
  if(saved.length===1)return count;
 }
 throw Error('Os dados do Gestão mudaram durante a importação. Tente novamente.');
}
async function stageSupplierIntake(empresa:string,entries:any[]){
 const plates=[...new Set(entries.map(entry=>entry.placa).filter(Boolean))];
 const fleet:any[]=[];
 if(plates.length){
  const vehicles=ok(await db.from('fc_veiculos').select('id,placa').eq('empresa_id',empresa).eq('ativo',true).in('placa',plates));
  if(vehicles.length){
   const links=ok(await db.from('fc_frota_vinculos').select('motorista_operacional_id,veiculo_id').eq('empresa_id',empresa).is('fim_em',null).in('veiculo_id',vehicles.map((vehicle:any)=>vehicle.id)));
   for(const link of links)fleet.push({veiculoId:link.veiculo_id,motoristaId:String(link.motorista_operacional_id),placa:intakePlate(vehicles.find((vehicle:any)=>vehicle.id===link.veiculo_id)?.placa)});
  }
 }
 for(let attempt=0;attempt<3;attempt++){
  const row=ok(await db.from('fc_app_state').select('estado,versao').eq('empresa_id',empresa).single());
  const known:any[]=row.estado.supplierIntake||[];
  let changed=0;
  for(const entry of entries){
   const orderKey=officialNumberKey(entry.numero);
   const portal=(row.estado.ciplanPortalOrders||[]).find((item:any)=>orderKey&&officialNumberKey(item.numero)===orderKey);
   const previous=known.find(item=>item.id===entry.id||orderKey&&officialNumberKey(item.numero)===orderKey);
   if((previous&&previous.fornecedorId!==entry.fornecedorId)||(portal&&entry.fornecedorId!=='f-ciplan'))continue;
   const updated={...entry,...previous};
   if(entry.placa){
    for(const field of ['placa','motoristaInformado','telefoneInformado','mensagemMotoristaId'])updated[field]=entry[field];
    for(const field of ['motoristaRecebidoId','motoristaRecebidoNome','veiculoRecebidoId'])delete updated[field];
    Object.assign(updated,matchIntakeDriver(updated,fleet,row.estado.motoristas||[]));
   }
   if(portal&&!updated.os)updated.os=portal.os;
   if(!updated.os&&orderKey&&!updated.cargaId&&
    !resolveSupplierIntake(row.estado,updated)&&!officialNumberConflict(row.estado,updated.numero)){
    updated.os=nextOS(row.estado);
   }
   if(previous&&[...new Set([...Object.keys(updated),...Object.keys(previous)])].every(key=>updated[key]===previous[key]))continue;
   if(previous)known[known.indexOf(previous)]=updated;
   else known.push(updated);
   changed++;
  }
  if(!changed)return 0;
  row.estado.supplierIntake=known.sort((a,b)=>String(b.recebidoEm).localeCompare(String(a.recebidoEm)));
  const saved=ok(await db.from('fc_app_state').update({estado:row.estado,versao:row.versao+1})
   .eq('empresa_id',empresa).eq('versao',row.versao).select('versao'));
  if(saved.length===1)return changed;
 }
 throw Error('Os dados do Gestão mudaram durante a consulta. Tente novamente.');
}
async function supplierIntakeFromThread(t:string,full:any,contacts:any[],mailbox=CENTRAL_EMAIL){
 const from=String((full.payload?.headers||[]).find((h:any)=>h.name.toLowerCase()==='from')?.value||'').toLowerCase();
 const subject=String((full.payload?.headers||[]).find((h:any)=>h.name.toLowerCase()==='subject')?.value||'');
 const selected=from.includes(VOTORANTIM_SENDER)?
  /confirma[çc][aã]o de pedido/i.test(subject)?votorantimIntakeContact(full,contacts,VOTORANTIM_SENDER):[]:contacts;
 const entries=readSupplierIntakeMail(full,selected);
 if(!full.threadId||!entries.some(row=>row.numero))return entries;
 try{
  const thread=await api(t,'/threads/'+encodeURIComponent(full.threadId)+'?format=full');
  return readBuyerTransport(entries,thread.messages||[],mailbox);
 }catch{return entries;}
}
async function scanCustomerMailbox(c:any,target?:{cargaId:string,queries:string[],from:number}){
 if(!c.supplier_refresh_secret_id)return {imported:0,status:'AUTORIZACAO_PENDENTE',incomplete:false};
 const refresh=await db.rpc('gmail_hub_supplier_refresh',{p_empresa:c.empresa_id});
 if(refresh.error||!refresh.data)throw Error('Autorize o Gmail Entradas Forte Atacarejo.');
 const s=await secrets();
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',
  body:new URLSearchParams({client_id:c.client_id,client_secret:s.client_secret||env('GOOGLE_CLIENT_SECRET'),refresh_token:refresh.data,grant_type:'refresh_token'}),
  signal:AbortSignal.timeout(15000)});
 const credentials=await response.json();
 if(!response.ok||!credentials.access_token)throw Error('Autorize novamente o Gmail Entradas Forte Atacarejo.');
 const token=credentials.access_token,profile=await api(token,'/profile');
 if(String(profile.emailAddress).toLowerCase()!==CUSTOMER_MAILBOX)throw Error('Conecte a conta '+CUSTOMER_MAILBOX+'.');
 const started=Date.now();
 const after=target?.from??((Date.parse(c.supplier_last_sync)||started-7*86400000)-600000);
 const result=await autoCustomerDocuments(db,c.empresa_id,CUSTOMER_MAILBOX,path=>api(token,path),after,target);
 if(!target&&!result.incomplete)await db.from('gmail_hub_config').update({supplier_last_sync:new Date(started).toISOString()})
  .eq('id',true).eq('empresa_id',c.empresa_id).or('supplier_last_sync.is.null,supplier_last_sync.lt.'+new Date(started).toISOString());
 return {...result,status:'CONECTADO'};
}
async function worker(target?:{empresa:string,queries:string[],cargaId?:string}){const owner=crypto.randomUUID();if(!ok(await db.rpc('gmail_hub_claim',{p_owner:owner})))return {busy:true};const workerPatch=async(p:any)=>ok(await db.from('gmail_hub_config').update({...p,updated_at:new Date().toISOString()}).eq('id',true).eq('lease_owner',owner));try{
 const deadline=Date.now()+65000;
 const c=await config();
 if(!target&&c?.empresa_id){
  try{await autoSupplierDocuments(db,c.empresa_id);}catch{console.warn('Anexos de fornecedor serão reprocessados no próximo ciclo.');}
  if(c.supplier_refresh_secret_id)try{await scanCustomerMailbox(c);}catch{console.warn('A caixa Entradas aguarda nova consulta ou autorização.');}
 }
 if(!target&&c?.empresa_id){
  try{
   const inbox=ok(await db.from('whatsapp_inbox_state').select('estado').eq('empresa_id',c.empresa_id).maybeSingle());
   if(inbox?.estado){
    const state=ok(await db.from('fc_app_state').select('estado').eq('empresa_id',c.empresa_id).single()).estado;
    const entries=supplierWhatsappIntake(inbox.estado,supplierContacts(state));
    if(entries.length)await stageSupplierIntake(c.empresa_id,entries);
   }
  }catch{console.warn('Consulta das entradas do WhatsApp será repetida no próximo ciclo.');}
 }
 if(!c?.refresh_secret_id)return {pending:'AUTORIZACAO_SERVIDOR_PENDENTE'};const t=await token(c),profile=await api(t,'/profile');if(profile.emailAddress.toLowerCase()!==CENTRAL_EMAIL)throw Error('CONTA_GOOGLE_DIVERGENTE');
 let selected:any=null;
 if(target){if(target.empresa!==c.empresa_id)throw Error('Integração de outra empresa.');const pages=[];for(const q of target.queries)pages.push(await api(t,'/messages?'+new URLSearchParams({q,maxResults:'20'})));selected=selectSearchMessages(pages);await enqueue(selected.ids);if(selected.ids.length)ok(await db.from('gmail_hub_messages').update({status:'PENDENTE',attempts:0,error:null}).eq('email',CENTRAL_EMAIL).in('message_id',selected.ids));}
 else {
 if(!c.history_id){c.history_id=profile.historyId;await workerPatch({history_id:c.history_id});}
 if(!c.backfill_done){const q=new URLSearchParams({q:'newer_than:30d has:attachment -in:spam -in:trash',maxResults:'50'});if(c.backfill_page)q.set('pageToken',c.backfill_page);const page=await api(t,'/messages?'+q);await enqueue((page.messages||[]).map((m:any)=>m.id));await workerPatch({backfill_page:page.nextPageToken||null,backfill_done:!page.nextPageToken});}
 else {let pageToken=c.history_page||'',cursor=c.history_id;for(let i=0;i<3;i++){const q=new URLSearchParams({startHistoryId:c.history_id,historyTypes:'messageAdded',maxResults:'50'});if(pageToken)q.set('pageToken',pageToken);let page;try{page=await api(t,'/history?'+q);}catch(e){if(e.status===404){await workerPatch({history_id:profile.historyId,backfill_done:false,backfill_page:null,history_page:null,status:'RECUPERANDO_HISTORICO'});return {recovering:true};}throw e;}
 await enqueue(historyMessages(page));cursor=page.historyId||cursor;pageToken=page.nextPageToken||'';if(!pageToken){await workerPatch({history_id:cursor,history_page:null});break;}await workerPatch({history_page:pageToken});}
 }
 }
 const rules=ok(await db.from('gmail_hub_supplier_rules').select('*').eq('empresa_id',c.empresa_id));
 const intakeState=target?null:await db.from('fc_app_state').select('estado').eq('empresa_id',c.empresa_id).maybeSingle();
 const intakeContacts=intakeState?.data?.estado?supplierContacts(intakeState.data.estado):[];
 const recipients=ok(await db.from('gmail_hub_recipient_rules').select('cnpj').eq('empresa_id',c.empresa_id)).map((r:any)=>r.cnpj);
 let query=db.from('gmail_hub_messages').select('*').eq('email',CENTRAL_EMAIL).in('status',['PENDENTE','ERRO']).lt('attempts',8);if(selected&&selected.ids.length)query=query.in('message_id',selected.ids);const pending=selected&&!selected.ids.length?[]:ok(await query.order('received_at').limit(20));let imported=0,processed=0;
 for(const m of pending){if(Date.now()>deadline)break;try{
 const full=await api(t,'/messages/'+m.message_id+'?format=full');const headers=Object.fromEntries((full.payload?.headers||[]).map((h:any)=>[h.name.toLowerCase(),h.value]));
 const ciplanConfirmation=target?null:readCiplanPortalMail(full);
 if(ciplanConfirmation)await stageCiplanOrders(c.empresa_id,[ciplanConfirmation]);
 else if(!target){
  const intake=await supplierIntakeFromThread(t,full,intakeContacts);
  if(intake.length)await stageSupplierIntake(c.empresa_id,intake);
 }
 if(!target?.cargaId)await linkPalletEmail(c.empresa_id,full);
 const parts=partsOf(full.payload).sort((a:any,b:any)=>Number(/\.xml$/i.test(b.filename))-Number(/\.xml$/i.test(a.filename)));const failures=[];
 for(const p of parts){if(Date.now()>deadline){failures.push('PROCESSAMENTO_CONTINUARA');break;}try{
 const part=p.partId||p.body?.attachmentId||p.filename;
 if(p.body?.size>20*1024*1024)throw Error('ANEXO_EXCEDE_20MB');
 const a=p.body?.attachmentId?await api(t,'/messages/'+m.message_id+'/attachments/'+p.body.attachmentId):p.body;
 if(!a?.data)throw Error('ANEXO_SEM_CONTEUDO');const bytes=decodeBytes(a.data);if(bytes.length>20*1024*1024)throw Error('ANEXO_EXCEDE_20MB');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join(''),path=c.empresa_id+'/'+hash;
 let desc:any,pdfText="";try{
 if(/\.xml$/i.test(p.filename)){
 const raw=new TextDecoder().decode(bytes);if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('XML_COM_ENTIDADE_NAO_PERMITIDA');if(XMLValidator.validate(raw)!==true)throw Error('XML_INVALIDO');
 desc=parseNfe(new XMLParser({ignoreAttributes:false,parseTagValue:false,processEntities:false}).parse(raw),recipients);
 }else if(/\.pdf$/i.test(p.filename)||p.mimeType==='application/pdf'){
 const pdf=await getDocumentProxy(bytes,{isEvalSupported:false});try{if(pdf.numPages>50)throw Error('PDF_EXCEDE_50_PAGINAS');pdfText=(await extractText(pdf,{mergePages:true})).text;desc=parsePdfText(pdfText);}finally{await pdf.loadingTask.destroy();}
 }else desc={kind:'DOCUMENTO',issues:['TIPO_DOCUMENTAL_A_CLASSIFICAR']};
 }catch(e){desc={kind:'DOCUMENTO',issues:[e instanceof Error?e.message:'EXTRACAO_A_REVISAR']};}
 desc.pallet=classifyPalletDocument(desc,p.filename,headers.subject||'',pdfText);
 const csnAuthenticated=(full.payload?.headers||[]).find((header:any)=>String(header.name).toLowerCase()==='authentication-results');
 const csnTrusted=desc.kind!=='XML_NFE'||desc.issuer_cnpj!==CSN_FISCAL_BRANCH||
  /^mx\.google\.com\s*;/i.test(String(csnAuthenticated?.value||''))&&
  /\bdmarc=pass\b[^;]*\bheader\.from=csn\.com\.br\b/i.test(String(csnAuthenticated?.value||''));
 const decision=supplierDecision(desc,headers.from,csnTrusted?rules:[]);
 let candidates=[];if(desc.kind==='BOLETO'&&desc.invoice_number)candidates=ok(await db.from('gmail_hub_dossiers').select('metadata').eq('empresa_id',c.empresa_id).eq('metadata->>number',desc.invoice_number)).map((r:any)=>r.metadata);
 const match=matchDossier(desc,candidates,decision.supplier);
 const file=ok(await db.from('gmail_hub_files').select('id').eq('empresa_id',c.empresa_id).eq('hash',hash).maybeSingle());
 if(!file)ok(await db.storage.from('forte-gmail-central').upload(path,bytes,{contentType:p.mimeType||'application/octet-stream',upsert:true}));
 ok(await db.rpc('gmail_hub_intake_save',{p_empresa:c.empresa_id,p_owner:owner,p_data:{hash,storage_path:path,size_bytes:bytes.length,mime_type:p.mimeType,email:CENTRAL_EMAIL,message_id:m.message_id,part_id:part,thread_id:full.threadId,filename:p.filename,sender:headers.from||'',subject:headers.subject||'',gmail_date:full.internalDate?new Date(Number(full.internalDate)).toISOString():null,kind:desc.kind,metadata:desc,key:decision.allowed?match.key:null,allowed:decision.allowed,supplier_id:decision.supplier?.id||null,issues:[...new Set([...(desc.issues||[]),...(decision.issues||[]),...match.issues]) ]}}));imported++;
 }catch(e){failures.push('ANEXO '+p.partId+': '+(e instanceof Error?e.message:'FALHA_PROCESSAMENTO'));}}
 ok(await db.from('gmail_hub_messages').update({status:failures.length?'ERRO':'PROCESSADO',error:failures.length?failures.join(' | '):null,attempts:m.attempts+1}).eq('email',CENTRAL_EMAIL).eq('message_id',m.message_id));if(!failures.length)processed++;
 }catch(e){ok(await db.from('gmail_hub_messages').update({status:'ERRO',error:e instanceof Error?e.message:'FALHA_PROCESSAMENTO',attempts:m.attempts+1}).eq('email',CENTRAL_EMAIL).eq('message_id',m.message_id));}}
 // Complementary boleto arriving before XML can be linked later using the same strict evidence.
 let orphanQuery=db.from('gmail_hub_sources').select('id,metadata,supplier_id').eq('empresa_id',c.empresa_id).eq('allowed',true).eq('kind','BOLETO').is('dossier_id',null);if(selected&&selected.ids.length)orphanQuery=orphanQuery.in('message_id',selected.ids);const orphans=selected&&!selected.ids.length?[]:ok(await orphanQuery.limit(100));
 for(const source of orphans){if(Date.now()>deadline)break;const candidates=ok(await db.from('gmail_hub_dossiers').select('id,metadata').eq('empresa_id',c.empresa_id).eq('metadata->>number',source.metadata.invoice_number||''));const match=matchDossier(source.metadata,candidates.map((r:any)=>r.metadata),rules.find((r:any)=>r.id===source.supplier_id&&r.active));if(match.key){const d=candidates.find((r:any)=>r.metadata.key===match.key);ok(await db.from('gmail_hub_sources').update({dossier_id:d.id,issues:source.metadata.issues||[],updated_at:new Date().toISOString()}).eq('empresa_id',c.empresa_id).eq('id',source.id));}}
 if(target){await workerPatch({status:'SERVIDOR_CONECTADO',error:null});return {imported,found:selected.ids.length,processed,incomplete:selected.limited||processed<selected.ids.length};}
 let notificationError:string|null=null;
 if(c.topic&&(!c.watch_updated_at||Date.parse(c.watch_updated_at)<Date.now()-24*3600000||!c.watch_expires||Date.parse(c.watch_expires)<Date.now()+24*3600000)){try{const w=await api(t,'/watch',{topicName:c.topic,labelIds:['INBOX'],labelFilterBehavior:'INCLUDE'});await workerPatch({watch_expires:new Date(Number(w.expiration)).toISOString(),watch_updated_at:new Date().toISOString(),error:null});}catch{notificationError='NOTIFICACOES_GOOGLE_PENDENTES';}}
 if(!target&&Date.now()<deadline-15000){
  try{await autoSupplierDocuments(db,c.empresa_id);await implantationFiscalCards(db,c.empresa_id);}catch{console.warn('Anexos de fornecedor aguardam o próximo ciclo.');}
  if(Date.now()<deadline-15000)try{
   await autoCustomerDocuments(db,c.empresa_id,CENTRAL_EMAIL,path=>api(t,path),Date.now()-2*86400000);
  }catch{console.warn('Documentos de clientes na caixa fiscal aguardam o próximo ciclo.');}
 }
 await workerPatch({last_sync:new Date().toISOString(),status:'SERVIDOR_CONECTADO',error:notificationError});return {imported};
 }catch(e){await workerPatch({status:'ERRO',error:e.message});throw e;}finally{ok(await db.from('gmail_hub_config').update({lease_until:null,lease_owner:null}).eq('id',true).eq('lease_owner',owner));}}
Deno.serve(async req=>{
 const u=new URL(req.url),origin=req.headers.get('origin')||'',source=origins[origin],headers={'Access-Control-Allow-Origin':source?origin:'null','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store',Vary:'Origin'},reply=(x:any,s=200)=>Response.json(x,{status:s,headers});
 if(req.method==='OPTIONS')return new Response(null,{status:source?204:403,headers});
 try{
 if(u.pathname.endsWith('/callback')){
  if(req.method!=='GET')return reply({error:'Método inválido'},405);const state=u.searchParams.get('state')||'',code=u.searchParams.get('code');
  const pending=ok(await db.from('gmail_hub_oauth').delete().eq('state',state).gt('expires_at',new Date().toISOString()).select().maybeSingle());if(!pending)return reply({error:'Autorização expirada. Abra a conexão novamente no sistema.'},400);
  if(!code)return new Response('Autorização cancelada. Volte ao Forte Vendas e tente novamente.',{status:400});const c=await config(),s=await secrets();
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:c.client_id,client_secret:s.client_secret||env('GOOGLE_CLIENT_SECRET'),code,redirect_uri:callback,grant_type:'authorization_code',code_verifier:pending.verifier}),signal:AbortSignal.timeout(20000)}),j=await r.json();if(!r.ok||!j.access_token||!j.refresh_token)throw Error('Google não forneceu autorização permanente. Tente autorizar novamente.');
  const mailbox=pending.mailbox||CENTRAL_EMAIL;
  if(![CENTRAL_EMAIL,CUSTOMER_MAILBOX].includes(mailbox)||c?.empresa_id!==pending.empresa_id)throw Error('Autorização inválida.');
  const p=await api(j.access_token,'/profile');if(p.emailAddress.toLowerCase()!==mailbox)throw Error('Selecione somente '+mailbox);
  if(mailbox===CUSTOMER_MAILBOX){
   ok(await db.rpc('gmail_hub_supplier_refresh',{p_empresa:pending.empresa_id,p_value:j.refresh_token}));
   await patch({supplier_last_sync:null});
   return new Response('Gmail Entradas autorizado. Feche esta janela e volte à Implantação.',{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
  }
  ok(await db.rpc('gmail_hub_secret_save',{p_kind:'refresh',p_value:j.refresh_token}));await patch({status:'SERVIDOR_CONECTADO',history_id:p.historyId,history_page:null,backfill_done:false,backfill_page:null,error:null});EdgeRuntime.waitUntil(worker().catch(()=>{}));
  return new Response('Gmail autorizado no servidor. Você pode fechar esta janela e atualizar o painel da integração.',{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
 }
 if(u.pathname.endsWith('/push')){
  if(req.method!=='POST')return reply({error:'Método inválido'},405);const c=await config();if(!c?.push_email||!c.topic)return reply({error:'Notificações não configuradas'},503);
  const bearer=(req.headers.get('authorization')||'').replace(/^Bearer /i,'');let payload;
  try{({payload}=await jwtVerify(bearer,jwks,{issuer:['accounts.google.com','https://accounts.google.com'],audience:pushURL}));}catch{return reply({error:'OIDC inválido ou expirado'},401);}
  if(payload.email!==c.push_email||payload.email_verified!==true)return reply({error:'Notificação não autorizada'},401);
  if(Number(req.headers.get('content-length')||0)>32768)return reply({error:'Push excede o limite'},413);
  const raw=await req.text();if(raw.length>32768)return reply({error:'Push excede o limite'},413);
  let data;try{data=validatePush(JSON.parse(raw),c,CENTRAL_EMAIL);}catch{return reply({error:'Caixa, assinatura ou dados divergentes'},400);}
  ok(await db.from('gmail_hub_events').upsert({email:CENTRAL_EMAIL,history_id:data.historyId},{onConflict:'email,history_id',ignoreDuplicates:true}));await patch({last_push:new Date().toISOString()});EdgeRuntime.waitUntil(worker().catch(()=>{}));return reply({accepted:true});
 }
 if(req.method!=='POST')return reply({error:'Método inválido'},405);const body=await req.json();

 if(body.action==='TICK'){const s=await secrets();if(!s.worker_token||req.headers.get('x-forte-worker')!==s.worker_token)return reply({error:'Não autorizado'},401);return reply(await worker());}
 if(!source)return reply({error:'Origem não permitida'},403);
 const palletSearch=source.app==='vendas'&&body.action==='SEARCH_PALLET_INVOICE';
 const auth=req.headers.get('authorization')||'';let actor,empresa,actorProfile;
 if(source.app==='vendas'||source.app==='financeiro'){const client=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});const user=await client.auth.getUser();if(user.error||!user.data.user)return reply({error:'Entre no sistema'},401);const p=ok(await client.from('fc_perfis').select('*').eq('user_id',user.data.user.id).single());if(!p?.ativo||p.trocar_senha||p.status_aprovacao!=='APROVADO'||!((palletSearch||['MASTER','ADMINISTRADOR'].includes(p.perfil))||(source.app==='financeiro'&&(p.permissoes?.financeiro===true||p.permissoes?.FINANCEIRO===true))))return reply({error:'Acesso administrativo necessário'},403);const grant=ok(await db.rpc('access_module_context',{p_user:user.data.user.id,p_app:source.app}));if(!grant.allowed||(!grant.isAdmin&&!palletSearch))return reply({error:'Aprovação administrativa neste módulo é necessária'},403);if(palletSearch&&!['MASTER','ADMINISTRADOR'].includes(grant.role)&&(!['OPERADOR_GERAL','VENDEDOR_INTERNO'].includes(grant.role)||!(p.permissoes?.vendas===true||p.permissoes?.['carga-direta']===true||p.permissoes?.['VENDAS E COMPRAS']?.editar===true)))return reply({error:'Sem permissão para editar esta OS em Vendas e Compras.'},403);actor=user.data.user.id;empresa=p.empresa_id;actorProfile={...p,user_id:actor,perfil:grant.role||p.perfil};
 }else{const r=await fetch('https://'+source.project+'.supabase.co/functions/v1/access-invites',{method:'POST',headers:{Origin:origin,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({app:source.app,action:'AUTHORIZE_CONFIG'}),signal:AbortSignal.timeout(15000)});const a=await r.json();if(!r.ok||!a.authorized)return reply({error:'Acesso master necessário'},403);actor=a.actor;empresa=(await config())?.empresa_id;}
 let c=await config();if(c&&c.empresa_id!==empresa)return reply({error:'Integração de outra empresa'},403);
 if(body.action==='CONFIGURE'){if(source.app!=='vendas')throw Error('Configure a conta central no Vendas.');const clientId=String(body.client_id||'').trim(),topic=String(body.topic||'').trim(),pushEmail=String(body.push_email||'').trim();if(!/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(clientId))throw Error('Client ID Google inválido');if(topic&&!/^projects\/[a-z0-9-]+\/topics\/[a-zA-Z0-9_.~-]+$/.test(topic))throw Error('Tópico Pub/Sub inválido');if(Boolean(topic)!==Boolean(pushEmail))throw Error('Informe tópico e conta de serviço juntos.');if(topic&&!topic.endsWith('/topics/forte-gmail-central'))throw Error('Selecione o tópico forte-gmail-central.');if(pushEmail&&!/^[^@]+@[^@]+\.iam\.gserviceaccount\.com$/.test(pushEmail))throw Error('Conta de serviço Pub/Sub inválida');if(c&&c.client_id!==clientId&&c.refresh_secret_id)throw Error('Client ID de uma conexão ativa não pode ser substituído.');ok(await db.from('gmail_hub_config').upsert({id:true,empresa_id:empresa,client_id:clientId,topic:topic||null,push_email:pushEmail||null,...(c?.topic!==topic||c?.push_email!==pushEmail?{watch_expires:null,last_push:null,watch_updated_at:null}:{}),error:null}));if(body.client_secret)ok(await db.rpc('gmail_hub_secret_save',{p_kind:'client',p_value:String(body.client_secret)}));return reply({message:'Configuração salva. Autorize a conta central para continuar.'});}
 if(body.action==='STATUS'){const s=await secrets();const pendingCount=await db.from('gmail_hub_messages').select('message_id',{count:'exact',head:true}).in('status',['PENDENTE','ERRO']);const counts=await db.from('gmail_hub_sources').select('id',{count:'exact',head:true}).eq('empresa_id',empresa);return reply({email:CENTRAL_EMAIL,status:c?.status||'CONFIGURACAO_PENDENTE',client_id:c?.client_id||'',secret_configured:Boolean(s.client_secret||env('GOOGLE_CLIENT_SECRET')),server_authorized:Boolean(c?.refresh_secret_id&&c?.status==='SERVIDOR_CONECTADO'),credentials_configured:Boolean(c?.refresh_secret_id),notifications_configured:Boolean(c?.topic&&c?.push_email),notifications_verified:pushReady(c||{}),watch_expires:c?.watch_expires,last_push:c?.last_push,last_sync:c?.last_sync,error:c?.error,documents:counts.count||0,pending_messages:pendingCount.count||0,callback,push_url:pushURL,topic:c?.topic||'',push_email:c?.push_email||''});}
 if(!c)throw Error('Configure o Client ID da conta central.');
 if(source.app==='financeiro'&&['CONNECT','SYNC'].includes(body.action))return reply({error:'Ação exige administrador Vendas'},403);
 if(['CONNECT','CONNECT_CUSTOMER_MAILBOX'].includes(body.action)){
  const secondary=body.action==='CONNECT_CUSTOMER_MAILBOX';
  if(secondary&&source.app!=='vendas')return reply({error:'Conexão disponível na administração de Vendas.'},403);
  const mailbox=secondary?CUSTOMER_MAILBOX:CENTRAL_EMAIL;
  const s=await secrets();if(!s.client_secret&&!env('GOOGLE_CLIENT_SECRET'))throw Error('Salve a chave secreta Google no campo protegido da integração.');const state=crypto.randomUUID()+crypto.randomUUID(),verifier=crypto.randomUUID()+crypto.randomUUID(),challenge=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');ok(await db.from('gmail_hub_oauth').insert({state,empresa_id:empresa,actor,origin,verifier,mailbox,expires_at:new Date(Date.now()+10*60000).toISOString()}));const q=new URLSearchParams({client_id:c.client_id,redirect_uri:callback,response_type:'code',scope:secondary?'https://www.googleapis.com/auth/gmail.readonly':'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send',access_type:'offline',prompt:'consent',login_hint:mailbox,state,code_challenge:challenge,code_challenge_method:'S256'});return reply({url:'https://accounts.google.com/o/oauth2/v2/auth?'+q});}
 if(['SYNC_CIPLAN_PORTAL','SYNC_SUPPLIER_INTAKE'].includes(body.action)){
  if(source.app!=='vendas'||!actorProfile||!['MASTER','ADMINISTRADOR'].includes(actorProfile.perfil))return reply({error:'Importação restrita à administração de Vendas.'},403);
  const scoped=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const permission=await scoped.rpc('fc_operacao_autorizada');
  if(permission.error||permission.data!==true)return reply({error:'Acesso operacional não autorizado.'},403);
  if(body.action==='SYNC_SUPPLIER_INTAKE'){
   const row=ok(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single());
   const contacts=supplierContacts(row.estado);
   const errors:string[]=[];
   let entries=supplierRecordedReturns(row.estado,contacts), confirmations:any[]=[],incomplete=false;
   const inbox=await db.from('whatsapp_inbox_state').select('estado').eq('empresa_id',empresa).maybeSingle();
   if(inbox.error)errors.push('WhatsApp Business indisponível.');
   else entries=entries.concat(supplierWhatsappIntake(inbox.data?.estado||{},contacts));
   try{
    const t=await token(c),profile=await api(t,'/profile');
    if(String(profile.emailAddress).toLowerCase()!==CENTRAL_EMAIL)throw Error('CONTA_GOOGLE_DIVERGENTE');
    const queries=[ciplanMailQuery+' newer_than:1d','from:'+VOTORANTIM_SENDER+' subject:"Confirmação de Pedido" newer_than:7d -in:spam -in:trash',...supplierIntakeQueries(contacts)];
    const pages=await Promise.allSettled(queries.map(q=>api(t,'/messages?'+new URLSearchParams({q,maxResults:'30'}))));
    const ids=[...new Set(pages.flatMap(page=>page.status==='fulfilled'?(page.value.messages||[]).map((m:any)=>String(m.id)):[]))];
    incomplete=ids.length>75||pages.some(page=>page.status==='rejected'||page.value.nextPageToken);
    for(let start=0;start<Math.min(ids.length,75);start+=8){
     const batch=await Promise.allSettled(ids.slice(start,Math.min(start+8,75)).map(id=>api(t,'/messages/'+encodeURIComponent(id)+'?format=full')));
     for(const item of batch){
      if(item.status==='rejected'){incomplete=true;continue;}
      const ciplan=readCiplanPortalMail(item.value);
      if(ciplan)confirmations.push(ciplan);
      else entries.push(...await supplierIntakeFromThread(t,item.value,contacts));
     }
    }
   }catch{errors.push('Gmail fiscal indisponível.');}
   confirmations.sort((a,b)=>a.receivedAt.localeCompare(b.receivedAt));
   const ciplanCount=await stageCiplanOrders(empresa,confirmations);
   const primaryCount=await stageSupplierIntake(empresa,entries);
   const [attached,secondary]=await Promise.all([
    autoSupplierDocuments(db,empresa).catch(()=>{errors.push('Os anexos fiscais serão consultados novamente.');return 0;}),
    scanCustomerMailbox(c).catch(error=>{errors.push(error.message);return {imported:0,status:'AUTORIZACAO_PENDENTE',incomplete:false};})
   ]);
   const fiscalCards=await implantationFiscalCards(db,empresa).catch(()=>{errors.push('A identificação das notas em Implantação será consultada novamente.');return null;});
   if(c.refresh_secret_id&&c.status!=='ERRO')EdgeRuntime.waitUntil(worker().catch(()=>{}));
   return reply({imported:ciplanCount+primaryCount+attached+secondary.imported,incomplete:incomplete||secondary.incomplete,warnings:errors,fiscalCards,
    customerMailbox:{email:CUSTOMER_MAILBOX,authorized:Boolean(c.supplier_refresh_secret_id)&&secondary.status!=='AUTORIZACAO_PENDENTE',status:secondary.status}});
  }
  const t=await token(c),profile=await api(t,'/profile');
  if(String(profile.emailAddress).toLowerCase()!==CENTRAL_EMAIL)throw Error('CONTA_GOOGLE_DIVERGENTE');
  const list=await api(t,'/messages?'+new URLSearchParams({q:ciplanMailQuery+' newer_than:1d',maxResults:'50'}));
  const messages=list.messages||[],confirmations=[];
  for(let i=0;i<messages.length;i+=5){
   const batch=await Promise.all(messages.slice(i,i+5).map(async(m:any)=>readCiplanPortalMail(
    await api(t,'/messages/'+encodeURIComponent(m.id)+'?format=full'))));
   confirmations.push(...batch.filter(Boolean));
  }
  confirmations.sort((a:any,b:any)=>a.receivedAt.localeCompare(b.receivedAt));
  return reply({imported:await stageCiplanOrders(empresa,confirmations),incomplete:Boolean(list.nextPageToken)});
 }
 if(['SEARCH_ORDER_CONFIRMATION','LINK_ORDER_CONFIRMATION'].includes(body.action)){
  if(source.app!=='vendas'||!actorProfile||!['MASTER','ADMINISTRADOR'].includes(actorProfile.perfil))return reply({error:'Conferência restrita à administração de Vendas.'},403);
  const scoped=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const permission=await scoped.rpc('fc_operacao_autorizada');if(permission.error||permission.data!==true)return reply({error:'Acesso operacional não autorizado.'},403);
  const row=ok(await db.from('fc_app_state').select('estado,versao').eq('empresa_id',empresa).single());
  const order=(row.estado.comprasFornecedor||[]).find((o:any)=>o.id===body.orderId);
  const load=(row.estado.cargas||[]).find((l:any)=>l.id===order?.cargaId||l.compraFornecedorId===order?.id);
  if(!order||!load||order.numeroPedidoFornecedor||load.numeroPedidoFornecedor||load.finalizadaEm||/CANCELAD|EXCLUID|FINALIZAD/i.test(String(order.status))||load.status==='CANCELADA')throw Error('OS indisponível ou já confirmada. Atualize a tela.');
  const ciplan=order.fornecedorId==='f-ciplan';
  if(!ciplan&&body.action==='LINK_ORDER_CONFIRMATION')throw Error('Confira o número e grave o retorno no formulário da OS.');
  const supplier=(row.estado.fornecedores||[]).find((f:any)=>f.id===order.fornecedorId);
  const registeredEmail=String(supplier?.emailPedidos||supplier?.email||'').trim().toLowerCase();
  if(!ciplan&&!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(registeredEmail))throw Error('Cadastre o e-mail do fornecedor para pesquisar seus retornos.');
  const created=Date.parse(order.criadaEm);if(!Number.isFinite(created))throw Error('A OS não possui data de criação válida.');
  const t=await token(c),profile=await api(t,'/profile');if(String(profile.emailAddress).toLowerCase()!==CENTRAL_EMAIL)throw Error('CONTA_GOOGLE_DIVERGENTE');
  const senderQuery=ciplan?'from:BR_Svc_RelaySAP@ciplan.com.br subject:"Ciplan - Pedido de Venda"':'from:'+registeredEmail+' "'+order.numero+'"';
  const q=new URLSearchParams({q:senderQuery+' after:'+Math.floor(created/1000)+' -in:spam -in:trash -in:sent',maxResults:'50'});
  const list=await api(t,'/messages?'+q);
  if(list.nextPageToken)throw Error('Muitas confirmações no período. Revise a OS manualmente para evitar vínculo incorreto.');
  const candidates=[];
  const messages=(list.messages||[]).slice(0,50);
  for(let start=0;start<messages.length;start+=5){
   const batch=await Promise.all(messages.slice(start,start+5).map(async(m:any)=>{
    const full=await api(t,'/messages/'+encodeURIComponent(m.id)+'?format=full');
    const h=Object.fromEntries((full.payload?.headers||[]).map((v:any)=>[String(v.name).toLowerCase(),v.value]));
    if(!full.internalDate||!Number.isFinite(Number(full.internalDate)))return null;
    const receivedAt=new Date(Number(full.internalDate)).toISOString(),parts:any[]=[];
    function collect(part:any){if(!part)return;if(!part.filename&&['text/plain','text/html'].includes(part.mimeType)&&part.body?.data&&part.body.data.length<=500000)parts.push(part);for(const child of part.parts||[])collect(child);}
    collect(full.payload);parts.sort((a,b)=>Number(b.mimeType==='text/plain')-Number(a.mimeType==='text/plain'));
    if(!ciplan){
     const from=String(h.from||'').match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0]?.toLowerCase();
     if(from!==registeredEmail||Number(full.internalDate)<created)return null;
     const plain=parts.filter(part=>part.mimeType==='text/plain');
     const message=[h.subject,...(plain.length?plain:parts).map(part=>new TextDecoder().decode(decodeBytes(part.body.data)).replace(/<[^>]+>/g,' '))].join('\n').slice(0,12000);
     const numero=supplierNumberInReturn(message,order.numero);
     return numero?{numero,messageId:full.id,receivedAt,excerpt:message.slice(0,700),requiresReview:true}:null;
    }
    for(const part of parts){const parsed=parseCiplan({subject:h.subject,from:h.from,body:new TextDecoder().decode(decodeBytes(part.body.data)),receivedAt,messageId:full.id});if(parsed)return parsed;}
    return null;
   }));candidates.push(...batch);
  }
  const matches=ciplan?safeCandidates(row.estado,order,candidates):candidates.filter(Boolean);
  if(body.action==='SEARCH_ORDER_CONFIRMATION')return reply({candidates:matches,unverified:['Preço','Expedição','Destino/CNPJ de entrega'],mailbox:CENTRAL_EMAIL});
  // Reconsulta o Gmail e a OS no servidor antes da gravação; jamais aceita o número digitado como evidência automática.
  if(matches.length!==1||matches[0].messageId!==body.messageId)throw Error('Confirmação ambígua, alterada ou não localizada. Pesquise novamente; nada foi vinculado.');
  const match=matches[0],evidence='GMAIL '+CENTRAL_EMAIL+' | mensagem '+match.messageId+' | '+match.subject+' | '+match.receivedAt+' | produtos, quantidades, prazo e frete conferidos; valores, expedição e destino não informados.';
  const out=applyWorkflow(row.estado,{action:'OFFICIAL_CONFIRM',requestId:crypto.randomUUID(),id:order.id,numeroPedidoFornecedor:match.numero,evidencia:evidence},actorProfile,{id:crypto.randomUUID(),at:new Date().toISOString()});
  const saved=await db.rpc('fc_gravar_workflow',{p_empresa:empresa,p_actor:actor,p_versao:row.versao,p_estado:out.state});
  if(saved.error||saved.data!==row.versao+1)return reply({error:'Dados alterados durante a consulta. Atualize e pesquise novamente.'},409);
  return reply({ok:true,numero:match.numero,...out.result});
 }
 if(body.action==='PREVIEW_SUPPLIER_INVOICE'){
  if(source.app!=='vendas'||!actorProfile||!['MASTER','ADMINISTRADOR'].includes(actorProfile.perfil))return reply({error:'Consulta restrita à administração de Vendas.'},403);
  const scoped=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const permission=await scoped.rpc('fc_operacao_autorizada');if(permission.error||permission.data!==true)return reply({error:'Acesso operacional não autorizado.'},403);
  const state=ok(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
  const number=String(body.numeroPedidoFornecedor||'').trim();if(!/^[A-Za-z0-9][A-Za-z0-9 .\/-]{1,39}$/.test(number))throw Error('Informe o número oficial do pedido.');
  // A confirmação comercial pode chegar antes do XML e sem anexos.
  // Não a converta em NF, não vincule documentos e não adivinhe CNPJ ou SKU.
  let orderConfirmation:any=null,confirmationWarning='';
  const selected=(state.fornecedores||[]).find((f:any)=>f.id===body.fornecedorId&&f.ativo!==false);
  if(selected&&/VOTORANTIM|ITA[ÚU]|TOCANTINS/i.test(String(selected.nome||''))&&/^\d{2,40}$/.test(number)){
   try{
    const t=await token(c),profile=await api(t,'/profile');
    if(String(profile.emailAddress).toLowerCase()!==CENTRAL_EMAIL)throw Error('CONTA_GOOGLE_DIVERGENTE');
    const q=new URLSearchParams({q:'from:VC-CRC-VotorantimCimentos@vcimentos.com subject:"Confirmação de Pedido" "'+number+'" -in:spam -in:trash -in:sent',maxResults:'10'});
    const list=await api(t,'/messages?'+q);
    const candidates:any[]=[];
    for(const m of (list.messages||[]).slice(0,10)){
     const full=await api(t,'/messages/'+encodeURIComponent(m.id)+'?format=full');
     const h=Object.fromEntries((full.payload?.headers||[]).map((v:any)=>[String(v.name).toLowerCase(),String(v.value||'')]));
     const sender=String(h.from||'').match(/<([^<>]+)>/)?.[1]||String(h.from||'');
     if(sender.trim().toLowerCase()!=='vc-crc-votorantimcimentos@vcimentos.com'||String(h.subject||'').trim().toLowerCase()!=='confirmação de pedido')continue;
     const parts:string[]=[];
     function collectConfirmation(part:any){if(!part)return;if(!part.filename&&part.mimeType==='text/plain'&&part.body?.data&&part.body.data.length<=500000)parts.push(new TextDecoder().decode(decodeBytes(part.body.data)));for(const child of part.parts||[])collectConfirmation(child);}
     collectConfirmation(full.payload);
     for(const raw of parts){
      const ref=raw.match(/pedido de compra\s*n[º°o.]?\s*(\d+)\s+foi gerado/i)?.[1];
      const buyer=raw.match(/Raz[aã]o Social\s*-\s*([^\r\n]+)/i)?.[1]?.trim();
      if(ref!==number||!buyer||!/^FORTE\s+ATACAREJO\s+LTDA\.?$/i.test(buyer))continue;
      const items=[...raw.matchAll(/Quantidade:\s*([^\r\n]+)\r?\n\s*Descri[cç][aã]o do Produto:\s*([^\r\n]+)/gi)].map(x=>({quantity:x[1].trim().slice(0,80),description:x[2].trim().slice(0,200)}));
      const field=(re:RegExp)=>raw.match(re)?.[1]?.trim().slice(0,160)||'';
      candidates.push({number,buyer,items,payment:field(/Condi[cç][aã]o de Pagamento:\s*([^\r\n]+)/i),loading:field(/Previs[aã]o de Carregamento[^\r\n:]*:\s*([^\r\n]+)/i),origin:field(/Entrega por:\s*([^\r\n]+)/i),freight:field(/Incoterms:\s*([^\r\n]+)/i),messageId:full.id,mailbox:CENTRAL_EMAIL});
      break;
     }
    }
    if(candidates.length===1&&!list.nextPageToken)orderConfirmation=candidates[0];
    else if(candidates.length>1||list.nextPageToken)confirmationWarning='Mais de uma confirmação possível. Confira o Gmail antes de vincular.';
   }catch{confirmationWarning='Não foi possível consultar a confirmação comercial no Gmail.';}
  }
  // CIPLAN already has a strict, separately tested confirmation parser.
  if(selected&&selected.id==='f-ciplan'&&/^\d{5,20}$/.test(number)){
   try{
    const t=await token(c),profile=await api(t,'/profile');
    if(String(profile.emailAddress).toLowerCase()!==CENTRAL_EMAIL)throw Error('CONTA_GOOGLE_DIVERGENTE');
    const q=new URLSearchParams({q:'from:BR_Svc_RelaySAP@ciplan.com.br subject:"Ciplan - Pedido de Venda '+number+'" -in:spam -in:trash -in:sent',maxResults:'10'});
    const list=await api(t,'/messages?'+q);
    const candidates:any[]=[];
    for(const m of (list.messages||[]).slice(0,10)){
     const full=await api(t,'/messages/'+encodeURIComponent(m.id)+'?format=full');
     const h=Object.fromEntries((full.payload?.headers||[]).map((v:any)=>[String(v.name).toLowerCase(),String(v.value||'')]));
     if(!full.internalDate||!Number.isFinite(Number(full.internalDate)))continue;
     const parts:string[]=[];
     function collectCiplan(part:any){if(!part)return;if(!part.filename&&['text/plain','text/html'].includes(part.mimeType)&&part.body?.data&&part.body.data.length<=500000)parts.push(new TextDecoder().decode(decodeBytes(part.body.data)));for(const child of part.parts||[])collectCiplan(child);}
     collectCiplan(full.payload);
     for(const raw of parts){
      const plain=raw.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ');
      if(!/\bFORTE\s+ATACAREJO\s+LTDA\b/i.test(plain))continue;
      const parsed=parseCiplan({subject:h.subject,from:h.from,body:raw,receivedAt:new Date(Number(full.internalDate)).toISOString(),messageId:full.id});
      if(!parsed||parsed.numero!==number)continue;
      candidates.push({number,buyer:'FORTE ATACAREJO LTDA',items:parsed.itens.map((i:any)=>({quantity:String(i.qtd)+' SC',description:i.produto})),payment:parsed.prazo+' dias',origin:'',loading:'',freight:parsed.frete,messageId:parsed.messageId,mailbox:CENTRAL_EMAIL});
      break;
     }
    }
    if(candidates.length===1&&!list.nextPageToken)orderConfirmation=candidates[0];
    else if(candidates.length>1||list.nextPageToken)confirmationWarning='Mais de uma confirmação possível. Confira o Gmail antes de vincular.';
   }catch{confirmationWarning='Não foi possível consultar a confirmação comercial CIPLAN no Gmail.';}
  }
  const cnpj=(v:any)=>String(v||'').replace(/\D/g,'');
  const suppliers=(state.fornecedores||[]).filter((f:any)=>f.ativo!==false&&(!body.fornecedorId||f.id===body.fornecedorId)&&validCnpj(cnpj(f.cnpj)));
  const units=(state.unidades||[]).filter((u:any)=>(!body.unidadeId||u.id===body.unidadeId)&&validCnpj(cnpj(u.cnpj)));
  const rules=ok(await db.from('gmail_hub_supplier_rules').select('*').eq('empresa_id',empresa).eq('active',true)).filter((r:any)=>suppliers.some((f:any)=>cnpj(f.cnpj)===cnpj(r.cnpj)));
  const pairs=suppliers.filter((f:any)=>rules.some((r:any)=>cnpj(r.cnpj)===cnpj(f.cnpj))).flatMap((f:any)=>units.filter((u:any)=>buyerAllowedForSupplier(f.id,u)).map((u:any)=>({number,issuer:cnpj(f.cnpj),buyer:cnpj(u.cnpj),fornecedorId:f.id,unidadeId:u.id,products:supplierProducts(state,f.id)})));
  if(!pairs.length){if(orderConfirmation)return reply({status:'NOT_FOUND',orderConfirmation,confirmationWarning:'Confirme a unidade compradora e a homologação fiscal do fornecedor antes de consultar a NF.'});throw Error('Nenhum fornecedor homologado ou unidade compradora válida para a consulta.');}
  const read=async()=>discoverSupplierInvoice(await loadSupplierInvoiceSources(db,empresa,number),pairs);

  let preview=await read(),incomplete=false;
  if(preview.status==='NOT_FOUND'||preview.costMismatch){
   try{
  const queries=orderDocumentQueries({references:supplierInvoiceReferences(number),senders:rules.flatMap((r:any)=>r.senders||[]),domains:rules.flatMap((r:any)=>r.domains||[]),createdAt:new Date(Date.now()-30*86400000).toISOString()});
    const result=await worker({empresa,queries});
    if(result.busy){if(!orderConfirmation)return reply({error:'Central Gmail ocupada. Tente novamente.'},409);throw Error('Central Gmail ocupada. Tente novamente.');}
    if(result.pending){if(!orderConfirmation)return reply({error:'Autorize a conta Google da central Gmail antes de consultar.'},400);throw Error('Autorize a conta Google da central Gmail antes de consultar.');}
    preview=await read();
    incomplete=!!result.incomplete&&preview.status==='NOT_FOUND';
   }catch(e){
    if(!orderConfirmation)throw e;
    // Uma falha fiscal não apaga uma confirmação comercial já verificada.
    incomplete=true;
    confirmationWarning='Confirmação localizada; consulta fiscal indisponível ou parcial. Repita após o faturamento.';
    return reply({status:'NOT_FOUND',documents:[],incomplete,orderConfirmation,confirmationWarning});
   }
  }
  const buyer=pairs.find((p:any)=>p.fornecedorId===preview.fornecedorId&&p.unidadeId===preview.unidadeId)?.buyer;
  const documents=preview.dossierId?ok(await db.from('gmail_hub_sources').select('id,filename,kind,metadata').eq('empresa_id',empresa).eq('allowed',true).eq('dossier_id',preview.dossierId).in('kind',['XML_NFE','DANFE','BOLETO']).limit(100)).filter((d:any)=>d.kind==='XML_NFE'?d.id===preview.sourceId:d.kind==='DANFE'?d.metadata?.key===preview.key:d.metadata?.valid===true&&String(d.metadata?.payer_cnpj)===buyer&&preview.installments?.some((i:any)=>i.due===d.metadata?.due&&i.amount_cents===d.metadata?.amount_cents)).map((d:any)=>({kind:d.kind,filename:d.filename})):[];
  return reply({...preview,documents,incomplete,orderConfirmation,confirmationWarning});
 }
 if(['SEARCH_CUSTOMER_DOCUMENTS','READ_CUSTOMER_DOCUMENT'].includes(body.action)){
  if(source.app!=='vendas'||!actorProfile||!['MASTER','ADMINISTRADOR'].includes(actorProfile.perfil))return reply({error:'Consulta restrita à administração de Vendas.'},403);
  const scoped=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const permission=await scoped.rpc('fc_operacao_autorizada');if(permission.error||permission.data!==true)return reply({error:'Acesso operacional não autorizado.'},403);
  const state=ok(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
  const scope=customerDocumentScope(state,body.cargaId,body.vendaId);
  const t=await token(c),profile=await api(t,'/profile');
  if(String(profile.emailAddress).toLowerCase()!==CENTRAL_EMAIL)throw Error('CONTA_GOOGLE_DIVERGENTE');
  const maxBytes=5*1024*1024;
  const activeMessage=(full:any)=>full.internalDate&&Number(full.internalDate)>=scope.created&&
   !full.labelIds?.some((v:string)=>['DRAFT','SPAM','TRASH'].includes(v));
  const eligible=(part:any)=>part.partId!=null&&Number(part.body?.size)<=maxBytes&&
   (/\.pdf$/i.test(part.filename)||part.mimeType==='application/pdf');
  async function inspect(messageId:string,part:any){
   const input=part.body.attachmentId?await api(t,'/messages/'+messageId+'/attachments/'+encodeURIComponent(part.body.attachmentId)):part.body;
   if(!input?.data||input.data.length>Math.ceil(maxBytes/3)*4)return null;
   const bytes=decodeBytes(input.data);
   if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')return null;
   const pdf=await getDocumentProxy(bytes,{isEvalSupported:false});
   try{
    if(pdf.numPages>25)return null;
    const result=classifyCustomerPdf((await extractText(pdf,{mergePages:true})).text,scope);
    return result?{result,data:input.data}:null;
   }finally{await pdf.loadingTask.destroy();}
  }
  if(body.action==='READ_CUSTOMER_DOCUMENT'){
   const messageId=String(body.messageId||''),partId=String(body.partId??'');
   if(!/^[a-f0-9]{10,40}$/i.test(messageId)||!/^\d*(?:\.\d+)*$/.test(partId)||partId.length>80)throw Error('Documento não localizado.');
   const full=await api(t,'/messages/'+messageId+'?format=full');
   const part=activeMessage(full)&&partsOf(full.payload).find((p:any)=>p.partId===partId&&eligible(p));
   const inspected=part&&await inspect(messageId,part);
   if(!inspected)throw Error('Não foi possível confirmar que o documento pertence ao cliente desta venda.');
   return reply({filename:part.filename,categoria:inspected.result.categoria,contentBase64:inspected.data});
  }
  const pages=await Promise.all(customerDocumentQueries(scope)
   .map(q=>api(t,'/messages?'+new URLSearchParams({q,maxResults:'10'}))));
  const selection=selectSearchMessages(pages,20),matches=[],identities=new Set();
  const deadline=Date.now()+42000;
  let incomplete=selection.limited,inspectedCount=0;
  for(const messageId of selection.ids){
   if(Date.now()>deadline||inspectedCount>=20){incomplete=true;break;}
   const full=await api(t,'/messages/'+messageId+'?format=full');
   if(!activeMessage(full))continue;
   for(const part of partsOf(full.payload).filter(eligible)){
    if(Date.now()>deadline||inspectedCount>=20){incomplete=true;break;}
    inspectedCount++;
    try{
     const inspected=await inspect(messageId,part);
     if(!inspected||identities.has(inspected.result.identity))continue;
     const {identity,...details}=inspected.result;
     identities.add(identity);
     matches.push({messageId,partId:part.partId,filename:part.filename,receivedAt:new Date(Number(full.internalDate)).toISOString(),...details});
    }catch{incomplete=true;}
   }
  }
  return reply({matches,incomplete});
 }
 if(body.action==='SEARCH_PALLET_INVOICE'){
  if(!palletSearch||!actorProfile)return reply({error:'Busca disponível no Forte Gestão.'},403);
  const scoped=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const permission=await scoped.rpc('fc_operacao_autorizada');
  if(permission.error||permission.data!==true)return reply({error:'Acesso operacional não autorizado.'},403);
  const readState=async()=>ok(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
  const state=await readState();
  const load=body.cargaId&&(state.cargas||[]).find((item:any)=>item.id===body.cargaId&&item.numeroOS&&item.status!=='CANCELADA');
  const entry=!body.cargaId&&body.reservationId&&reservationRecords(state).find(({entry})=>entry.id===body.reservationId)?.entry;
  if(!load&&(!entry?.os||entry.cargaId||resolveSupplierIntake(state,entry)||officialNumberConflict(state,entry.numero))){
   return reply({error:'Abra uma OS disponível na Implantação ou no dossiê.'},404);
  }
  const documents=(current:any)=>(current.documentos||[]).filter((doc:any)=>doc.cargaId===load.id&&
   doc.categoria==='NF PALLETS'&&['RECEBIDO','VALIDADO'].includes(doc.validationStatus)&&(doc.storagePath||doc.gmailSourceId));
  const collect=async()=>{
   if(entry){
    const fiscal=(await implantationFiscalCards(db,empresa,entry.id))[entry.id];
    return {numbers:fiscal?.palletNumbers||[],fiscal,waitingForSave:true};
   }
   await autoSupplierDocuments(db,empresa,load.id,{onlyPallets:true});
   return {numbers:[...new Set(documents(await readState()).map((doc:any)=>doc.numeroNotaFiscal).filter(Boolean))],waitingForSave:false};
  };
  const cached=await collect();
  if(cached.numbers.length)return reply(cached);
  const order=load&&(state.comprasFornecedor||[]).find((o:any)=>o.id===load.compraFornecedorId||o.cargaId===load.id);
  const supplierId=entry?.fornecedorId||load?.fornecedorId||order?.fornecedorId;
  const supplier=(state.fornecedores||[]).find((f:any)=>f.id===supplierId);
  const issuer=String(order?.fornecedorSnapshot?.cnpj||supplier?.cnpj||'').replace(/\D/g,'');
  const refs=[entry?.os,entry?.numero,load?.numeroOS,load?.numeroPedidoFornecedor,order?.numeroPedidoFornecedor,
   ...((entry?.fiscalGmail?.palletNumbers)||[]),...((entry?.fiscalGmail?.numbers)||[]),
   ...(load?(state.documentos||[]).filter((d:any)=>d.cargaId===load.id&&['XML NF','PDF NF','NF PALLETS'].includes(d.categoria))
    .flatMap((d:any)=>[d.numeroNotaFiscal,d.chaveNfe]):[])];
  const references=[...new Set<string>(refs.filter(Boolean).map((v:any)=>String(v).trim())
   .filter((v:string)=>/^[A-Za-z0-9][A-Za-z0-9 /.-]{1,49}$/.test(v)).flatMap((v:string)=>/^0+\d+$/.test(v)?[v,v.replace(/^0+(?=\d)/,'')]:[v]))].slice(0,24);
  if(!references.length)throw Error('Informe o número do pedido para localizar a nota de paletes.');
  const date=Date.parse(entry?.receivedAt||order?.criadaEm||load?.criadaEm||load?.criadoEm);
  const start=new Date((Number.isFinite(date)?date:Date.now())-14*86400000);
  const query='after:'+Math.floor(start.getTime()/1000)+' has:attachment -in:spam -in:trash -in:drafts {'+references.map(v=>'"'+v+'"').join(' ')+'}';
  const rules=ok(await db.from('gmail_hub_supplier_rules').select('senders,domains').eq('empresa_id',empresa).eq('cnpj',issuer).eq('active',true));
  const senders=rules.flatMap((r:any)=>r.senders||[]),domains=rules.flatMap((r:any)=>r.domains||[]);
  const queries=[query,...(senders.length||domains.length?orderDocumentQueries({references,senders,domains,createdAt:start.toISOString()}):[])];
  const result=await worker({empresa,queries,cargaId:load?.id||entry.id});
  if(result.busy)return reply({error:'Gmail fiscal em atualização. Tente buscar a NF de paletes novamente em instantes.'},409);
  if(result.pending)return reply({error:'O Gmail Fiscal precisa ser autorizado.'},400);
  return reply({...await collect(),incomplete:Boolean(result.incomplete)});
 }
 if(body.action==='SEARCH_OS_DOCUMENTS'){
  if(source.app!=='vendas'||!actorProfile||!['MASTER','ADMINISTRADOR'].includes(actorProfile.perfil))return reply({error:'Consulta de documentos restrita à administração de Vendas.'},403);
  const scoped=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const permission=await scoped.rpc('fc_operacao_autorizada');if(permission.error||permission.data!==true)return reply({error:'Acesso operacional não autorizado.'},403);
  const state=ok(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
  const load=(state.cargas||[]).find((x:any)=>x.id===body.cargaId&&x.numeroOS&&x.status!=='CANCELADA');
  if(!load)throw Error('OS não localizada.');
  const order=(state.comprasFornecedor||[]).find((o:any)=>o.id===load.compraFornecedorId||o.cargaId===load.id);
  const supplier=(state.fornecedores||[]).find((f:any)=>f.id===(order?.fornecedorId||load.fornecedorId));
  const issuer=String(order?.fornecedorSnapshot?.cnpj||load.fornecedorSnapshot?.cnpj||supplier?.cnpj||'').replace(/\D/g,'');
  const ownDocuments=(current:any)=>(current.documentos||[]).filter((d:any)=>d.cargaId===load.id&&
   ['XML NF','PDF NF','NF FORNECEDOR','NF PALLETS','BOLETO FORNECEDOR','BOLETO CLIENTE','NF VENDA PDF','COMPROVANTE PAGAMENTO CLIENTE','RECIBO A RECEBER','COMPROVANTE FRETE','COMPROVANTE ENTREGA'].includes(d.categoria)&&d.validationStatus!=='REJEITADO');
  const before=new Set(ownDocuments(state).map((d:any)=>d.id));
  const refs=[load.numeroOS,order?.numero,order?.numeroPedidoFornecedor,load.numeroPedidoFornecedor,load.numeroNotaFiscal,
   load.nfPreenchimento?.numero,order?.nfPreenchimento?.numero,...ownDocuments(state).flatMap((d:any)=>[d.numeroNotaFiscal,d.chaveNfe])];
  const osDigits=String(load.numeroOS).match(/^OS-0*(\d+)$/i)?.[1];
  if(osDigits)refs.push('OS '+osDigits,'OS '+String(load.numeroOS).slice(3),'OS-'+osDigits);
  const references=[...new Set<string>(refs.filter((value:any)=>typeof value==='string'||typeof value==='number')
   .map((value:any)=>String(value).trim()).filter((value:string)=>/^[A-Za-z0-9][A-Za-z0-9 /.-]{1,49}$/.test(value)))].slice(0,24);
  const sales=customerSales(state,{allowClosed:true}).filter(sale=>sale.cargaId===load.id);
  const created=Date.parse(order?.criadaEm||load.criadaEm||load.criadoEm);
  if(!Number.isFinite(created)||!references.length)throw Error('Confira a data e o número desta OS.');
  const base='after:'+Math.floor(created/1000)+' has:attachment -in:spam -in:trash -in:drafts';
  const referenceQuery=base+' {'+references.map(value=>'"'+value+'"').join(' ')+'}';
  const customerQueries=[...new Set([referenceQuery,...sales.flatMap(sale=>customerDocumentQueries(sale.scope))])].slice(0,10);
  const warnings:string[]=[];
  let incomplete=false;
  const rules=ok(await db.from('gmail_hub_supplier_rules').select('senders,domains').eq('empresa_id',empresa).eq('cnpj',issuer).eq('active',true));
  const allowedSenders=rules.flatMap((r:any)=>r.senders||[]),allowedDomains=rules.flatMap((r:any)=>r.domains||[]);
  const supplierQueries=(allowedSenders.length||allowedDomains.length)?
   orderDocumentQueries({references,senders:allowedSenders,domains:allowedDomains,createdAt:new Date(created).toISOString()}):[];
  try{
   const found=await worker({empresa,queries:[referenceQuery,...supplierQueries],cargaId:load.id});
   if(found.busy||found.pending){incomplete=true;warnings.push(found.busy?'Central Gmail ocupada. Repita a consulta.':'Autorize o Gmail Fiscal.');}
   if(found.incomplete)incomplete=true;
   await autoSupplierDocuments(db,empresa,load.id);
  }catch{incomplete=true;warnings.push('Busca dos documentos do fornecedor parcialmente indisponível.');}
  if(sales.length){
   const results=await Promise.allSettled([
    (async()=>{
     const t=await token(c),profile=await api(t,'/profile');
     if(String(profile.emailAddress).toLowerCase()!==CENTRAL_EMAIL)throw Error('Conta fiscal divergente.');
     return autoCustomerDocuments(db,empresa,CENTRAL_EMAIL,path=>api(t,path),created,{cargaId:load.id,queries:customerQueries});
    })(),
    scanCustomerMailbox(c,{cargaId:load.id,queries:customerQueries,from:created})
   ]);
   for(const result of results){
    if(result.status==='rejected'){incomplete=true;warnings.push('Uma caixa de documentos de clientes está indisponível.');}
    else{
     if(result.value.incomplete)incomplete=true;
     if('status' in result.value&&result.value.status==='AUTORIZACAO_PENDENTE'){incomplete=true;warnings.push('Gmail Entradas aguarda autorização.');}
    }
   }
  }
  const current=ok(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
  const documents=ownDocuments(current).map((d:any)=>({id:d.id,categoria:d.categoria,filename:d.filename||d.nomeArquivo,
   numero:d.numeroNotaFiscal,novo:!before.has(d.id)}));
  return reply({documents,imported:documents.filter((d:any)=>d.novo).length,incomplete,warnings});
 }
 if(body.action==='IMPORT_ORDER_DOCUMENTS'){
  if(source.app!=='vendas'||!actorProfile||!['MASTER','ADMINISTRADOR'].includes(actorProfile.perfil))return reply({error:'Importação restrita à administração de Vendas.'},403);
  const scoped=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:auth}}});
  const permission=await scoped.rpc('fc_operacao_autorizada');if(permission.error||permission.data!==true)return reply({error:'Acesso operacional não autorizado.'},403);
  const state=ok(await db.from('fc_app_state').select('estado').eq('empresa_id',empresa).single()).estado;
  const load=(state.cargas||[]).find((x:any)=>x.id===body.cargaId&&x.status!=='CANCELADA'&&!x.finalizadaEm);
  if(!load)throw Error('OS indisponível para importação.');
  const order=(state.comprasFornecedor||[]).find((o:any)=>o.id===load.compraFornecedorId||o.cargaId===load.id);
  const supplier=(state.fornecedores||[]).find((f:any)=>f.id===(order?.fornecedorId||load.fornecedorId));
  const issuer=String(order?.fornecedorSnapshot?.cnpj||load.fornecedorSnapshot?.cnpj||supplier?.cnpj||'').replace(/\D/g,'');
  const rules=ok(await db.from('gmail_hub_supplier_rules').select('*').eq('empresa_id',empresa).eq('cnpj',issuer).eq('active',true));
  const queries=orderDocumentQueries({references:[order?.numero,load.numeroOS,order?.numeroPedidoFornecedor,load.numeroPedidoFornecedor],senders:rules.flatMap((r:any)=>r.senders||[]),domains:rules.flatMap((r:any)=>r.domains||[]),createdAt:order?.criadaEm||load.criadaEm||load.criadoEm});
  const result=await worker({empresa,queries});if(result.busy)return reply({error:'Central Gmail ocupada. Tente importar novamente.'},409);if(result.pending)return reply({error:'Autorize a conta Google da central Gmail antes de importar.'},400);return reply(result);
 }
 if(body.action==='SYNC')return reply(await worker());
 if(body.action==='RULES')return reply({rules:ok(await db.from('gmail_hub_supplier_rules').select('*').eq('empresa_id',empresa))});
 if(body.action==='SAVE_RULE'){if(source.app!=='vendas')return reply({error:'Cadastre regras no Vendas'},403);const r=body.rule||{};if(!validCnpj(r.cnpj)||!String(r.name||'').trim()||!Array.isArray(r.kinds)||r.kinds.some((k:string)=>!['XML_NFE','DANFE','BOLETO','DOCUMENTO','COMPROVANTE_FRETE'].includes(k)))throw Error('Regra inválida');const senders=(r.senders||[]).map((s:string)=>String(s).trim().toLowerCase()),domains=(r.domains||[]).map((s:string)=>String(s).trim().toLowerCase());if(senders.some((s:string)=>!/^[-a-z0-9._%+]+@[-a-z0-9.]+\.[a-z]{2,}$/.test(s))||domains.some((s:string)=>!/^[-a-z0-9]+(?:\.[-a-z0-9]+)+$/.test(s)))throw Error('Remetente ou domínio inválido');if(r.active&&!senders.length&&!domains.length)throw Error('Cadastre remetente ou domínio antes de ativar');ok(await db.from('gmail_hub_supplier_rules').upsert({empresa_id:empresa,name:String(r.name).trim(),cnpj:r.cnpj,senders,domains,kinds:r.kinds,active:Boolean(r.active)},{onConflict:'empresa_id,cnpj'}));return reply({saved:true});}
 if(body.action==='REPROCESS'){if(source.app!=='vendas')return reply({error:'Reprocessamento exige administrador Vendas'},403);const m=String(body.message_id||'');if(!/^[a-f0-9]{10,40}$/i.test(m))throw Error('Mensagem inválida');ok(await db.from('gmail_hub_messages').update({status:'PENDENTE',attempts:0,error:null}).eq('email',CENTRAL_EMAIL).eq('message_id',m));return reply({queued:true});}
 if(body.action==='LIST'){
 if(source.app==='frete'){const documents=ok(await db.from('gmail_hub_documents').select('id,filename,kind,subject,sender,status,destinations').eq('empresa_id',empresa).contains('destinations',['frete']).limit(100));return reply({documents,dossiers:[],pending:[],next_offset:null});}
 const offset=Math.max(0,Number(body.offset)||0),limit=50;
 const dossiers=ok(await db.from('gmail_hub_dossiers').select('*').eq('empresa_id',empresa).order('created_at',{ascending:false}).range(offset,offset+limit-1));
 const ids=dossiers.map((d:any)=>d.id);const sources=ids.length?ok(await db.from('gmail_hub_sources').select('id,file_id,dossier_id,filename,kind,issues,message_id,metadata').eq('empresa_id',empresa).in('dossier_id',ids)):[];
 const pending=ok(await db.from('gmail_hub_sources').select('id,filename,kind,issues,message_id,sender').eq('empresa_id',empresa).is('dossier_id',null).order('created_at',{ascending:false}).range(offset,offset+limit-1));
 const legacy=ok(await db.from('gmail_hub_legacy_pending').select('id,filename,kind,message_id,sender').eq('empresa_id',empresa).order('created_at',{ascending:false}).range(offset,offset+limit-1));pending.push(...legacy.map((d:any)=>({...d,issues:['CLASSIFICACAO_ANTERIOR_REPROCESSAR']})));
 return reply({dossiers:dossiers.map((d:any)=>({...d,documents:sources.filter((s:any)=>s.dossier_id===d.id)})),pending,next_offset:dossiers.length===limit||pending.length>=limit?offset+limit:null});
 }
 if(body.action==='DOSSIER'){const d=ok(await db.from('gmail_hub_dossiers').select('*').eq('empresa_id',empresa).eq('id',body.id).single());const documents=ok(await db.from('gmail_hub_sources').select('id,filename,kind,issues,sender,subject,gmail_date,message_id,part_id,metadata').eq('empresa_id',empresa).eq('dossier_id',d.id).order('created_at'));return reply({dossier:d,documents});}
 if(body.action==='DOWNLOAD'){const source=ok(await db.from('gmail_hub_sources').select('file_id,kind').eq('id',body.id).eq('empresa_id',empresa).maybeSingle());if(source&&origins[origin]?.app==='frete'&&source.kind!=='COMPROVANTE_FRETE')return reply({error:'Documento de outro módulo'},403);const d=source?ok(await db.from('gmail_hub_files').select('storage_path').eq('id',source.file_id).eq('empresa_id',empresa).single()):ok(await db.from('gmail_hub_documents').select('storage_path,destinations').eq('id',body.id).eq('empresa_id',empresa).single());if(!source&&!['vendas','financeiro','fiscal'].includes(origins[origin]?.app)&&!d.destinations?.includes(origins[origin]?.app))return reply({error:'Documento de outro módulo'},403);return reply(ok(await db.storage.from('forte-gmail-central').createSignedUrl(d.storage_path,60)));}
 return reply({error:'Ação inválida'},400);
 }catch(e){return reply({error:e instanceof Error?e.message:'Integração pendente'},u.pathname.endsWith('/push')?503:400);}
});

