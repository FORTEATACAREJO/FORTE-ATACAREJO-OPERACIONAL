import test from 'node:test';
import assert from 'node:assert/strict';
import {applyWorkflow} from '../supabase/functions/orders-workflow/domain.mjs';

const actor={ativo:true,status_aprovacao:'APROVADO',perfil:'MASTER',user_id:'master'};
const state=()=>({
  cargas:['a','b'].map(id=>({id,compraFornecedorId:'pedido-'+id})),
  comprasFornecedor:['a','b'].map(id=>({id:'pedido-'+id,cargaId:id,numero:'OS-'+id})),
  clientes:[{id:'cliente-teste'}]
});
const request={action:'TEST_ORDERS_PURGE',requestId:'teste-lote',cargaIds:['a','b'],testeConfirmado:true,confirmacao:'EXCLUIR OPERAÇÕES DE TESTE',motivo:'Encerrar simulação de treinamento'};
const apply=(s,body=request,user=actor)=>applyWorkflow(s,body,user,{id:'evento',at:'2026-12-05T12:00:00Z'});

test('lote exclui apenas as operações selecionadas e a repetição é idempotente',()=>{
  const original=state();
  const {state:after,result}=apply(original);
  assert.equal(result.count,2);
  assert.equal(after.cargas.length,0);
  assert.equal(after.comprasFornecedor.length,0);
  assert.deepEqual(after.clientes,original.clientes);
  assert.equal(original.cargas.length,2);
  assert.equal(apply(after).replayed,true);
  assert.equal(after.auditoria.length,1);
});
test('nota vinculada à segunda carga impede exclusão do lote inteiro',()=>{
  const original=state();
  original.cargas[1].notaFiscalId='nota-simulada';
  const before=structuredClone(original);
  assert.throws(()=>apply(original),/Nenhuma operação do lote/);
  assert.deepEqual(original,before);
});
test('administrador sem perfil MASTER não pode excluir o lote',()=>{
  const original=state();
  assert.throws(()=>apply(original,request,{...actor,perfil:'ADMINISTRADOR'}),/MASTER/);
  assert.equal(original.cargas.length,2);
});
