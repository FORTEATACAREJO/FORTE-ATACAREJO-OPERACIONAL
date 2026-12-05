import {agentName,buildReply,requireOwner,sectors} from './attendance.mjs';
import {listInbox,replyWindow,applyInboxStatuses} from './inbox.mjs';
export function validateGalleryImage(media){
 const max=5*1024*1024,b64=media?.base64,mime=media?.mime;
 if(!["image/jpeg","image/png"].includes(mime)||typeof b64!=="string"||!b64.length||b64.length>Math.ceil(max/3)*4||b64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw Error("Selecione uma imagem JPEG ou PNG de até 5 MB.");
 const raw=atob(b64);if(raw.length>max)throw Error("Imagem acima de 5 MB.");
 const bytes=Uint8Array.from(raw,x=>x.charCodeAt(0));
 const signature=mime==="image/png"?[137,80,78,71,13,10,26,10]:[255,216,255];
 if(!signature.every((x,i)=>bytes[i]===x))throw Error("Conteúdo da imagem incompatível com o formato.");
 return {bytes,mime,filename:mime==="image/png"?"imagem.png":"imagem.jpg"};
}
export async function inboxAction({body,db,profile,user,env,rowFor,persist,readBusiness,fetcher=fetch}){
 const empresa=profile.empresa_id,row=await rowFor(db,empresa),state=row.estado;
 if(body.action==='INBOX_LIST')return listInbox(state,{query:body.query,filter:body.filter,offset:Math.max(0,Math.min(100000,Number(body.offset)||0))});
 if(body.action==='INBOX_AGENTS'){
  if(!['MASTER','ADMINISTRADOR'].includes(profile.perfil))throw Error('Transferência reservada à administração.');
  const r=await db.from('fc_perfis').select('user_id,nome,perfil,permissoes').eq('empresa_id',empresa).eq('ativo',true).eq('status_aprovacao','APROVADO').eq('trocar_senha',false);if(r.error)throw Error('Não foi possível consultar atendentes.');
  return {agents:r.data.filter(p=>['MASTER','ADMINISTRADOR','OPERADOR_GERAL','VENDEDOR_INTERNO'].includes(p.perfil)&&(['MASTER','ADMINISTRADOR'].includes(p.perfil)||p.permissoes?.vendas===true||p.permissoes?.['carga-direta']===true||p.permissoes?.['VENDAS E COMPRAS']?.editar===true)).map(p=>({id:p.user_id,name:p.nome}))};
 }
 if(body.action==='INBOX_OPTIONS'){const collections={venda:'vendas',compra:'comprasFornecedor',carga:'cargas',cliente:'clientes',motorista:'motoristas',fornecedor:'fornecedores',orcamento:'vendasBalcao'};const collection=collections[body.type];if(!collection)throw Error('Tipo de vínculo inválido.');return {options:(state[collection]||[]).filter(x=>x.ativo!==false).slice(-1000).reverse().map(x=>({id:x.id,label:[x.numeroVenda||x.numeroOrcamento||x.codigo||x.numeroPedidoFornecedor||x.numero||x.nome||x.razaoSocial||x.id,x.cliente||x.fornecedor||x.motorista||''].filter(Boolean).join(' · ')}))};}
 const thread=(state.whatsappInboxThreads||[]).find(t=>t.id===body.threadId);if(!thread)throw Error('Conversa não encontrada nesta empresa.');
 if(body.action==='INBOX_MESSAGES')return {messages:(state.whatsappInboxMessages||[]).filter(m=>m.threadId===thread.id).sort((a,b)=>String(a.at).localeCompare(String(b.at))).slice(-200),canReply:replyWindow(state,thread.id)&&(!thread.assignedTo||thread.assignedTo===user.id),canOperate:!thread.assignedTo||thread.assignedTo===user.id,canManage:['MASTER','ADMINISTRADOR'].includes(profile.perfil),galleryEnabled:true,thread};
 if(body.action==='INBOX_UPDATE'){
  if(body.state!==undefined){requireOwner(thread,user);if(!['PENDENTE','EM_ATENDIMENTO','AGUARDANDO_CLIENTE','RESOLVIDA'].includes(body.state))throw Error('Situação inválida.');thread.state=body.state;}
  if(body.sector!==undefined){requireOwner(thread,user);if(!sectors.includes(body.sector))throw Error('Setor inválido.');thread.sector=body.sector;}
  if(body.transferTo!==undefined){if(!['MASTER','ADMINISTRADOR'].includes(profile.perfil))throw Error('Transferência reservada à administração.');const r=await db.from('fc_perfis').select('user_id,nome,perfil,permissoes').eq('empresa_id',empresa).eq('user_id',body.transferTo).eq('ativo',true).eq('status_aprovacao','APROVADO').eq('trocar_senha',false).maybeSingle();const p=r.data;if(r.error||!p||!['MASTER','ADMINISTRADOR','OPERADOR_GERAL','VENDEDOR_INTERNO'].includes(p.perfil)||!['MASTER','ADMINISTRADOR'].includes(p.perfil)&&p.permissoes?.vendas!==true&&p.permissoes?.['carga-direta']!==true&&p.permissoes?.['VENDAS E COMPRAS']?.editar!==true)throw Error('Atendente não autorizado nesta empresa.');const grant=await db.rpc('access_module_context',{p_user:p.user_id,p_app:'vendas'});if(grant.error||grant.data?.allowed!==true)throw Error('Atendente sem autorização do módulo.');thread.assignedTo=p.user_id;thread.assignedName=agentName(p);thread.state='EM_ATENDIMENTO';}
  if(body.markRead===true)thread.readAt=new Date().toISOString();
  if(body.claim===true){requireOwner(thread,user);thread.assignedTo=user.id;thread.assignedName=agentName(profile);thread.state='EM_ATENDIMENTO';}
  if(body.note){const text=String(body.note).trim().slice(0,4000);state.whatsappInboxMessages=[...(state.whatsappInboxMessages||[]),{id:crypto.randomUUID(),threadId:thread.id,direction:'NOTE',type:'text',text,at:new Date().toISOString(),actor:user.id,state:'INTERNAL'}];}
  if(body.link){const collections={venda:'vendas',compra:'comprasFornecedor',carga:'cargas',cliente:'clientes',motorista:'motoristas',fornecedor:'fornecedores',orcamento:'vendasBalcao'};const collection=collections[body.link.type];if(!collection||!(state[collection]||[]).some(x=>x.id===body.link.id))throw Error('Vínculo não encontrado nesta empresa.');const link={type:body.link.type,id:body.link.id};thread.links=[...(thread.links||[]).filter(l=>l.type!==link.type||l.id!==link.id),link];}
  state.whatsappInboxAudit=[...(state.whatsappInboxAudit||[]),{id:crypto.randomUUID(),acao:'ATENDIMENTO WHATSAPP ATUALIZADO',entityId:thread.id,usuario:user.id,dataHora:new Date().toISOString()}];await persist(db,empresa,row);return {ok:true};
 }
 if(body.action==='INBOX_MEDIA'){
  const message=(state.whatsappInboxMessages||[]).find(m=>m.threadId===thread.id&&m.id===body.messageId);if(!message?.mediaId)throw Error('Anexo não disponível.');const config=await readBusiness(db,env);
  const info=await fetcher(`https://graph.facebook.com/${config.version}/${encodeURIComponent(message.mediaId)}`,{headers:{Authorization:'Bearer '+config.token},signal:AbortSignal.timeout(15000)});if(!info.ok)throw Error('A Meta não disponibilizou este anexo.');const metadata=await info.json();const url=new URL(metadata.url);
  if(url.protocol!=='https:'||!/(^|\.)(fbsbx\.com|fbcdn\.net)$/.test(url.hostname)||Number(metadata.file_size)>8*1024*1024)throw Error('Anexo fora do limite de download de 8 MB ou origem inválida.');
  const response=await fetcher(url,{headers:{Authorization:'Bearer '+config.token},redirect:'error',signal:AbortSignal.timeout(20000)});if(!response.ok||Number(response.headers.get('content-length'))>8*1024*1024)throw Error('Anexo temporariamente indisponível.');const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>8*1024*1024)throw Error('Anexo maior que 8 MB.');let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return {base64:btoa(binary),mime:message.mime||'application/octet-stream',filename:message.filename||'anexo-'+message.id.replace(/[^A-Za-z0-9_-]/g,'').slice(-30)};
 }
 if(!['INBOX_REPLY','INBOX_REPLY_MEDIA'].includes(body.action))throw Error('Ação inválida.');
 const isImage=body.action==='INBOX_REPLY_MEDIA';
 if(!/^[0-9a-f-]{36}$/i.test(body.commandId||''))throw Error('Identificador de envio inválido.');
 const kind=isImage?'IMAGE':body.kind||'REPLY',originalText=String(body.text||'').trim();
 const gallery=isImage?validateGalleryImage(body.media):null;
 if(isImage&&originalText.length>1024)throw Error('Legenda acima de 1024 caracteres.');
 const digest=gallery?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",gallery.bytes)),x=>x.toString(16).padStart(2,"0")).join(""):null;
 const {text,interactive}=isImage?{text:originalText,interactive:null}:buildReply({profile,kind,text:originalText,commandId:body.commandId});
 const id='reply:'+body.commandId,existing=(state.whatsappInboxMessages||[]).find(m=>m.id===id);if(existing){if(existing.threadId!==thread.id||existing.actor!==user.id||(existing.originalText??existing.text)!==originalText||(existing.kind||'REPLY')!==kind||(isImage&&(existing.mediaDigest!==digest||existing.mime!==gallery.mime)))throw Error('Identificador já utilizado para outra resposta.');return {message:existing};}
 requireOwner(thread,user);
 if((state.whatsappInboxMessages||[]).some(m=>m.threadId===thread.id&&m.direction==='OUT'&&['SENDING','UNCERTAIN'].includes(m.state)))throw Error('Há um envio em processamento ou incerto nesta conversa. Confira o resultado antes de outra resposta.');
 if(!replyWindow(state,thread.id))throw Error('Janela de 24 horas encerrada. Use um modelo aprovado no fluxo de envio de documentos.');
 const config=await readBusiness(db,env);if(!config.token||!config.phone)throw Error('Business não configurado.');
 const message={id,threadId:thread.id,direction:'OUT',type:isImage?'image':interactive?'interactive':'text',text,originalText,kind,at:new Date().toISOString(),actor:user.id,actorName:agentName(profile),state:'SENDING',...(gallery?{mime:gallery.mime,filename:gallery.filename,mediaDigest:digest}:{})};
 thread.assignedTo=user.id;thread.assignedName=agentName(profile);thread.state='EM_ATENDIMENTO';
 state.whatsappInboxMessages=[...(state.whatsappInboxMessages||[]),message];await persist(db,empresa,row);
 let providerId=null,failed=false,mediaId=null,sendStarted=false;
 try{
  if(gallery){
   const form=new FormData();form.set('messaging_product','whatsapp');form.set('file',new Blob([gallery.bytes],{type:gallery.mime}),gallery.filename);
   const uploaded=await fetcher(`https://graph.facebook.com/${config.version}/${config.phone}/media`,{method:'POST',headers:{Authorization:'Bearer '+config.token},body:form,signal:AbortSignal.timeout(20000)});
   if(!uploaded.ok)throw Error('Upload recusado');
   mediaId=(await uploaded.json()).id;
   if(typeof mediaId!=='string'||!mediaId)throw Error('Upload sem identificação');
  }
  sendStarted=true;
  const payload=gallery?{type:'image',image:{id:mediaId,...(text?{caption:text}:{})}}:interactive?{type:'interactive',interactive}:{type:'text',text:{body:text}};
  const result=await fetcher(`https://graph.facebook.com/${config.version}/${config.phone}/messages`,{method:'POST',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:thread.phone,...payload}),signal:AbortSignal.timeout(20000)});
  if(!result.ok)failed=gallery?result.status>=400&&result.status<500:true;else providerId=(await result.json()).messages?.[0]?.id||null;
 }catch{if(gallery&&!sendStarted)failed=true;}
 for(let attempt=0;attempt<3;attempt++){const latest=await rowFor(db,empresa),saved=latest.estado.whatsappInboxMessages.find(m=>m.id===id);if(!saved)throw Error('Envio ainda não reconciliado. Não repita a resposta.');saved.providerId=providerId;if(mediaId)saved.mediaId=mediaId;saved.state=providerId?'SENT':failed?'FAILED':'UNCERTAIN';applyInboxStatuses(latest.estado.whatsappInboxMessages,latest.estado.whatsappInboxEvents||[]);const current=latest.estado.whatsappInboxThreads.find(t=>t.id===thread.id);if(current&&current.assignedTo===user.id&&['SENT','DELIVERED','READ'].includes(saved.state)){const newerInbound=latest.estado.whatsappInboxMessages.some(m=>m.threadId===thread.id&&m.direction==='IN'&&Date.parse(m.receivedAt||m.at)>Date.parse(saved.at));if(!newerInbound)current.state=kind==='CLOSE'?'RESOLVIDA':'AGUARDANDO_CLIENTE';if(kind==='CLOSE'&&!newerInbound){current.closedAt=new Date().toISOString();current.closedBy=user.id;current.assignedTo=null;current.assignedName=null;}}try{await persist(db,empresa,latest);return {message:saved};}catch(e){if(attempt===2)throw Error('Resultado do envio ainda não reconciliado. Atualize antes de responder novamente.');}}
}
