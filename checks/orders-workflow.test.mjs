import {capacityCheck,supplierDispatchCapacity} from '../supabase/functions/orders-workflow/capacity.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {palletQuantity,applyWorkflow,validDriver,matchingSupplierInvoices,matchingPalletInvoices,salePrice,supplierProducts,documentStatus,isResaleProduct,supplierCost,supplierExpeditions} from '../supabase/functions/orders-workflow/domain.mjs';
import {MAX_PROTOCOL_LOADS,loadingRevision,pendingOSStage} from '../supabase/functions/orders-workflow/os-stages.mjs';
import {protocolPDF} from '../apps/web/src/os-protocol-pdf.mjs';
const p={user_id:'actor',empresa_id:'e',nome:'Admin',perfil:'MASTER',ativo:true,status_aprovacao:'APROVADO'};
const base=()=>({settings:{},unidades:[{id:'u',nome:'Filial',cnpj:'11111111000191'}],fornecedores:[{id:'f',nome:'CSN',modalidadeFrete:'FOB',codigosPorCnpj:{'11111111000191':'COD-TESTE'},condicaoPagamento:'14 DIAS'},{id:'g',nome:'CIPLAN',modalidadeFrete:'CIF',codigosPorCnpj:{'11111111000191':'COD-TESTE'},condicaoPagamento:'14 DIAS'}],produtos:[{id:'p',nome:'Cimento CSN',marca:'CSN',pesoKg:50,precoNegociado:22,palletQtd:50,precoTabela:34},{id:'q',nome:'Ciplan',marca:'CIPLAN',pesoKg:50,precoNegociado:22,palletQtd:50,precoTabela:34}],locais:[{id:'l',nome:'Arcos',ativo:true}],custosFornecedor:[{fornecedorId:'f',produtoId:'p',condicaoPagamento:'14 DIAS',custoUnitario:22}],motoristas:[{id:'m',nome:'Motorista',cpf:'52998224725',telefone:'34999999999',placa1:'ABC1D23',capacidadeMaximaKg:40000}],usuarios:[{id:'v',nome:'Vendedor'}],clientes:[{id:'c',nome:'Cliente',limiteCredito:100000}],cargas:[],vendas:[],documentos:[]});
const supplier={action:'SUPPLIER_CREATE',fornecedorId:'f',unidadeId:'u',pagamento:'14 DIAS',motoristaId:'m',itens:[{produtoId:'p',qtd:800}],regraPallets:'Sem pallets',palletQuantidade:0,origem:'Arcos',destino:'Galpão',destinoTipo:'GALPÃO',modalidadeFrete:'FOB'};
let seq=0;const execute=(s,b,actor=p)=>applyWorkflow(s,{...b,requestId:b.requestId||'r'+(++seq)},actor,{id:'id'+seq,at:'2026-10-09T02:00:00Z'});
function confirmed(){let o=execute(base(),supplier),s=o.state;const id=s.comprasFornecedor[0].id;s=execute(s,{action:'OFFICIAL_CONFIRM',id,numeroPedidoFornecedor:'123',evidencia:'Pedido portal 123'}).state;return s;}
test('pedido vindo do Gmail usa sua OS reservada e confere fornecedor, CNPJ e quantidade',()=>{
 const state={...base(),supplierIntake:[{id:'mail:1',os:'OS-000045',numero:'0009230171',fornecedorId:'f',
  cnpjComprador:'11111111000191',qtd:800,channel:'Gmail',contact:'vendas@example.com',messageId:'mail'}]};
 const body={...supplier,intakeId:'mail:1',numeroPedidoFornecedor:'0009230171'};
 assert.throws(()=>execute(state,{...body,numeroPedidoFornecedor:'0009230178'}),/pedido original/);
 assert.throws(()=>execute(state,{...body,itens:[{produtoId:'p',qtd:760}]}),/quantidade informada/);
 const out=execute(state,body);
 assert.equal(out.state.cargas[0].numeroOS,'OS-000045');
 assert.equal(out.state.cargas[0].numeroPedidoFornecedor,'0009230171');
 assert.throws(()=>execute(out.state,body),/pedido original/);
 assert.equal(execute(state,supplier).state.cargas[0].numeroOS,'OS-000046');
});
test('a OS avança uma etapa por vez e o carregamento exige motorista, ordem e nota da própria OS',()=>{
 const original={...base(),cargas:[
  {id:'os-a',numeroOS:'OS-000007',fase:'AGUARDANDO NOTAS FISCAIS'},
  {id:'os-b',numeroOS:'OS-000008'},
  {id:'os-c',numeroOS:'OS-000009',status:'CANCELADA'}
 ]};
 const command={action:'OS_STAGE_COMPLETE',cargaId:'os-a'};
 assert.equal(pendingOSStage(original.cargas[0]),'implantacao');
 assert.throws(()=>execute(original,{...command,stage:'faturamento'}),/etapa anterior/);
 let state=execute(original,{...command,stage:'implantacao'}).state;
 assert.equal(pendingOSStage(state.cargas[0]),'carregamento');
 assert.throws(()=>execute(state,{...command,stage:'carregamento'}),/Motorista registrado.*Ordem.*Nota fiscal/);
 Object.assign(state.cargas[0],{motorista:'Motorista',ordemRevisadaEm:'2026-10-09',numeroPedidoFornecedor:'123'});
 state.documentos=[{cargaId:'os-b',categoria:'PDF NF',validationStatus:'RECEBIDO'}];
 assert.throws(()=>execute(state,{...command,stage:'carregamento'}),/Nota fiscal/);
 state.documentos.push({cargaId:'os-a',categoria:'XML NF',validationStatus:'RECEBIDO'});
 for(const [stage,next] of [['carregamento','faturamento'],['faturamento','conferencia'],['conferencia','protocolo']]){
  state=execute(state,{...command,stage}).state;
  assert.equal(pendingOSStage(state.cargas[0]),next);
 }
 assert.equal(state.cargas[0].etapasConcluidas.conferencia.usuarioId,p.user_id);
 assert.equal(state.cargas[0].fase,original.cargas[0].fase);
 assert.deepEqual(state.cargas.slice(1),original.cargas.slice(1));
 assert.equal(state.workflowEvents.length,4);
 assert.equal(execute(state,{...command,stage:'conferencia'}).state,state);
 assert.throws(()=>execute(state,{...command,stage:'conferencia',cargaId:'os-c'}),/Carga não localizada/);
 assert.throws(()=>execute(state,{...command,stage:'protocolo'}),/Etapa inválida/);
});
test('protocolo reúne somente as OS selecionadas, trava duplicidade e gera uma capa A4',()=>{
 const etapasConcluidas={implantacao:{},carregamento:{},faturamento:{},conferencia:{}};
 const state={...base(),cargas:[
  {id:'a',numeroOS:'OS-000007',motorista:'Cleuber',etapasConcluidas,dataCarregamento:'2026-10-08',vendaIds:['v1','foreign']},
  {id:'b',numeroOS:'OS-000008',motorista:'Motorista 2',etapasConcluidas,destino:'Galpão'},
  {id:'c',numeroOS:'OS-000009',etapasConcluidas},
  {id:'d',numeroOS:'OS-000010'}
 ],vendas:[
  {id:'v1',cliente:'Cliente A',cargaId:'a',entregueEm:'2026-10-09T17:00:00Z',formaPagamento:'PIX',condicaoPagamento:'À VISTA',totalGeral:100},
  {id:'foreign',cliente:'Outra OS',cargaId:'c',formaPagamento:'PIX',condicaoPagamento:'À VISTA',totalGeral:100}
 ]};
 state.documentos=['a','b','c'].map(cargaId=>({cargaId,categoria:'PDF NF',validationStatus:'RECEBIDO'}));
 for(const [cargaId,vendaId] of [['a','v1'],['c','foreign']]){
  const doc={id:'pix-'+cargaId,cargaId,vendaId,categoria:'COMPROVANTE PAGAMENTO CLIENTE',validationStatus:'RECEBIDO'};
  state.documentos.push(doc);
  state.cargas.find(load=>load.id===cargaId).conferenciaPagamento=execute(state,{
   action:'PAYMENT_CONFERENCE_ANALYZE',cargaId,internalPaymentReadings:{[doc.id]:{reference:'REF-'+cargaId,valorCentavos:10000,efetivado:true}},
  }).state.cargas.find(load=>load.id===cargaId).conferenciaPagamento;
 }
 const command={action:'OS_PROTOCOL_CREATE',cargaIds:['a','b'],observacao:'Conferência no escritório',requestId:'protocolo'};
 assert.throws(()=>execute(state,{...command,cargaIds:['a','d']}),/saiu da fila/);
 assert.throws(()=>execute(state,{...command,cargaIds:['a','a']}),/diferentes/);
 const {state:next,result}=execute(state,command);
 const protocol=result.protocolo;
 assert.equal(protocol.numero,'PROT-000001');
 assert.equal(protocol.observacao,command.observacao);
 assert.deepEqual(protocol.cargas.map(c=>c.os),['OS-000007','OS-000008']);
 assert.deepEqual(protocol.cargas[0].clientes,['Cliente A']);
 assert.equal(protocol.cargas[0].dataEntrega,'2026-10-09T17:00:00Z');
 assert.equal(pendingOSStage(next.cargas[0]),null);
 assert.equal(pendingOSStage(next.cargas[2]),'protocolo');
 assert.equal(execute(next,command).result, result);
 assert.throws(()=>execute(next,{...command,requestId:'outro'}),/saiu da fila/);
 assert.equal(execute(next,{...command,cargaIds:['c'],requestId:'novo'}).result.protocolo.numero,'PROT-000002');
 const cover=protocolPDF({...protocol,cargas:Array.from({length:MAX_PROTOCOL_LOADS},()=>protocol.cargas[0]),observacao:'Observação detalhada. '.repeat(10)});
 assert.equal(cover.getNumberOfPages(),1);
 assert.ok(Math.abs(cover.internal.pageSize.getWidth()-210)<.01);
 assert.ok(Math.abs(cover.internal.pageSize.getHeight()-297)<.01);
 assert.match(cover.output(),/OS-000007/);
});
test('fornecedor só exibe produtos vinculados, nunca de outra marca',()=>assert.deepEqual(supplierProducts(base(),'f').map(p=>p.id),['p']));
test('finalidade, classificação, inatividade e revenda falsa bloqueiam compra e venda comercial',()=>{
 for(const patch of [{finalidade:'USO E CONSUMO'},{purpose:'IMOBILIZADO'},{classificacao:'USO E CONSUMO'},{destinacao:'IMOBILIZADO'},{ativo:false},{revenda:false}]){
  const s=base();Object.assign(s.produtos[0],patch);assert.equal(isResaleProduct(s.produtos[0]),false);assert.deepEqual(supplierProducts(s,'f'),[]);assert.throws(()=>execute(s,supplier),/não vinculado/);assert.throws(()=>execute(s,sale),/não classificado|inativo/);
 }
 assert.equal(isResaleProduct(null),false);assert.equal(isResaleProduct({nome:'Cimento'}),true);
});
test('rascunho cria dossiê sem afirmar envio; retorno oficial reutiliza uma linha única',()=>{let s=execute(base(),supplier).state;assert.equal(s.cargas.length,1);assert.match(s.comprasFornecedor[0].status,/NÃO ENVIADO/);const b={action:'OFFICIAL_CONFIRM',id:s.comprasFornecedor[0].id,numeroPedidoFornecedor:'123',evidencia:'PDF'};s=execute(s,b).state;const loadId=s.cargas[0].id;s=execute(s,b).state;assert.equal(s.cargas.length,1);assert.equal(s.cargas[0].id,loadId);});
test('reenvio idempotente retorna mesmo resultado, mas reutilização com payload diferente bloqueia',()=>{const b={...supplier,requestId:'retry'};const out=execute(base(),b);const again=execute(out.state,b);assert(again.replayed);assert.equal(again.state.comprasFornecedor.length,1);assert.throws(()=>execute(out.state,{...b,destino:'Outro'}),/outra operação/);});
test('produto incompatível, excesso de peso e custo alterado sem permissão bloqueiam',()=>{assert.throws(()=>execute(base(),{...supplier,itens:[{produtoId:'q',qtd:1}]}),/não vinculado/);assert.throws(()=>execute(base(),{...supplier,itens:[{produtoId:'p',qtd:801}]}),/capacidade/);assert.throws(()=>execute(base(),{...supplier,itens:[{produtoId:'p',qtd:800,custoUnitario:23}]},{...p,perfil:'VENDEDOR_INTERNO'}),/Preço negociado mudou/);});
test('regra MASTER ativa exige autorização de pallets',()=>{let s=execute({...base(),settings:{...base().settings,operationalRules:{manualPalletRelease:true}}},{...supplier,regraPallets:'Solicitar pallets com liberação do vendedor'},{...p,perfil:'VENDEDOR_INTERNO'}).state;const o=s.comprasFornecedor[0],c=s.cargas[0];assert.equal(o.liberacaoPalletsFornecedor,null);s=execute(s,{action:'OFFICIAL_CONFIRM',id:o.id,numeroPedidoFornecedor:'123',evidencia:'PDF'}).state;const b={...supplier,action:'LOADING_SAVE',cargaId:c.id,numeroPedidoFornecedor:'123',dataCarregamento:'2026-10-10',evidencia:'PDF'};assert.throws(()=>execute(s,b),/liberação/);assert.throws(()=>execute(s,{action:'PALLETS_RELEASE',cargaId:c.id,evidencia:'Fornecedor autorizou'},{...p,perfil:'VENDEDOR_INTERNO'}),/permissão/);s=execute(s,{action:'PALLETS_RELEASE',cargaId:c.id,evidencia:'Fornecedor autorizou em mensagem 123'}).state;s=execute(s,b).state;assert(s.cargas[0].ordemRevisadaEm);});
test('mesmo número oficial de outro pedido não duplica carga',()=>{let s=confirmed();s=execute(s,supplier).state;assert.throws(()=>execute(s,{action:'OFFICIAL_CONFIRM',id:s.comprasFornecedor[1].id,numeroPedidoFornecedor:'123',evidencia:'PDF'}),/outra carga/);});
test('envio exige arquivo comprovante e cria imediatamente o dossiê; nova confirmação reutiliza linha',()=>{let s=execute(base(),supplier).state;const id=s.comprasFornecedor[0].id;assert.throws(()=>execute(s,{action:'SUPPLIER_RECEIPT',id,canal:'EMAIL',destinatario:'55'}),/comprovante/);s.documentos=[{id:'d',compraFornecedorId:id,categoria:'COMPROVANTE ENVIO FORNECEDOR'}];s=execute(s,{action:'SUPPLIER_RECEIPT',id,canal:'EMAIL',destinatario:'55',documentoId:'d'}).state;assert.equal(s.cargas.length,1);const load=s.cargas[0].id;s=execute(s,{action:'OFFICIAL_CONFIRM',id,numeroPedidoFornecedor:'123',evidencia:'PDF'}).state;assert.equal(s.cargas[0].id,load);assert.equal(s.documentos[0].cargaId,load);});
const sale={action:'SALE_CREATE',clienteId:'c',vendedorId:'v',itens:[{produtoId:'p',marca:'CSN',qtd:800,precoUnitario:34}],formaPagamento:'PIX',condicaoPagamento:'À VISTA',destino:'Obra',fretePorTon:140};
test('venda interna nasce aprovada, frete por tonelada só é cobrado quando não incluso',()=>{let s=execute(base(),sale).state;assert.equal(s.vendas[0].status,'APROVADO');assert.equal(s.vendas[0].freteValor,5600);assert.equal(s.vendas[0].totalGeral,32800);s=execute(base(),{...sale,freteIncluso:true}).state;assert.equal(s.vendas[0].totalGeral,27200);assert.equal(s.boletosClientes,undefined);});
test('preço zero, marca errada e crédito insuficiente bloqueiam',()=>{assert.throws(()=>execute(base(),{...sale,itens:[{...sale.itens[0],precoUnitario:0}]}),/preço/);assert.throws(()=>execute(base(),{...sale,itens:[{...sale.itens[0],marca:'CIPLAN'}]}),/marca/);const s=base();s.clientes[0].limiteCredito=100;assert.throws(()=>execute(s,{...sale,formaPagamento:'BOLETO'}),/crédito/);});
test('pedido manual externo cria só uma carga, revisões da ordem reutilizam mesma linha',()=>{const b={...supplier,action:'LOADING_SAVE',numeroPedidoFornecedor:'789',dataCarregamento:'2026-10-09',evidencia:'Portal 789',fretePorTon:140};let s=execute(base(),b).state;assert.equal(s.cargas.length,1);assert.equal(s.cargas[0].codigo,'OS-000001');assert.equal(s.cargas[0].numeroOS,'OS-000001');assert.equal(s.cargas[0].freteValor,undefined);const id=s.cargas[0].id;s=execute(s,{action:'FREIGHT_SAVE',cargaId:id,fretePorTon:140}).state;assert.equal(s.cargas[0].freteValor,5600);s=execute(s,{...b,cargaId:id}).state;assert.equal(s.cargas.length,1);assert.equal(s.cargas[0].id,id);assert.equal(s.cargas[0].numeroOS,'OS-000001');assert(!s.cargas[0].ordemMotoristaEnviada);});
test('vínculo da venda controla quantidades por produto e recusa outra carga',()=>{let s=confirmed();s=execute(s,sale).state;const c=s.cargas[0].id,v=s.vendas[0].grupoPedidoId;s=execute(s,{action:'SALE_LINK',cargaId:c,vendaId:v}).state;assert.equal(s.cargas[0].vendaIds.length,1);s=execute(s,{...sale,itens:[{...sale.itens[0],qtd:1}]}).state;assert.throws(()=>execute(s,{action:'SALE_LINK',cargaId:c,vendaId:s.vendas.at(-1).grupoPedidoId}),/maior/);});
test('recebido não é validado; carga FOB não finaliza sem comprovante de frete',()=>{const s=confirmed(),c=s.cargas[0];s.documentos=[{id:'doc',cargaId:c.id,categoria:'COMPROVANTE FRETE',validationStatus:'RECEBIDO'}];assert.equal(documentStatus(s,c,'COMPROVANTE FRETE'),'RECEBIDO — CONFERIR');c.ordemMotoristaEnviada=true;assert.throws(()=>execute(s,{action:'LOAD_FINALIZE',cargaId:c.id}),/Documentos pendentes/);});
test('entrega exige finalização real e cobrança real, não fila de boleto',()=>{let s=confirmed();s=execute(s,{...sale,formaPagamento:'BOLETO'}).state;const c=s.cargas[0];s=execute(s,{action:'SALE_LINK',cargaId:c.id,vendaId:s.vendas[0].grupoPedidoId}).state;const cc=s.cargas[0];cc.ordemMotoristaEnviada=true;cc.destinoTipo='VENDA DIRETA';cc.nfPalletsAplica=false;s.documentos=['XML NF','PDF NF','BOLETO FORNECEDOR','COMPROVANTE FRETE','COMPROVANTE ENTREGA'].map((t,index)=>({id:'d'+index,cargaId:c.id,categoria:t,validationStatus:'VALIDADO'}));s.boletosClientes=[{id:'b',vendaId:s.vendas[0].id,status:'AGUARDANDO EMISSÃO API'}];s=execute(s,{action:'LOAD_FINALIZE',cargaId:c.id}).state;assert.equal(s.vendas[0].status,'APROVADO');s.boletosClientes[0].nossoNumero='real';s.boletosClientes[0].status='EMITIDO';s.boletosClientes[0].valor=s.vendas[0].totalGeral;s=execute(s,{action:'DOCUMENT_VALIDATE',cargaId:c.id,documentoId:'d0',evidencia:'XML 123'}).state;assert.equal(s.vendas[0].status,'ENTREGUE');assert.equal(s.estoqueMov,undefined);});
test('perfil motorista, cadastro pendente e senha temporária não operam',()=>{for(const patch of [{perfil:'MOTORISTA'},{status_aprovacao:'PENDENTE'},{trocar_senha:true}])assert.throws(()=>execute(base(),supplier,{...p,...patch}),/aprovado/);});
test('arquivo de outra empresa não entra no dossiê',()=>assert.throws(()=>execute(confirmed(),{action:'DOCUMENT_ADD',cargaId:confirmed().cargas[0].id,categoria:'XML NF',path:'outra/file.xml',hash:'a'.repeat(64),filename:'NF.xml'}),/não localizada|outra empresa/));

