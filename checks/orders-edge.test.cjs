const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{stripTypeScriptTypes}=require('node:module');
const source=stripTypeScriptTypes(fs.readFileSync('supabase/functions/orders-workflow/index.ts','utf8')).replace(/^import .*;\n/gm,'');
const profile={user_id:'u',empresa_id:'e',perfil:'MASTER',ativo:true,status_aprovacao:'APROVADO'};
function fixture({user=true,p=profile,conflict=false}={}){let writes=0;const ctx={Response,Request,JSON,String,Error,Number,Array,Object,Uint8Array,AbortSignal,crypto:require('crypto').webcrypto,Deno:{env:{get:()=>''},serve:fn=>ctx.handler=fn},createClient:()=>({auth:{getUser:async()=>({data:{user:user?{id:'u'}:null}})},from(table){return{select(){return this},eq(){return this},update(){writes++;return this},then(resolve){return Promise.resolve(conflict?{error:{code:'40001'}}:{data:[{versao:3}]}).then(resolve)},async single(){return {data:table==='fc_perfis'?p:{estado:{},versao:2}}}}},async rpc(name){if(name==='access_current_module')return{data:{allowed:true,role:p?.perfil}};if(name==='fc_operacao_autorizada')return{data:true};writes++;return conflict?{error:{code:'40001'}}:{data:3}}}),mayReadDriverPayment:p=>['MASTER','ADMINISTRADOR'].includes(p.perfil)||p.permissoes?.verDadosPagamentoMotorista===true,palletReleaseNeeded:c=>String(c.regraPallets||'').startsWith('Solicitar')&&!c.liberacaoPalletsFornecedor?.evidencia,applyWorkflow:(s,b,p)=>({state:{cargas:[],documentos:[]},result:{id:'saved'}})};vm.createContext(ctx);vm.runInContext(source,ctx);return{async call(body){const response=await ctx.handler(new Request('https://test/',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify(body)}));return {status:response.status,data:await response.json()}},get writes(){return writes}};}
test('unauthenticated endpoint returns 401 without writing',async()=>{const f=fixture({user:false});assert.equal((await f.call({action:'SUPPLIER_CREATE'})).status,401);assert.equal(f.writes,0);});
test('driver or pending profiles return 403 without writing',async()=>{for(const patch of [{perfil:'MOTORISTA'},{status_aprovacao:'PENDENTE'},{perfil:'VENDEDOR_INTERNO',permissoes:{}}]){const f=fixture({p:{...profile,...patch}});assert.equal((await f.call({action:'SUPPLIER_CREATE'})).status,403);assert.equal(f.writes,0);}});
test('clients cannot forge bridge receipts or import driver approval',async()=>{for(const action of ['DRIVERS_IMPORTED','FRETE_PUBLISHED','PAYMENT_SYNC_RESULT']){const f=fixture();assert.equal((await f.call({action})).status,400);assert.equal(f.writes,0);}});
test('CAS conflict gives 409 and no false success',async()=>{const f=fixture({conflict:true});const r=await f.call({action:'SUPPLIER_CREATE'});assert.equal(r.status,409);assert.equal(r.data.ok,undefined);});
test('verified operation saves with a version predicate after independent authorization',async()=>{const f=fixture();assert.equal((await f.call({action:'SUPPLIER_CREATE'})).data.id,'saved');assert.equal(f.writes,1);});

test('payment report without explicit permission returns no private details and writes nothing',async()=>{const f=fixture({p:{...profile,perfil:'VENDEDOR_INTERNO',permissoes:{vendas:true}}});const out=await f.call({action:'DRIVER_REPORT_DETAILS',cargaId:'load'});assert.equal(out.status,200);assert.equal(out.data.allowDriverPayment,false);assert.equal(out.data.payment,undefined);assert.equal(f.writes,0);});
test('invalid loading cannot publish to Frete or perform external calls',async()=>{const f=fixture();const out=await f.call({action:'PUBLISH_FRETE',cargaId:'missing'});assert.equal(out.status,400);assert.match(out.data.error,/inválida/);assert.equal(f.writes,0);});


test('Pedidos FT e FORTE OP compartilham importação Gmail e sincronização antes de navegar ao dossiê',async()=>{
 const jsx=fs.readFileSync('apps/web/src/OrdersWorkspace.jsx','utf8');
 const match=jsx.match(/const syncSupplierDocs=(async id=>[^\n]+);\n/);
 assert.ok(match,'rotina compartilhada ausente');
 const calls=[];let refreshes=0;
 const fn=vm.runInNewContext('('+match[1]+')',{supabase:{functions:{invoke:async(name,{body})=>{calls.push([name,body.action,body.cargaId]);return {data:name==='gmail-central'?{found:2,incomplete:true}:{count:2}}}}},onRefresh:async()=>{refreshes++},Error});
 const out=await fn('carga-1');assert.equal(out.count,2);assert.equal(out.found,2);assert.equal(out.incomplete,true);assert.equal(refreshes,1);
 assert.deepEqual(calls,[['gmail-central','IMPORT_ORDER_DOCUMENTS','carga-1'],['orders-workflow','SUPPLIER_DOCS_SYNC','carga-1']]);
 const save=jsx.slice(jsx.indexOf('const importDocs=!!supplier.gmailInvoiceSourceId'),jsx.indexOf(">{supplier.id?'Salvar edição do pedido'"));
 assert.ok(save.indexOf('await syncSupplierDocs(out.cargaId)')>=0);
 assert.ok(save.indexOf('await syncSupplierDocs(out.cargaId)')<save.indexOf('returnToDossier(1)'));
 assert.ok(save.indexOf('setError(syncError)')>save.indexOf('returnToDossier(1)'));
 assert.match(jsx,/onSyncSupplierDocs=\{supabase\?syncSupplierDocs:undefined\}/);
});
