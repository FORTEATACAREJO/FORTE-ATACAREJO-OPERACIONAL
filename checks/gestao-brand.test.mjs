import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';

const read = file => readFileSync(new URL('../apps/web/src/' + file, import.meta.url), 'utf8');

test('o endereço antigo abre Compras na interface principal e preserva o convite', () => {
 const brand = read('gestao-brand.js');
 const icon = brand.match(/GESTAO_ICON = '([^']+)'/)[1];
 assert.ok(existsSync(new URL('../apps/web/public' + icon, import.meta.url)));
 assert.match(read('main.jsx'), /document.title=GESTAO_NAME/);
 assert.match(read('main.jsx'), /purchasesAccess:new URLSearchParams\(location.search\).get\('cadastro'\)==='1'/);
 for(const host of ['forte-vendas.onrender.com','pedidos-ft.onrender.com']){
  let redirected;
  runInNewContext(read('pedidos-ft-main.jsx'), {
  URL,
  window: {location: {
   href: 'https://'+host+'/pedidos-ft.html?cadastro=1',
   replace: url => { redirected = url.href; },
  }},
 });
  assert.equal(redirected,'https://forte-vendas.onrender.com/?cadastro=1&forte_view=comprasFornecedor');
 }
 assert.match(read('App.jsx'), /integratedPurchases=tab==="comprasFornecedor"&&isMaster/);
 assert.match(read('App.jsx'), /onPurchase=\{\(\)=>\{setPurchaseLoadId\(""\);setWorkflowInitialTab\("fornecedor"\);setTab\("comprasFornecedor"\);\}\}/);
 assert.doesNotMatch(read('OrdersWorkspace.jsx'), /href="\/pedidos-ft.html"/);
});