test('pallets usam quantidade cadastrada, arredondam automaticamente e ignoram valor manual',()=>{const s=execute(base(),{...supplier,regraPallets:'Com pallets',palletQuantidade:999,capacityConfirmation:capacityCheck(base().motoristas[0],5050).snapshot,itens:[{produtoId:'p',qtd:101}]}).state;assert.equal(s.comprasFornecedor[0].palletQuantidade,3);assert.equal(s.comprasFornecedor[0].nfPalletsAplica,true);const missing=base();delete missing.produtos[0].palletQtd;assert.equal(execute(missing,{...supplier,regraPallets:'Com pallets'}).state.comprasFornecedor[0].palletQuantidade,20);missing.produtos[0].pesoKg=25;assert.throws(()=>palletQuantity(missing,supplier.itens,'Com pallets'),/quantidade por pallet/);});
test('custo vem exclusivamente do produto e falta de preço negociado bloqueia inclusive administrador',()=>{const s=base();s.produtos[0].precoNegociado=25;assert.equal(execute(s,supplier).state.comprasFornecedor[0].itens[0].custoUnitario,25);delete s.produtos[0].precoNegociado;assert.throws(()=>execute(s,supplier),/preço negociado/);assert.throws(()=>execute(base(),{...supplier,itens:[{produtoId:'p',qtd:800,custoUnitario:1}]}),/Preço negociado mudou/);});

