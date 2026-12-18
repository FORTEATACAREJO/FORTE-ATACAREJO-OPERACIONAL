const {test}=require('node:test'),assert=require('node:assert/strict'),{build}=require('esbuild'),{JSDOM}=require('jsdom');
test('spreadsheet groups rows, opens workflow inline, selects sales for invoice and moves completed loads to history',async()=>{
 const source=`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import Sheet from './apps/web/src/OperationSheet.jsx';
 const initial={vendas:[{id:'a',grupoPedidoId:'ga',numeroVenda:'VEN-A',cliente:'Cliente A',produto:'Cimento',produtoId:'p',qtd:60,status:'APROVADO'},{id:'b',grupoPedidoId:'gb',numeroVenda:'VEN-B',cliente:'Cliente B',produto:'Cimento',produtoId:'p',qtd:40,status:'APROVADO'}],produtos:[{id:'p',nome:'Cimento',marca:'CSN',pesoKg:50,unidadeMedida:'SC'}],fornecedores:[{id:'f',nome:'CSN',cnpj:'11111111000191',modalidadeFrete:'CIF',emailPedidos:'pedidos@example.test',whatsapp:'5564999990000'}],notasFiscais:[{id:'nf',numero:'100',emitente:'CSN',emitenteCnpj:'11111111000191',produtos:[{produto:'Cimento',quantidade:100}]}],unidades:[{id:'u',nome:'Galpão'}]};function Harness(){const[data,setData]=useState(initial);window.group=()=>setData(d=>({...d,vendas:d.vendas.map(v=>({...v,cargaId:'c',totalVenda:v.qtd*2})),comprasFornecedor:[{id:'buy',cargaId:'c',numero:'FC-1',fornecedorId:'f',fornecedor:'CSN',custoTotal:120,modalidadeFrete:'CIF'}],cargas:[{id:'c',codigo:'FC-1',compraFornecedorId:'buy',vendaIds:['a','b'],itens:[],modalidadeFrete:'CIF'}],documentos:[{id:'arquivo',vendaId:'ga',fileId:'file-a',filename:'arquivo-da-venda.pdf',categoria:'ANEXO DA VENDA',validationStatus:'RECEBIDO'}]}));window.finish=()=>setData(d=>({...d,vendas:d.vendas.map(v=>({...v,status:'ENTREGUE'})),cargas:d.cargas.map(c=>({...c,finalizadaEm:'done'}))}));return <Sheet data={data} currentUser={{master:true,perfil:"MASTER"}} canEdit onCommit={async b=>{window.calls.push(b);if(window.failCancel)throw Error('Falha temporária na gravação');return {ok:true}}} onBilling={v=>window.billed=v.id} onRefresh={async()=>{window.refreshCount++;}}/>};createRoot(document.getElementById('root')).render(<Harness/>);`;
 const code=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',jsx:'automatic',outfile:'harness.js',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'mock',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export let supabase=null;window.disableGmail=()=>{supabase=null;};window.enableGmail=()=>{supabase={functions:{invoke:async(name,request)=>{window.gmailCalls.push({name,...request.body});return {data:name==="gmail-central"?{found:1}:{count:1}}}}};};export const getAuthContext=()=>null;'}));}}]});
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only'}),w=dom.window;const wait=async fn=>{for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,5));}assert.fail('Sheet UI did not settle')},button=t=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===t);
 try{w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.calls=[];w.gmailCalls=[];w.refreshCount=0;w.eval(code.outputFiles.find(f=>f.path.endsWith('.js')).text);await wait(()=>w.document.querySelectorAll('.operation-sheet>.sheet-scroll tbody tr').length===2);let selects=w.document.querySelectorAll('.operation-sheet>.sheet-scroll input[type=checkbox]');selects[0].click();selects[1].click();await wait(()=>!button('Gerar pedido ao fornecedor').disabled);button('Gerar pedido ao fornecedor').click();await wait(()=>w.document.querySelector('.sheet-editor .ow'));assert(w.document.querySelector('.sheet-editor').textContent.includes('Novo pedido ao fornecedor'));assert.equal(w.document.querySelector('[aria-label="Quantidade 1"]').value,'100');button('Fechar detalhes').click();await wait(()=>!w.document.querySelector('.sheet-editor'));button('Agrupar com uma nota fiscal').click();await wait(()=>button('100'));button('100').click();await wait(()=>button('Agrupar vendas nesta nota fiscal'));assert.equal(w.document.querySelector('[aria-label="Frete do fornecedor na NF"]').value,'CIF');assert.equal(w.document.querySelector('[aria-label="Frete do fornecedor na NF"]').readOnly,true);assert.equal(button('Agrupar vendas nesta nota fiscal').disabled,false);button('Fechar detalhes').click();w.enableGmail();w.group();await wait(()=>w.document.querySelectorAll('.operation-sheet>.sheet-scroll tbody tr').length===1);assert.match(w.document.querySelector('.operation-sheet>.sheet-scroll').textContent,/Cliente A.*Cliente B/);assert.match(w.document.querySelector('.operation-sheet>.sheet-scroll').textContent,/CIF • sem frete separado/);
 const loadCard=w.document.querySelector('.sheet-mobile-card');
 const cardButtons=[...loadCard.querySelectorAll('button')];
 const exclude=cardButtons.find(b=>b.textContent==='Excluir OS');
 assert.ok(exclude);
 const gmail=cardButtons.find(b=>b.textContent.trim()==='Buscar no Gmail');
 assert.ok(gmail);
 gmail.click();
 await wait(()=>loadCard.querySelector('[role="status"]')?.textContent.includes('1 documento vinculado'));
 assert.deepEqual(JSON.parse(JSON.stringify(w.gmailCalls)),[
  {name:'gmail-central',action:'IMPORT_ORDER_DOCUMENTS',cargaId:'c'},
  {name:'orders-workflow',action:'SUPPLIER_DOCS_SYNC',cargaId:'c'}
 ]);
 assert.equal(w.refreshCount,1);
 w.disableGmail();
 assert.equal(loadCard.querySelector('input[type=checkbox]'),null);
 assert.equal(w.document.querySelector('.sheet-selection'),null);
 cardButtons.find(b=>b.textContent==='Financeiro').click();
 const finance=()=>w.document.querySelector('[aria-label="Financeiro da OS"]');
 await wait(finance);
 assert.match(finance().textContent,/200,00/);
 assert.match(finance().textContent,/120,00/);
 assert.match(finance().textContent,/80,00/);
 assert.equal(w.billed,undefined);
 cardButtons.find(b=>b.textContent==='Fornecedor').click();
 const supplier=()=>w.document.querySelector('[aria-label="Fornecedor da OS"]');
 await wait(supplier);
 assert.match(supplier().textContent,/pedidos@example.test/);
 assert.equal(supplier().querySelectorAll('input[type=radio]').length,2);
 const panelActions=()=>w.document.querySelector('[aria-label="Ações da OS"]');
 const panelButton=name=>[...panelActions().querySelectorAll('button')].find(b=>b.textContent===name);
 assert.equal(panelButton('Fornecedor').getAttribute('aria-pressed'),'true');
 panelButton('Motorista').click();
 const cif=()=>w.document.querySelector('[aria-label="Motorista da carga CIF"]');
 await wait(cif);
 assert.equal(supplier(),null);
 assert.equal(panelButton('Fornecedor').getAttribute('aria-pressed'),'false');
 assert.equal(panelButton('Motorista').getAttribute('aria-pressed'),'true');
 assert.equal(w.document.activeElement.textContent,'Motorista · FC-1');
 panelButton('Fornecedor').click();
 await wait(supplier);
 assert.equal(cif(),null);
 cardButtons.find(b=>b.textContent==='Motorista').click();
 await wait(cif);
 assert.equal(supplier(),null);
 assert.match(cif().textContent,/Motorista indicado pela fábrica/);
 assert.doesNotMatch(cif().textContent,/Pallets desta carga|Gravar ordem conferida|Condições desta carga/);
 const cifButton=name=>[...cif().querySelectorAll('button')].find(b=>b.textContent===name);
 assert.ok(cifButton('Salvar motorista na OS'));
 cifButton('Enviar ordem de carregamento').click();
 await wait(()=>cifButton('Confirmar e enviar por WhatsApp'));
 assert.equal(cifButton('Confirmar e enviar por WhatsApp').disabled,true);


 assert.equal(cardButtons.some(b=>b.textContent==='Abrir ficha'),false);
 assert.equal(w.document.querySelectorAll('.sheet-desktop-table tbody button').length>0,true);
 assert.equal([...w.document.querySelectorAll('.sheet-desktop-table tbody button')].filter(b=>b.textContent==='Abrir OS').length,1);
 w.history.replaceState({...w.history.state,forteTabs:{'orders-c':'fornecedor'}},'');
 cardButtons.find(b=>b.textContent==='Abrir OS').click();
 await wait(()=>w.document.querySelector('.sheet-editor .ow'));
 assert.equal(w.document.querySelector('.sheet-editor .ow-tabs'),null);
 assert.doesNotMatch(w.document.querySelector('.sheet-editor').textContent,/Novo pedido ao fornecedor/);
 const openedOS=w.document.querySelector('.sheet-editor');
 assert.match(openedOS.textContent,/Histórico e auditoria/);
 assert.match(openedOS.textContent,/arquivo-da-venda.pdf/);
 assert.match(openedOS.textContent,/Outro anexo da venda/);
 assert.match(openedOS.textContent,/60 Cimento/);
 assert.equal(openedOS.querySelectorAll('[aria-label="Ações da OS"] .sheet-delete').length,1);
 [...openedOS.querySelectorAll('button')].find(b=>b.textContent==='Editar OS').click();
 const paymentPanel=()=>w.document.querySelector('[aria-label="Editar pagamento da venda"]');
 await wait(paymentPanel);
 const choose=(select,value)=>{select.value=value;select.dispatchEvent(new w.Event('change',{bubbles:true}));};
 choose(paymentPanel().querySelector('select'),'ga');
 await wait(()=>paymentPanel().querySelectorAll('select').length===2);
 choose(paymentPanel().querySelectorAll('select')[1],'PIX');
 const term=paymentPanel().querySelector('input');
 Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(term,'À VISTA');
 term.dispatchEvent(new w.Event('input',{bubbles:true}));
 const save=()=>[...paymentPanel().querySelectorAll('button')].find(b=>b.textContent==='Salvar pagamento');
 await wait(()=>!save().disabled);
 save().click();
 await wait(()=>!paymentPanel());
 assert.deepEqual([w.calls.at(-1).action,w.calls.at(-1).cargaId,w.calls.at(-1).vendaId,w.calls.at(-1).formaPagamento],['SALE_PAYMENT_EDIT','c','ga','PIX']);
 const callCount=w.calls.length;
 w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
 const confirmDialog=()=>w.document.querySelector('dialog[open]');
 const dialogButton=label=>[...confirmDialog().querySelectorAll('button')].find(b=>b.textContent===label);
 exclude.click();
 await wait(confirmDialog);
 assert.match(confirmDialog().textContent,/Excluir OS FC-1/);
 assert.equal(w.calls.length,callCount);
 dialogButton('Voltar').click();
 await wait(()=>!confirmDialog());
 assert.equal(w.calls.length,callCount);
 exclude.click();
 await wait(confirmDialog);
 w.failCancel=true;
 dialogButton('Confirmar exclusão').click();
 await wait(()=>confirmDialog()?.querySelector('[role="alert"]'));
 assert.match(confirmDialog().textContent,/Falha temporária na gravação/);
 assert.equal(w.calls.at(-1).action,'LOAD_CANCEL');
 assert.equal(w.calls.at(-1).cargaId,'c');
 const requestId=w.calls.at(-1).requestId;
 w.failCancel=false;
 dialogButton('Confirmar exclusão').click();
 await wait(()=>!confirmDialog());
 assert.equal(w.calls.length,callCount+2);
 assert.equal(w.calls.at(-1).requestId,requestId);
 w.finish();await wait(()=>w.document.querySelectorAll('.operation-sheet>.sheet-scroll tbody tr').length===0);const history=[...w.document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Histórico'));history.click();await wait(()=>w.document.querySelectorAll('.operation-sheet>.sheet-scroll tbody tr').length===1);assert.match(w.document.querySelector('.operation-sheet>.sheet-scroll').textContent,/Arquivada no histórico/);assert.equal(button('Buscar no Gmail'),undefined);
 }finally{w.close()}
});

