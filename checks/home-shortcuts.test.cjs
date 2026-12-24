const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('esbuild');
const {JSDOM}=require('jsdom');

const harness=build({
 stdin:{contents:`import React,{useEffect,useState} from 'react';
 import {createRoot} from 'react-dom/client';
 import Home from './apps/web/src/HomeCompactV47.jsx';
 import Stages from './apps/web/src/HomeOrderStages.jsx';
 const canView=window.role!=='none',canEdit=['full','loading','gmail','pallet','protocol','protocol-pending','sold','correction','open-orders'].includes(window.role);
 const carga={id:'c1',numeroOS:'OS-000007',fornecedor:'CIPLAN'};
 if(window.role==='loading')Object.assign(carga,{motoristaId:'m1',numeroPedidoFornecedor:'1234',etapasConcluidas:{implantacao:{em:'2026-12-17'}}});
 if(window.role==='correction')carga.etapasConcluidas={implantacao:true,carregamento:true,faturamento:true};
 const completed={implantacao:true,carregamento:true,faturamento:true,conferencia:true};
 const otherOpen=[{id:'later',numeroOS:'OS-000010',etapasConcluidas:{implantacao:true,carregamento:true}},{id:'first',numeroOS:'OS-000002'},{id:'done',numeroOS:'OS-000003',etapasConcluidas:{...completed,protocolo:{}}},{id:'cancel',numeroOS:'OS-000004',status:'CANCELADA'}];
 const protocolLoads=[carga,{id:'c2',numeroOS:'OS-000008'},{id:'c3',numeroOS:'OS-000009'}]
  .map(load=>({...load,etapasConcluidas:completed}));
 function Fixture(){
  const vendas=window.role==='sold'?[
   {id:'v1',grupoPedidoId:'g1',cargaId:'c1',numeroVenda:'VEN-001',cliente:'Cliente A',vendedorNome:'Vendedor original'},
   {id:'v2',grupoPedidoId:'g1',cargaId:'c1',numeroVenda:'VEN-001',cliente:'Cliente A',vendedorNome:'Vendedor original'},
   {id:'v3',cargaId:'outra',numeroVenda:'VEN-002',cliente:'Cliente de outra carga',vendedorNome:'Outro vendedor'}
  ]:[];
  const [data,setData]=useState({supplierIntake:['pallet','open-orders'].includes(window.role)?[{id:'reserved-13',os:'OS-000013',numero:'0009230178',fornecedor:'CSN',fornecedorId:'f-csn',channel:'Gmail',fiscalGmail:{numbers:['459137'],palletNumbers:['459138']}}]:[],cargas:window.role.startsWith('protocol')?protocolLoads:window.role==='open-orders'?[...otherOpen,carga]:[carga],vendas,documentos:(window.role==='protocol'?['c1','c2','c3']:['c1']).map(cargaId=>({cargaId,categoria:'XML NF',validationStatus:'RECEBIDO'}))});
  useEffect(()=>{window.addInvoice=cargaId=>setData(previous=>({...previous,documentos:[...previous.documentos,{cargaId,categoria:'PDF NF',validationStatus:'RECEBIDO'}]}));window.confirmOrder=()=>setData({...data,cargas:[{...data.cargas[0],ordemRevisadaEm:'2026-12-18'}]});},[data]);
  async function commit({action,stage,cargaId,cargaIds}){
   if(['LOAD_LOGISTICS_CORRECT','DOCUMENT_ADD'].includes(action)){
    window.events.push({action,cargaId});
    if(window.rejectCorrection)throw Error('Correção recusada no teste.');
    return {cargaId,id:'documento'};
   }
   if(action==='OS_PROTOCOL_CREATE'){
    window.events.push(...cargaIds);
    const protocolo={id:'p1',numero:'PROT-000001',em:'2026-12-18',cargas:data.cargas
     .filter(load=>cargaIds.includes(load.id)).map(load=>({cargaId:load.id,os:load.numeroOS,clientes:[]}))};
    setData(previous=>({...previous,protocolosOS:[protocolo],cargas:previous.cargas.map(load=>cargaIds.includes(load.id)?
     {...load,protocoloOSId:protocolo.id,etapasConcluidas:{...load.etapasConcluidas,protocolo:{numero:protocolo.numero}}}:load)}));
    return {protocolo};
   }
   setData(previous=>({...previous,cargas:previous.cargas.map(load=>load.id===cargaId?
    {...load,etapasConcluidas:{...load.etapasConcluidas,[stage]:{em:'2026-12-18'}}}:load)}));
   return {cargaId};
  }
  return <Home orderStages={canView&&<Stages data={data} currentUser={{perfil:window.role==='pallet'?'OPERADOR_GERAL':'MASTER',nome:'Operadora',permissoes:{vendas:true}}} canEdit={canEdit} onCommit={commit}/>}
   shortcuts={canView?[{id:'clientes',label:'Clientes',open:()=>window.events.push('clientes')}]:[]}
   loads={data.cargas} onOpenLoad={canView?id=>window.events.push(id):undefined}
   onOpenLoads={canView?()=>window.events.push('cargas'):undefined}
   onNewOrder={canEdit?()=>window.events.push('nova-compra'):undefined}/>;
 }
 createRoot(document.getElementById('root')).render(<Fixture/>);`,resolveDir:process.cwd(),loader:'jsx'},
 bundle:true,write:false,jsx:'automatic',format:'iife',outfile:'home-harness.js',
 plugins:[{name:'home-dependencies',setup(builder){
  builder.onResolve({filter:/OrdersWorkspace\.jsx$/},()=>({path:'workspace',namespace:'fixture'}));
  builder.onResolve({filter:/^\.\/supabase$/},()=>({path:'supabase',namespace:'fixture'}));
  builder.onLoad({filter:/^workspace$/,namespace:'fixture'},()=>({resolveDir:process.cwd(),contents:`import {createElement,useState} from 'react';
   export {PrintOSDocuments} from './apps/web/src/OrdersWorkspace';
   export default function Workspace({editOSCorrections,focusCargaId,operationStage,onCommit,onFinishOSEdit,returnStageName}){
    const [saved,setSaved]=useState(false),[error,setError]=useState('');
    const save=action=>onCommit({action,cargaId:focusCargaId}).then(()=>setSaved(true)).catch(e=>setError(e.message));
    if(!editOSCorrections)return null;
    return createElement('div',null,focusCargaId+':'+operationStage,error,
     operationStage==='carregamento'&&createElement('button',{onClick:()=>save('LOAD_LOGISTICS_CORRECT')},'Gravar correção'),
     operationStage==='faturamento'&&createElement('button',{onClick:()=>save('DOCUMENT_ADD')},'Anexar boleto'),
     saved&&operationStage==='faturamento'&&createElement('button',{onClick:onFinishOSEdit},'Concluir e voltar · '+returnStageName));
   }`}));
  builder.onLoad({filter:/^supabase$/,namespace:'fixture'},()=>({contents:"export const supabase=['gmail','pallet','open-orders'].includes(window.role)?{functions:{invoke:async(name,{body})=>{window.events.push(body.action);if(body.action==='SEARCH_PALLET_INVOICE'){window.palletRequest=body;return {data:{numbers:['459138'],waitingForSave:!!body.reservationId}};}if(body.action==='SEARCH_OS_DOCUMENTS'){window.searchedLoad=body.cargaId;return {data:{imported:1,documents:[{id:'d1',categoria:'NF PALLETS',numero:'459138',novo:true}]}};}return {data:{warnings:[]}};}}}:null;export const getAuthContext=()=>null;"}));
 }}]
});