import {filterOrders,driverSnapshot,mayReadDriverPayment} from '../supabase/functions/orders-workflow/complements.mjs';
test('CSN Direto e Fibra usam preços próprios sem substituição por preço padrão',()=>{const s=base();Object.assign(s.produtos[0],{precoNegociadoCsnDireto:21,precoNegociadoCsnFibra:24});for(const [mode,cost] of [['PADRAO',22],['CSN_DIRETO',21],['CSN_FIBRA',24]])assert.equal(execute(s,{...supplier,modalidadeCompra:mode}).state.comprasFornecedor[0].itens[0].custoUnitario,cost);delete s.produtos[0].precoNegociadoCsnFibra;assert.throws(()=>execute(s,{...supplier,modalidadeCompra:'CSN_FIBRA'}),/preço negociado/);assert.throws(()=>execute(s,{...supplier,modalidadeCompra:'INVALIDO'}),/inválida/);assert.throws(()=>execute(s,{...supplier,fornecedorId:'g',modalidadeCompra:'CSN_DIRETO',itens:[{produtoId:'q',qtd:10}]}),/somente para CSN/);});
test('800 sacos de 50 kg calculam 20 pallets de 40; 801 e valores inválidos bloqueiam',()=>{const s=base();s.produtos[0].palletQtd=40;const o=execute(s,{...supplier,regraPallets:'Com pallets'}).state.comprasFornecedor[0];assert.equal(o.pesoKg,40000);assert.equal(o.palletQuantidade,20);for(const qtd of [801,'abc',NaN,Infinity,0,-1,1.1])assert.throws(()=>execute(s,{...supplier,itens:[{produtoId:'p',qtd}]}));});
test('ajuste manual de pallets exige justificativa e preserva sugestão',()=>{assert.throws(()=>execute(base(),{...supplier,regraPallets:'Com pallets',palletQuantidadeAjustada:20}),/justificativa/);const o=execute(base(),{...supplier,regraPallets:'Com pallets',palletQuantidadeAjustada:20,justificativaPallets:'Fornecedor exige embalagens adicionais'}).state.comprasFornecedor[0];assert.equal(o.palletQuantidade,20);assert.equal(o.palletQuantidadeSugerida,16);assert.throws(()=>execute(base(),{...supplier,palletQuantidadeAjustada:1,justificativaPallets:'x'}),/quantidade zero/);});
test('edição conserva pedido e dossiê, guarda histórico e invalida envio pendente',()=>{let s=execute(base(),supplier).state;const o=s.comprasFornecedor[0],c=s.cargas[0];s.comunicacoes=[{id:'queue',compraFornecedorId:o.id,state:'QUEUED'}];s=execute(s,{...supplier,action:'SUPPLIER_EDIT',id:o.id,motivo:'Ajuste do destino',destino:'Outra obra',capacityConfirmation:capacityCheck(base().motoristas[0],38000).snapshot,itens:[{produtoId:'p',qtd:760}]}).state;assert.equal(s.comprasFornecedor.length,1);assert.equal(s.cargas.length,1);assert.equal(s.cargas[0].id,c.id);assert.equal(s.comprasFornecedor[0].numero,o.numero);assert.equal(s.comprasFornecedor[0].historico.at(-1).acao,'EDIÇÃO');assert.equal(s.comunicacoes[0].state,'CANCELLED');assert.equal(s.cargas[0].localCarregamento,'Arcos');assert.equal(s.cargas[0].qtdSemDestino,760);s.comunicacoes[0].state='SENT';s=execute(s,{...supplier,action:'SUPPLIER_EDIT',id:o.id,motivo:'x'}).state;assert.equal(s.comunicacoes[0].state,'SENT');s.comunicacoes[0].state='SENDING';assert.throws(()=>execute(s,{...supplier,action:'SUPPLIER_EDIT',id:o.id}),/envio em curso/);});
test('cancelamento preserva registro e auditabilidade, impede envio e novo número reutilizado',()=>{let s=execute(base(),supplier).state;const o=s.comprasFornecedor[0];s.comunicacoes=[{id:'queue',compraFornecedorId:o.id,state:'BLOCKED'}];s=execute(s,{action:'SUPPLIER_CANCEL',id:o.id,motivo:'Compra cancelada'}).state;assert.equal(s.comprasFornecedor[0].status,'CANCELADO');assert.equal(s.comprasFornecedor[0].historico.at(-1).acao,'CANCELAMENTO');assert.equal(s.cargas[0].status,'CANCELADA');assert.equal(s.comunicacoes[0].state,'CANCELLED');assert.throws(()=>execute(s,{action:'SUPPLIER_PREVIEW',id:o.id}),/não localizado/);s=execute(s,supplier).state;assert.notEqual(s.comprasFornecedor[1].numero,o.numero);});
test('snapshot de identidade preserva dados anteriores sem copiar Pix privado',()=>{const s=base();Object.assign(s.motoristas[0],{cnhNumero:'999',rntrc:'RN1',cpf:'123',chavePix:'PRIVADO'});const out=execute(s,supplier).state;out.motoristas[0].cnhNumero='OUTRO';assert.equal(out.comprasFornecedor[0].motoristaSnapshot.cnhNumero,'999');assert.equal(out.comprasFornecedor[0].motoristaSnapshot.chavePix,undefined);assert.equal(driverSnapshot(s.motoristas[0]).chavePix,undefined);assert.equal(mayReadDriverPayment({...p,perfil:'VENDEDOR_INTERNO',permissoes:{}}),false);assert.equal(mayReadDriverPayment(p),true);});
test('filtros combinados ignoram acentos e formatação da placa e CPF',()=>{const o=execute(base(),supplier).state.comprasFornecedor[0];assert.equal(filterOrders([o],{query:'ABC-1D23',status:o.status,from:'2026-10-01',to:'2026-10-10'}).length,1);assert.equal(filterOrders([o],{query:'ABC1D23',from:'2026-10-10'}).length,0);assert.equal(filterOrders([o],{query:'Címento CSN'}).length,1);});


test('capacidade: abaixo exige Sim específico; igual permite e excesso nunca admite confirmação',()=>{
 const original=base(),partial={...supplier,itens:[{produtoId:'p',qtd:760}]};
 for(const capacityConfirmation of [undefined,false,true,'SIM'])assert.throws(()=>execute(original,{...partial,capacityConfirmation}),/Confirme Sim ou Não/);
 assert.equal(original.cargas.length,0);
 const check=capacityCheck(original.motoristas[0],38000);assert.equal(check.remaining,2000);
 const saved=execute(original,{...partial,capacityConfirmation:check.snapshot});
 assert.equal(saved.state.cargas[0].pesoKg,38000);assert.equal(saved.result.capacidade.actor,p.user_id);
 assert.equal(execute(base(),supplier).state.cargas[0].pesoKg,40000);
 assert.throws(()=>execute(base(),{...supplier,itens:[{produtoId:'p',qtd:801}],capacityConfirmation:check.snapshot}),/acima da capacidade/);
});
test('capacidade: confirmações antigas não valem após trocar peso, veículo ou capacidade',()=>{
 const partial={...supplier,itens:[{produtoId:'p',qtd:760}]},capacityConfirmation=capacityCheck(base().motoristas[0],38000).snapshot;
 assert.throws(()=>execute(base(),{...partial,itens:[{produtoId:'p',qtd:750}],capacityConfirmation}),/Confirme/);
 for(const patch of [{capacidadeMaximaKg:42000},{freteVeiculoId:'novo-conjunto'},{placa2:'NOVA002'}]){const s=base();Object.assign(s.motoristas[0],patch);assert.throws(()=>execute(s,{...partial,capacityConfirmation}),/Confirme/);}
});
test('capacidade: envio reconfere limite atual mesmo após gravar e conferir espelho',()=>{
 let s=execute(base(),supplier).state;const id=s.comprasFornecedor[0].id;
 s.fornecedores[0].emailPedidos='fornecedor@example.invalid';s=execute(s,{action:'SUPPLIER_PREVIEW',id}).state;
 s.motoristas[0].capacidadeMaximaKg=39000;assert.throws(()=>execute(s,{action:'SUPPLIER_SEND',id,canal:'EMAIL'}),/acima da capacidade/);assert.equal(s.comunicacoes?.length||0,0);
 s.motoristas[0].capacidadeMaximaKg=42000;assert.throws(()=>execute(s,{action:'SUPPLIER_SEND',id,canal:'EMAIL'}),/Confirme/);
 const capacityConfirmation=capacityCheck(s.motoristas[0],40000).snapshot;
 s=execute(s,{action:'SUPPLIER_SEND',id,canal:'EMAIL',capacityConfirmation}).state;
 assert.equal(s.comunicacoes[0].state,'QUEUED');assert.equal(supplierDispatchCapacity(s,s.comunicacoes[0]).remaining,2000);
 s.motoristas[0].capacidadeMaximaKg=39000;assert.throws(()=>supplierDispatchCapacity(s,s.comunicacoes[0]),/acima da capacidade/);
 s.motoristas[0].capacidadeMaximaKg=43000;assert.throws(()=>supplierDispatchCapacity(s,s.comunicacoes[0]),/Confirme/);
});
test('capacidade: ajuste parcial exige decisão e envio bloqueado volta à fila após nova conferência',()=>{
 let s=execute(base(),supplier).state;const c=s.cargas[0],o=s.comprasFornecedor[0];
 const adjustment={action:'LOAD_ADJUST',cargaId:c.id,itens:[{produtoId:'p',qtd:760}],motivo:'Teste capacidade'};
 assert.throws(()=>execute(s,adjustment),/Confirme/);
 s=execute(s,{...adjustment,capacityConfirmation:capacityCheck(s.motoristas[0],38000).snapshot}).state;
 s.fornecedores[0].emailPedidos='fornecedor@example.invalid';s=execute(s,{action:'SUPPLIER_PREVIEW',id:o.id}).state;
 const send={action:'SUPPLIER_SEND',id:o.id,canal:'EMAIL',capacityConfirmation:capacityCheck(s.motoristas[0],38000).snapshot};
 s=execute(s,send).state;s.comunicacoes[0].state='BLOCKED';s.comunicacoes[0].reason='CAPACIDADE: mudou';
 s.motoristas[0].capacidadeMaximaKg=42000;
 s=execute(s,{...send,capacityConfirmation:capacityCheck(s.motoristas[0],38000).snapshot}).state;
 assert.equal(s.comunicacoes.length,1);assert.equal(s.comunicacoes[0].state,'QUEUED');assert.equal(supplierDispatchCapacity(s,s.comunicacoes[0]).max,42000);
});

test('frete interno exige ordem pronta e autorização, preserva valor ao revisar ordem e bloqueia pagamento validado',()=>{
 const b={...supplier,action:'LOADING_SAVE',numeroPedidoFornecedor:'FIN-123',dataCarregamento:'2026-10-09',evidencia:'Portal'};
 let s=execute(base(),supplier).state;const c=s.cargas[0];assert.throws(()=>execute(s,{action:'FREIGHT_SAVE',cargaId:c.id,fretePorTon:100}),/Prepare a ordem/);
 s=execute(s,{...b,cargaId:c.id}).state;assert.equal(s.cargas[0].freteValor,undefined);
 const financial={action:'FREIGHT_SAVE',cargaId:c.id,fretePorTon:100};assert.throws(()=>execute(s,financial,{...p,perfil:'VENDEDOR_INTERNO'}),/autorização/);
 s=execute(s,financial).state;assert.equal(s.cargas[0].freteValor,4000);assert.equal(s.cargas[0].historicoFinanceiro.length,1);
 s=execute(s,{...b,cargaId:c.id,fretePorTon:999}).state;assert.equal(s.cargas[0].freteValor,4000);
 s.documentos=[{cargaId:c.id,categoria:'COMPROVANTE FRETE',validationStatus:'VALIDADO'}];assert.throws(()=>execute(s,{...financial,fretePorTon:110}),/revisão financeira/);
});

test('RF06: pedido de 800 sacos em conjunto 38t exige aviso e preserva 800 ao expedir 760',()=>{
 const original=base();original.motoristas[0].capacidadeMaximaKg=38000;
 const confirmation=capacityCheck(original.motoristas[0],40000,{request:true});assert.equal(confirmation.above,true);
 assert.throws(()=>execute(original,supplier),/acima da capacidade/);
 let state=execute(original,{...supplier,capacityConfirmation:confirmation.snapshot}).state;
 const order=structuredClone(state.comprasFornecedor[0]),load=state.cargas[0];assert.equal(order.qtd,800);assert.equal(load.pesoKg,40000);
 assert.throws(()=>execute(state,{...supplier,action:'LOAD_ASSIGN',cargaId:load.id,motoristaId:'m'}),/capacidade/);
 state=execute(state,{action:'LOAD_SHIPMENT',cargaId:load.id,motoristaId:'m',itens:[{produtoId:'p',qtd:760}],motivo:'Quantidade ajustada à capacidade aprovada'}).state;
 assert.deepEqual(state.comprasFornecedor[0],order);assert.equal(state.cargas[0].qtdPedida,800);assert.equal(state.cargas[0].pesoPedidoKg,40000);assert.equal(state.cargas[0].qtd,760);assert.equal(state.cargas[0].pesoKg,38000);
 assert.throws(()=>execute(state,{action:'LOAD_SHIPMENT',cargaId:load.id,motoristaId:'m',itens:[{produtoId:'p',qtd:801}],motivo:'Excesso não permitido'}),/superar/);
 assert.throws(()=>capacityCheck(original.motoristas[0],40000),/acima da capacidade/);
});