test('o Agente Master abre a prévia e entrega o pedido ao editor na mesma tela de Compras', async () => {
 const bundle = await build({
  stdin: {
   contents: `
    import {createRoot} from 'react-dom/client';
    import {useState} from 'react';
    import Purchases from './apps/web/src/PedidosFTApp.jsx';
    import {OperationContextNav} from './apps/web/src/OperationsNavigation.jsx';
    import {applyWorkflow} from './supabase/functions/orders-workflow/domain.mjs';
    const profile={user_id:'master-test',empresa_id:'test',perfil:'MASTER',nome:'Teste',ativo:true,status_aprovacao:'APROVADO'};
    const initial={
      unidades:[{id:'go',nome:'Filial GO',cnpj:'11111111000191'}],
      fornecedores:[{id:'ciplan',nome:'CIPLAN',modalidadeFrete:'CIF',localCarregamentoPadrao:'Sobradinho',
       condicaoPaletes:'COM_PALETES',condicaoPagamento:'14 DIAS',codigosPorCnpj:{'11111111000191':'242489'},
       produtosNegociados:[{produtoId:'cp2',custoUnitario:27}]}],
      locais:[{id:'sob',nome:'Sobradinho',ativo:true}],
      produtos:[{id:'cp2',nome:'CP II',marca:'CIPLAN',pesoKg:50,palletQtd:40}],
    };
    function App(){
     const [data,setData]=useState(initial);
     const [mount,setMount]=useState(0);
     window.reopenPurchase=()=>setMount(prev=>prev+1);
     return <main><nav aria-label="Forte Gestão">Início · Compras · Cargas</nav><Purchases
       key={mount} profile={profile} data={data} initialTab="fornecedor"
       dossierNavigation={<OperationContextNav screen="comprasFornecedor" canAccess={()=>true} onNavigate={()=>{}}/>} onCommit={async body=>{
        const out=applyWorkflow(data,body,profile,{id:crypto.randomUUID(),at:'2026-12-11T20:00:00Z'});
        setData(out.state);window.purchaseState=out.state;return out.result;
       }}/></main>;
    }
    createRoot(document.getElementById('root')).render(<App/>);
   `,
   resolveDir: process.cwd(), loader:'jsx',
  },
  bundle:true, jsx:'automatic', format:'iife', outfile:'compras-fixture.js', write:false,
  plugins:[{name:'mock-supabase',setup(build){
   build.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'supabase',namespace:'mock'}));
   build.onLoad({filter:/supabase/,namespace:'mock'},()=>({contents:`
    export const supabase=null;
    export const getAuthContext=()=>null;
    export const loadCloudState=()=>{throw Error('Unexpected network read');};
    export const saveCloudState=()=>{throw Error('Unexpected network write');};
   `}));
  }}],
 });
 const location='https://gestao.fixture/?forte_view=comprasFornecedor';
 const dom=new JSDOM('<div id="root"></div>',{url:location,runScripts:'outside-only'});
 try {
  const {window}=dom;
  window.scrollTo=()=>{};
  window.TextEncoder=TextEncoder;
  window.TextDecoder=TextDecoder;
  window.structuredClone=structuredClone;
  window.confirm=()=>true;
  window.prompt=()=>'Pedido duplicado no teste';
  window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  window.open=()=>{throw Error('Compras não deve abrir outra janela');};
  window.eval(bundle.outputFiles.find(file=>file.path.endsWith('.js')).text);
  const {document}=window;
  async function waitFor(find){
   for(let i=0;i<100;i++){
    const result=find();
    if(result)return result;
    await new Promise(resolve=>setTimeout(resolve,5));
   }
   assert.fail('Não encontrou o controle esperado');
  }
  const button=label=>waitFor(()=>[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===label&&!el.disabled));
  async function select(label,value){
   const control=await waitFor(()=>document.querySelector('select[aria-label="'+label+'"]'));
   assert.ok([...control.options].some(option=>option.value===value),label);
   control.value=value;
   control.dispatchEvent(new window.Event('change',{bubbles:true}));
   await new Promise(resolve=>setTimeout(resolve,5));
  }
  const purchaseNav=()=>document.querySelector('nav[aria-label="Compras"]');
  await waitFor(()=>[...document.querySelectorAll('h3')].some(el=>el.textContent==='Novo pedido'));
  assert.equal(purchaseNav(),null);
  assert.ok(document.querySelector('select[aria-label="Fornecedor"]'));
  await select('Fornecedor','ciplan');
  const initialSupplier=document.querySelector('select[aria-label="Fornecedor"]');
  await waitFor(()=>[...Array(window.localStorage.length)].some((_,index)=>window.localStorage.key(index).startsWith('forte:pedido-rascunho:')));
  window.reopenPurchase();
  await waitFor(()=>{const current=document.querySelector('select[aria-label="Fornecedor"]');return current&&current!==initialSupplier&&current.value==='ciplan';});
  await (await button('Voltar a Compras')).click();
  await waitFor(()=>document.querySelector('.pedidos-ft-page > .pedidos-ft-standalone .ft-app'));
  assert.deepEqual([...purchaseNav().querySelectorAll('button')].map(el=>el.textContent),
   ['Pedidos','Notas de entrada','Reposição de estoque']);
  await (await button('Pedido com Agente Master')).click();
  await select('Fornecedor','ciplan');
  await select('Empresa / CNPJ','go');
  await (await button('+ Incluir produto')).click();
  await select('Produto 1','cp2');
  await (await button('Gerar prévia do pedido')).click();
  assert.match((await waitFor(()=>document.querySelector('[aria-label="Prévia exata do pedido ao fornecedor"]'))).textContent,/14 dias/i);
  assert.equal(window.purchaseState,undefined);
  await (await button('Continuar para gravar a OS')).click();
  await waitFor(()=>document.querySelector('[aria-label="Custo unitário 1"]')?.value==='27');
  assert.ok([...document.querySelectorAll('h3')].some(el=>el.textContent==='Novo pedido'));
  assert.equal(purchaseNav(),null);
  assert.equal(document.querySelector('a[href*="crm.ciplan.com.br"]'),null);
  assert.equal(window.location.href,location);
  assert.equal(document.querySelector('main > nav').textContent,'Início · Compras · Cargas');
  await (await button('Gravar')).click();
  await waitFor(()=>window.purchaseState?.cargas?.length===1);
  assert.equal(window.purchaseState.comprasFornecedor[0].numero,'OS-000001');
  assert.equal(window.purchaseState.comprasFornecedor[0].itens[0].qtd,40);
  assert.equal(window.purchaseState.comunicacoes?.length||0,0);
  const generated=await waitFor(()=>document.querySelector('[aria-label="Pedido gerado"]'));
  assert.equal([...Array(window.localStorage.length)].some((_,index)=>window.localStorage.key(index).startsWith('forte:pedido-rascunho:')),false);
  assert.match(generated.querySelector('h3').textContent,/OS-000001/);
  assert.deepEqual([...generated.querySelectorAll('button')].map(button=>button.textContent.trim()),
   ['Gravar','Editar','Excluir','Fornecedor','Motorista','Faturamento','Conferência']);
  await (await button('Fornecedor')).click();
  const sendPanel=generated.querySelector('[aria-label="Pedido ao fornecedor"]');
  assert.equal(sendPanel.querySelectorAll('fieldset').length,1);
  assert.deepEqual([...sendPanel.querySelectorAll('label')].map(x=>x.textContent),['E-mail','WhatsApp']);
  assert.match(sendPanel.querySelector('summary').textContent,/Prévia do pedido/);
  await (await button('Motorista')).click();
  await (await button('Preparar ordem ao motorista')).click();
  await waitFor(()=>document.querySelector('[aria-label="1. Número oficial do pedido do fornecedor"]'));
  assert.equal(window.location.href,location);
  await (await button('Voltar a Compras')).click();
  await (await button('Excluir')).click();
  await waitFor(()=>window.purchaseState?.cargas?.[0].status==='CANCELADA');
  assert.equal(window.purchaseState.comprasFornecedor[0].status,'CANCELADO');
  assert.equal(window.purchaseState.comprasFornecedor[0].numero,'OS-000001');
 } finally {
  dom.window.close();
 }
});

