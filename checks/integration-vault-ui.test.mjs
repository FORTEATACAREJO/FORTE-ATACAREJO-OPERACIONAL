import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {JSDOM}=require(process.env.FORTE_QA_JSDOM || 'jsdom');
const source=await readFile(new URL('../apps/web/src/integration-vault.js',import.meta.url),'utf8');
const {renderIntegrationVault,installVaultButton}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('vault keeps stored values out of the DOM and clears newly submitted secrets',async()=>{
  const dom=new JSDOM('<div id="host"></div>',{url:'https://forte-vendas.onrender.com'});
  globalThis.document=dom.window.document;
  globalThis.FormData=dom.window.FormData;
  const host=document.querySelector('#host'),calls=[];
  const entry={id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',provider:'whatsapp',reference:'token_producao',label:'<img src=x onerror=alert(1)>',version:1,updated_at:new Date().toISOString(),archived:false};
  const client={functions:{invoke:async(name,{body})=>{calls.push(body);assert.equal(name,'integration-vault');return {data:body.action==='LIST'?{entries:[entry],audit:[]}:{saved:true}};}}};
  await renderIntegrationVault({client,host,app:'vendas',onClose(){}});
  assert.equal(host.querySelector('img'),null);
  assert.equal(host.querySelector('[name=secret]').type,'password');
  host.querySelector('[data-vault-edit]').click();
  assert.equal(host.querySelector('[name=secret]').value,'');
  host.querySelector('[name=secret]').value='SENTINEL-SECRET-ONLY-IN-REQUEST';
  await host.querySelector('form').onsubmit({preventDefault(){}});
  assert.equal(calls.find(x=>x.action==='SAVE').secret,'SENTINEL-SECRET-ONLY-IN-REQUEST');
  assert.equal(calls.find(x=>x.action==='SAVE').version,1);
  assert.equal(host.querySelector('[name=secret]').value,'');
  assert.equal(host.textContent.includes('SENTINEL-SECRET'),false);
  assert.equal(dom.window.localStorage.length,0);
  host.querySelector('[data-vault-toggle]').click();await tick();await tick();
  assert.equal(calls.filter(x=>x.action==='ARCHIVE').length,1);
  assert.equal(calls.some(x=>['SEND','REVEAL','EXPORT'].includes(x.action)),false);
  host.querySelector('[data-vault-close]').click();assert.equal(host.innerHTML,'');
});
test('failed saves clear the typed secret and do not leak backend errors',async()=>{
  const dom=new JSDOM('<div id="host"></div>');globalThis.document=dom.window.document;
  const host=document.querySelector('#host');
  const client={functions:{invoke:async(_, {body})=>body.action==='LIST'?{data:{entries:[],audit:[]}}:{error:new Error('SECRET-MUST-NOT-LEAK')}}};
  await renderIntegrationVault({client,host,app:'frete'});
  host.querySelector('[name=reference]').value='token_test';host.querySelector('[name=label]').value='Teste';host.querySelector('[name=secret]').value='SECRET-MUST-NOT-LEAK';
  await host.querySelector('form').onsubmit({preventDefault(){}});
  assert.equal(host.querySelector('[name=secret]').value,'');assert.equal(host.textContent.includes('SECRET-MUST-NOT-LEAK'),false);
});
test('non-Master sessions never receive the vault toolbar button',async()=>{
  const dom=new JSDOM('<div id="toolbar"><section></section></div>');globalThis.document=dom.window.document;
  const adminBox=document.querySelector('#toolbar');
  installVaultButton({client:{functions:{invoke:async()=>({error:new Error('Forbidden')})}},adminBox,onOpen(){}});
  await tick();assert.equal(adminBox.querySelector('button').hidden,true);
});


test('five supplier presets display protected records and fill only missing credentials',async()=>{
  const dom=new JSDOM('<div id="host"></div>');globalThis.document=dom.window.document;
  const host=document.querySelector('#host'),calls=[];
  let entries=['ciplan','votorantim'].map((name,i)=>({id:String(i),provider:'other',reference:name+'_caldas_novas',label:name,version:1,archived:false}));
  const client={functions:{invoke:async(_, {body})=>{calls.push(body);if(body.action==='SAVE')entries.push({id:'new',provider:body.provider,reference:body.reference,label:body.label,version:1,archived:false});return {data:body.action==='LIST'?{entries,audit:[]}:{saved:true}};}}};
  await renderIntegrationVault({client,host,app:'vendas'});
  const panel=host.querySelector('[data-vault-supplier-list]');
  assert.equal(panel.querySelectorAll('article').length,5);
  assert.equal(panel.querySelectorAll('button').length,3);
  assert.equal(panel.querySelectorAll('[data-vault-supplier-select="0"],[data-vault-supplier-select="1"]').length,0);
  const form=host.querySelector('form');
  for(const [i,reference,label] of [[2,'csn_caldas_novas','CSN'],[3,'nacional_campeao_caldas_novas','NACIONAL / CAMPEÃO'],[4,'liz_caldas_novas','LIZ']]){
    panel.querySelector('[data-vault-supplier-select="'+i+'"]').click();
    assert.equal(form.elements.provider.value,'other');
    assert.equal(form.elements.reference.value,reference);
    assert.equal(form.elements.label.value,label+' — Caldas Novas/GO');
    assert.equal(form.elements.secret.value,'');
    assert.equal(form.checkValidity(),false);
  }
  assert.equal(calls.some(c=>c.action==='SAVE'),false);
  panel.querySelector('[data-vault-supplier-select="2"]').click();
  form.elements.secret.value='FIXTURE-ONLY';
  await form.onsubmit({preventDefault(){}});
  assert.equal(calls.find(c=>c.action==='SAVE').reference,'csn_caldas_novas');
  assert.equal(calls.find(c=>c.action==='SAVE').version,0);
  assert.equal(form.elements.secret.value,'');
  assert.equal(panel.querySelectorAll('button').length,2);
  assert.equal(panel.querySelector('[data-vault-supplier-select="2"]'),null);
  host.querySelector('[data-vault-new]').click();
  assert.equal(form.elements.reference.disabled,false);
  assert.equal(form.elements.reference.value,'');
});