test('pedido usa o catálogo, custo e condição de paletes do fornecedor',()=>{
 const data=base();
 data.fornecedores[0].produtosNegociados=[{produtoId:'p',custoUnitario:26.75}];
 data.fornecedores[0].condicaoPaletes='COM_PALETES';
 assert.throws(()=>execute(data,supplier),/condição de paletes/);
 const order=execute(data,{...supplier,regraPallets:undefined}).state.comprasFornecedor[0];
 assert.equal(order.regraPallets,'Com pallets');
 assert.equal(order.palletQuantidade,16);
 assert.equal(order.custoTotal,21400);
 assert.throws(()=>execute(data,{...supplier,regraPallets:undefined,itens:[{produtoId:'q',qtd:1}]}),/não vinculado/);
});


test('issue 11: condição composta é registrada, salva, reaberta e editada sem perder vencimentos',()=>{
 let s=base();s.fornecedores[0].prazosPagamento=['7/14/21'];
 s=execute(s,{action:'SUPPLIER_TERM',fornecedorId:'f',pagamento:'7,14,21 dias'}).state;
 assert.deepEqual(s.fornecedores[0].prazosPagamento,['7/14/21 dias']);
 s=execute(s,{...supplier,pagamento:'7/14/21 dias'}).state;
 const order=s.comprasFornecedor[0];assert.equal(order.pagamento,'7/14/21 dias');
 assert.deepEqual(order.vencimentosPagamento,[{dias:7,vencimento:'2026-10-15'},{dias:14,vencimento:'2026-10-22'},{dias:21,vencimento:'2026-10-29'}]);
 assert.deepEqual(s.cargas[0].vencimentosPagamento,order.vencimentosPagamento);
 s=JSON.parse(JSON.stringify(s));s.fornecedores[0].prazosPagamento=['28 dias'];
 s=execute(s,{...supplier,action:'SUPPLIER_EDIT',id:order.id,pagamento:order.pagamento,motivo:'Teste de reabertura',destino:'Outro galpão'}).state;
 assert.equal(s.comprasFornecedor[0].pagamento,order.pagamento);assert.deepEqual(s.comprasFornecedor[0].vencimentosPagamento,order.vencimentosPagamento);
 assert.equal(s.cargas[0].condicaoFornecedor,order.pagamento);
});

test('preço por expedição: mesmo produto, dois locais, sem alterar o preço geral de outros fornecedores',()=>{
 const s=base();
 s.fornecedores[0].produtosNegociados=[{produtoId:'p',custoUnitario:22}];
 s.fornecedores[1].produtosNegociados=[{produtoId:'q',custoUnitario:28.9275}];
 s.locais.push({id:'sob',nome:'Sobradinho',ativo:true},{id:'ede',nome:'Edealina',ativo:true});
 s.fornecedores[0].cotacoesPorLocal=[
  {produtoId:'p',unidadeId:'u',cnpjComprador:'11111111000191',localCarregamentoId:'sob',precoUnitarioExibido:27.21,dataCotacao:'2026-11-24'},
  {produtoId:'p',unidadeId:'u',cnpjComprador:'11111111000191',localCarregamentoId:'ede',precoUnitarioExibido:27.54,dataCotacao:'2026-11-24'}
 ];
 assert.equal(supplierCost(s,'f','p','PADRAO','Sobradinho','u'),27.21);
 assert.equal(supplierCost(s,'f','p','PADRAO','Edealina','u'),27.54);
 assert.equal(supplierCost(s,'f','p','PADRAO','Arcos','u'),undefined);
 assert.equal(supplierCost(s,'f','p','PADRAO','Sobradinho','outra'),undefined);
 assert.equal(supplierCost(s,'g','q','PADRAO','Arcos','u'),28.9275);
 const a=execute(s,{...supplier,origem:'Sobradinho'}).state.comprasFornecedor[0];
 const b=execute(s,{...supplier,origem:'Edealina'}).state.comprasFornecedor[0];
 assert.equal(a.itens[0].custoUnitario,27.21);
 assert.equal(b.itens[0].custoUnitario,27.54);
 assert.throws(()=>execute(s,{...supplier,origem:'Arcos'}),/expedição/);
 assert.throws(()=>execute(s,{...supplier,origem:'Sobradinho',itens:[{produtoId:'p',qtd:800,custoUnitario:27.2101}]}),/Preço negociado mudou/);
});

test('expedições vinculadas: fornecedor geral mantém o preço, local alheio bloqueia',()=>{
 const s=base();
 s.locais.push({id:'l2',nome:'Pedro Leopoldo',ativo:true},{id:'l3',nome:'Sobradinho',ativo:true});
 s.fornecedores[0].expedicoes=['l','l2'];
 s.fornecedores[0].produtosNegociados=[{produtoId:'p',custoUnitario:22}];
 assert.deepEqual(supplierExpeditions(s,'f').map(l=>l.id),['l','l2']);
 assert.equal(supplierCost(s,'f','p','PADRAO','Arcos','u'),22);
 assert.equal(supplierCost(s,'f','p','PADRAO','Pedro Leopoldo','u'),22);
 assert.equal(supplierCost(s,'f','p','PADRAO','Sobradinho','u'),undefined);
 assert.equal(execute(s,{...supplier,origem:'Pedro Leopoldo'}).state.comprasFornecedor[0].itens[0].custoUnitario,22);
 assert.throws(()=>execute(s,{...supplier,origem:'Sobradinho'}),/expedição cadastrada/);
});

test('motorista com cadastro pendente pode constar no rascunho e bloqueia o envio',()=>{
 const s=base();Object.assign(s.motoristas[0],{ativo:false,statusCadastro:'PENDENTE_DOCUMENTOS',cadastroAdministrativoLiberado:true,documentosConferidos:false});
 const saved=execute(s,supplier).state;const order=saved.comprasFornecedor[0];
 assert.equal(order.motoristaId,'m');assert.equal(order.protocolo,'');assert.deepEqual(order.placas,[]);
 assert.throws(()=>execute(saved,{action:'SUPPLIER_SEND',id:order.id,canal:'EMAIL'}),/espelho/);
 saved.fornecedores[0].emailPedidos='teste@example.invalid';
 const reviewed=execute(saved,{action:'SUPPLIER_PREVIEW',id:order.id}).state;
 assert.throws(()=>execute(reviewed,{action:'SUPPLIER_SEND',id:order.id,canal:'EMAIL'}),/aguarda aprovação|inativo/);
 assert.throws(()=>supplierDispatchCapacity(reviewed,{compraFornecedorId:order.id,snapshot:reviewed.comprasFornecedor[0].espelhoConferido.snapshot,order:{pedidoComercialSemLiberacao:true}}),/motorista e conjunto aptos/);
 const prepared=execute(saved,{action:'LOAD_ASSIGN',prepararCadastro:true,cargaId:saved.cargas[0].id,fornecedorId:'f',motoristaId:'m'}).state;
 assert.equal(prepared.cargas[0].motoristaId,'m');assert.equal(prepared.cargas[0].ordemRevisadaEm,null);assert.deepEqual(prepared.cargas[0].placas,[]);assert.equal(prepared.comprasFornecedor[0].numero,order.numero);assert.equal(prepared.motoristas[0].documentosConferidos,false);
 assert.throws(()=>execute(saved,{action:'LOAD_ASSIGN',cargaId:saved.cargas[0].id,motoristaId:'m',origem:'Arcos',destino:'Galpão'}),/aguarda aprovação|não localizado ou inativo/);
 s.motoristas[0].statusCadastro='INATIVO';assert.throws(()=>execute(s,supplier),/aguarda aprovação|não localizado ou inativo/);
});
test('aprovação individual admite data ausente quando responsável confirma CNH vigente, mas não admite CNH vencida',()=>{
 const s=base();const review={action:'DRIVER_REVIEW',motoristaId:'m',cpf:'52998224725',cnhNumero:'01234567890',cnhCategoria:'AE',telefone:'34999999999',aprovar:true,documentosConferidos:true,confirmacaoResponsavel:true,referenciaConferencia:'CNH original vigente conferida'};
 const saved=execute(s,review).state;assert.equal(saved.motoristas[0].ativo,true);
 assert.throws(()=>execute(s,{...review,cnhValidade:'2025-10-08'}),/vencida/);
 assert.throws(()=>execute(s,{...review,documentosConferidos:false}),/conferência/);
});

test('endereço opcional não gera aviso na ficha nem na OS',async()=>{
 const {driverRegistrationWarnings}=await import('../apps/web/src/pedidos-ft-drivers.mjs');
 const driver={cpf:'52998224725',cnhNumero:'01234567890',cnhCategoria:'AE',telefone:'34999999999',documentosConferidos:true};
 for(const enderecoInformado of [false,true,undefined]){
  assert.deepEqual(driverRegistrationWarnings({...driver,enderecoInformado}),[]);
 }
 assert(driverRegistrationWarnings({...driver,enderecoInformado:false,telefone:''}).some(w=>w.includes('Telefone')));
});
test('avisos cadastrais informam falta de telefone e CNH vencida sem excluir motorista do rascunho',async()=>{
 const {driverRegistrationWarnings,isDriverDraftSelectable}=await import('../apps/web/src/pedidos-ft-drivers.mjs');
 const m={id:'m',nome:'Motorista',ativo:false,statusCadastro:'PENDENTE_DOCUMENTOS',cadastroAdministrativoLiberado:true,cpf:'52998224725',cnhNumero:'01234567890',cnhCategoria:'AE',cnhValidade:'2025-01-01'};
 const warnings=driverRegistrationWarnings(m,'2026-11-24');
 assert(warnings.some(w=>w.includes('vencida')));assert(warnings.some(w=>w.includes('Telefone')));
 assert(isDriverDraftSelectable(m));
 assert(!driverRegistrationWarnings({...m,cnhValidade:''},'2026-11-24').some(w=>w.includes('validade')));
});

 test('ordem de compra externa fica por venda e item sem substituir a OS da carga',()=>{
 const initial=confirmed();initial.clientes.push({id:'c2',nome:'Outra construtora',limiteCredito:100000});
 const one=execute(initial,{...sale,ordemCompraCliente:'000OC-128',itens:[{...sale.itens[0],qtd:10,itemOrdemCompraCliente:'7'}]}).state;
 const two=execute(one,{...sale,clienteId:'c2',ordemCompraCliente:'OC-999',itens:[{...sale.itens[0],qtd:5}]}).state;
 assert.equal(two.vendas[0].ordemCompraCliente,'000OC-128');assert.equal(two.vendas[0].itemOrdemCompraCliente,7);assert.equal(two.vendas[1].ordemCompraCliente,'OC-999');assert.equal(two.vendas[1].itemOrdemCompraCliente,null);
 const linked=execute(execute(two,{action:'SALE_LINK',cargaId:two.cargas[0].id,vendaId:two.vendas[0].grupoPedidoId}).state,{action:'SALE_LINK',cargaId:two.cargas[0].id,vendaId:two.vendas[1].grupoPedidoId}).state;
 assert.equal(linked.cargas[0].numeroOS,initial.cargas[0].numeroOS);assert.equal(linked.vendas[0].ordemCompraCliente,'000OC-128');assert.equal(linked.vendas[1].ordemCompraCliente,'OC-999');
 assert.throws(()=>execute(initial,{...sale,ordemCompraCliente:'1234567890123456'}),/15 caracteres/);
 assert.throws(()=>execute(initial,{...sale,itens:[{...sale.itens[0],itemOrdemCompraCliente:'2'}]}),/ordem correspondente/);
 });

