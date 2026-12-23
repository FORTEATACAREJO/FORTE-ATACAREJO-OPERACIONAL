import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../apps/web/src/',import.meta.url);
const directory=readFileSync(new URL('DriverDirectory.jsx',root),'utf8');
const fleet=readFileSync(new URL('FleetLinkManager.jsx',root),'utf8');

test('ficha do motorista abre os veículos vinculados na mesma tela',()=>{
 assert.match(directory,/className="ft-driver-names"/);
 assert.doesNotMatch(directory,/\['cadastros','Veículos e transportadoras'\]/);
 assert.doesNotMatch(directory,/\['vinculos','Vincular \/ desvincular'\]/);
 assert.match(directory,/const editingVehicle=vehicleEditorId===m\.id\|\|Boolean\(vehicleEditorId&&vehicleEditorId===orderDriver\?\.id\)/);
 assert.match(directory,/!linkNeedsReview&&showVehicle&&<FleetLinkManager[^>]*initialDriverId=\{m\.id\} compact/);
 assert.match(directory,/\['edit','link-vehicle'\]\.includes\(initialMode\)\)initialCardRef\.current\?\.scrollIntoView/);
 assert.match(directory,/visibleRows=openedDriver\?\[openedDriver\]/);
 assert.match(directory,/compact focused=\{correcting\}/);
});
test('transportadora fica na mesma ficha do veículo e pode ser editada',()=>{
 assert.match(fleet,/Cadastro do veículo com transportadora/);
 assert.match(fleet,/Transportadora \(opcional\)/);
 assert.match(fleet,/p_transportadora:\{nome:vehicle\.transportadora_nome/);
 assert.match(fleet,/fc_gravar_ficha_veiculo/);
 assert.match(fleet,/fc_gravar_conjunto_do_motorista/);
 assert.match(directory,/fc_assumir_caminhao/);
 assert.match(directory,/Substituir motorista/);
 assert.match(directory,/fc_gravar_cadastro_conjunto/);
 assert.doesNotMatch(fleet,/CADASTRAR TRANSPORTADORA|Cadastro independente de transportadoras/);
 assert.doesNotMatch(fleet,/\.from\('fc_transportadoras'\)\.insert/);
});
test('vínculo usa o motorista escolhido e transportadora do veículo, sem substituir histórico',()=>{
 assert.match(fleet,/transportadora_nome_snapshot:selectedVehicle\.transportadora_nome/);
 assert.match(fleet,/transportadora_cnpj_snapshot:selectedVehicle\.transportadora_cnpj/);
 assert.match(fleet,/motorista_operacional_id:choice\.motorista_operacional_id/);
 assert.match(fleet,/DESVINCULAR E MANTER HISTÓRICO/);
 assert.match(fleet,/\.is\('fim_em',null\)/);
 assert.doesNotMatch(fleet,/<label>Transportadora<select/);
});

test('ficha exige CPF do motorista e dispensa documento do proprietário',()=>{
 assert.match(directory,/\['cpf','CPF',true,/);
 assert.match(directory,/cpf:digits\(form\.cpf\)\|\|null/);
 assert.doesNotMatch(directory,/proprietario_documento/);
 assert.doesNotMatch(fleet,/proprietario_documento|CPF\/CNPJ do proprietário/);
 assert.match(directory,/Capacidade total de carga do conjunto/);
 assert.match(directory,/vehicleMatchesPlate\(vehicle,term\)/);
});

test('central de Cadastros fica no menu inicial do Pedidos FT e usa seus callbacks',()=>{
 const pedidos=readFileSync(new URL('PedidosFT.jsx',root),'utf8');
 const workspace=readFileSync(new URL('OrdersWorkspace.jsx',root),'utf8');
 const registry=readFileSync(new URL('PedidosFTQuickRegistry.jsx',root),'utf8');
 const app=readFileSync(new URL('App.jsx',root),'utf8');
 const menu=pedidos.match(/\{onRegistry&&<details[\s\S]*?<\/details>\}/)?.[0]||'';
 assert.match(menu,/<summary>Cadastros<\/summary>/);
 for(const kind of ['fornecedores','motoristas','clientes'])assert.ok(menu.includes("onRegistry('"+kind+"')"));
 assert.match(menu,/onUsers&&<button.*select\(onUsers\)/);
 assert.match(workspace,/onRegistry=\{standalone&&onSaveRegistry\?kind=>setQuickRegistry\(\{kind,mode:'view',forForm:'dossie'\}\)/);
 assert.match(registry,/request\.forForm==='dossie'\?undefined:/);
 assert.match(app,/integratedPurchases=tab==="comprasFornecedor"&&isMaster/);
});

test('placa já cadastrada abre a ficha vinculada sem duplicar o conjunto',async()=>{
 const {build}=await import('esbuild');
 const {JSDOM}=await import('jsdom');
 const bundle=await build({
  stdin:{
   contents:`
    import {createRoot} from 'react-dom/client';
    import Directory from './apps/web/src/DriverDirectory.jsx';
    createRoot(document.getElementById('root')).render(
      <Directory data={{motoristas:[{id:'liberado',nome:'Motorista liberado',ativo:true,documentosConferidos:true},{id:'pending-truck',nome:'Z Motorista com caminhão pendente',ativo:true,statusCadastro:'APROVADO',cadastroAdministrativoLiberado:true,documentosConferidos:true}]}} isAdmin initialMode="new" forForm="fornecedor"/>
    );
   `,
   resolveDir:process.cwd(),loader:'jsx',
  },
  bundle:true,write:false,format:'iife',jsx:'automatic',outfile:'fixture.js',
  plugins:[{name:'fixture',setup(build){
   build.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'supabase',namespace:'fixture'}));
   build.onLoad({filter:/supabase/,namespace:'fixture'},()=>({contents:`
     const data={
      fc_motoristas:[{id:'driver',nome:'Motorista de teste',apelido:'Piloto',ativo:true},{id:'liberado',nome:'Motorista liberado',ativo:true},{id:'pending-truck',nome:'Z Motorista com caminhão pendente',ativo:true}],
      fc_veiculos:[{id:'vehicle',placa:'XYZ9A87',ativo:true,placas_carretas:['BRA2E19']},{id:'veiculo-liberado',placa:'ABC1D23',ativo:true,capacidade_kg:32000,placas_carretas:[]},{id:'pending-veiculo',placa:'ABC2E34',ativo:false,capacidade_kg:40000,placas_carretas:[]}],
      fc_frota_vinculos:[{id:'link',veiculo_id:'vehicle',motorista_operacional_id:'driver',fim_em:null},{id:'vinculo-liberado',veiculo_id:'veiculo-liberado',motorista_operacional_id:'liberado',fim_em:null},{id:'pending-link',veiculo_id:'pending-veiculo',motorista_operacional_id:'pending-truck',fim_em:null}]
     };
     export const getAuthContext=()=>null;
     export const supabase={
      from(table){const q={select:()=>q,order:()=>q,is:()=>q,eq:()=>q,maybeSingle:()=>Promise.resolve({data:{chave_pix:'teste@example.test'}}),
       limit:()=>Promise.resolve({data:table==='fc_frota_vinculos'&&window.writes?data[table].filter(row=>row.motorista_operacional_id!=='driver'):data[table]||[],error:null})};return q;},
      rpc(name,args){if(name==='fc_salvar_ficha_simples_motorista'){window.quickSave=args;return Promise.resolve({data:null});}window.writes++;if(name==='fc_excluir_motorista'&&args.p_motorista_id==='driver')return Promise.resolve({data:{ids:['driver']}});throw Error('Cadastro duplicado');}
     };
   `}));
  }}],
 });
 const dom=new JSDOM('<div id="root"></div>',{url:'https://fixture.test',runScripts:'outside-only'});
 const {window}=dom;
 async function find(check){
  for(let i=0;i<100;i++){
   const result=check();
   if(result)return result;
   await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.fail('O fluxo do cadastro não chegou ao estado esperado');
 }
 try{
  window.HTMLElement.prototype.scrollIntoView=()=>{};
  window.writes=0;
  window.eval(bundle.outputFiles.find(f=>f.path.endsWith('.js')).text);
  await find(()=>window.document.querySelectorAll('.ft-driver-summary').length===3);
  const names=window.document.querySelector('.ft-driver-names');
  const summary=names.querySelector('.ft-driver-summary');
  assert.equal(summary.querySelector('button').textContent,'Motorista de teste');
  assert.match(summary.textContent,/Apelido: Piloto/);
  assert.equal(summary.classList.contains('ft-driver-summary-restricted'),true);
  assert.match(summary.textContent,/Documentos do motorista a conferir/);
  assert.equal(names.querySelectorAll('.ft-driver-summary')[1].classList.contains('ft-driver-summary-restricted'),false);
  assert.match(names.querySelectorAll('.ft-driver-summary')[2].textContent,/Caminhão pendente de liberação/);
  assert.match(summary.textContent,/Placas: XYZ9A87 · BRA2E19/);
  assert.equal(window.document.querySelector('.ft-driver-card'),null);
  names.querySelector('button').click();
  const sheet=await find(()=>window.document.querySelector('.ft-driver-card'));
  assert.match(sheet.textContent,/XYZ9A87 · BRA2E19/);
  assert.match(sheet.textContent,/Capacidade do conjunto/);
  assert.equal(sheet.querySelector('.ft-driver-delete')?.textContent,'Excluir');
  assert.equal(sheet.querySelector('[aria-label="Operação do motorista"]'),null);
  sheet.querySelector('.ft-driver-operation-link').click();
  await find(()=>sheet.querySelector('[aria-label="Operação do motorista"]'));
  assert.equal(sheet.querySelector('form.ft-driver-simple-sheet'),null);
  assert.doesNotMatch(sheet.textContent,/Frete da OS/);
  [...sheet.querySelectorAll('button')].find(button=>button.textContent==='Gerenciar vínculo do veículo').click();
  const linker=await find(()=>sheet.querySelector('[aria-label="Veículos e vínculo de motoristas"]'));
  assert.equal(linker.querySelector('[aria-label="Cadastro do veículo com transportadora"]'),null);
  assert.doesNotMatch(linker.textContent,/Salvar somente a capacidade|Editar dados do conjunto/i);
  sheet.querySelector('.ft-driver-operation-link').click();
  await find(()=>sheet.querySelector('form.ft-driver-simple-sheet'));
  const quick=sheet.querySelector('form.ft-driver-simple-sheet');
  [...quick.querySelectorAll('button')].find(button=>button.textContent==='Editar').click();
  await find(()=>quick.querySelectorAll('fieldset').length===3);
  const number=[...quick.querySelectorAll('label')].find(label=>label.textContent==='Capacidade do conjunto (kg)').querySelector('input');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(number,'40.000');
  number.dispatchEvent(new window.Event('input',{bubbles:true}));
  quick.querySelector('button[type=submit]').click();
  await find(()=>quick.textContent.includes('Ficha salva.'));
  assert.equal(window.quickSave.p_conjunto.capacidade,40000);
  assert.equal(window.quickSave.p_veiculo,'vehicle');
  [...window.document.querySelectorAll('.ft-driver-head button')].find(button=>button.textContent.includes('VOLTAR À LISTA')).click();
  await find(()=>window.document.querySelector('.ft-driver-names'));
  const form=window.document.querySelector('form.ft-driver-form');
  assert.deepEqual([...form.querySelectorAll('legend')].map(legend=>legend.textContent),['Motorista','Veículo','Responsável / proprietário']);
  assert.equal(form.querySelectorAll('input[type=date]').length,0);
  assert.equal(form.querySelectorAll('input[placeholder="ABC1D23"]').length,4);
  const set=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
  const fill=(label,value)=>{
   const input=[...form.querySelectorAll('label')].find(el=>el.textContent===label)?.querySelector('input');
   assert.ok(input,label);
   set.call(input,value);
   input.dispatchEvent(new window.Event('input',{bubbles:true}));
  };
  fill('Nome completo','Motorista de teste');
  fill('WhatsApp com DDD','11999999999');
  fill('CPF','52998224725');
  fill('Placa do cavalo','XYZ-9A87');
  fill('Nome completo do proprietário','Titular de teste');
  fill('Chave Pix do frete','teste@example.test');
  form.querySelector('button[type=submit]').click();
  const feedback=await find(()=>form.querySelector('[role=alert]'));
  assert.match(feedback.textContent,/XYZ9A87 já está cadastrada/);
  const reopen=[...form.querySelectorAll('button')].find(button=>button.textContent==='Abrir ficha existente');
  reopen.click();
  await find(()=>!window.document.querySelector('form.ft-driver-form'));
  const opened=await find(()=>window.document.querySelector('.ft-driver-card'));
  assert.match(opened.textContent,/Motorista de teste.*XYZ9A87/s);
  assert.equal(window.writes,0);
  window.confirm=()=>false;
  opened.querySelector('.ft-driver-delete').click();
  assert.equal(window.writes,0);
  window.confirm=()=>true;
  opened.querySelector('.ft-driver-delete').click();
  await find(()=>window.document.body.textContent.includes('Motorista excluído.'));
  assert.equal(window.writes,1);
  assert.equal(window.document.querySelector('.ft-driver-summary button'),null);
  const reuse=await find(()=>window.document.querySelector('[aria-label="Caminhões livres encontrados"] button'));
  assert.match(reuse.textContent,/XYZ9A87/);
  reuse.click();
  const reusedForm=await find(()=>window.document.querySelector('form.ft-driver-form'));
  assert.match(reusedForm.textContent,/XYZ9A87/);
  assert.doesNotMatch(reusedForm.textContent,/Placa do cavalo/);
 }finally{dom.window.close();}
});
