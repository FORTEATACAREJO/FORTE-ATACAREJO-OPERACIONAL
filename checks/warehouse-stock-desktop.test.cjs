const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('esbuild');
const {JSDOM}=require('jsdom');

test('a carga própria exige confirmação manual no desktop para entrar no estoque',async()=>{
 const bundle=await build({stdin:{contents:`
  import {createRoot} from 'react-dom/client';
  import Pedidos from './apps/web/src/PedidosFT.jsx';
  const item={produtoId:'cimento',produto:'Cimento',qtd:40,totalFiscalCentavos:100000};
  const data={
   unidades:[{id:'matriz',nome:'Matriz'},{id:'filial',nome:'Caldas Novas'}],
   cargas:[{id:'carga',numeroOS:'OS-000001',unidadeId:'matriz',destinacaoExclusiva:true,
    destinoTipo:'GALPÃO',destino:'Caldas Novas',destinoEstoqueUnidadeId:'filial',itens:[item],
    nfPreenchimento:{chave:'1'.repeat(44),sourceId:'xml',itens:[item]}}],
   documentos:[
    {id:'xml-doc',cargaId:'carga',categoria:'XML NF',gmailSourceId:'xml',validationStatus:'VALIDADO'},
    {id:'pdf-doc',cargaId:'carga',categoria:'PDF NF',validationStatus:'VALIDADO'}
   ]
  };
  createRoot(document.getElementById('root')).render(<Pedidos data={data} currentUser={{perfil:"MASTER"}} initialCargaId="carga"
   onWarehouseReceipt={async (...args)=>window.imports.push(args)}/>);
  `,resolveDir:process.cwd(),loader:'jsx'},bundle:true,define:{'import.meta.env':'{}'},jsx:'automatic',format:'iife',outfile:'warehouse-fixture.js',write:false});
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only'});
 try{
  const {window}=dom;
  Object.assign(window,{TextEncoder,TextDecoder,structuredClone,scrollTo:()=>{},imports:[]});
  const media=new window.EventTarget();
  media.matches=false;
  window.matchMedia=()=>media;
  const setDesktop=matches=>{media.matches=matches;media.dispatchEvent(new window.Event('change'));};
  window.eval(bundle.outputFiles.find(file=>file.path.endsWith('.js')).text);
  const button=()=>[...window.document.querySelectorAll('button')].find(el=>el.textContent==='Importar para o estoque de vendas');
  const checkbox=()=>window.document.querySelector('.ft-stock-confirm input');
  const wait=async predicate=>{
   for(let index=0;index<100;index++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,5));
   }
   assert.fail('O estado esperado do controle não apareceu: '+window.document.body.textContent);
  };
  await wait(()=>window.document.body.textContent.includes('Importação de estoque disponível no desktop.'));
  assert.equal(button(),undefined);
  setDesktop(true);
  await wait(()=>button()?.disabled);
  assert.match(button().parentElement.textContent,/Caldas Novas/);
  checkbox().click();
  await wait(()=>button()?.disabled===false);
  assert.equal(window.imports.length,0);
  setDesktop(false);
  await wait(()=>!button());
  setDesktop(true);
  await wait(()=>button()?.disabled);
  checkbox().click();
  await wait(()=>button()?.disabled===false);
  button().click();
  assert.equal(JSON.stringify(window.imports),'[["carga",true]]');
 }finally{dom.window.close();}
});