test('spreadsheet filter survives component remount and is scoped to the signed-in user',async()=>{
 const source=`import React,{useState}from'react';import{createRoot}from'react-dom/client';import Sheet from'./apps/web/src/OperationSheet.jsx';function Harness(){const[show,setShow]=useState(true),[owner,setOwner]=useState('actor-a');window.toggle=()=>setShow(x=>!x);window.owner=()=>setOwner('actor-b');return show?<Sheet data={{vendas:[]}} currentUser={{id:owner}}/>:<p>Outra tela</p>;}createRoot(document.getElementById('root')).render(<Harness/>);`;
 const code=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',jsx:'automatic',outfile:'harness.js',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'mock',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase=null;export const getAuthContext=()=>null;'}));}}]});
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only'}),w=dom.window;
 const wait=async f=>{for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setTimeout(r,5));}assert.fail('Filter did not settle');};
 try{w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.eval(code.outputFiles.find(f=>f.path.endsWith('.js')).text);await wait(()=>w.document.querySelector('[aria-label="Buscar na planilha"]'));let input=w.document.querySelector('[aria-label="Buscar na planilha"]');const setter=Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set;setter.call(input,'Cliente preservado');input.dispatchEvent(new w.Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,10));w.toggle();await wait(()=>!w.document.querySelector('input'));w.toggle();await wait(()=>w.document.querySelector('input'));assert.equal(w.document.querySelector('[aria-label="Buscar na planilha"]').value,'Cliente preservado');w.owner();await wait(()=>w.document.querySelector('[aria-label="Buscar na planilha"]').value==='');}finally{w.close();}
});

