const {test}=require('node:test'),assert=require('node:assert/strict');
const {build}=require('esbuild'),{JSDOM}=require('jsdom');
test('capacity dialog: No never sends; Yes sends the exact acknowledgement; full load skips dialog',async()=>{
 const source=`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import Orders from './apps/web/src/OrdersWorkspace.jsx';
 const driver={id:'m',nome:'Motorista',placa1:'TESTE01',capacidadeMaximaKg:40000};
 const order={id:'o',numero:'PEDIDO-TESTE',fornecedorId:'f',fornecedor:'CSN',motoristaId:'m',motorista:driver.nome,placas:[driver.placa1],pesoKg:38000,itens:[{produtoId:'p',produto:'Cimento',qtd:760}],status:'RASCUNHO'};
 function Harness(){const [data,setData]=useState({motoristas:[driver],comprasFornecedor:[order],fornecedores:[{id:'f',nome:'CSN',emailPedidos:'teste@example.invalid'}],cargas:[],produtos:[]});window.makeFull=()=>setData(d=>({...d,comprasFornecedor:d.comprasFornecedor.map(o=>({...o,pesoKg:40000}))}));return <Orders data={data} currentUser={{}} onCommit={async b=>{window.calls.push(b);return {};}}/>;}createRoot(document.getElementById('root')).render(<Harness/>);`;
 const code=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',jsx:'automatic',outfile:'harness.js',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'mock',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase=null;export const getAuthContext=()=>null;'}));}}]});
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only'}),w=dom.window;
 const wait=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('UI did not settle');};
 const button=text=>Array.from(w.document.querySelectorAll('button')).find(b=>b.textContent===text);
 try{w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.calls=[];w.eval(code.outputFiles.find(f=>f.path.endsWith('.js')).text);await wait(()=>button('Ver espelho do pedido'));button('Ver espelho do pedido').click();await wait(()=>button('Enviar pedido'));button('Enviar pedido').click();await wait(()=>button('Conferi — enviar PDF pelo e-mail corporativo'));
  await wait(()=>button('Conferi — enviar PDF pelo e-mail corporativo')&&!button('Conferi — enviar PDF pelo e-mail corporativo').disabled);button('Conferi — enviar PDF pelo e-mail corporativo').click();await wait(()=>w.document.querySelector('[role=alertdialog]'));assert.match(w.document.querySelector('[role=alertdialog]').textContent,/38.000 kg.*40.000 kg.*2.000 kg/);assert.equal(w.document.activeElement.textContent,'Não');button('Não').click();await wait(()=>!w.document.querySelector('[role=alertdialog]'));assert.equal(w.calls.filter(b=>b.action==='SUPPLIER_SEND').length,0);
  await wait(()=>button('Conferi — enviar PDF pelo e-mail corporativo')&&!button('Conferi — enviar PDF pelo e-mail corporativo').disabled);button('Conferi — enviar PDF pelo e-mail corporativo').click();await wait(()=>button('Sim'));button('Sim').click();await wait(()=>w.calls.some(b=>b.action==='SUPPLIER_SEND'));const sent=w.calls.find(b=>b.action==='SUPPLIER_SEND');assert.deepEqual(JSON.parse(sent.capacityConfirmation),['m','',['TESTE01','','',''],40000,38000]);
  await wait(()=>!w.document.querySelector('[role=alertdialog]'));w.makeFull();await new Promise(r=>setTimeout(r,20));await wait(()=>button('Conferi — enviar PDF pelo e-mail corporativo')&&!button('Conferi — enviar PDF pelo e-mail corporativo').disabled);button('Conferi — enviar PDF pelo e-mail corporativo').click();await wait(()=>w.calls.filter(b=>b.action==='SUPPLIER_SEND').length===2);assert.equal(w.document.querySelector('[role=alertdialog]'),null);assert.equal(w.calls.filter(b=>b.action==='SUPPLIER_SEND')[1].capacityConfirmation,undefined);
 }finally{w.close();}
});

test('custo fiscal é exclusivo do galpão registrado e vem dos valores da NF-e',async()=>{
 const source=`import {isOwnWarehouseDestination,fiscalUnitCosts} from './apps/web/src/OrdersWorkspace.jsx';
 Object.assign(window,{isOwnWarehouseDestination,fiscalUnitCosts});`;
 const code=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'js'},bundle:true,write:false,format:'iife',jsx:'automatic',outfile:'harness.js',
  plugins:[{name:'fixture',setup(b){
   b.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'mock',namespace:'fixture'}));
   b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase=null;export const getAuthContext=()=>null;'}));
  }}]});
 const {window}=new JSDOM('',{runScripts:'outside-only'});
 try{
  window.TextEncoder=TextEncoder;window.TextDecoder=TextDecoder;window.eval(code.outputFiles.find(f=>f.path.endsWith('.js')).text);
  const units=[{id:'go',nome:'Galpão Caldas Novas'},{id:'mg',nome:'Matriz Monte Carmelo'}];
  const warehouse={destinoTipo:'GALPÃO',destino:'Galpão Caldas Novas',destinoEstoqueUnidadeId:'go'};
  assert.equal(window.isOwnWarehouseDestination(warehouse,units),true);
  assert.equal(window.isOwnWarehouseDestination({...warehouse,destino:'Matriz Monte Carmelo',destinoEstoqueUnidadeId:''},units),true);
  assert.equal(window.isOwnWarehouseDestination({...warehouse,destinoTipo:'VENDA DIRETA'},units),false);
  assert.equal(window.isOwnWarehouseDestination({...warehouse,destinoOutro:true},units),false);
  assert.equal(window.isOwnWarehouseDestination({...warehouse,destino:'Outra cidade'},units),false);
  assert.equal(window.isOwnWarehouseDestination({...warehouse,destinoEstoqueUnidadeId:'mg'},units),false);
  assert.equal(window.fiscalUnitCosts(undefined).size,0);
  const costs=window.fiscalUnitCosts({itens:[
   {produtoId:'p40',qtd:10,totalFiscalCentavos:25000,custoUnitario:99,precoTabela:45},
   {produtoId:'p40',qtd:15,totalFiscalCentavos:45000},
   {produtoId:'p50',qtd:20,totalFiscalCentavos:63333},
   {produtoId:'sem-nf',qtd:4,custoUnitario:99}
  ]});
  assert.deepEqual(Array.from(costs,([id,cost])=>[id,cost]),[['p40',28],['p50',31.6665]]);
 }finally{window.close();}
});
