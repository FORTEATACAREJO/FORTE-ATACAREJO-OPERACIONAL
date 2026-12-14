import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyWorkflow} from '../supabase/functions/orders-workflow/domain.mjs';
import {linkedReturn,deliveryReply,supplierWhatsappCandidates} from '../supabase/functions/orders-workflow/communications.mjs';
import {validSignature,templatePayload,applyStatuses} from '../supabase/functions/order-communications/provider.mjs';
const profile={user_id:'actor',empresa_id:'tenant',ativo:true,perfil:'MASTER',status_aprovacao:'APROVADO',nome:'Administrador'};
const base=()=>({settings:{},motoristas:[{id:'m',nome:'Motorista',cpf:'52998224725',telefone:'34999999999',placa1:'TESTE01',capacidadeMaximaKg:40000}],clientes:[{id:'client',nome:'Cliente',whatsapp:'64999999999',whatsappAutorizado:true}],usuarios:[{id:'seller',nome:'Vendedor'}],produtos:[{id:'cement',fornecedorId:'supplier',nome:'Cimento CP2 Ciplan',marca:'CIPLAN',pesoKg:50,precoTabela:34,precoNegociado:22}],fornecedores:[{id:'supplier',nome:'CIPLAN',modalidadeFrete:'FOB',codigosPorCnpj:{'11111111000191':'COD-TESTE'},whatsapp:'64988888888',emailPedidos:'pedido@example.com',condicaoPagamento:'PIX'}],unidades:[{id:'unit',nome:'Forte',cnpj:'11111111000191'}],cargas:[],vendas:[]});
let seq=0;const run=(s,b)=>applyWorkflow(s,{...b,requestId:'request'+(++seq)},profile,{id:'op'+seq,at:'2026-10-10T14:00:00Z'}).state;
const sale={action:'SALE_CREATE',clienteId:'client',vendedorId:'seller',destino:'Obra',formaPagamento:'PIX',condicaoPagamento:'À VISTA',fretePorTon:140,itens:[{produtoId:'cement',marca:'CIPLAN',qtd:300,precoUnitario:34}]};
const purchase={action:'SUPPLIER_CREATE',motoristaId:'m',fornecedorId:'supplier',unidadeId:'unit',origem:'Fábrica',destino:'Obra',destinoTipo:'VENDA DIRETA',modalidadeFrete:'FOB',pagamento:'PIX',regraPallets:'Sem pallets',itens:[{produtoId:'cement',qtd:800}]};
test('300 → 260 replaces quantity, recalculates freight, preserves history without creating customer messages',()=>{let s=run(base(),sale);const id=s.vendas[0].id;s=run(s,{action:'SALE_ADJUST',vendaId:id,qtd:260,motivo:'Capacidade do conjunto'});assert.equal(s.vendas.length,1);assert.equal(s.vendas[0].qtd,260);assert.equal(s.vendas[0].totalVenda,8840);assert.equal(s.vendas[0].freteValor,1820);assert.equal(s.vendas[0].totalGeral,10660);assert.equal(s.vendas[0].ajustes[0].antes,300);assert.equal((s.comunicacoes||[]).filter(j=>j.audience==='CLIENTE').length,0);});
test('adjustment rejects issued billing and fiscal documents without touching original state',()=>{const s=run(base(),sale),v=s.vendas[0];s.boletosClientes=[{vendaId:v.id,nossoNumero:'registered'}];assert.throws(()=>run(s,{action:'SALE_ADJUST',vendaId:v.id,qtd:260,motivo:'Carga'}),/cobrança/);assert.equal(v.qtd,300);});
test('supplier dispatch requires the approved version and only queues corporate email',()=>{
 let s=run(base(),purchase);
 const id=s.comprasFornecedor[0].id;
 assert.throws(()=>run(s,{action:'SUPPLIER_SEND',id,canal:'EMAIL'}),/espelho/);
 s=run(s,{action:'SUPPLIER_PREVIEW',id});
 for(const canal of ['WHATSAPP','AMBOS'])assert.throws(()=>run(s,{action:'SUPPLIER_SEND',id,canal}),/exclusivamente/);
 s=run(s,{action:'SUPPLIER_SEND',id,canal:'EMAIL'});
 s=run(s,{action:'SUPPLIER_SEND',id,canal:'EMAIL'});
 assert.equal(s.comunicacoes.length,1);
 s.comunicacoes[0].state='SENT';
 s=run(s,{action:'SUPPLIER_SEND',id,canal:'EMAIL',reenviar:true});
 s=run(s,{action:'SUPPLIER_SEND',id,canal:'EMAIL',reenviar:true});
 assert.deepEqual(s.comunicacoes.map(j=>j.state),['SENT','QUEUED']);
 assert(s.comunicacoes.every(j=>j.canal==='EMAIL'));
 assert.equal(s.cargas.length,1);
});
test('supplier reply only links exact outbound provider ID and sender, ambiguous numbers stay for review',()=>{const s=run(base(),purchase),o=s.comprasFornecedor[0];s.comunicacoes=[{audience:'FORNECEDOR',canal:'WHATSAPP',providerId:'outbound',to:'5564988888888',state:'SENT',compraFornecedorId:o.id}];linkedReturn(s,{providerId:'in1',contextId:'different',from:'5564988888888',text:'Pedido 12345',at:'now'});assert(!o.numeroPedidoFornecedor);linkedReturn(s,{providerId:'in2',contextId:'outbound',from:'5564988888888',text:'Pedido 12345 e pedido 45678',at:'now'});assert(!o.numeroPedidoFornecedor);linkedReturn(s,{providerId:'in3',contextId:'outbound',from:'5564988888888',text:'Pedido 12345',at:'now'});assert.equal(o.numeroPedidoFornecedor,'12345');assert.equal(linkedReturn(s,{providerId:'in3',contextId:'outbound',from:'5564988888888',text:'Pedido 12345',at:'now'}),false);});
test('receipt requires original context, sender and button payload; first response is immutable',()=>{const j={kind:'ENTREGA',state:'SENT',providerId:'sent',to:'5564999999999',replyToken:'token',items:[{qtd:260,produto:'Ciplan'}],reference:'VEN1',cargaId:'load'};const s={comunicacoes:[j]};assert.equal(deliveryReply(s,{id:'a',contextId:'sent',from:'5564988888888',payload:'token:SIM',at:'now'}),false);assert(deliveryReply(s,{id:'a',contextId:'sent',from:j.to,payload:'token:SIM',at:'now'}));assert.equal(deliveryReply(s,{id:'b',contextId:'sent',from:j.to,payload:'token:NAO',at:'later'}),false);assert.equal(j.reply.answer,'SIM');assert.equal(j.reply.items[0].qtd,260);});
test('out-of-order statuses do not undo read confirmation; signatures authenticate the original body',async()=>{const s={comunicacoes:[{providerId:'id',state:'READ'}]};applyStatuses(s,[{id:'id',status:'sent',timestamp:'1'}]);assert.equal(s.comunicacoes[0].state,'READ');assert.equal(await validSignature('{}','sha256='+'0'.repeat(64),'secret'),false);const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('secret'),{name:'HMAC',hash:'SHA-256'},false,['sign']);const hex=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('{}'))).toString('hex');assert(await validSignature('{}','sha256='+hex,'secret'));assert.equal(await validSignature('{ }','sha256='+hex,'secret'),false);});
test('delivery template supplies real Sim/Não payloads and no financial data',()=>{const p=templatePayload({to:'5564999999999',kind:'ENTREGA',reference:'VEN1',items:[{qtd:260,produto:'Ciplan',price:34}],replyToken:'receipt'},'approved_template');assert.equal(p.template.components[1].parameters[0].payload,'receipt:SIM');assert.equal(p.template.components[2].parameters[0].payload,'receipt:NAO');assert(!JSON.stringify(p).includes('price'));});


