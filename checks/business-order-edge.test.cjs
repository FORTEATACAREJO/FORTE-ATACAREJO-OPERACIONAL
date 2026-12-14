const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const source=stripTypeScriptTypes(fs.readFileSync('supabase/functions/order-communications/index.ts','utf8')).replace(/^import .*;\n/gm,'');
async function fixture({user=true,role='MASTER',pending=false,network=false,reject=false,cancelled=false,recipientConfig}={}){
 const {jsPDF}=await import('jspdf'),{purchaseDocument}=await import('../supabase/functions/order-communications/order-document.mjs'),business=await import('../supabase/functions/order-communications/business.mjs'),driver=await import('../supabase/functions/orders-workflow/driver-dispatch.mjs'),{templatePayload}=await import('../supabase/functions/order-communications/provider.mjs');
 const internal=await import('../supabase/functions/orders-workflow/internal-os-cancellation.mjs');
 const order={id:'c',codigo:'CG1',numeroPedidoFornecedor:'OFICIAL-123',fornecedor:'Fornecedor',ordemRevisadaEm:'now',motoristaId:'m',motorista:'Motorista',placas:['AAA1B23'],pesoKg:40000,origem:'Fábrica',destino:'Obra',regraPallets:'Sem pallets',palletQuantidade:0,itens:[{produto:'Cimento',qtd:800,pesoKg:40000}],freteValor:9876.54};
 let state={cargas:[order],motoristas:[{id:'m',nome:'Motorista',telefone:'34987654321',placa1:'AAA1B23',capacidadeMaximaKg:40000}],comprasFornecedor:[]},version=1;driver.queueDriverOrder(state,order,'now','r1');const job=state.comunicacoes[0];state.comunicacoes.push({...job,id:'another',key:'another'});
 if(cancelled){
  Object.assign(order,{numeroOS:'OS-000020',status:'CANCELADA',fornecedorId:'f',cancelamento:{id:'event-cancel',at:'2026-12-14T20:00:00Z'}});
  state.fornecedores=[{id:'f',email:'comercial@fornecedor.example',whatsapp:'5564777777777'}];
  internal.queueInternalCancellation(state,order);
 }
 const calls=[];
 let handler,writes=0,messages=0,uploads=0,sharedReads=0;
 const ctx={...business,...driver,...internal,jsPDF,purchaseDocument,templatePayload,URL,Response,Request,JSON,String,Error,Number,Array,Object,Uint8Array,AbortSignal,FormData,Blob,Date,Set,Map,btoa,crypto:require('node:crypto').webcrypto,Deno:{env:{get:key=>({SUPABASE_URL:'https://fixture',WHATSAPP_TENANT_ID:'tenant',RESEND_API_KEY:'TESTE-EMAIL',ORDERS_EMAIL_FROM:'sistema@example.test'})[key]||''},serve:fn=>handler=fn},createClient:()=>({auth:{getUser:async()=>({data:{user:user?{id:'u'}:null}})},rpc:async name=>{if(name==='access_current_module')return {data:{allowed:true,role}};if(name==='shared_invite_business_read'){sharedReads++;return{data:{token:'TOKEN-SECRETO',phone_id:'1278417945364665',waba_id:'1081614524680450'}}}throw Error(name)},from(table){let update,match;const q={select(){return q},eq(k,v){if(k==='versao')match=v;return q},order(){return q},limit(){return q},update(v){update=v;return q},single:async()=>({data:table==='fc_perfis'?{user_id:'u',empresa_id:'tenant',ativo:true,status_aprovacao:'APROVADO',perfil:role}:structuredClone({estado:state,versao:version})}),maybeSingle:async()=>({data:table==='ft_internal_recipients_history'?recipientConfig:{empresa_id:'tenant'}}),then(resolve){if(update){if(match!==version)return Promise.resolve({data:[]}).then(resolve);state=structuredClone(update.estado);version=update.versao;writes++;return Promise.resolve({data:[{versao:version}]}).then(resolve)}return Promise.resolve({data:[]}).then(resolve)}};return q;}}),fetch:async(url,opts)=>{
  if(url==='https://api.resend.com/emails'){
   assert.equal(opts.headers.Authorization,'Bearer TESTE-EMAIL');const body=JSON.parse(opts.body);calls.push({canal:'EMAIL',...body});
   return {ok:true,json:async()=>({id:'mail-'+calls.length})};
  }
  assert.equal(opts.headers.Authorization,'Bearer TOKEN-SECRETO');
  if(url.includes('name=forte_os_cancelada_interna'))return {ok:true,json:async()=>({data:[{name:'forte_os_cancelada_interna',status:pending?'PENDING':'APPROVED',language:'pt_BR',components:[{type:'BODY',text:'OS {{1}} cancelada. Aviso para {{2}}.'}]}]})};
if(url.includes('message_templates'))return{ok:true,json:async()=>({data:[{name:'forte_ordem_carregamento_pdf',status:pending?'PENDING':'APPROVED',language:'pt_BR',components:[{type:'HEADER',format:'DOCUMENT'},{type:'BODY',text:'Pedido {{1}}. Retirada {{2}}.'}]}]})};if(url.endsWith('/media')){uploads++;const text=await opts.body.get('file').text();assert(text.startsWith('%PDF-'));assert(!text.includes('9876.54'));assert(text.includes('OFICIAL-123'));return{ok:true,json:async()=>({id:'media'})}}if(url.endsWith('/messages')){messages++;const b=JSON.parse(opts.body);
 if(b.template.name==='forte_os_cancelada_interna'){
  calls.push({canal:'WHATSAPP',...b});return {ok:true,json:async()=>({messages:[{id:'wa-'+calls.length}]})};
 }
 assert.equal(b.to,'5534987654321');assert.equal(b.template.components[0].parameters[0].document.id,'media');if(network)throw Error('timeout');return{ok:!reject,status:reject?400:200,json:async()=>({messages:[{id:'wamid.demo'}]})}}throw Error(url)}};
 ctx.requireInternalCancellationTemplate=(config,env)=>business.requireInternalCancellationTemplate(config,env,ctx.fetch);ctx.requireDocumentTemplate=(config,kind,env)=>business.requireDocumentTemplate(config,kind,env,ctx.fetch);vm.runInNewContext(source,ctx);return {async call(body={action:'DISPATCH',jobId:job.id}){const r=await handler(new Request('https://fixture',{method:'POST',headers:{Authorization:'Bearer approved'},body:JSON.stringify(body)}));return{status:r.status,data:await r.json()}},get state(){return state},get messages(){return messages},get uploads(){return uploads},get calls(){return calls},get writes(){return writes},get sharedReads(){return sharedReads}};
}
test('automatic driver send uploads the filled PDF, sends only selected job, records acceptance, and repeat never duplicates',async()=>{const f=await fixture();let r=await f.call();assert.equal(r.status,200);assert.equal(r.data.outcomes[0].state,'SENT');assert.equal(f.messages,1);assert.equal(f.uploads,1);assert.equal(f.sharedReads,1);assert.equal(f.state.cargas[0].ordemMotoristaEnviada,true);assert.equal(f.state.cargas[0].ordemMensagemId,'wamid.demo');assert.equal(f.state.comunicacoes[1].state,'QUEUED');assert(!JSON.stringify(r.data).includes('TOKEN-SECRETO'));r=await f.call();assert.equal(r.data.outcomes[0].state,'SENT');assert.equal(f.messages,1);});
test('pending document template blocks before upload/message and retains a truthful actionable result',async()=>{const f=await fixture({pending:true});const r=await f.call();assert.equal(r.data.outcomes[0].state,'BLOCKED');assert.match(r.data.outcomes[0].reason,/aprovado/);assert.equal(f.messages,0);assert.equal(f.uploads,0);assert(!f.state.cargas[0].ordemMotoristaEnviada);});
test('timeout is uncertain and never retried by a second click; explicit rejection does not mark load sent',async()=>{const f=await fixture({network:true});let r=await f.call();assert.equal(r.data.outcomes[0].state,'UNCERTAIN');r=await f.call();assert.equal(r.data.outcomes[0].state,'UNCERTAIN');assert.equal(f.messages,1);assert(!f.state.cargas[0].ordemMotoristaEnviada);const g=await fixture({reject:true});r=await g.call();assert.equal(r.data.outcomes[0].state,'FAILED');assert(!g.state.cargas[0].ordemMotoristaEnviada);});
test('unauthenticated/driver sessions cannot read credentials or send; concurrent dispatch claims once',async()=>{for(const args of [{user:false},{role:'MOTORISTA'}]){const f=await fixture(args);assert([401,403].includes((await f.call()).status));assert.equal(f.writes,0);assert.equal(f.sharedReads,0);}const f=await fixture();await Promise.all([f.call(),f.call()]);assert.equal(f.messages,1);});