async function fixture(role){
 const result=await harness;
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only'});
 Object.assign(dom.window,{TextEncoder,TextDecoder});
 dom.window.role=role;dom.window.events=[];
 dom.window.eval(result.outputFiles.find(x=>x.path.endsWith('.js')).text);
 for(let i=0;i<100&&!dom.window.document.querySelector('.forte-home');i++)await new Promise(r=>setTimeout(r,5));
 assert(dom.window.document.querySelector('.forte-home'));
 return dom;
}

test('busca abre a OS na etapa atual e preserva os atalhos conforme o acesso',async()=>{
 const dom=await fixture('reader');const w=dom.window,d=w.document;
 try{
  const input=d.querySelector('#home-load-search');
  const valueSetter=Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set;
  valueSetter.call(input,'OS 7');
  input.dispatchEvent(new w.Event('input',{bubbles:true}));
  for(let i=0;i<100&&!d.querySelector('.home-desktop-load-results button');i++)await new Promise(r=>setTimeout(r,5));
  const result=d.querySelector('.home-desktop-load-results button');
  assert.match(result.textContent,/OS-000007/);
  result.click();
  for(let i=0;i<100&&!d.querySelector('.home-stage-panel h3').textContent.includes('OS-000007');i++)await new Promise(r=>setTimeout(r,5));
  assert.match(d.querySelector('.home-stage-panel h3').textContent,/Cargas a implantar.*OS-000007/);
  assert(!d.querySelector('.home-stage-complete'));
  d.querySelector('.home-desktop-load-actions button').click();
  d.querySelector('.home-work-shortcuts button').click();
  assert.deepEqual(Array.from(w.events),['cargas','clientes']);
 }finally{dom.window.close();}
 const denied=await fixture('none');
 try{assert.equal(denied.window.document.querySelector('.home-desktop-loads'),null);assert.equal(denied.window.document.querySelector('.home-work-shortcuts'),null);}
 finally{denied.window.close();}
});