test('retorno WhatsApp por OS explícita, número isolado em resposta e canal cadastrado',()=>{
 const fixture=()=>({fornecedores:[{id:'f',canalConfirmacao:'WHATSAPP',telefone:'64988888888'}],comprasFornecedor:[{id:'o',numero:'OS-000002',fornecedorId:'f',cargaId:'c'},{id:'other',numero:'OS-000001',fornecedorId:'f',cargaId:'d'}],cargas:[{id:'c'},{id:'d'}],comunicacoes:[{audience:'FORNECEDOR',canal:'WHATSAPP',state:'DELIVERED',to:'5564988888888',providerId:'out',compraFornecedorId:'o'},{audience:'FORNECEDOR',canal:'WHATSAPP',state:'DELIVERED',to:'5564988888888',providerId:'out2',compraFornecedorId:'other'}]});
 const args={providerId:'in',from:'5564988888888',at:'2026-11-27T19:00:00Z'};
 let s=fixture();linkedReturn(s,{...args,text:'OS-000002 pedido 41561380'});assert.equal(s.comprasFornecedor[0].numeroPedidoFornecedor,'41561380');assert.equal(s.cargas[0].numeroPedidoFornecedor,'41561380');assert.match(s.comprasFornecedor[0].evidenciaRetorno,/WHATSAPP/);
 s=fixture();linkedReturn(s,{...args,text:'41561380',contextId:'out'});assert.equal(s.cargas[0].numeroPedidoFornecedor,'41561380');
 s=fixture();linkedReturn(s,{...args,text:'Pedido 41561380'});assert(!s.cargas[0].numeroPedidoFornecedor);
 s=fixture();linkedReturn(s,{...args,text:'OS-000001 pedido 41561380',contextId:'out'});assert(!s.cargas[0].numeroPedidoFornecedor);
 s=fixture();s.fornecedores[0].canalConfirmacao='EMAIL';linkedReturn(s,{...args,text:'Pedido 41561380',contextId:'out'});assert(!s.cargas[0].numeroPedidoFornecedor);
 s=fixture();s.cargas[1].numeroPedidoFornecedor='41561380';linkedReturn(s,{...args,text:'OS-000002 pedido 41561380'});assert(!s.cargas[0].numeroPedidoFornecedor);
 s=fixture();linkedReturn(s,{...args,text:'OS-000002 pedido 41561380',from:'5534999999999'});assert(!s.cargas[0].numeroPedidoFornecedor);
});


test('busca WhatsApp Business exige telefone cadastrado, OS explícita e número único',()=>{
 const order={fornecedorId:'f',numero:'OS-000001',criadaEm:'2026-10-08T00:00:00Z'};
 const state={fornecedores:[{id:'f',whatsapp:'64999999999'}]};
 const message={id:'m',direction:'IN',threadId:'t',text:'OS-000001: pedido oficial nº 00012345',at:'2026-10-09T00:00:00Z'};
 const inbox={whatsappInboxThreads:[{id:'t',phone:'5564999999999'}],
  whatsappInboxMessages:[message,{...message,id:'wrong-os',text:'OS-000002 pedido 333333'},
   {...message,id:'out',direction:'OUT'},{...message,id:'other',threadId:'another'}]};
 assert.deepEqual(supplierWhatsappCandidates(state,inbox,order).map(match=>[match.messageId,match.numero]),[['m','00012345']]);
});
