import assert from 'node:assert/strict';
import {build} from 'esbuild';
const {chromium}=await import(process.env.FORTE_PLAYWRIGHT_MODULE||'../qa/node_modules/playwright/index.mjs');
import path from 'node:path';

const root=process.cwd();
const fixture={
 fornecedores:[{id:'cip',nome:'CIPLAN',cnpj:'00057240000122',
  modalidadeFrete:'CIF',condicaoPaletes:'SEM_PALETES',prazosPagamento:['14 dias'],expedicoes:['sob'],localCarregamentoPadrao:'SOBRADINHO - DF',
  produtosNegociados:[{produtoId:'p1',custoUnitario:28.9275}]
 },{id:'outro',nome:'OUTRO',modalidadeFrete:'FOB',condicaoPaletes:'SEM_PALETES',prazosPagamento:['14 dias']},{id:'vazio',nome:'VAZIO',modalidadeFrete:'CIF',condicaoPaletes:'SEM_PALETES',prazosPagamento:['14 dias']}],
 locais:[{id:'sob',nome:'SOBRADINHO - DF',ativo:true},{id:'ede',nome:'EDEALINA - GO',ativo:true}],
 unidades:[{id:'go',nome:'Filial',cnpj:'49832961000232'}],
 produtos:[
  {id:'p1',nome:'CIMENTO CIPLAN CP II 50 KG',marca:'CIPLAN',finalidade:'REVENDA'},
  {id:'p2',fornecedorId:'cip',nome:'CIMENTO CIPLAN EXTRA FORTE 40 KG',marca:'CIPLAN',finalidade:'REVENDA'},
  {id:'p3',fornecedorIds:['cip'],nome:'CIMENTO CIPLAN ARI 40 KG',marca:'CIPLAN',finalidade:'REVENDA'},
  {id:'outro1',fornecedorId:'outro',nome:'CIMENTO OUTRO CP II',marca:'CIPLAN',finalidade:'REVENDA'},
  {id:'uso',nome:'INSUMO INTERNO',finalidade:'USO CONSUMO'}
 ]
};
const source=`import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import Registry from './apps/web/src/PedidosFTQuickRegistry.jsx';
function App(){
 const [data,setData]=useState(${JSON.stringify(fixture)});
 const [closed,setClosed]=useState(false);
 const [supplierId,setSupplierId]=useState('cip');
 window.openSupplier=id=>{setSupplierId(id);setClosed(false);};
 const save=async (kind,item)=>{
  window.savedSupplier=item;
  setData(state=>({...state,fornecedores:state.fornecedores.map(f=>f.id===item.id?item:f)}));
 };
 const registerTerm=async (supplierId,term)=>{
  window.registeredTerm=term;
  setData(state=>({...state,fornecedores:state.fornecedores.map(f=>f.id===supplierId?
    {...f,prazosPagamento:[...(f.prazosPagamento||[]),term]}:f)}));
 };
 return closed?<p>Cadastro salvo com sucesso</p>:
  <Registry key={supplierId} request={{kind:'fornecedores',mode:'edit',id:supplierId,forForm:'fornecedor'}} data={data}
   onSave={save} onRegisterTerm={registerTerm} onChooseTerm={(_,term)=>{window.selectedTerm=term;}} onClose={()=>setClosed(true)}/>;
}
createRoot(document.getElementById('root')).render(<App/>);`;
const bundle=await build({stdin:{contents:source,resolveDir:root,sourcefile:'supplier-bulk-harness.jsx',loader:'jsx'},bundle:true,jsx:'automatic',write:false,format:'iife',outfile:'supplier-bulk.js',
 plugins:[{name:'mock-supabase',setup(b){
  b.onResolve({filter:/^\.\/supabase(?:\.js)?$/},()=>({path:'mock',namespace:'mock'}));
  b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const supabase=null;export const getAuthContext=()=>null;'}));
 }}]
});
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text;
const css=bundle.outputFiles.find(f=>f.path.endsWith('.css')).text;
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
for(const size of [{width:390,height:844},{width:1200,height:980}]){
 const page=await browser.newPage({viewport:size});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://fixture.test/**',route=>route.fulfill({contentType:'text/html',body:'<html lang="pt-BR"><head><meta name="viewport" content="width=device-width"></head><body><div id="root"></div></body></html>'}));
 await page.goto('https://fixture.test');
 await page.addStyleTag({content:css});
 await page.addScriptTag({content:js});
 const modal=page.getByRole('dialog',{name:'Cadastro rápido de Fornecedor'});
 await modal.waitFor();
 const preferred=modal.getByRole('combobox',{name:'Condição preferencial'});
 assert.equal(await preferred.inputValue(),'14 dias');
 await modal.getByRole('combobox',{name:'Forma de pagamento padrão'}).selectOption('BOLETO');
 assert.equal(await modal.getByRole('combobox',{name:'Local de carregamento padrão'}).inputValue(),'SOBRADINHO - DF');
 assert.deepEqual(await modal.getByRole('combobox',{name:'Local de carregamento padrão'}).locator('option').allTextContents(),['Selecionar no pedido','SOBRADINHO - DF']);
 await modal.getByRole('checkbox',{name:'EDEALINA - GO',exact:true}).check();
 await modal.getByRole('combobox',{name:'Local de carregamento padrão'}).selectOption('EDEALINA - GO');
 const ready=modal.getByRole('combobox',{name:'Condições de pagamento prontas'});
 await ready.selectOption('7/14/21 dias');
 for(const day of ['7 dias','14 dias','21 dias'])assert(await modal.getByRole('checkbox',{name:day,exact:true}).isChecked());
 assert.equal(await page.evaluate(()=>window.registeredTerm),undefined);
 await modal.getByRole('button',{name:'REGISTRAR CONDIÇÃO 7/14/21 dias'}).click();
 await modal.getByRole('button',{name:'Usar 7/14/21 dias no pedido'}).click();
 assert.equal(await page.evaluate(()=>window.registeredTerm),'7/14/21 dias');
 assert.equal(await page.evaluate(()=>window.selectedTerm),'7/14/21 dias');
 assert.equal(await page.evaluate(()=>window.savedSupplier),undefined);
 assert.equal(await preferred.inputValue(),'14 dias');
 await ready.selectOption('14 dias Banco Fibra');
 await modal.getByRole('button',{name:'Adicionar ao cadastro'}).click();
 await preferred.selectOption('14 dias Banco Fibra');
 const custom=modal.getByLabel('Condição personalizada em dias');
 const addCustom=modal.getByRole('button',{name:'Adicionar condição personalizada'});
 await custom.fill('7,14,21,28');
 await addCustom.click();
 assert.equal(await custom.inputValue(),'');
 assert.equal(await preferred.inputValue(),'14 dias Banco Fibra');
 await preferred.selectOption('7/14/21/28 dias');
 await custom.fill('7,abc');
 await addCustom.click();
 assert.match(await modal.getByRole('alert').innerText(),/Use números separados/);
 await modal.getByLabel('Pesquisar produtos para vincular').fill('OUTRO');
 assert.equal(await modal.getByRole('checkbox',{name:/CIMENTO OUTRO/}).count(),0);
 await modal.getByLabel('Pesquisar produtos para vincular').fill('CIPLAN');
 assert.equal(await modal.getByRole('checkbox',{name:/CIMENTO CIPLAN/}).count(),2,'Dois produtos ainda não vinculados');
 await modal.getByRole('button',{name:'Marcar todos os exibidos (2)'}).click();
 await modal.getByRole('button',{name:'VINCULAR 2 PRODUTOS SELECIONADOS'}).click();
 assert.equal(await modal.locator('.ft-supplier-linked-product').count(),3);
 await modal.getByLabel('Custo negociado CIMENTO CIPLAN EXTRA FORTE 40 KG').fill('30');
 await modal.getByLabel('Custo negociado CIMENTO CIPLAN ARI 40 KG').fill('28');
 await modal.getByRole('button',{name:'Salvar e voltar ao pedido'}).click();
 await page.getByText('Cadastro salvo com sucesso',{exact:true}).waitFor();
 const saved=await page.evaluate(()=>window.savedSupplier);
 assert.equal(saved.condicaoPagamento,'7/14/21/28 dias');
 assert.deepEqual(saved.prazosNegociadosDias,[7,14,21,28]);
 assert.deepEqual(saved.prazosPagamento,['14 dias','7/14/21 dias','14 dias Banco Fibra','7/14/21/28 dias']);
 assert.equal(saved.formaPagamentoPadrao,'BOLETO');
 assert.deepEqual(saved.produtosNegociados.map(x=>x.produtoId),['p1','p2','p3']);
 assert.deepEqual(saved.produtosNegociados.map(x=>x.custoUnitario),[28.9275,30,28]);
 assert.deepEqual(saved.expedicoes,['sob','ede']);
 assert.equal(saved.localCarregamentoPadrao,'EDEALINA - GO');
 await page.evaluate(()=>window.openSupplier('cip'));
 await modal.waitFor();
 assert.equal(await modal.locator('.ft-supplier-linked-product').count(),3);
 assert.equal(await preferred.inputValue(),'7/14/21/28 dias');
 assert.deepEqual(await preferred.locator('option').allTextContents(),['Selecione uma condição',...saved.prazosPagamento]);
 assert.equal(await modal.getByRole('combobox',{name:'Local de carregamento padrão'}).inputValue(),'EDEALINA - GO');
 assert.equal(await modal.getByRole('checkbox',{name:'SOBRADINHO - DF',exact:true}).isChecked(),true);
 assert.equal(await modal.getByLabel('Custo negociado CIMENTO CIPLAN EXTRA FORTE 40 KG').inputValue(),'30');
 await page.evaluate(()=>window.openSupplier('outro'));
 await modal.getByRole('checkbox',{name:/CIMENTO OUTRO/}).waitFor();
 assert.equal(await modal.getByRole('checkbox',{name:/CIMENTO OUTRO/}).isChecked(),false);
 await modal.getByRole('button',{name:'Marcar todos os exibidos (1)'}).click();
 await page.evaluate(()=>window.openSupplier('vazio'));
 await modal.getByText(/Nenhum produto cadastrado neste fornecedor/).waitFor();
 assert.equal(await modal.getByLabel('Pesquisar produtos para vincular').inputValue(),'');
 assert.equal(await modal.getByRole('button',{name:'Marcar todos os exibidos (0)'}).isDisabled(),true);
 assert.equal(await modal.getByRole('link',{name:'Abrir cadastro de produtos no FORTE OP'}).count(),1);
 await page.evaluate(()=>window.openSupplier('outro'));
 await modal.getByRole('checkbox',{name:/CIMENTO OUTRO/}).waitFor();
 assert.equal(await modal.getByRole('checkbox',{name:/CIMENTO OUTRO/}).isChecked(),false);
 assert.deepEqual(errors,[]);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
 console.log('PASS: fornecedor prazos multi, método independente e produtos em lote, largura '+size.width);
 await page.close();
}
await browser.close();