test('Excluir venda confirma no cartão e envia o grupo ao Histórico',async()=>{
 const source=`
  import React,{useState} from 'react';
  import {createRoot} from 'react-dom/client';
  import Sheet from './apps/web/src/OperationSheet.jsx';
  import {applyWorkflow} from './supabase/functions/orders-workflow/domain.mjs';
  const profile={user_id:'master',perfil:'MASTER',empresa_id:'fixture',ativo:true,status_aprovacao:'APROVADO'};
  const sale={id:'a',grupoPedidoId:'ga',numeroVenda:'VEN-A',cliente:'Cliente A',status:'APROVADO',qtd:10,produto:'Cimento'};
  function Harness(){
   const [data,setData]=useState({vendas:[sale,{...sale,id:'b',qtd:20}],documentos:[{id:'doc',vendaId:'ga'}]});
   window.data=data;
   return <Sheet data={data} canEdit currentUser={profile} onCommit={async body=>{
    window.calls.push(body);
    const result=applyWorkflow(data,body,profile,{id:'event',at:'2026-12-11T12:00:00Z'});
    setData(result.state);
    return result.result;
   }}/>;
  }
  createRoot(document.getElementById('root')).render(<Harness/>);
 `;
 const code=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,
  format:'iife',jsx:'automatic',outfile:'harness.js',plugins:[{name:'mock-supabase',setup(b){
   b.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'mock',namespace:'fixture'}));
   b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase=null;export const getAuthContext=()=>null;'}));
  }}]});
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test/?forte_view=painelUnicoVendas',runScripts:'outside-only'});
 const w=dom.window;
 async function read(find){
  for(let i=0;i<100;i++){
   const result=find();
   if(result)return result;
   await new Promise(r=>setTimeout(r,5));
  }
  assert.fail('A tela de exclusão não chegou ao estado esperado');
 }
 const button=(root,label)=>[...root.querySelectorAll('button')].find(b=>b.textContent===label);
 try{
  w.TextEncoder=TextEncoder;w.TextDecoder=TextDecoder;w.structuredClone=structuredClone;w.calls=[];
  w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  w.eval(code.outputFiles.find(f=>f.path.endsWith('.js')).text);
  const card=await read(()=>w.document.querySelector('.sheet-mobile-card'));
  const table=await read(()=>w.document.querySelector('.sheet-desktop-table tbody'));
  assert.equal(w.document.querySelector('.sheet-selection'),null);
  assert.ok(button(table,'Excluir venda'));
  button(card,'Excluir venda').click();
  let dialog=await read(()=>w.document.querySelector('dialog[open]'));
  assert.match(dialog.textContent,/Excluir venda VEN-A/);
  assert.equal(w.calls.length,0);
  button(dialog,'Voltar').click();
  await read(()=>!w.document.querySelector('dialog'));
  assert.equal(w.calls.length,0);
  button(card,'Excluir venda').click();
  dialog=await read(()=>w.document.querySelector('dialog[open]'));
  button(dialog,'Confirmar exclusão').click();
  await read(()=>!w.document.querySelector('.sheet-mobile-card'));
  assert.equal(w.calls.length,1);
  assert.equal(w.calls[0].action,'SALE_CANCEL');
  assert.equal(w.calls[0].vendaId,'ga');
  assert.equal(w.data.vendas.length,2);
  assert.ok(w.data.vendas.every(v=>v.status==='CANCELADA'));
  assert.equal(w.data.documentos[0].id,'doc');
  button(w.document,'Histórico (1)').click();
  const historical=await read(()=>w.document.querySelector('.sheet-mobile-card'));
  assert.equal(button(historical,'Excluir venda'),undefined);
  assert.equal(w.location.search,'?forte_view=painelUnicoVendas');
 }finally{w.close();}
});