test('Compras grava a OS sem depender de uma gravação local bloqueada',async()=>{
 const app=read('App.jsx');
 const source=app.slice(app.indexOf('  function commitPurchaseWorkflow('),app.indexOf('  async function commitItauCollection('));
 const data={ajusteLocal:'pendente'},remote={comprasFornecedor:[{numero:'OS-000001'}]};
 const invocations=[],displays=[],backups=[];
 const commit=runInNewContext(source+'\ncommitPurchaseWorkflow;',{
  supabaseConfigured:true,workflowBusy:{current:false},cloudTimer:{current:null},clearTimeout:()=>{},
  supabase:{functions:{invoke:async (name,{body})=>{
   invocations.push([name,body.requestId]);
   if(invocations.length===1)return {error:{context:{status:409}}};
   return {data:{ok:true,numero:'OS-000001'}};
  }}},
  saveCloudState:()=>{throw Error('Atualize os dados antes de continuar.');},
  loadCloudState:async()=>remote,data,confirmedData:{current:{}},
  preserveCloudChanges:value=>backups.push(value),displayCloudState:value=>displays.push(value),tabHistory:{markClean(){}}
 });
 assert.equal((await commit({action:'SUPPLIER_CREATE',requestId:'pedido-1'})).numero,'OS-000001');
 assert.deepEqual(invocations,[['orders-workflow','pedido-1'],['orders-workflow','pedido-1']]);
 assert.deepEqual(backups,[data]);
 assert.deepEqual(displays,[remote]);
 assert.match(app,/<PedidosFTApp[\s\S]*?onCommit=\{commitPurchaseWorkflow\}/);
});