test('a anulação dispara apenas os quatro avisos internos da OS, sem duplicar no reprocessamento',async()=>{
 const recipientConfig={faturamento_email:'billing@example.test',fechamento_email:'review@example.test',
  faturamento_whatsapp:'5564999862600',fechamento_whatsapp:'5534999999999'};
 const f=await fixture({cancelled:true,recipientConfig});
 const body={action:'DISPATCH',cancellationId:'event-cancel'};
 const result=await f.call(body);
 assert.equal(result.status,200);
 assert.equal(result.data.sent,4);
 assert.deepEqual(f.calls.filter(m=>m.canal==='EMAIL').map(m=>m.to[0]),['billing@example.test','review@example.test']);
 assert.deepEqual(f.calls.filter(m=>m.canal==='WHATSAPP').map(m=>m.to),['5564999862600','5534999999999']);
 assert(f.calls.filter(m=>m.canal==='EMAIL').every(m=>m.subject.includes('OS-000020')&&!m.attachments));
 assert(f.calls.filter(m=>m.canal==='WHATSAPP').every(m=>m.template.components.length===1&&m.template.components[0].parameters[0].text==='OS-000020'));
 assert.equal(f.uploads,0);
 assert.equal(f.state.comunicacoes[0].state,'QUEUED');
 await f.call(body);
 assert.equal(f.calls.length,4);
});

test('bloqueia contato que coincide com fornecedor e envia uma vez para a caixa interna compartilhada',async()=>{
 const recipientConfig={faturamento_email:'shared@example.test',fechamento_email:'shared@example.test',
  faturamento_whatsapp:'5564999862600',fechamento_whatsapp:'5564777777777'};
 const f=await fixture({cancelled:true,recipientConfig});
 const result=await f.call({action:'DISPATCH',cancellationId:'event-cancel'});
 assert.equal(result.data.sent,2);
 assert.equal(f.calls.filter(m=>m.canal==='EMAIL').length,1);
 assert(!f.calls.some(m=>m.to==='5564777777777'));
 assert(result.data.outcomes.some(job=>job.state==='BLOCKED'&&/fornecedor/.test(job.reason)));
 assert(result.data.outcomes.some(job=>job.state==='CANCELLED'&&/Mesmo destinatário/.test(job.reason)));
});
