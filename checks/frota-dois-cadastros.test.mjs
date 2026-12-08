import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../apps/web/src/',import.meta.url);
const directory=readFileSync(new URL('DriverDirectory.jsx',root),'utf8');
const fleet=readFileSync(new URL('FleetLinkManager.jsx',root),'utf8');

test('ficha do motorista abre os veículos vinculados na mesma tela',()=>{
 assert.match(directory,/view==='motoristas'/);
 assert.doesNotMatch(directory,/\['cadastros','Veículos e transportadoras'\]/);
 assert.doesNotMatch(directory,/\['vinculos','Vincular \/ desvincular'\]/);
 assert.match(directory,/vehicleEditorId===m\.id&&<FleetLinkManager[^>]*initialDriverId=\{m\.id\} compact/);
});
test('transportadora fica na mesma ficha do veículo e pode ser editada',()=>{
 assert.match(fleet,/Cadastro do veículo com transportadora/);
 assert.match(fleet,/Transportadora \(opcional\)/);
 assert.match(fleet,/p_transportadora:\{nome:vehicle\.transportadora_nome/);
 assert.match(fleet,/fc_gravar_ficha_veiculo/);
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

test('ficha conserva CPF do motorista e dispensa documento do proprietário',()=>{
 assert.match(directory,/\['cpf','CPF',false\]/);
 assert.match(directory,/cpf:digits\(form\.cpf\)\|\|null/);
 assert.doesNotMatch(directory,/proprietario_documento/);
 assert.doesNotMatch(fleet,/proprietario_documento|CPF\/CNPJ do proprietário/);
 assert.match(directory,/Capacidade do conjunto/);
 assert.match(directory,/vehicleMatchesPlate\(vehicle,term\)/);
});

test('central de Cadastros fica no menu inicial do Pedidos FT e usa seus callbacks',()=>{
 const pedidos=readFileSync(new URL('PedidosFT.jsx',root),'utf8');
 const workspace=readFileSync(new URL('OrdersWorkspace.jsx',root),'utf8');
 const registry=readFileSync(new URL('PedidosFTQuickRegistry.jsx',root),'utf8');
 const app=readFileSync(new URL('PedidosFTApp.jsx',root),'utf8');
 const menu=pedidos.match(/\{onRegistry&&<details[\s\S]*?<\/details>\}/)?.[0]||'';
 assert.match(menu,/<summary>Cadastros<\/summary>/);
 for(const kind of ['fornecedores','motoristas','clientes'])assert.ok(menu.includes("onRegistry('"+kind+"')"));
 assert.match(menu,/onUsers&&<button.*select\(onUsers\)/);
 assert.match(workspace,/onRegistry=\{standalone&&onSaveRegistry\?kind=>setQuickRegistry\(\{kind,mode:'view',forForm:'dossie'\}\)/);
 assert.match(registry,/request\.forForm==='dossie'\?undefined:/);
 assert.match(app,/allowed=profile\.perfil==='MASTER'&&grants\.vendas\?\.allowed/);
});
