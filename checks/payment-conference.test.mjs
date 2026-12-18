import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyWorkflow} from '../supabase/functions/orders-workflow/domain.mjs';
import {boletoCode,paymentReading,paymentSummary} from '../supabase/functions/orders-workflow/payment-conference.mjs';
import {officialNumberConflict} from '../supabase/functions/orders-workflow/official-number.mjs';
import {pendingCiplanOrder} from '../supabase/functions/gmail-central/ciplan-portal.mjs';
import {implantationIntake} from '../apps/web/src/implantation-intake.mjs';

const stage={implantacao:{},carregamento:{},faturamento:{}};
const load={id:'c1',numeroOS:'OS-000001',etapasConcluidas:stage};
const sale={id:'v1',cargaId:'c1',numeroVenda:'VEN-1',formaPagamento:'BOLETO',totalGeral:1};
const line='00190.00009 01234.567897 23456.789173 6 37370000000100';
const code=boletoCode(line);
const paidId='E12345678202612181200ABCDEFGHIJK';
const payment={id:'paid',vendaId:'v1',cargaId:'c1',categoria:'COMPROVANTE PAGAMENTO CLIENTE',hash:'hash-p',filename:'pago.pdf'};
const boleto={id:'boleto',vendaId:'v1',cargaId:'c1',categoria:'BOLETO CLIENTE',hash:'hash-b',filename:'boleto.pdf'};
const readings={
 paid:paymentReading({endToEnd:paidId,codigoBarras:code,valorCentavos:100,efetivado:true},'pagamento'),
 boleto:paymentReading({linhaDigitavel:line,valorCentavos:100},'boleto')
};
const actor={perfil:'MASTER',ativo:true,status_aprovacao:'APROVADO',user_id:'u',nome:'Master'};
let events=0;
const run=(state,action,details={})=>applyWorkflow(state,{action,cargaId:load.id,requestId:String(++events),...details},actor,{id:String(events),at:'2026-12-18'});
const state=()=>({cargas:[load],vendas:[sale],documentos:[payment,boleto]});

test('boleto e sua baixa são conferidos por venda e não somados duas vezes',()=>{
 assert.equal(code.length,44);
 assert.equal(boletoCode(code),code);
 assert.equal(boletoCode(line.replace(/ 6 /,' 7 ')),'');
 const result=paymentSummary(state(),load,readings);
 assert.equal(result.vendas[0].recebido,100);
 assert.equal(result.vendas[0].emitido,100);
 assert.equal(result.vendas[0].aberto,0);
 assert.deepEqual(result.pendencias,[]);
 const open=paymentSummary({...state(),documentos:[boleto]},load,readings);
 assert.equal(open.vendas[0].recebido,0);
 assert.equal(open.vendas[0].aberto,100);
 assert.equal(open.vendas[0].documentado,100);
 assert.equal(result.vendas[0].documentado,100);
 assert.deepEqual(open.pendencias,[]);
});

test('boleto, Pix e depósito documentam suas próprias vendas sem dar baixa no boleto',()=>{
 const pix={...sale,id:'pix',numeroVenda:'VEN-PIX',formaPagamento:'PIX',totalGeral:1.25};
 const deposit={...sale,id:'deposito',numeroVenda:'VEN-DEP',formaPagamento:'DEPÓSITO',totalGeral:2};
 const p1={...payment,id:'pix-doc',vendaId:pix.id,hash:'pix-hash'};
 const p2={...payment,id:'dep-doc',vendaId:deposit.id,hash:'dep-hash'};
 const state={cargas:[load],vendas:[sale,pix,deposit],documentos:[boleto,p1,p2]};
 const result=paymentSummary(state,load,{boleto:readings.boleto,'pix-doc':{...readings.paid,barcode:'',valorCentavos:125},
  'dep-doc':paymentReading({instituicao:'BANCO',autenticacao:'ABC12345678',valorCentavos:200,efetivado:true},'pagamento')});
 assert.deepEqual(result.pendencias,[]);
 assert.deepEqual(result.vendas.map(v=>[v.documentado,v.recebido]),[[100,0],[125,125],[200,200]]);
});