test('vínculo automático exige XML autorizado, CNPJs e referência inequívoca',()=>{
 const s={fornecedores:[{id:'f',cnpj:'11111111000191'}],unidades:[{id:'u',cnpj:'22222222000191'}],cargas:[{id:'c',fornecedorId:'f',unidadeId:'u',numeroOS:'OS-000001'}]};
 const src={id:'x',kind:'XML_NFE',allowed:true,dossier_id:'d',metadata:{key:'1'.repeat(44),issuer_cnpj:'11111111000191',recipient_cnpj:'22222222000191',order_references:['OS-000001'],protocol:{status:'100'}}};
 assert.equal(matchingSupplierInvoices(s,'c',[src]).length,1);
 assert.equal(matchingSupplierInvoices(s,'c',[{...src,metadata:{...src.metadata,recipient_cnpj:'33333333000191'}}]).length,0);
 assert.equal(matchingSupplierInvoices({...s,cargas:[...s.cargas,{...s.cargas[0],id:'other'}]},'c',[src]).length,0);
});

test('anexar vários boletos do cliente preserva venda e rejeita venda de outra carga',()=>{
 let s=confirmed();s=execute(s,sale).state;
 const c=s.cargas[0].id,v=s.vendas[0].grupoPedidoId;
 const body={action:'DOCUMENT_ADD',cargaId:c,vendaId:v,categoria:'BOLETO CLIENTE',path:'e/1.pdf',hash:'a'.repeat(64),filename:'1.pdf'};
 assert.throws(()=>execute(s,body),/mesmo cliente e da mesma carga/);
 s=execute(s,{action:'SALE_LINK',cargaId:c,vendaId:v}).state;
 s=execute(s,body).state;
 s=execute(s,{...body,path:'e/2.pdf',hash:'b'.repeat(64),filename:'2.pdf'}).state;
 assert.equal(s.documentos.filter(x=>x.categoria==='BOLETO CLIENTE').length,2);
 assert(s.documentos.every(x=>x.clienteId==='c'&&x.cargaId===c&&x.vendaId===v&&x.validationStatus==='RECEBIDO'));
});


test('OS no rodapé e xPed permitem encontrar a compra ainda sem número oficial, sem misturar cargas',()=>{
 const s={fornecedores:[{id:'f',cnpj:'00057240000122'}],unidades:[{id:'u',cnpj:'49832961000232'}],produtos:[{id:'cp',nome:'CIMENTO CP II Z 32 50 KG',nomeExatoContador:'CIMENTO CIPLAN USO GERAL 50KG'},{id:'ac',nome:'ARGAMASSA AC2 CIPLAN 20 KG',nomeExatoContador:'ARGAMASSA COLANTE ACII 20 KG'}],cargas:[{id:'c',fornecedorId:'f',unidadeId:'u',numeroOS:'OS-000002',compraFornecedorId:'o'},{id:'other',fornecedorId:'f',unidadeId:'u',numeroOS:'OS-000001'}],comprasFornecedor:[{id:'o',cargaId:'c',numero:'OS-000002',itens:[{produtoId:'cp',qtd:760,unidadeMedida:'SACO',total:21984.90},{produtoId:'ac',qtd:100,unidadeMedida:'SACO',total:1514.30}]}]};
 const metadata={key:'1'.repeat(44),issuer_cnpj:'00057240000122',recipient_cnpj:'49832961000232',order_references:['OS-000002','41561380'],customer_order_references:['OS-000002'],supplier_order_references:['41561380'],protocol:{status:'100'},items:[{description:'ARGAMASSA COLANTE ACII 20 KG',quantity:100,unit:'SC'},{description:'CIMENTO CIPLAN USO GERAL 50KG',quantity:760,unit:'SC'}],total_cents:2349920};
 const src={id:'xml',kind:'XML_NFE',allowed:true,dossier_id:'d',metadata};
 const match=(state=s,patch={})=>matchingSupplierInvoices(state,'c',[{...src,metadata:{...metadata,...patch}}]).length;
 assert.equal(match(),1);
 assert.equal(matchingSupplierInvoices(s,'other',[src]).length,0);
 assert.equal(match(s,{items:[metadata.items[0],{...metadata.items[1],quantity:759}]}),0);
 assert.equal(match(s,{total_cents:2349921}),0);
 assert.equal(match(s,{recipient_cnpj:'49832961000151'}),0);
 assert.equal(match(s,{customer_order_references:['OS-000001']}),0);
 assert.equal(match({...s,cargas:s.cargas.map(c=>c.id==='other'?{...c,numeroPedidoFornecedor:'41561380'}:c)}),0);
 assert.equal(match({...s,cargas:s.cargas.map(c=>c.id==='c'?{...c,numeroPedidoFornecedor:'99999'}:c)}),0);
});

test('número manual na criação grava a compra e a mesma OS, preserva zeros e bloqueia duplicidade',()=>{const out=execute(base(),{...supplier,numeroPedidoFornecedor:' 000123 '});const s=out.state;assert.equal(s.comprasFornecedor.length,1);assert.equal(s.cargas.length,1);assert.equal(s.comprasFornecedor[0].numeroPedidoFornecedor,'000123');assert.equal(s.cargas[0].numeroPedidoFornecedor,'000123');assert.equal(s.cargas[0].id,out.result.cargaId);assert.equal(s.comprasFornecedor[0].status,'AGUARDANDO NOTAS FISCAIS');assert.throws(()=>execute(s,{...supplier,numeroPedidoFornecedor:'000123'}),/já utilizado/);assert.throws(()=>execute(s,{action:'SUPPLIER_SEND',id:out.result.id,canal:'EMAIL'}),/Confirme o reenvio/);});

test('destinação exclusiva: galpão integral nunca se mistura a clientes e só recebe por confirmação',()=>{const seed=base();seed.unidades.push({id:'go',nome:'Filial Caldas Novas',cnpj:'49832961000232'});let s=execute(seed,{...supplier,destinacaoExclusiva:true,destino:'',destinoTipo:'A DEFINIR'}).state;const c=s.cargas[0].id;assert.equal(s.cargas[0].destinoTipo,'A DEFINIR');s=execute(s,{action:'LOAD_DESTINATION',cargaId:c,destinoTipo:'GALPÃO'}).state;assert.equal(s.cargas[0].qtdSemDestino,0);assert.equal(s.cargas[0].destinoEstoqueUnidadeId,'go');assert.throws(()=>execute(s,{...sale,osVendaId:c}),/galpão/i);s=execute(s,sale).state;assert.throws(()=>execute(s,{action:'SALE_LINK',cargaId:c,vendaId:s.vendas[0].grupoPedidoId}),/galpão/i);s=execute(s,{action:'WAREHOUSE_RECEIPT',cargaId:c,importar:false}).state;assert.equal((s.estoqueMov||[]).length,0);assert.throws(()=>execute(s,{action:'WAREHOUSE_RECEIPT',cargaId:c,importar:true,recebimentoIntegral:true}),/XML/);s.cargas[0].nfPreenchimento={chave:'1'.repeat(44),sourceId:'xml',itens:[{produtoId:'p',produto:'Cimento CSN',marca:'CSN',qtd:800,totalFiscalCentavos:1760000}]};s.documentos.push({id:'xml-doc',cargaId:c,categoria:'XML NF',gmailSourceId:'xml',validationStatus:'VALIDADO'});assert.throws(()=>execute(s,{action:'WAREHOUSE_RECEIPT',cargaId:c,importar:true,recebimentoIntegral:true}),/PDF/);s.documentos.push({id:'pdf-doc',cargaId:c,categoria:'PDF NF',validationStatus:'VALIDADO'});s=execute(s,{action:'WAREHOUSE_RECEIPT',cargaId:c,importar:true,recebimentoIntegral:true}).state;assert.equal(s.estoqueMov.length,1);assert.equal(s.estoqueMov[0].qtd,800);assert.equal(s.estoqueMov[0].unidadeId,'go');assert.throws(()=>execute(s,{action:'WAREHOUSE_RECEIPT',cargaId:c,importar:true,recebimentoIntegral:true}),/já registrada/);});
test('venda direta na própria OS abate saldo e impede escolher galpão',()=>{const seed=base();seed.unidades.push({id:'go',nome:'Filial Caldas Novas',cnpj:'49832961000232'});let s=execute(seed,{...supplier,destinacaoExclusiva:true,destino:'',destinoTipo:'A DEFINIR'}).state;const c=s.cargas[0].id;s=execute(s,{...sale,osVendaId:c}).state;assert.equal(s.cargas[0].destinoTipo,'VENDA DIRETA');assert.equal(s.cargas[0].qtdSemDestino,0);assert.throws(()=>execute(s,{action:'LOAD_DESTINATION',cargaId:c,destinoTipo:'GALPÃO'}),/Desvincule/);assert.throws(()=>execute(s,{action:'WAREHOUSE_RECEIPT',cargaId:c,importar:true,recebimentoIntegral:true}),/exclusivo/);});

test('venda bloqueada aguarda MASTER, que grava limite e venda na mesma operação',()=>{
 const s=base();
 delete s.clientes[0].limiteCredito;
 const operator={...p,perfil:'OPERADOR_GERAL',user_id:'operator',permissoes:{editarPreco:true}};
 const venda={...sale,formaPagamento:'BOLETO'};
 assert.throws(()=>execute(s,{...venda,novoLimiteCredito:40000},operator),/Somente o MASTER/);
 const request=execute(s,{...venda,solicitarCredito:true},operator);
 assert.equal(request.state.vendas.length,0);
 const body={action:'SALE_CREATE',creditRequestId:request.result.id,novoLimiteCredito:40000};
 assert.throws(()=>execute(request.state,body,operator),/indisponível/);
 assert.throws(()=>execute(request.state,{...body,novoLimiteCredito:1}),/Limite insuficiente/);
 const approved=execute(request.state,body).state;
 assert.equal(approved.clientes[0].limiteCredito,40000);
 assert.equal(approved.vendas.length,1);
 assert.equal(approved.solicitacoesCredito[0].status,'APROVADA');
 assert.throws(()=>execute(approved,body),/indisponível/);
});

test('responsável do pedido vem do perfil autenticado e permanece após edição por outro usuário',()=>{
 const creator={...p,cpf:'00000000001',whatsapp:'5500000000000'};
 const created=execute(base(),{...supplier,responsavelPedido:{nome:'Identidade enviada pelo navegador'}},creator).state;
 const original=created.comprasFornecedor[0];
 const expected={userId:creator.user_id,nome:creator.nome,cpf:creator.cpf,whatsapp:creator.whatsapp};
 assert.deepEqual(original.responsavelPedido,expected);
 const edited=execute(created,{...supplier,action:'SUPPLIER_EDIT',id:original.id,motivo:'Revisão'}, {...p,user_id:'other',nome:'Outro usuário'}).state;
 assert.deepEqual(edited.comprasFornecedor[0].responsavelPedido,expected);
});