test('Faturamento abre a OS completa e mostra o documento adequado de cada venda',async()=>{
 const source=`import React from 'react';import {createRoot} from 'react-dom/client';import OrdersWorkspace from './apps/web/src/OrdersWorkspace.jsx';
 const data={cargas:[{id:'c',numeroOS:'OS-000007',vendaIds:['romeu-a','romeu-b','cleuber']}],vendas:[
  {id:'romeu-a',grupoPedidoId:'romeu',cargaId:'c',cliente:'Romeu',numeroVenda:'VEN-009',formaPagamento:'BOLETO',condicaoPagamento:'7 DIAS',produto:'Cimento',qtd:60,status:'APROVADO'},
  {id:'romeu-b',grupoPedidoId:'romeu',cargaId:'c',cliente:'Romeu',numeroVenda:'VEN-009',formaPagamento:'BOLETO',condicaoPagamento:'7 DIAS',produto:'Argamassa',qtd:40,status:'APROVADO'},
  {id:'cleuber',grupoPedidoId:'pix',cargaId:'c',cliente:'Cleuber',numeroVenda:'VEN-010',formaPagamento:'PIX',condicaoPagamento:'Pix',produto:'Cimento',qtd:100,status:'APROVADO'}
 ],documentos:[{id:'doc',cargaId:'c',vendaId:'romeu',categoria:'BOLETO CLIENTE',filename:'boleto-romeu.pdf',fileId:'arquivo',validationStatus:'RECEBIDO'}]};
 createRoot(document.getElementById('root')).render(<OrdersWorkspace data={data} currentUser={{perfil:'MASTER'}} embedded initialTab="cargas" focusCargaId="c" operationStage="faturamento"/>);`;
 const code=await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',jsx:'automatic',outfile:'billing-harness.js',plugins:[{name:'fixture',setup(builder){
  builder.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'mock',namespace:'fixture'}));
  builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const supabase=null;export const getAuthContext=()=>null;'}));
 }}]});
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only'});
 const w=dom.window;
 try{
  Object.assign(w,{TextEncoder,TextDecoder});
  const renderingErrors=[];
  w.addEventListener('error',event=>renderingErrors.push(event.error?.message||event.message));
  w.eval(code.outputFiles.find(file=>file.path.endsWith('.js')).text);
  const panel=()=>w.document.querySelector('[aria-label="Faturamento da OS"]');
  for(let i=0;i<100&&!panel()&&!renderingErrors.length;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.deepEqual(renderingErrors,[]);
  assert.ok(panel());
  const romeu=panel().querySelector('[aria-label="Faturamento de Romeu · VEN-009"]');
  const cleuber=panel().querySelector('[aria-label="Faturamento de Cleuber · VEN-010"]');
  assert.match(romeu.textContent,/Cimento.*Argamassa/);
  assert.match(romeu.textContent,/boleto-romeu\.pdf/);
  assert.ok(cleuber.querySelector('[aria-label="Anexar Comprovante de pagamento do cliente"]'));
  assert.equal(cleuber.querySelector('[aria-label="Anexar Boleto do cliente"]'),null);
 }finally{w.close();}
});