test('conferência grava a identificação, detecta o mesmo pagamento reanexado e exige revisão se mudar o valor',()=>{
 assert.throws(()=>run(state(),'OS_STAGE_COMPLETE',{stage:'conferencia'}),/Faça a conferência/);
 const reviewed=run(state(),'PAYMENT_CONFERENCE_ANALYZE',{internalPaymentReadings:readings}).state;
 assert.throws(()=>run({...reviewed,vendas:[{...sale,totalGeral:2}]},'OS_STAGE_COMPLETE',{stage:'conferencia'}),/Faça a conferência/);
 const finished=run(reviewed,'OS_STAGE_COMPLETE',{stage:'conferencia'}).state;
 assert.equal(finished.cargas[0].conferenciaPagamento.confirmadoPor,'u');
 const second={...load,id:'c2',numeroOS:'OS-000002'};
 finished.cargas.push(second);
 finished.vendas.push({...sale,id:'v2',cargaId:'c2',formaPagamento:'PIX'});
 finished.documentos.push({...payment,cargaId:'c2',vendaId:'v2',id:'new',hash:'different-file'});
 assert.match(paymentSummary(finished,second,{new:readings.paid}).pendencias.join(' '),/Já usado na OS-000001/);
 assert.match(paymentSummary(state(),load,{...readings,paid:{...readings.paid,efetivado:false}}).pendencias.join(' '),/Pagamento efetivado não identificado/);
});

test('o mesmo número de pedido mantém a OS reservada entre Gmail, WhatsApp e CIPLAN',()=>{
 const state={supplierIntake:[{id:'wa',numero:'00012345',fornecedorId:'f-ciplan',os:'OS-000021',channel:'WhatsApp'},
  {id:'gm',numero:'12345',fornecedorId:'f-ciplan',os:'OS-000022',channel:'Gmail'}]};
 assert.equal(implantationIntake(state).length,1);
 assert.equal(pendingCiplanOrder(state,{numero:'12345',messageId:'msg'},()=>assert.fail('número já reservado')),true);
 assert.equal(implantationIntake(state)[0].os,'OS-000021');
 state.cargas=[{id:'load',numeroOS:'OS-000021',numeroPedidoFornecedor:'00012345'}];
 assert.equal(officialNumberConflict(state,'12345').os,'OS-000021');
 assert.equal(implantationIntake(state).length,0);
});

test('recebimento em dinheiro gera registro por venda e exige comprovante sem exigir leitura bancária',()=>{
 const cash={...sale,formaPagamento:'DINHEIRO',clienteId:'cliente'};
 const base={cargas:[load],vendas:[cash],documentos:[]};
 const body={categoria:'COMPROVANTE PAGAMENTO CLIENTE',vendaId:cash.id,path:'e/recibo.pdf',hash:'a'.repeat(64),filename:'recibo.pdf',
  recebimentoDinheiro:{valor:'1,00',data:'2026-12-18'}};
 const master={...actor,empresa_id:'e'};
 const save=(state,b=body)=>applyWorkflow(state,{...b,action:'DOCUMENT_ADD',cargaId:load.id,requestId:String(++events)},master,
  {id:String(events),at:'2026-12-18T14:00:00Z'});
 assert.throws(()=>save({...base,vendas:[{...cash,atendimento:'VENDA BALCÃO'}]}),/fora do balcão/);
 assert.throws(()=>save(base,{...body,recebimentoDinheiro:{valor:'0',data:'2026-12-18'}}),/valor positivo/);
 assert.match(paymentSummary(base,load,{}).pendencias.join(' '),/Registre o recebimento em dinheiro/);
 const saved=save(base).state;
 assert.equal(saved.documentos[0].recebimentoDinheiro.valorCentavos,100);
 assert.equal(saved.documentos[0].recebimentoDinheiro.registradoPor,'Master');
 assert.equal(save(saved).state.documentos.length,1);
 const reviewed=run(saved,'PAYMENT_CONFERENCE_ANALYZE',{internalPaymentReadings:{}}).state;
 assert.equal(reviewed.cargas[0].conferenciaPagamento.vendas[0].recebido,100);
 assert.deepEqual(reviewed.cargas[0].conferenciaPagamento.pendencias,[]);
 const finished=run(reviewed,'OS_STAGE_COMPLETE',{stage:'conferencia'}).state;
 assert.ok(finished.cargas[0].conferenciaPagamento.confirmadoEm);
 assert.throws(()=>save(finished),/fora do balcão/);
 assert.equal(paymentSummary({...base,vendas:[],vendasBalcao:[cash]},load,{}).vendas.length,0);
});