test('frete combinado é registrado na compra ou ajustado antes do retorno do fornecedor',()=>{
 let s=execute(base(),{...supplier,fretePorTon:112.5}).state;
 let c=s.cargas[0];
 assert.equal(c.freteValor,4500);
 assert.equal(c.freteMotoristaId,'m');
 assert.equal(c.numeroPedidoFornecedor,'');
 s=execute(s,{action:'FREIGHT_AGREEMENT',cargaId:c.id,fretePorTon:120}).state;
 c=s.cargas[0];
 assert.equal(c.freteValor,4800);
 assert.equal(c.historicoFinanceiro.at(-1).fretePorTon,120);
});

 test('MASTER configura liberação de pallets e operador não pode alterar',()=>{let s=base();assert.throws(()=>execute(s,{action:'OPERATIONAL_RULES_SAVE',rules:{manualPalletRelease:true}},{...p,perfil:'VENDEDOR_INTERNO'}),/MASTER/);s=execute(s,{action:'OPERATIONAL_RULES_SAVE',rules:{manualPalletRelease:true}}).state;assert.equal(s.settings.operationalRules.manualPalletRelease,true);s=execute(s,{action:'OPERATIONAL_RULES_SAVE',rules:{manualPalletRelease:false}}).state;assert.equal(s.settings.operationalRules.manualPalletRelease,false);assert.throws(()=>execute(s,{action:'OPERATIONAL_RULES_SAVE',rules:{manualPalletRelease:'false'}}),/inválida/);});
 test('solicitação de pallets não impede ordem por padrão',()=>{let s=execute(base(),{...supplier,regraPallets:'Solicitar pallets com liberação do vendedor'}).state;const o=s.comprasFornecedor[0],c=s.cargas[0];s=execute(s,{action:'OFFICIAL_CONFIRM',id:o.id,numeroPedidoFornecedor:'123',evidencia:'PDF'}).state;s=execute(s,{...supplier,action:'LOADING_SAVE',cargaId:c.id,numeroPedidoFornecedor:'123',dataCarregamento:'2026-10-10',evidencia:'PDF'}).state;assert(s.cargas[0].ordemRevisadaEm);});

 test('veículo vinculado projeta todas as placas sem alterar cadastro do motorista',()=>{
 const state=base();const original=JSON.stringify(state.motoristas);
 const vehicle={id:'v1',vinculoId:'l1',placa:'AAA1B23',placas_carretas:['BBB2C34','CCC3D45','DDD4E56'],capacidade_kg:40000};
 const driver=validDriver(state,'m',40000,true,vehicle);
 assert.deepEqual([driver.placa1,driver.placa2,driver.placa3,driver.placa4],['AAA1B23','BBB2C34','CCC3D45','DDD4E56']);
 assert.equal(JSON.stringify(state.motoristas),original);
 const single=validDriver(state,'m',40000,true,{...vehicle,placas_carretas:[]});
 assert.deepEqual([single.placa1,single.placa2,single.placa3,single.placa4],['AAA1B23','','','']);
});

test('cancelamento interno após carregamento preserva vendas, documentos e envios concluídos',()=>{
 const state=confirmed();
 const cargo=state.cargas[0],order=state.comprasFornecedor[0];
 Object.assign(cargo,{ordemEnviadaEm:'2026-10-09',finalizadaEm:'2026-10-09',vendaIds:['vinculada'],numeroNotaFiscal:'93'});
 state.vendas=[{id:'vinculada',cargaId:cargo.id,status:'APROVADO',formaPagamento:'PIX'}];
 state.documentos=[{id:'xml',cargaId:cargo.id,categoria:'XML NF'}];
 state.comunicacoes=[
  {id:'enviado',cargaId:cargo.id,state:'SENT',kind:'ENTREGA',vendaIds:['vinculada'],reply:{answer:'SIM'}},
  {id:'fila',compraFornecedorId:order.id,state:'QUEUED'},
  {id:'outro',state:'QUEUED'}
 ];
 const action={action:'LOAD_CANCEL',cargaId:cargo.id,motivo:'Devolução combinada com cliente'};
 const out=execute(state,action);
 assert.equal(out.state.cargas[0].status,'CANCELADA');
 assert.equal(out.state.comprasFornecedor[0].status,'CANCELADO');
 assert.equal(out.state.cargas[0].cancelamento.revisarTransporte,true);
 assert.equal(out.state.cargas[0].cancelamento.revisarFiscal,true);
 assert.equal(out.state.cargas[0].cancelamento.revisarContatos,true);
 assert.deepEqual(out.state.vendas,state.vendas);
 assert.deepEqual(out.state.documentos,state.documentos);
 assert.deepEqual(out.state.comunicacoes.slice(0,3).map(job=>job.state),['SENT','CANCELLED','QUEUED']);
 assert.equal(out.state.comunicacoes.slice(3).length,4);
 assert(out.state.comunicacoes.slice(3).every(job=>job.kind==='INTERNAL_OS_CANCELLED'&&job.audience==='INTERNO'&&job.state==='QUEUED'));
 state.comunicacoes[0].state='SENDING';
 assert.throws(()=>execute(state,action),/envio em andamento/);
});

test('prazo válido pode ser negociado por pedido sem alterar o cadastro do fornecedor',()=>{
 const state=base();
 const out=execute(state,{...supplier,pagamento:'7/14/21'});
 assert.equal(out.state.comprasFornecedor[0].pagamento,'7/14/21 dias');
 assert.deepEqual(out.state.fornecedores,state.fornecedores);
 assert.throws(()=>execute(state,{...supplier,pagamento:'sem data'}),/prazo válido/);
});


test('destino nasce na unidade compradora, segue os clientes e aceita edição antes de fechar',()=>{
 let s=base();
 const buyer=s.unidades.find(u=>u.id===supplier.unidadeId);
 s=execute(s,{...supplier,destinacaoExclusiva:true,destino:'',destinoTipo:'A DEFINIR'}).state;
 const {id:cargaId}=s.cargas[0];
 assert.equal(s.cargas[0].destino,buyer.nome);
 assert.equal(s.cargas[0].destinoTipo,'A DEFINIR');
 s=execute(s,{action:'LOAD_DESTINATION',cargaId,destinoTipo:'GALPÃO',destino:''}).state;
 assert.equal(s.cargas[0].destinoEstoqueUnidadeId,buyer.id);
 s=execute(s,{action:'LOAD_DESTINATION',cargaId,destinoTipo:'A DEFINIR',destino:''}).state;
 s=execute(s,{...sale,osVendaId:cargaId,destino:'Rua do cliente, 123'}).state;
 assert.equal(s.cargas[0].destino,'Rua do cliente, 123');
 assert.equal(s.comprasFornecedor[0].destino,'Rua do cliente, 123');
 s.cargas[0].ordemMotoristaEnviada=true;
 const update={action:'LOAD_DESTINATION',cargaId,destinoTipo:'VENDA DIRETA',destino:'Rua do cliente, 456'};
 s=execute(s,update).state;
 assert.equal(s.cargas[0].destino,update.destino);
 assert.equal(s.comprasFornecedor[0].destino,update.destino);
 assert.equal(s.cargas[0].ordemMotoristaEnviada,true);
 assert.equal(s.cargas[0].historicoOperacao.at(-1).antes.destino,'Rua do cliente, 123');
 s.cargas[0].finalizadaEm='2026-12-12';
 assert.throws(()=>execute(s,update),/encerrado/);
});


test('compra FOB envia versão sem motorista, mantém a OS e permite vincular motorista após o retorno',()=>{
 const start=base();
 start.fornecedores[0].emailPedidos='compras@example.test';
 start.motoristas.push({...start.motoristas[0],id:'m2',nome:'Motorista substituto',placa1:'DEF2E45'});
 let state=execute(start,{...supplier,motoristaId:''}).state;
 const order=state.comprasFornecedor[0],load=state.cargas[0];
 state=execute(state,{action:'SUPPLIER_PREVIEW',id:order.id,semMotorista:true}).state;
 assert.throws(()=>execute(state,{action:'SUPPLIER_SEND',id:order.id,canal:'EMAIL'}),/espelho/);
 state=execute(state,{action:'SUPPLIER_SEND',id:order.id,canal:'EMAIL',semMotorista:true}).state;
 const job=state.comunicacoes[0];
 assert.equal(job.semMotorista,true);
 assert(!job.order.motoristaSnapshot);
 assert.deepEqual(job.order.placas,[]);
 assert.equal(supplierDispatchCapacity(state,job),null);
 state=execute(state,{action:'OFFICIAL_CONFIRM',id:order.id,numeroPedidoFornecedor:'00012345',evidencia:'Retorno do fornecedor'}).state;
 state=execute(state,{action:'LOAD_ASSIGN',cargaId:load.id,revisarMotorista:true,motoristaId:'m2'}).state;
 assert.equal(state.cargas[0].motoristaId,'m2');
 assert.equal(state.cargas[0].numeroPedidoFornecedor,'00012345');
 assert.equal(state.cargas[0].id,load.id);
 assert.equal(state.comprasFornecedor[0].numero,order.numero);
 assert(!state.cargas[0].ordemRevisadaEm);
});

test('NF de paletes usa referência, emitente e comprador, sem confundir a nota da mercadoria',()=>{
 const start=base();
 start.fornecedores[0].cnpj='11222333000181';
 const state=execute(start,{...supplier,regraPallets:'Com pallets'}).state;
 const [load]=state.cargas;
 const source={kind:'XML_NFE',allowed:true,dossier_id:'pallets',metadata:{key:'1'.repeat(44),
  issuer_cnpj:start.fornecedores[0].cnpj,recipient_cnpj:start.unidades[0].cnpj,protocol:{status:'100'},
  order_references:[load.numeroOS],items:[{description:'Palete de madeira'}]}};
 assert.deepEqual(matchingPalletInvoices(state,load.id,[source]),[source]);
 for(const metadata of [{order_references:['OS-999999']},{recipient_cnpj:'99999999000199'},{items:[{description:'Cimento'}]}]){
  assert.equal(matchingPalletInvoices(state,load.id,[{...source,metadata:{...source.metadata,...metadata}}]).length,0);
 }
});


test('revisões sucessivas preservam a OS e somente MASTER pode anulá-la',()=>{
 let state=confirmed();
 const [order]=state.comprasFornecedor,[load]=state.cargas;
 const previousDate='2026-10-09T02:00:00Z';
 Object.assign(load,{ordemRevisadaEm:previousDate,ordemEnviadaEm:previousDate,ordemMotoristaEnviada:true,ordemDocumentoId:'recibo'});
 state.documentos=[{id:'recibo',cargaId:load.id,categoria:'COMPROVANTE ENVIO MOTORISTA'}];
 state.comunicacoes=[{id:'envio-anterior',cargaId:load.id,audience:'MOTORISTA',state:'SENT'},{id:'pendente',cargaId:load.id,audience:'MOTORISTA',state:'QUEUED'}];
 for(let i=0;i<3;i++){
  state=execute(state,{...supplier,action:'SUPPLIER_EDIT',id:order.id,motivo:'Revisão '+i}).state;
  assert.equal(state.comprasFornecedor[0].numero,order.numero);
  assert.equal(state.cargas[0].id,load.id);
  assert.equal(state.cargas[0].numeroPedidoFornecedor,'123');
  assert.equal(state.comprasFornecedor[0].revisao,i+1);
 }
 assert.equal(state.cargas[0].ordemEnviadaEm,undefined);
 assert.equal(state.cargas[0].ordemRevisadaEm,null);
 assert.equal(state.documentos[0].ordemAnterior,true);
 assert.deepEqual(state.comunicacoes.map(job=>job.state),['SENT','CANCELLED']);
 const actions=[{action:'SUPPLIER_CANCEL',id:order.id},{action:'LOAD_CANCEL',cargaId:load.id}];
 for(const action of actions){
  for(const perfil of ['ADMINISTRADOR','OPERADOR_GERAL','VENDEDOR_INTERNO'])assert.throws(()=>execute(state,{...action,motivo:'Solicitação de teste'},{...p,perfil}),/MASTER/);
 }
 state=execute(state,{...actions[0],motivo:'Pedido duplicado'}).state;
 assert.equal(state.comprasFornecedor[0].status,'CANCELADO');
 assert.equal(state.cargas[0].status,'CANCELADA');
 assert.equal(state.cargas[0].cancelamento.motivo,'Pedido duplicado');
 assert.equal(state.documentos[0].id,'recibo');
 assert.throws(()=>execute(state,{...supplier,action:'SUPPLIER_EDIT',id:order.id}),/Pedido não localizado/);
 const next=execute(state,supplier);
 assert.notEqual(next.result.numero,order.numero);
});

