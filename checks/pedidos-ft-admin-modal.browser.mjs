import {chromium} from '../qa/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve('apps/web/src');
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 for(const width of [320,390,820]){
  const page=await browser.newPage({viewport:{width,height:720}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://fixture.invalid/**',async route=>{
   const pathname=new URL(route.request().url()).pathname;
   if(pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/App.css"><link rel="stylesheet" href="/forte-ui.css"><link rel="stylesheet" href="/pedidos-ft-standalone.css"><link rel="stylesheet" href="/pedidos-ft-quick-registry.css"></head><body class="pedidos-ft-page"><main class="pedidos-ft-standalone" id="root"><header class="ft-top"><details class="ft-admin-tools"><summary>Mais opções</summary><div class="ft-options-list"><div data-forte-top-actions></div><button>Conferir e-mail / WhatsApp</button><button>Sair</button></div></details></header></main></body></html>'});
   if(pathname==='/forte-notifications.js')return route.fulfill({contentType:'text/javascript',body:'export const startNotifications=()=>({ready:Promise.resolve(),dispose(){}})'});
   const file=resolve(root,'.'+pathname);if(!file.startsWith(root+'/'))return route.abort();
   try{return route.fulfill({contentType:pathname.endsWith('.css')?'text/css':'text/javascript',body:readFileSync(file)})}catch{return route.abort()}
  });
  await page.goto('https://fixture.invalid/');
  await page.evaluate(async()=>{
   const client={auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}};
   const {startAccess}=await import('/access-standard.js');
   startAccess({client,app:'vendas',title:'FORTE GESTÃO',purchasesAccess:true,icon:'/icons/forte-op-192.png',content:document.querySelector('#root')});
  });
  const login=page.locator('.forte-access[data-mode=login]');
  await login.getByRole('heading',{name:'Entrar com CPF'}).waitFor();
  assert(await login.getByRole('button',{name:'ENTRAR',exact:true}).isVisible());
  assert(await login.getByRole('button',{name:'ESQUECI MINHA SENHA',exact:true}).isVisible());
  const layout=await login.evaluate(el=>{
   const rect=selector=>el.querySelector(selector).getBoundingClientRect();
   return {left:rect('section').left,right:rect('section').right,submit:rect('form button').bottom,privacy:rect('a[href="/termo-unificado.html"]').top};
  });
  assert(layout.left>=0&&layout.right<=width&&layout.privacy>layout.submit);
  await page.reload();
  await page.evaluate(async()=>{
   const client={auth:{getSession:async()=>({data:{session:{user:{id:'fixture'}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},functions:{invoke:async(name,{body})=>{
    if(name==='access-invites'&&body.action==='LIST')return {data:{invites:[],can_configure:false}};
    if(name==='access-invites'&&body.action==='CAPABILITIES')return {data:{business_credentials:false}};
    if(body.action==='STATUS')return {data:{allowed:true,isAdmin:true,role:'MASTER',status:'APROVADO'}};
    if(body.action==='LEGAL_STATUS')return {data:{accepted:true}};
    if(body.action==='QUEUE')return {data:{pending:[],roles:[],units:[],message:'Fila vazia'}};
    if(body.action==='USERS')return {data:{users:[]}};
    return {error:{message:'fixture: operação indisponível'}};
   }}};
   const {startAccess}=await import('/access-standard.js');window.control=startAccess({client,app:'vendas',title:'FORTE GESTÃO',purchasesAccess:true,content:document.querySelector('#root')});
  });
  await page.locator('.ft-admin-tools > summary').click();await page.locator('.fa-invite-button').click();
  const modal=page.locator('dialog.ft-admin-dialog');await modal.waitFor({state:'visible'});assert.equal(await modal.evaluate(el=>el.matches(':modal')),true);
  assert.equal(await modal.locator('#uiBack,#uiExit,#uiClose').count(),1);
  const share=modal.locator('#uiPersonalShare');assert(await share.isVisible());const link=new URL(await share.getAttribute('href'));assert.equal(link.origin,'https://wa.me');assert.equal(link.pathname,'/');assert(link.searchParams.get('text').includes('/pedidos-ft.html?cadastro=1'));
  await modal.locator('input[name=nome]').fill('Pessoa de teste');
  await modal.locator('input[name=whatsapp]').fill('64999999999');
  assert(await modal.locator('#uiSend').isVisible());
  const geometry=await modal.evaluate(el=>({rect:el.getBoundingClientRect().toJSON(),scroll:el.scrollWidth,client:el.clientWidth,viewport:innerWidth,height:innerHeight,button:getComputedStyle(el.querySelector('#uiSend')).color}));
  assert(geometry.rect.left>=0&&geometry.rect.right<=width+1&&geometry.rect.bottom<=geometry.height+1);
  assert(geometry.scroll<=geometry.client+2,JSON.stringify(geometry));assert.equal(geometry.button,'rgb(255, 255, 255)');
  await modal.locator('#uiClose').click();await modal.waitFor({state:'hidden'});await page.waitForFunction(()=>!document.querySelector('.ft-admin-tools').open);
  await page.locator('.ft-admin-tools > summary').click();await page.locator('.fa-admin-button').click();await modal.getByRole('heading',{name:'Cadastros aguardando análise'}).waitFor();await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});await page.waitForFunction(()=>!document.querySelector('.ft-admin-tools').open);
  assert.deepEqual(errors,[]);await page.close();
 }
}finally{await browser.close()}
console.log('PEDIDOS FT: modal de administração 320/390/820 px validado');
