import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspaceNavigation,workspaceItemActive} from '../apps/web/src/workspace-navigation.mjs';

test('Forte Gestão groups tools without repeating them in the menu',()=>{
 const nav=workspaceNavigation(()=>true,()=>true);
 assert.deepEqual(nav.main.map(x=>x.id),['home','painelUnicoVendas','whatsapp','comprasFornecedor','painelCargas','estoque','group:cadastros']);
 assert.deepEqual(nav.more.map(x=>x.id),['prospeccao','conferencia','group:financeiro','relatorios','group:integracoes']);
 for(const [screen,group] of [['whatsapp','vendas'],['diretas','vendas'],['prospeccao','vendas'],['estoque','patio'],['paletes','patio'],['itau','cobrancas'],['painelCargas','vendas'],['freteSolicitacoes','logistica'],['fornecedores','fornecedores'],['group:financeiro','financeiro']]){
  assert.equal([...nav.main,...nav.more].filter(item=>workspaceItemActive(item,screen,group)).length,1,screen);
 }
});
test('restricted users open their first available screen directly',()=>{
 const collections=workspaceNavigation(g=>g==='cobrancas',id=>id==='itau');
 assert.deepEqual(collections.main.map(x=>x.id),['home']);
 assert.deepEqual(collections.more.map(x=>x.id),['itau']);
 const logistics=workspaceNavigation(g=>g==='logistica',id=>id==='freteSolicitacoes');
 assert.deepEqual(logistics.main.map(x=>x.id),['home','freteSolicitacoes']);
 const admin=workspaceNavigation(g=>g==='cadastros',()=>false);
 assert.deepEqual(admin.main.map(x=>x.id),['home','group:cadastros']);
 const none=workspaceNavigation(()=>false,()=>false);
 assert.equal(none.main.length,1);
 assert.equal(none.more.length,0);
});