test('Início exibe as OS abertas antes dos atalhos e um único atalho para Novo pedido',async()=>{
 const dom=await fixture('full');const d=dom.window.document;
 try{
  assert.doesNotMatch(d.querySelector('.forte-home').textContent,/Painéis de trabalho|Vendas em aberto|Cargas cadastradas/);
  assert.equal(d.querySelector('.home-order-stages button').getAttribute('aria-expanded'),'true');
  const panel=d.querySelector('.home-stage-panel');
  assert.equal(panel.querySelector('h3').textContent,'OS em aberto');
  assert.match(panel.querySelector('.home-stage-queue').textContent,/OS-000007.*Implantação/);
  for(const selector of ['.home-desktop-loads','.home-work-shortcuts']){
   assert.ok(panel.compareDocumentPosition(d.querySelector(selector)) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  }
  const shortcut=d.querySelector('.home-new-order');
  assert.equal(shortcut.textContent,'Novo pedido');
  assert.equal(d.querySelectorAll('.home-new-order').length,1);
  shortcut.click();
  assert.deepEqual(Array.from(dom.window.events),['nova-compra']);
  d.querySelectorAll('.home-order-stages button')[1].click();
  for(let i=0;i<100&&d.querySelector('.home-stage-panel h3').textContent!=='Carregamento';i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(d.querySelector('.home-stage-panel h3').textContent,'Carregamento');
 }finally{dom.window.close();}
});

test('usuário de consulta vê a fila e acesso sem permissão mantém o atalho pelo menu',async()=>{
 for(const role of ['reader','none']){
  const dom=await fixture(role);const d=dom.window.document;
  try{
   assert.equal(d.querySelectorAll('.home-new-order').length,0);
   assert.equal(!!d.querySelector('.home-stage-panel'),role==='reader');
   if(role==='none')assert.match(d.querySelector('.forte-home').textContent,/Abra o menu/);
  }finally{dom.window.close();}
 }
});

test('cada etapa libera a próxima para a mesma OS depois da confirmação gravada',async()=>{
 const dom=await fixture('loading');const d=dom.window.document;
 const find=async selector=>{
  for(let i=0;i<100&&!d.querySelector(selector);i++)await new Promise(r=>setTimeout(r,5));
  return d.querySelector(selector);
 };
 try{
  d.querySelectorAll('.home-order-stages button')[1].click();
  (await find('.home-stage-panel li button')).click();
  assert.equal((await find('[data-stage-action="blocked"].home-stage-complete')).disabled,true);
  dom.window.confirmOrder();
  const ready=await find('[data-stage-action="ready"].home-stage-complete');
  assert.equal(ready.disabled,false);
  assert.equal(ready.textContent,'Carregado');
  for(const [action,next] of [['Carregado','Faturamento'],['Faturado','Conferência'],['Conferido','Protocolo']]){
   const button=await find('.home-stage-complete[data-stage-action="ready"]');
   assert.equal(button.textContent,action);
   const blocked=await find('.home-stage-actions button[data-stage-action="blocked"]:not(.home-stage-complete)');
   assert.equal(blocked.textContent,'Abrir '+next);
   assert.equal(blocked.disabled,true);
   button.click();
   assert.equal((await find('[data-stage-action="done"]')).textContent,action);
   const open=await find('.home-stage-actions button[data-stage-action="ready"]:not(.home-stage-complete)');
   assert.equal(open.textContent,'Abrir '+next+' · OS-000007');
   open.click();
   for(let i=0;i<100&&!d.querySelector('.home-stage-panel h3').textContent.startsWith(next);i++)await new Promise(r=>setTimeout(r,5));
   assert.match(d.querySelector('.home-stage-panel h3').textContent,new RegExp('^'+next));
   const printButtons=()=>[...d.querySelectorAll('.home-stage-panel button')].filter(b=>b.textContent==='Imprimir documentação da OS');
   assert.equal(printButtons().length,next==='Conferência'||next==='Protocolo'?1:0);
   if(next==='Conferência'||next==='Protocolo'){
    const w=dom.window,opened=[];
    const preview={document:{body:{}},location:{replace:url=>opened.push(url)}};
    w.open=()=>preview;
    w.URL.createObjectURL=blob=>{assert.equal(blob.type,'application/pdf');assert.ok(blob.size>100);return 'blob:os-documentacao';};
    w.URL.revokeObjectURL=()=>{};
    printButtons()[0].click();
    for(let i=0;i<100&&!opened.length;i++)await new Promise(r=>setTimeout(r,5));
    assert.deepEqual(opened,['blob:os-documentacao']);
    assert.equal(printButtons().length,1);
   }
  }
  assert.equal((await find('input[aria-label="Selecionar OS-000007"]')).checked,true);
  assert.equal((await find('.home-stage-complete[data-stage-action="ready"]')).textContent,'Gerar protocolo');
 }finally{dom.window.close();}
});

test('protocolo encaminha apenas as OS selecionadas ao sexto botão',async()=>{
 const dom=await fixture('protocol');const {document:d}=dom.window;
 const waitFor=async condition=>{
  for(let i=0;i<100&&!condition();i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(condition());
 };
 try{
  const buttons=d.querySelectorAll('.home-order-stages button');
  assert.equal(buttons.length,6);
  assert.match(buttons[4].textContent,/^Protocolo 3$/);
  assert.match(buttons[5].textContent,/^Entregue\/Elaine 0$/);
  buttons[4].click();
  await waitFor(()=>d.querySelectorAll('.home-protocol-table input').length===3);
  const boxes=d.querySelectorAll('.home-protocol-table input');
  boxes[0].click();
  boxes[1].click();
  const generate=d.querySelector('.home-stage-complete');
  await waitFor(()=>!generate.disabled);
  generate.click();
  await waitFor(()=>buttons[5].getAttribute('aria-expanded')==='true');
  assert.deepEqual(Array.from(dom.window.events),['c1','c2']);
  assert.equal(buttons[4].textContent,'Protocolo 1');
  assert.equal(buttons[5].textContent,'Entregue/Elaine 2');
  const panel=d.querySelector('.home-stage-panel');
  assert.deepEqual([...panel.querySelectorAll('li strong')].map(el=>el.textContent),['OS-000007','OS-000008']);
  assert.equal([...panel.querySelectorAll('li button')].filter(button=>button.textContent.startsWith('Baixar PDF')).length,2);
  buttons[4].click();
  await waitFor(()=>d.querySelectorAll('.home-protocol-table input').length===1);
  assert.equal(d.querySelector('.home-protocol-table input').getAttribute('aria-label'),'Selecionar OS-000009');
 }finally{dom.window.close();}
});

test('Forte Gestão installs one canonical application with the approved icon',()=>{
 const fs=require('node:fs');
 const path=require('node:path');
 const web=path.resolve(__dirname,'../apps/web');
 const read=p=>fs.readFileSync(path.join(web,p),'utf8');
 const manifest=JSON.parse(read('public/manifest.webmanifest'));
 assert.equal(manifest.name,'FORTE GESTÃO');
 assert.equal(manifest.short_name,'FORTE GESTÃO');
 assert.equal(manifest.id,'/');
 assert.equal(manifest.start_url,'/');
 for(const alias of ['pedidos-ft.webmanifest','financeiro.webmanifest'])
  assert.deepEqual(JSON.parse(read('public/'+alias)),manifest);
 for(const entry of ['index.html','pedidos-ft.html']){
  const dom=new JSDOM(read(entry));
  try{
   const d=dom.window.document;
   assert.equal(d.querySelector('meta[name="application-name"]').content,'FORTE GESTÃO');
   assert.equal(d.querySelector('meta[name="apple-mobile-web-app-title"]').content,'FORTE GESTÃO');
   assert.equal(d.querySelector('link[rel="manifest"]').getAttribute('href'),'/manifest.webmanifest');
   assert.equal(d.querySelector('link[rel="icon"]').getAttribute('href'),'/icons/forte-gestao-192.png');
   assert.equal(d.querySelector('link[rel="apple-touch-icon"]').getAttribute('href'),'/icons/forte-gestao-180.png');
   assert.doesNotMatch(d.title,/FORTE-OP|Pedidos FT/);
  }finally{dom.window.close();}
 }
 for(const n of [180,192,512]){
  const icon=fs.readFileSync(path.join(web,'public/icons/forte-gestao-'+n+'.png'));
  assert.equal(icon.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(icon.readUInt32BE(16),n);
  assert.equal(icon.readUInt32BE(20),n);
 }
 assert.deepEqual(manifest.icons.map(x=>x.src),['/icons/forte-gestao-192.png','/icons/forte-gestao-512.png']);
 const sw=read('public/sw.js');
 assert.match(sw,/forte-gestao-20261211-2/);
 assert.doesNotMatch(sw,/forte-op-icon|icons\/forte-op-/);
 assert.match(read('src/gestao-brand.js'),/GESTAO_ICON = '\/icons\/forte-gestao-192.png'/);
});

test('Buscar no Gmail aparece entre Operações e Novo pedido e funciona no Protocolo',async()=>{
 const dom=await fixture('gmail');const d=dom.window.document;
 try{
  const heading=d.querySelector('.home-heading');
  const protocol=[...d.querySelectorAll('.home-order-stages button')].find(button=>button.textContent.startsWith('Protocolo'));
  protocol.click();
  for(let i=0;i<100&&d.querySelector('.home-stage-panel h3').textContent!=='Protocolo';i++)await new Promise(r=>setTimeout(r,5));
  assert.deepEqual([...heading.children].map(el=>el.className||el.textContent),['Operações','home-gmail-search','home-new-order']);
  const before=dom.window.events.length;
  heading.querySelector('.home-gmail-search').click();
  for(let i=0;i<100&&dom.window.events.length===before;i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(dom.window.events.at(-1),'SYNC_SUPPLIER_INTAKE');
  assert.equal(dom.window.events.length,before+1);
  assert.equal(d.querySelector('.home-stage-panel h3').textContent,'Protocolo');
  assert.equal(d.querySelectorAll('.home-gmail-search').length,1);
 }finally{dom.window.close();}
});

test('Implantação mantém o vendedor original e permite avançar uma OS com venda registrada',async()=>{
 const dom=await fixture('sold');const d=dom.window.document;
 try{
  const panel=d.querySelector('.home-stage-panel');
  const open=[...panel.querySelectorAll('button')].find(button=>button.textContent.includes('OS-000007'));
  assert(open);
  open.click();
  for(let i=0;i<100&&!panel.querySelector('[aria-label="Vendas vinculadas à OS"]');i++)await new Promise(r=>setTimeout(r,5));
  const vendas=panel.querySelector('[aria-label="Vendas vinculadas à OS"]');
  assert(vendas);
  assert.equal(vendas.querySelectorAll('li').length,1);
  assert.match(vendas.textContent,/VEN-001.*Cliente A.*Vendedor original/);
  assert.doesNotMatch(vendas.textContent,/Juliana|VEN-002/);
  assert(![...panel.querySelectorAll('button')].some(button=>button.textContent==='Lançar venda'));
  const complete=panel.querySelector('.home-stage-complete');
  assert.equal(complete.disabled,false);
  complete.click();
  for(let i=0;i<100&&!panel.textContent.includes('encaminhada para Carregamento');i++)await new Promise(r=>setTimeout(r,5));
  assert.match(panel.textContent,/OS-000007 implantada após conferência.*Carregamento/);
 }finally{dom.window.close();}
});

test('busca leva a OS para Carregamento quando Implantação já foi concluída',async()=>{
 const dom=await fixture('loading');const w=dom.window,d=w.document;
 try{
  const input=d.querySelector('#home-load-search');
  const valueSetter=Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set;
  valueSetter.call(input,'OS 7');
  input.dispatchEvent(new w.Event('input',{bubbles:true}));
  for(let i=0;i<100&&!d.querySelector('.home-desktop-load-results button');i++)await new Promise(r=>setTimeout(r,5));
  d.querySelector('.home-desktop-load-results button').click();
  for(let i=0;i<100&&!d.querySelector('.home-stage-panel h3').textContent.includes('OS-000007');i++)await new Promise(r=>setTimeout(r,5));
  assert.match(d.querySelector('.home-stage-panel h3').textContent,/Carregamento.*OS-000007/);
  assert.deepEqual(Array.from(w.events),[]);
 }finally{dom.window.close();}
});

test('protocolo e Entregue/Elaine abrem a edição e os boletos da mesma OS',async()=>{
 const dom=await fixture('protocol');const d=dom.window.document;
 const until=async find=>{for(let i=0;i<100;i++){const value=find();if(value)return value;await new Promise(r=>setTimeout(r,5));}assert.fail('Controle não encontrado');};
 try{
  const stage=label=>[...d.querySelectorAll('.home-order-stages button')].find(button=>button.textContent.startsWith(label));
  stage('Protocolo').click();
  let edit=await until(()=>d.querySelector('button[aria-label="Editar OS-000007"]'));
  edit.click();
  let panel=await until(()=>d.querySelector('section[aria-label="Editar OS-000007"]'));
  assert.match(panel.textContent,/c1:faturamento/);
  assert.equal(stage('Protocolo').getAttribute('aria-expanded'),'true');
  [...panel.querySelectorAll('button')].find(b=>b.textContent==='Voltar à etapa atual').click();
  const choice=await until(()=>d.querySelector('input[aria-label="Selecionar OS-000007"]'));
  choice.click();
  const generate=await until(()=>[...d.querySelectorAll('button')].find(b=>b.textContent==='Gerar protocolo'&&!b.disabled));
  generate.click();
  edit=await until(()=>stage('Entregue/Elaine').getAttribute('aria-expanded')==='true'&&d.querySelector('button[aria-label="Editar OS-000007"]'));
  edit.click();
  panel=await until(()=>d.querySelector('section[aria-label="Editar OS-000007"]'));
  assert.match(panel.textContent,/c1:faturamento/);
  assert.equal(stage('Entregue/Elaine').getAttribute('aria-expanded'),'true');
  const tabs=()=>[...d.querySelectorAll('nav[aria-label="Seções desta OS"] button')];
  assert.deepEqual(tabs().map(button=>button.textContent),['Implantação','Carregamento','Faturamento','Conferência']);
  for(const [name,section] of [['Carregamento','carregamento'],['Implantação','implantacao'],['Conferência','conferencia']]){
   tabs().find(button=>button.textContent===name).click();
   await until(()=>d.querySelector('section[aria-label="Editar OS-000007"]').textContent.includes('c1:'+section));
   assert.equal(stage('Entregue/Elaine').getAttribute('aria-expanded'),'true');
  }

 }finally{dom.window.close();}
});

test('protocolo destaca OS pendente, abre correção e libera seleção com a nota anexada',async()=>{
 const dom=await fixture('protocol-pending');const w=dom.window,d=w.document;
 const until=async find=>{for(let i=0;i<100;i++){const v=find();if(v)return v;await new Promise(r=>setTimeout(r,5));}assert.fail('Controle não encontrado');};
 try{
  [...d.querySelectorAll('.home-order-stages button')].find(b=>b.textContent.startsWith('Protocolo')).click();
  const checkbox=()=>d.querySelector('input[aria-label="Selecionar OS-000008"]');
  const row=await until(()=>checkbox()?.closest('tr'));
  assert(row.classList.contains('home-protocol-pending'));
  assert.match(row.textContent,/Anexe a nota fiscal do fornecedor/);
  assert(checkbox().disabled);
  row.querySelector('button[aria-label="Editar OS-000008"]').click();
  const edit=await until(()=>d.querySelector('section[aria-label="Editar OS-000008"]'));
  assert.match(edit.textContent,/c2:carregamento/);
  w.addInvoice('c2');
  [...edit.querySelectorAll('button')].find(b=>b.textContent==='Voltar à etapa atual').click();
  await until(()=>checkbox()&&!checkbox().disabled);
  assert(!checkbox().closest('tr').classList.contains('home-protocol-pending'));
 }finally{dom.window.close();}
});

test('busca dentro da OS envia apenas a carga aberta e lista a categoria anexada',async()=>{
 const dom=await fixture('gmail');const w=dom.window,d=w.document;
 try{
  const panel=d.querySelector('.home-stage-panel');
  [...panel.querySelectorAll('button')].find(button=>button.textContent.includes('OS-000007')).click();
  for(let i=0;i<100&&!panel.querySelector('[aria-label="Busca de documentos da OS-000007"]');i++)await new Promise(r=>setTimeout(r,5));
  const search=panel.querySelector('[aria-label="Busca de documentos da OS-000007"]');
  assert(search);
  search.querySelector('button').click();
  for(let i=0;i<100&&!search.querySelector('details');i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(w.searchedLoad,'c1');
  assert.match(search.textContent,/NF-e de paletes.*459138/);
 }finally{w.close();}
});

test('comprovante localizado exige a mesma OS, pagador, beneficiário e autenticação',async()=>{
 const {classifyCustomerPayment}=await import('../supabase/functions/gmail-central/customer-documents.mjs');
 const scope={payer:'28346277000190',issuer:'49832961000232',os:'15'};
 const pdf='COMPROVANTE DE PAGAMENTO PIX\nPAGADOR CNPJ 28.346.277/0001-90\nRECEBEDOR CNPJ 49.832.961/0002-32\nAUTENTICAÇÃO: ABCDEFGH1234567890';
 assert.equal(classifyCustomerPayment(pdf,'OS 000015',scope)?.categoria,'COMPROVANTE PAGAMENTO CLIENTE');
 assert.equal(classifyCustomerPayment(pdf,'OS 000016',scope),null);
 assert.equal(classifyCustomerPayment(pdf,'OS 000015 e OS 000016',scope),null);
 assert.equal(classifyCustomerPayment(pdf+'\nPAGAMENTO AGENDADO','OS 000015',scope),null);
 assert.equal(classifyCustomerPayment(pdf,'OS 000015',{...scope,payer:'12345678000190'}),null);
});

test('Implantação abre a busca de paletes pela reserva para um operador e orienta a gravação',async()=>{
 const dom=await fixture('pallet');const w=dom.window,d=w.document;
 try{
  const panel=d.querySelector('.home-stage-panel');
  [...panel.querySelectorAll('button')].find(button=>button.textContent.includes('OS-000013')).click();
  for(let i=0;i<100&&!panel.querySelector('[aria-label="NF de paletes"]');i++)await new Promise(r=>setTimeout(r,5));
  const pallet=panel.querySelector('[aria-label="NF de paletes"]');
  assert(pallet);
  pallet.querySelector('button').click();
  for(let i=0;i<100&&!pallet.querySelector('[role="status"]');i++)await new Promise(r=>setTimeout(r,5));
  assert.equal(w.palletRequest.reservationId,'reserved-13');
  assert.equal(w.palletRequest.cargaId,undefined);
  assert.match(pallet.querySelector('[role="status"]').textContent,/459138.*Clique em Gravar/);
 }finally{w.close();}
});


test('gravar correção volta à Conferência na mesma OS e falha preserva a edição',async()=>{
 const dom=await fixture('correction');const w=dom.window,d=w.document;
 const until=async find=>{for(let i=0;i<100;i++){const value=find();if(value)return value;await new Promise(r=>setTimeout(r,5));}assert.fail('Controle não encontrado');};
 const heading=()=>d.querySelector('.home-stage-panel h3').textContent;
 const edit=()=>d.querySelector('section[aria-label="Editar OS-000007"]');
 const button=(parent,text)=>[...parent.querySelectorAll('button')].find(b=>b.textContent.trim()===text);
 try{
  [...d.querySelectorAll('.home-order-stages button')].find(b=>b.textContent.startsWith('Conferência')).click();
  (await until(()=>[...d.querySelectorAll('.home-stage-queue button')].find(b=>b.textContent.includes('OS-000007')))).click();
  const open=async section=>(await until(()=>button(d.querySelector('nav[aria-label="Seções desta OS"]')||d,section))).click();
  await open('Carregamento');
  w.rejectCorrection=true;
  (await until(()=>edit()&&button(edit(),'Gravar correção'))).click();
  await until(()=>edit()?.textContent.includes('Correção recusada'));
  w.rejectCorrection=false;
  button(edit(),'Gravar correção').click();
  await until(()=>!edit()&&heading().includes('Conferência · OS-000007'));
  await open('Faturamento');
  (await until(()=>edit()&&button(edit(),'Anexar boleto'))).click();
  const finish=await until(()=>edit()&&button(edit(),'Concluir e voltar · Conferência'));
  button(edit(),'Anexar boleto').click();
  finish.click();
  await until(()=>!edit()&&heading().includes('Conferência · OS-000007'));
  assert.deepEqual(Array.from(w.events,event=>[event.action,event.cargaId]),[
   ['LOAD_LOGISTICS_CORRECT','c1'],['LOAD_LOGISTICS_CORRECT','c1'],['DOCUMENT_ADD','c1'],['DOCUMENT_ADD','c1'],
  ]);
 }finally{dom.window.close();}
});


test('Início busca Gmail e exibe somente OS em aberto em ordem numérica, incluindo as reservas',async()=>{
 const dom=await fixture('open-orders');const w=dom.window,d=w.document;
 const until=async find=>{for(let i=0;i<100;i++){const result=find();if(result)return result;await new Promise(r=>setTimeout(r,5));}assert.fail('Controle não encontrado');};
 try{
  await until(()=>w.events.includes('SYNC_SUPPLIER_INTAKE'));
  const queue=()=>[...d.querySelectorAll('.home-stage-queue li button:first-child')];
  assert.deepEqual(queue().map(b=>b.querySelector('strong').textContent),['OS-000002','OS-000007','OS-000010','OS-000013']);
  assert.match(queue().at(-1).textContent,/Implantação · Gmail/);
  queue().find(b=>b.textContent.includes('OS-000010')).click();
  await until(()=>d.querySelector('.home-stage-panel h3').textContent.includes('Faturamento · OS-000010'));
  assert.equal(w.events.some(event=>event?.action==='OS_STAGE_COMPLETE'),false);
 }finally{dom.window.close();}
});
