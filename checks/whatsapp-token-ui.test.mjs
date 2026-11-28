import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
test('Master sees only token and failed save clears it without leaking provider details',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://forte-vendas.onrender.com'});
 const previous=Object.fromEntries(['document','location','FormData'].map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,{document:dom.window.document,location:dom.window.location,FormData:dom.window.FormData});
 const calls=[],token='simulated-ui-token-'.repeat(3);
 const client={functions:{invoke:async(name,{body})=>{
  calls.push(body);
  if(body.action==='LIST')return {data:{invites:[],can_configure:true}};
  if(body.action==='CAPABILITIES')return {data:{business_credentials:false}};
  if(body.action==='CONFIGURE')return {error:{}};
  throw Error('Unexpected operation');
 }}};
 try{
  const source=await readFile(new URL('../apps/web/src/user-invites.js',import.meta.url),'utf8');
  const {renderUserInvites}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const host=document.querySelector('main');await renderUserInvites({client,host,app:'vendas'});
  const form=host.querySelector('#uiConfigForm');assert.equal(host.querySelector('#uiConfig').hidden,false);
  assert.deepEqual([...form.querySelectorAll('input')].map(i=>[i.name,i.type]),[['token','password']]);
  form.elements.token.value=token;await form.onsubmit({preventDefault(){}});
  assert.deepEqual(calls.find(c=>c.action==='CONFIGURE'),{app:'vendas',action:'CONFIGURE',token});
  assert.equal(form.elements.token.value,'');assert(!host.textContent.includes(token));
  assert.equal(form.querySelector('button').disabled,false);
 }finally{Object.assign(globalThis,previous);dom.window.close()}
});

test('convite compacto busca contato oficial, normaliza operadora e exige novo consentimento',async()=>{
 const dom=new JSDOM('<main></main>',{url:'https://pedidos-ft.onrender.com'});
 const previous=Object.fromEntries(['document','location','FormData'].map(k=>[k,globalThis[k]]));
 Object.assign(globalThis,{document:dom.window.document,location:dom.window.location,FormData:dom.window.FormData});
 const calls=[],client={functions:{invoke:async(name,{body})=>{
  calls.push(body);
  if(body.action==='LIST')return {data:{invites:[],can_configure:false}};
  if(body.action==='CAPABILITIES')return {data:{business_credentials:false}};
  if(body.action==='CONTACT_SEARCH')return {data:{contacts:[{name:'Pessoa Teste',phone:'5534999999999'}]}};
  if(body.action==='INVITE')return {data:{id:'fixture',token:'fixture',recipient_phone:body.whatsapp}};
  if(body.action==='SEND')return {data:{message:'Aceite simulado'}};
  throw Error('Unexpected');
 }}};
 try{
  const source=await readFile(new URL('../apps/web/src/user-invites.js',import.meta.url),'utf8');
  const {renderUserInvites,normalizeInvitePhone}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  assert.equal(normalizeInvitePhone('01534999999999'),'5534999999999');assert.equal(normalizeInvitePhone('+55 (34) 99999-9999'),'5534999999999');assert.equal(normalizeInvitePhone('123'),'');
  const host=document.querySelector('main');await renderUserInvites({client,host,app:'vendas',compact:true});
  const consent=host.querySelector('#uiConsent');consent.checked=true;
  host.querySelector('#uiWhatsAppQuery').value='Pessoa';await host.querySelector('#uiWhatsAppSearch').onclick();
  host.querySelector('#uiWhatsAppResults button').click();const form=host.querySelector('#uiForm');
  assert.equal(form.elements.whatsapp.value,'5534999999999');assert.equal(form.elements.nome.value,'Pessoa Teste');assert.equal(consent.checked,false);
  await form.onsubmit({preventDefault(){}});assert(!calls.some(c=>c.action==='INVITE'));
  consent.checked=true;await form.onsubmit({preventDefault(){}});assert.equal(calls.find(c=>c.action==='INVITE').whatsapp,'5534999999999');
 }finally{Object.assign(globalThis,previous);dom.window.close()}
});

test('busca contatos internos sem conversa anterior e não inclui usuários de outra empresa',async()=>{
 const {searchContacts,internalPhones}=await import('../supabase/functions/access-invites/contact-search.mjs');
 const internal={fechamento_whatsapp:'5534999999999',faturamento_whatsapp:'5564999999999'};
 const central=[{nome:'Pedro Renato Teste',whatsapp:'5534999999999',status:'APROVADO'},{nome:'Pedro Renato Externo',whatsapp:'5511999999999',status:'APROVADO'}];
 const args={threads:[],profiles:[],internal,central};
 assert.deepEqual(internalPhones(internal),['5564999999999','5534999999999']);
 assert.deepEqual(searchContacts({...args,query:'Pedro renato'}),[{name:'Pedro Renato Teste',phone:'5534999999999',source:'Cadastro interno'}]);
 assert.equal(searchContacts({...args,query:'01534999999999'}).length,1);
 assert.equal(searchContacts({...args,query:'Externo'}).length,0);
 assert.equal(searchContacts({...args,query:'Pedro',central:[{...central[0],status:'PENDENTE'}]}).length,0);
});
