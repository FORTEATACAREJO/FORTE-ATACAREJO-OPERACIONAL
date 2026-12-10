const {test}=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('esbuild');
const {JSDOM}=require('jsdom');

const harness=build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import Home from './apps/web/src/HomeCompactV47.jsx';import{workspaceNavigation}from'./apps/web/src/workspace-navigation.mjs';const can=(screen,action)=>window.role==='full'||(window.role==='reader'&&action!=='editar');createRoot(document.getElementById('root')).render(<Home navigation={workspaceNavigation(()=>window.role!=='none',can)} canSell={window.role==='full'} canBuy={window.role==='full'} canAccess={can} data={{vendas:[{status:'PENDENTE'},{status:'CONCLUÍDA'},{status:'CANCELADA'}],cargas:[]}} onNavigate={id=>window.events.push(id)} onSale={()=>window.events.push('nova-venda')} onPurchase={()=>window.events.push('nova-compra')} onBudget={()=>window.events.push('orcamento')} onLoad={()=>window.events.push('planejamento')}/>);`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,jsx:'automatic',format:'iife',outfile:'home-harness.js'});

async function fixture(role){
 const result=await harness;
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only'});
 dom.window.role=role;dom.window.events=[];
 dom.window.eval(result.outputFiles.find(x=>x.path.endsWith('.js')).text);
 for(let i=0;i<100&&!dom.window.document.querySelector('.home-shortcuts');i++)await new Promise(r=>setTimeout(r,5));
 assert(dom.window.document.querySelector('.home-shortcuts'));
 return dom;
}

test('home shortcuts open authorized workflows without retired or repeated shortcuts',async()=>{
 const dom=await fixture('full');const d=dom.window.document;
 try{
  assert.doesNotMatch(d.querySelector('.forte-home').textContent,/Central Forte|WhatsApp/);
  const shortcuts=[...d.querySelectorAll('.home-shortcuts button')];
  assert.deepEqual(shortcuts.map(x=>x.querySelector('b').textContent),['Novo orçamento','Nova carga']);
  assert.equal(dom.window.events.length,0);
  const orderActions=[...d.querySelectorAll('.home-order-actions button')];
  assert.deepEqual(orderActions.map(x=>x.querySelector('b').textContent),['Nova compra','Nova venda']);
  for(const button of [...orderActions,...shortcuts])button.click();
  assert.deepEqual(Array.from(dom.window.events),['nova-compra','nova-venda','orcamento','planejamento']);
  const panels=[...d.querySelectorAll('.home-panel-links button')];for(const button of panels)button.click();
  assert.deepEqual(Array.from(dom.window.events).slice(-7),['externas','clientes','balcao','painelCompras','paletes','freteSolicitacoes','group:financeiro']);
  assert.equal(d.querySelector('.home-summary strong').textContent,'1');
  d.querySelector('.home-summary button').click();assert.equal(dom.window.events.at(-1),'painelUnicoVendas');
 }finally{dom.window.close();}
});

test('read-only and unapproved users do not gain creation shortcuts or panel summaries',async()=>{
 for(const role of ['reader','none']){
  const dom=await fixture(role);const d=dom.window.document;
  try{
   assert.deepEqual([...d.querySelectorAll('.home-shortcuts button b')].map(x=>x.textContent),[]);
   assert.equal(d.querySelectorAll('.home-panel-links button').length,role==='reader'?7:0);
   assert.equal(d.querySelectorAll('.home-summary button').length,role==='reader'?2:0);
   assert.equal(d.querySelectorAll('.home-shortcuts a').length,0);
   assert.equal(d.querySelectorAll('.home-order-actions button').length,0);
  }finally{dom.window.close();}
 }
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
 assert.match(sw,/forte-gestao-20261210-1/);
 assert.doesNotMatch(sw,/forte-op-icon|icons\/forte-op-/);
 assert.match(read('src/gestao-brand.js'),/GESTAO_ICON = '\/icons\/forte-gestao-192.png'/);
});