test('changing payment in an open OS changes only the selected sale group',()=>{
 let s=confirmed();
 const cargaId=s.cargas[0].id;
 const item={...sale.itens[0],qtd:10};
 s=execute(s,{...sale,itens:[item,item]}).state;
 const vendaId=s.vendas[0].grupoPedidoId;
 s=execute(s,{action:'SALE_LINK',cargaId,vendaId}).state;
 s=execute(s,{...sale,itens:[item]}).state;
 s=execute(s,{action:'SALE_LINK',cargaId,vendaId:s.vendas.at(-1).grupoPedidoId}).state;
 s.documentos=[{id:'supplier-note',cargaId,categoria:'PDF NF'}];
 const before=structuredClone(s.vendas);
 const anterior={formaPagamento:before[0].formaPagamento,condicaoPagamento:before[0].condicaoPagamento};
 const action={action:'SALE_PAYMENT_EDIT',cargaId,vendaId,anterior,formaPagamento:'BOLETO',condicaoPagamento:'14 DIAS'};
 const changed=execute(s,action).state;
 assert.deepEqual(changed.cargas,s.cargas);
 assert.deepEqual(changed.vendas.slice(0,2).map(v=>[v.formaPagamento,v.condicaoPagamento]),[['BOLETO','14 DIAS'],['BOLETO','14 DIAS']]);
 assert.deepEqual(changed.vendas.at(-1),before.at(-1));
 for(const [index,v] of changed.vendas.slice(0,2).entries()){
  assert.equal(v.cargaId,cargaId);
  assert.equal(v.totalGeral,before[index].totalGeral);
  assert.deepEqual(v.edicoes.at(-1).antes,anterior);
 }
 assert.throws(()=>execute(s,{...action,cargaId:'outra-os'}),/venda ativa desta OS/);
 assert.throws(()=>execute(changed,action),/pagamento mudou/);
 assert.throws(()=>execute(s,action,{...p,perfil:'VENDEDOR_INTERNO'}),/administração/);
 assert.throws(()=>execute({...s,boletosClientes:[{vendaId}]},action),/documento fiscal ou cobrança/);
 assert.throws(()=>execute({...s,clientes:[{...s.clientes[0],limiteCredito:1}]},action),/crédito/);
});

test('registro CIF guarda o motorista na OS e só prepara a ordem mediante conferência',()=>{
 const initial=confirmed();
 const c=initial.cargas[0];
 c.modalidadeFrete='CIF';
 c.dataCarregamento='2026-10-10';
 c.motoristaId='';
 c.motorista='';
 c.placas=[];
 const order=structuredClone(initial.comprasFornecedor);
 const change={action:'CIF_DRIVER_UPDATE',cargaId:c.id,motoristaId:'m'};
 const saved=execute(initial,change).state;
 assert.deepEqual(saved.comprasFornecedor,order);
 assert.equal(saved.cargas[0].motorista,'Motorista');
 assert.deepEqual(saved.cargas[0].placas,['ABC1D23']);
 assert.equal(saved.cargas[0].ordemRevisadaEm,null);
 assert.deepEqual(saved.comunicacoes,initial.comunicacoes);
 const revised=execute(saved,{...change,conferir:true}).state;
 assert.ok(revised.cargas[0].ordemRevisadaEm);
 assert.deepEqual(revised.comprasFornecedor,order);
 assert.deepEqual(revised.comunicacoes,initial.comunicacoes);
 const dispatched=execute(revised,{action:'DRIVER_SEND',cargaId:c.id}).state;
 assert.equal(dispatched.comunicacoes.at(-1).audience,'MOTORISTA');
 assert.throws(()=>execute(confirmed(),{...change,cargaId:confirmed().cargas[0].id}),/não localizada|CIF/);
});

test('faturamento confere as duas vendas da OS e ignora a venda de outra carga',()=>{
 const load={id:'c',numeroOS:'OS-000007',etapasConcluidas:{implantacao:{},carregamento:{}},vendaIds:['a','b','x']};
 const state={...base(),cargas:[load,{id:'outra',numeroOS:'OS-000008',vendaIds:['x']}],vendas:[
  {id:'a',cargaId:'c',cliente:'Romeu',formaPagamento:'BOLETO',condicaoPagamento:'7 DIAS'},
  {id:'b',cargaId:'c',cliente:'Cleuber',formaPagamento:'',condicaoPagamento:''},
  {id:'x',cargaId:'outra',cliente:'Outra venda'}
 ]};
 const body={action:'OS_STAGE_COMPLETE',stage:'faturamento',cargaId:'c'};
 assert.throws(()=>execute(state,body),/Informe o pagamento de Cleuber/);
 Object.assign(state.vendas[1],{formaPagamento:'PIX',condicaoPagamento:'Pix'});
 assert.equal(pendingOSStage(execute(state,body).state.cargas[0]),'conferencia');
});

test('venda na Implantação vincula somente a OS aberta e cliente é opcional para implantar',()=>{
 const first=execute(base(),{...supplier,destino:'Rua do cliente',destinoTipo:'VENDA DIRETA'}).state;
 const {state,result:{cargaId}}=execute(first,{...supplier,destino:'Outra rua',destinoTipo:'VENDA DIRETA'});
 const action={...sale,osVendaId:cargaId,vendaNaImplantacao:true};
 const sold=execute(state,action).state;
 assert.deepEqual(sold.cargas[0].vendaIds,[]);
 assert.equal(sold.vendas[0].cargaId,cargaId);
 assert.deepEqual(sold.cargas[1].vendaIds,[sold.vendas[0].id]);
 const implanted=execute(state,{action:'OS_STAGE_COMPLETE',stage:'implantacao',cargaId}).state;
 assert.deepEqual(implanted.cargas[1].vendaIds,[]);
 assert.equal(pendingOSStage(implanted.cargas[1]),'carregamento');
 assert.throws(()=>execute(implanted,action),/etapa de Implantação/);
});

test('cliente escolhido acompanha a OS sem criar uma venda ou trocar vendedor',()=>{
 const initial=base();
 const customer={...initial.clientes[0],vendedorResponsavelId:'vendedor-original'};
 initial.clientes=[customer];
 const pedido={...supplier,destinacaoExclusiva:true,destinoTipo:'VENDA DIRETA',destino:'Rua do cliente',clienteDestinoId:customer.id};
 const {state,result}=execute(initial,pedido);
 assert.equal(state.cargas[0].clienteDestinoId,customer.id);
 assert.equal(state.comprasFornecedor[0].clienteDestinoId,customer.id);
 assert.equal(result.clienteDestinoId,customer.id);
 assert.equal((state.vendas||[]).length,0);
 assert.equal(state.clientes[0].vendedorResponsavelId,'vendedor-original');
 const edited=execute(state,{...pedido,action:'SUPPLIER_EDIT',id:result.id,clienteDestinoId:''});
 assert.equal(edited.state.cargas[0].clienteDestinoId,'');
 assert.throws(()=>execute(initial,{...pedido,clienteDestinoId:'inexistente'}),/Cliente do pedido não localizado/);
});

test('quatro clientes ficam na mesma OS, sem duplicidade ou criação de venda',()=>{
 const initial=base();
 initial.clientes=Array.from({length:4},(_,index)=>({...initial.clientes[0],id:'cliente-'+index}));
 const ids=initial.clientes.map(customer=>customer.id);
 const pedido={...supplier,destinacaoExclusiva:true,destinoTipo:'VENDA DIRETA',destino:'Rua do primeiro cliente',clientesDestinoIds:[...ids,ids[0]]};
 const {state,result}=execute(initial,pedido);
 assert.deepEqual(result.clientesDestinoIds,ids);
 assert.deepEqual(state.cargas[0].clientesDestinoIds,ids);
 assert.deepEqual(state.comprasFornecedor[0].clientesDestinoIds,ids);
 assert.equal(state.cargas[0].clienteDestinoId,ids[0]);
 assert.equal((state.vendas||[]).length,0);
 const edited=execute(state,{...pedido,action:'SUPPLIER_EDIT',id:result.id,clientesDestinoIds:ids.slice(1),clienteDestinoId:ids[1]});
 assert.deepEqual(edited.state.cargas[0].clientesDestinoIds,ids.slice(1));
 assert.equal(edited.state.cargas[0].clienteDestinoId,ids[1]);
 assert.throws(()=>execute(initial,{...pedido,clientesDestinoIds:[ids[0],'outro']}),/Cliente do pedido não localizado/);
});

test('só o MASTER ajusta o preço de tabela da OS e o custo permanece no cálculo da compra',()=>{
 const initial=base(),admin={...p,perfil:'ADMINISTRADOR'};
 const command={...supplier,itens:[{...supplier.itens[0],precoTabelaOS:'32.50'}]};
 assert.throws(()=>execute(initial,command,admin),/Somente o MASTER/);
 const {state,result}=execute(initial,command);
 const item=state.comprasFornecedor[0].itens[0];
 assert.equal(item.precoTabelaOS,32.5);
 assert.equal(item.custoUnitario,22);
 assert.equal(salePrice(state,'cliente-sem-preco',item.produtoId,result.cargaId),32.5);
 assert.equal(salePrice(state,'cliente-sem-preco',item.produtoId),initial.produtos[0].precoTabela);
 state.precosClientes=[{clienteId:'cliente-com-preco',produtoId:item.produtoId,precoFinal:31}];
 assert.equal(salePrice(state,'cliente-com-preco',item.produtoId,result.cargaId),31);
 const edit={...command,action:'SUPPLIER_EDIT',id:result.id};
 assert.equal(execute(state,edit,admin).state.comprasFornecedor[0].itens[0].precoTabelaOS,32.5);
 assert.throws(()=>execute(state,{...edit,itens:[{...item,precoTabelaOS:''}]},admin),/Somente o MASTER/);
});

test('inclui boleto esquecido na OS entregue sem reabrir a venda nem alterar o protocolo',()=>{
 const state=base();
 const completed={implantacao:true,carregamento:true,faturamento:true,conferencia:true,protocolo:{numero:'PROT-1'}};
 const c={id:'load',status:'AZUL',finalizadaEm:'2026-10-09',numeroOS:'OS-000009',protocoloOSId:'proto',etapasConcluidas:completed};
 state.cargas=[c];
 state.vendas=[{id:'sale',clienteId:'c',cargaId:c.id,status:'ENTREGUE'},{id:'other',clienteId:'c',cargaId:'fora',status:'ABERTA'}];
 const request={action:'DOCUMENT_ADD',cargaId:c.id,vendaId:'sale',categoria:'BOLETO CLIENTE',path:'e/boleto.pdf',hash:'a'.repeat(64),filename:'boleto.pdf'};
 assert.throws(()=>execute(state,request),/Documento de faturamento/);
 const late={...request,complementoOS:true};
 const {state:next}=execute(state,late);
 assert.equal(next.documentos[0].complementoOS,true);
 assert.equal(next.documentos[0].validationStatus,'RECEBIDO');
 assert.deepEqual(next.cargas[0],c);
 assert.deepEqual(next.vendas,state.vendas);
 assert.equal(execute(next,late).state.documentos.length,1);
 assert.throws(()=>execute(state,{...late,vendaId:'other'}),/mesmo cliente e da mesma carga/);
 assert.throws(()=>execute(state,{...late,categoria:'COMPROVANTE PAGAMENTO CLIENTE',recebimentoDinheiro:{valor:'10'} }),/Documento de faturamento/);
});

test('bloqueia impressão em lote até o boleto correto ser anexado e conferido',()=>{
 const state=base();
 const etapasConcluidas={implantacao:true,carregamento:true,faturamento:true,conferencia:true};
 state.cargas=[{id:'a',numeroOS:'OS-000001',etapasConcluidas},{id:'b',numeroOS:'OS-000002',etapasConcluidas}];
 state.vendas=[{id:'v',cargaId:'a',clienteId:'c',cliente:'Cliente A',formaPagamento:'BOLETO',condicaoPagamento:'14 dias',totalGeral:100}];
 state.documentos=state.cargas.map(load=>({cargaId:load.id,categoria:'PDF NF',validationStatus:'RECEBIDO'}));
 const command={action:'OS_PROTOCOL_CREATE',cargaIds:['a','b']};
 assert.throws(()=>execute(state,command),/OS-000001.*boleto.*Cliente A/);
 assert(!state.protocolosOS);
 const doc={id:'boleto',cargaId:'a',vendaId:'v',categoria:'BOLETO CLIENTE',validationStatus:'RECEBIDO'};
 state.documentos.push(doc);
 assert.throws(()=>execute(state,command),/Refaça a conferência/);
 const reviewed=execute(state,{action:'PAYMENT_CONFERENCE_ANALYZE',cargaId:'a',
  internalPaymentReadings:{boleto:{reference:'B665',valorCentavos:10000}}}).state;
 const final=execute(reviewed,command).state;
 assert.equal(final.protocolosOS[0].cargas.length,2);
 assert.equal(final.cargas[0].etapasConcluidas.conferencia,true);
 assert(final.cargas[0].conferenciaPagamento.confirmadoEm);
});

