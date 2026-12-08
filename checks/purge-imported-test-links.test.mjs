import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purgeTestOrder} from '../supabase/functions/orders-workflow/purge-test-order.mjs';
const master={perfil:'MASTER'};
const body={cargaId:'c',confirmacao:'OS-000003',motivo:'Limpeza teste',testeConfirmado:true,envioTesteConfirmado:true,vinculosTesteConfirmados:true};
const fixture=()=>({cargas:[{id:'c',compraFornecedorId:'o',numeroOS:'OS-000003',numeroPedidoFornecedor:'0006020972'}],comprasFornecedor:[{id:'o',cargaId:'c',numero:'OS-000003',numeroPedidoFornecedor:'0006020972'}],documentos:['XML NF','PDF NF','BOLETO FORNECEDOR'].map((categoria,i)=>({id:'d'+i,cargaId:'c',categoria,gmailSourceId:'g'+i,storageBucket:'forte-gmail-central',storagePath:'original'+i})),motoristas:[{id:'m'}],vendas:[],settings:{nextOsSeq:4}});
test('limpa somente vínculos de teste importados e conserva evidências na auditoria',()=>{
 const s=fixture(),before=structuredClone(s);
 const out=purgeTestOrder(s,body,master);
 assert.equal(s.cargas.length,0);assert.equal(s.comprasFornecedor.length,0);assert.equal(s.documentos.length,0);
 assert.deepEqual(out.arquivoTeste.documentos,before.documentos);
 assert.deepEqual(out.arquivoTeste.pedido,before.comprasFornecedor[0]);
 assert.deepEqual(s.motoristas,before.motoristas);assert.equal(s.settings.nextOsSeq,4);
});
test('exige confirmação específica e mantém bloqueio de efeitos efetivos',()=>{
 for(const [patch,actor,mutate] of [[{vinculosTesteConfirmados:false},master,()=>{}],[{}, {perfil:'OPERADOR'},()=>{}],[{},master,s=>s.cargas[0].estoqueConsolidado=true],[{},master,s=>s.contasPagar=[{cargaId:'c'}]],[{},master,s=>s.documentos[0].gmailSourceId=''],[{},master,s=>{s.documentos[0].cargaId='outra';s.documentos[0].compraFornecedorId='o';}],[{},master,s=>s.cargas[0].notaFiscalId='nf'],[{},master,s=>s.comunicacoes=[{cargaId:'c',state:'SENDING'}]]]){
  const s=fixture();mutate(s);const before=structuredClone(s);
  assert.throws(()=>purgeTestOrder(s,{...body,...patch},actor));assert.deepEqual(s,before);
 }
});
