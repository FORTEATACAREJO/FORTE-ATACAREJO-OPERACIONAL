import test from 'node:test';
import assert from 'node:assert/strict';
import {unitsPerPallet,palletQuantity,applyWorkflow,salePrice} from '../supabase/functions/orders-workflow/domain.mjs';
test('Paletes de cimento e argamassa respeitam cadastro explícito e regra sem paletes',()=>{
 const s={produtos:[{id:'p',pesoKg:40,nome:'CP V-ARI MAX RS NACIONAL 40KG'}]};
 const items=[{produtoId:'p',qtd:950}];
 assert.equal(palletQuantity(s,items,'Com pallets'),19);
 assert.equal(palletQuantity(s,items,'Sem pallets'),0);
 assert.equal(unitsPerPallet({pesoKg:50}),40);
 assert.equal(unitsPerPallet({nome:'ARGAMASSA AC2'}),100);
 assert.equal(unitsPerPallet({pesoKg:40,palletQtd:60}),60);
 assert.equal(unitsPerPallet({pesoKg:25}),0);
});
const user={ativo:true,status_aprovacao:'APROVADO',perfil:'MASTER',empresa_id:'emp',user_id:'u'};
const state={clientes:[{id:'a'},{id:'b'}],cargas:[{id:'os',destinoTipo:'VENDA DIRETA',clientesDestinoIds:['a','b']},{id:'outra'}]};
function attach(patch={},s=state){
 return applyWorkflow(s,{action:'DOCUMENT_ADD',requestId:'req',cargaId:'os',clienteId:'a',categoria:'BOLETO CLIENTE',filename:'boleto.pdf',hash:'a'.repeat(64),path:'emp/doc.pdf',...patch},user,{id:'doc',at:'2026-12-24T02:00:00Z'}).state;
}
test('Antes da venda, boleto e Pix ficam no cliente de destino da própria OS',()=>{
 const doc=attach().documentos[0];
 assert.equal(doc.clienteId,'a');assert.equal(doc.categoria,'BOLETO CLIENTE');assert.equal(doc.cargaId,'os');
 assert.equal(attach({clienteId:'b',categoria:'COMPROVANTE PAGAMENTO CLIENTE'}).documentos[0].clienteId,'b');
 assert.throws(()=>attach({cargaId:'outra'}));
 assert.throws(()=>attach({clienteId:'z'}));
 assert.throws(()=>attach({categoria:'BOLETO FORNECEDOR'}));
 assert.throws(()=>attach({clienteId:'b',requestId:'req2'},attach()));
 assert.equal(attach({clienteId:undefined,categoria:'BOLETO FORNECEDOR'}).documentos[0].categoria,'BOLETO FORNECEDOR');
});
test('Preço negociado é específico para cliente e produto',()=>{
 const s={produtos:[{id:'p',precoTabela:33}],precosClientes:[{clienteId:'a',produtoId:'p',precoFinal:31.5}]};
 assert.equal(salePrice(s,'a','p'),31.5);assert.equal(salePrice(s,'b','p'),33);
});