test('CSN vincula estrado em remessa de vasilhame ao pedido exato, separado do cimento',()=>{
 const buyer='49832961000232';
 const load={id:'load1',numeroOS:'OS-000013',numeroPedidoFornecedor:'0009230178',fornecedorId:'f-csn',unidadeId:'u',nfPalletsAplica:false};
 const state={cargas:[load],fornecedores:[{id:'f-csn',cnpj:'60869336000148'}],unidades:[{id:'u',cnpj:buyer}]};
 const metadata={issuer_cnpj:'60869336027740',recipient_cnpj:buyer,order_references:['9230178'],protocol:{status:'100'},key:'1'.repeat(44),items:[{description:'ESTRADO 1000X 1200MM MAD',cfop:'6920'}]};
 const source={kind:'XML_NFE',allowed:true,dossier_id:'d',metadata};
 assert.deepEqual(matchingPalletInvoices(state,load.id,[source]),[source]);
 for(const patch of [{recipient_cnpj:'49832961000100'},{order_references:['9230171']},
  {items:[{description:'CIMENTO CP II F 32 ENSACADO',cfop:'6401'}]},
  {items:[{description:'ESTRADO 1000X 1200MM MAD',cfop:'6401'}]}]){
  assert.deepEqual(matchingPalletInvoices(state,load.id,[{...source,metadata:{...metadata,...patch}}]),[]);
 }
});

test('edição cadastral mantém habilitação e exige autorização e a versão atual da ficha',()=>{
 const initial=base();
 initial.motoristas[0].documentosConferidos=true;
 initial.motoristas[0].statusCadastro='APROVADO';
 const original={nome:'Motorista',apelido:'',email:'',endereco:'',telefone:'34999999999'};
 const action={action:'DRIVER_PROFILE_EDIT',motoristaId:'m',anterior:original,...original,apelido:'Parceiro',email:'motorista@example.test'};
 const operator={...p,perfil:'OPERADOR_GERAL'};
 assert.throws(()=>execute(initial,action,operator),/Sem autorização/);
 const edited=execute(initial,action,{...operator,permissoes:{editarMotoristas:true}}).state;
 assert.equal(edited.motoristas[0].apelido,'Parceiro');
 assert.equal(edited.motoristas[0].documentosConferidos,true);
 assert.equal(edited.motoristas[0].statusCadastro,'APROVADO');
 assert.throws(()=>execute(edited,action),/ficha foi atualizada/);
});

test('proposta usa peso da venda da própria OS sem mudar frete do motorista, vendedor ou total da venda',()=>{
 const state=base();
 state.cargas=[{id:'os',motoristaId:'m',fretePorTon:125,modalidadeFrete:'FOB'},
  {id:'outra-os',motoristaId:'m',fretePorTon:150,modalidadeFrete:'FOB'}];
 state.vendas=[{id:'v1',grupoPedidoId:'g1',cargaId:'os',clienteId:'c',vendedorId:'v',pesoKg:4000,totalGeral:500},
  {id:'v2',grupoPedidoId:'g1',cargaId:'os',clienteId:'c',vendedorId:'v',pesoKg:1000,totalGeral:600},
  {id:'v3',grupoPedidoId:'g2',cargaId:'outra-os',clienteId:'c',pesoKg:10000}];
 const quote={action:'CUSTOMER_FREIGHT_PROPOSAL',cargaId:'os',motoristaId:'m',vendaId:'g1',taxa:215};
 assert.throws(()=>execute(state,{...quote,vendaId:'g2'}),/própria OS/);
 assert.throws(()=>execute(state,{...quote,motoristaId:'outro'}),/motorista da OS mudou/);
 const saved=execute(state,quote).state;
 assert.equal(saved.cargas[0].fretePropostasCliente.g1.total,1075);
 assert.equal(saved.cargas[0].fretePorTon,125);
 assert.deepEqual(saved.vendas,state.vendas);
 assert.throws(()=>execute(saved,quote),/proposta foi atualizada/);
});

test('distribui os produtos da mesma NF entre dois clientes e mantém a venda de balcão separada',()=>{
 const state=base();
 state.cargas=[{id:'os9',numeroOS:'OS-000009',destinoTipo:'VENDA DIRETA',destinacaoExclusiva:true,qtd:890,itens:[{produtoId:'p',qtd:450,produto:'Extra Forte'},{produtoId:'q',qtd:440,produto:'CP II'}],
  nfQuantidadesPorProduto:[{produtoId:'p',qtd:450,produto:'Extra Forte'},{produtoId:'q',qtd:440,produto:'CP II'}]}];
 state.clientes.push({id:'gaucho',nome:'Gaúcho',limiteCredito:100000});
 state.vendasBalcao=[{id:'balcao',cargaId:'os9',produtoId:'p',qtd:500}];
 const sale={action:'SALE_CREATE',osVendaId:'os9',vendaNaImplantacao:true,vendedorId:'v',destino:'Obra',
  formaPagamento:'PIX',condicaoPagamento:'À vista'};
 const first=execute(state,{...sale,clienteId:'c',itens:[{produtoId:'p',marca:'CSN',qtd:350,precoUnitario:34}]}).state;
 assert.throws(()=>execute(first,{...sale,clienteId:'gaucho',itens:[{produtoId:'p',marca:'CSN',qtd:101,precoUnitario:34}]}),/saldo disponível/);
 const second=execute(first,{...sale,clienteId:'gaucho',itens:[{produtoId:'p',marca:'CSN',qtd:100,precoUnitario:34},
  {produtoId:'q',marca:'CIPLAN',qtd:440,precoUnitario:34}]}).state;
 assert.equal(second.cargas[0].qtdSemDestino,0);
 assert.deepEqual(second.vendas.map(v=>[v.clienteId,v.produtoId,v.qtd]),[['c','p',350],['gaucho','p',100],['gaucho','q',440]]);
 assert.deepEqual(second.vendasBalcao,state.vendasBalcao);
});
test('grava plano antes de lançar venda e bloqueia excesso no produto',()=>{
 const state=base();
 state.clientes.push({id:'gaucho',nome:'Gaúcho'});
 const draft={...supplier,motoristaId:'',destinacaoExclusiva:true,destinoTipo:'VENDA DIRETA',destino:'Obra',
  clientesDestinoIds:['c','gaucho'],itens:[{produtoId:'p',qtd:450}]};
 const plan=[{clienteId:'c',produtoId:'p',qtd:350},{clienteId:'gaucho',produtoId:'p',qtd:100}];
 const saved=execute(state,{...draft,distribuicaoPlanejada:plan}).state;
 assert.deepEqual(saved.cargas[0].distribuicaoPlanejada,plan);
 assert.equal(saved.vendas.length,0);
 assert.throws(()=>execute(state,{...draft,distribuicaoPlanejada:[...plan.map(row=>row.clienteId==='gaucho'?{...row,qtd:101}:row)]}),/Disponíveis|disponíveis/);
});

test('corrige motorista e quantidade de OS entregue com histórico, sem regravar compra ou protocolo',()=>{
 const state=confirmed(),load=state.cargas[0],cargaId=load.id;
 state.motoristas.push({id:'novo',nome:'Novo motorista',placa1:'DEF2E34',capacidadeMaximaKg:38000});
 load.etapasConcluidas={implantacao:{},carregamento:{},faturamento:{},conferencia:{},protocolo:{numero:'PROT-000001'}};
 Object.assign(load,{protocoloOSId:'entrega',finalizadaEm:'2026-10-07',ordemRevisadaEm:'2026-10-06',
  ordemEnviadaEm:'2026-10-06',ordemMotoristaEnviada:true,dataCarregamento:'2026-10-06',fretePorTon:100,freteValor:4000});
 state.protocolosOS=[{id:'entrega',cargas:[{cargaId,motorista:load.motorista}]}];
 state.documentos.push({cargaId,categoria:'XML NF',id:'nota',validationStatus:'VALIDADO'},
  {cargaId,categoria:'COMPROVANTE FRETE',id:'frete',validationStatus:'RECEBIDO'});
 const command={action:'LOAD_LOGISTICS_CORRECT',cargaId,revisao:loadingRevision(load),motoristaId:'novo',itens:[{produtoId:'p',qtd:760}],motivo:'Corrigir motorista e quantidade da expedição'};
 const result=execute(state,command).state,updated=result.cargas[0];
 assert.equal(updated.motoristaId,'novo');
 assert.deepEqual(updated.placas,['DEF2E34']);
 assert.equal(updated.qtd,760);
 assert.equal(updated.pesoKg,38000);
 assert.equal(updated.itensPedido[0].qtd,800);
 assert.deepEqual(updated.etapasConcluidas,load.etapasConcluidas);
 assert.equal(updated.finalizadaEm,load.finalizadaEm);
 assert.deepEqual(result.comprasFornecedor,state.comprasFornecedor);
 assert.deepEqual(result.protocolosOS,state.protocolosOS);
 assert.deepEqual(result.documentos[0],state.documentos[0]);
 assert.equal(result.documentos[1].ordemAnterior,true);
 assert.equal(updated.freteValor,undefined);
 assert.equal(updated.historicoOperacao.at(-1).motivo,command.motivo);
 assert.throws(()=>execute(result,command),/O carregamento mudou/);
 assert.throws(()=>execute(state,{...command,itens:[{produtoId:'p',qtd:801}]}),/supera a do pedido/);
 state.documentos[1].validationStatus='VALIDADO';
 assert.throws(()=>execute(state,command),/frete já validado/);
 state.documentos[1].validationStatus='RECEBIDO';
 load.estoqueConsolidado=true;
 assert.throws(()=>execute(state,command),/já entrou no estoque/);
});

test('refaz e grava conferência da OS entregue sem mudar o histórico de etapas',()=>{
 const etapasConcluidas={implantacao:{},carregamento:{},faturamento:{},conferencia:{em:'2026-10-08'},protocolo:{numero:'PROT-000001'}};
 const load={id:'carga',numeroOS:'OS-000004',etapasConcluidas,protocoloOSId:'protocolo'};
 const state={...base(),cargas:[load],vendas:[{id:'v',cargaId:load.id,clienteId:'c',cliente:'Cliente',qtd:1,
  numeroVenda:'Venda',formaPagamento:'PIX',condicaoPagamento:'À VISTA',totalGeral:100,status:'APROVADO'}],
  documentos:[{id:'pix',cargaId:load.id,vendaId:'v',categoria:'COMPROVANTE PAGAMENTO CLIENTE',validationStatus:'RECEBIDO'}]};
 const analyze={action:'PAYMENT_CONFERENCE_ANALYZE',cargaId:load.id,complementoOS:true,
  internalPaymentReadings:{pix:{reference:'REF-PIX',valorCentavos:10000,efetivado:true}}};
 assert.throws(()=>execute(state,{...analyze,complementoOS:false}),/ainda não está disponível/);
 const reviewed=execute(state,analyze).state;
 const result=execute(reviewed,{action:'PAYMENT_CONFERENCE_CONFIRM',cargaId:load.id}).state.cargas[0];
 assert.equal(result.conferenciaPagamento.confirmadoPor,p.user_id);
 assert.deepEqual(result.etapasConcluidas,etapasConcluidas);
 assert.equal(result.protocoloOSId,load.protocoloOSId);
});
