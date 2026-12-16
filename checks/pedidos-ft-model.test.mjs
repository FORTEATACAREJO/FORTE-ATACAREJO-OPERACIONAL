import test from 'node:test';
import assert from 'node:assert/strict';
import {quantityReconciliation,buildPedidosFTDossier,dossierPending} from '../apps/web/src/pedidos-ft-model.mjs';

const fixture=()=>({
 cargas:[
  {id:'c1',codigo:'FC-000001',fornecedorId:'f',compraFornecedorId:'o1',motoristaId:'m',vendaIds:['v1','v2'],itensPedido:[{produtoId:'p1',produto:'Cimento 50kg',qtd:100},{produtoId:'p2',produto:'Argamassa 20kg',qtd:40}],regraPallets:'Com pallets',palletQuantidade:3},
  {id:'c2',codigo:'FC-000002',fornecedorId:'f',compraFornecedorId:'o2',vendaIds:['v3'],itensPedido:[{produtoId:'p1',produto:'Cimento 50kg',qtd:250}],regraPallets:'Com pallets',palletQuantidade:7}
 ],
 fornecedores:[{id:'f',nome:'Fornecedor comum',condicaoPaletes:'COM_PALETES'}],
 comprasFornecedor:[
  {id:'o1',cargaId:'c1',numero:'COMP-1',itens:[{produtoId:'p1',produto:'Cimento 50kg',qtd:100},{produtoId:'p2',produto:'Argamassa 20kg',qtd:40}]},
  {id:'o2',cargaId:'c2',numero:'COMP-2',itens:[{produtoId:'p1',produto:'Cimento 50kg',qtd:250}]}
 ],
 motoristas:[{id:'m',nome:'Carlos',placa1:'ABC1D23'}],
 clientes:[{id:'a',nome:'Cliente A',cidade:'Caldas Novas',uf:'GO'},{id:'b',nome:'Cliente B',cidade:'Goiânia',uf:'GO'}],
 vendas:[
  {id:'v1',cargaId:'c1',clienteId:'a',produtoId:'p1',produto:'Cimento 50kg',qtd:100,precoUnitario:31},
  {id:'v2',cargaId:'c1',clienteId:'b',produtoId:'p2',produto:'Argamassa 20kg',qtd:40,precoUnitario:16},
  {id:'v3',cargaId:'c2',clienteId:'a',produtoId:'p1',produto:'Cimento 50kg',qtd:250},
  {id:'v4',cargaId:'c2',clienteId:'b',produtoId:'p1',produto:'Cimento 50kg',qtd:20,status:'CANCELADA'}
 ],
 documentos:[
  {id:'d1',cargaId:'c1',categoria:'BOLETO FORNECEDOR',filename:'boleto-c1.pdf'},
  {id:'d2',cargaId:'c2',categoria:'BOLETO FORNECEDOR',filename:'boleto-c2.pdf'},
  {id:'d3',compraFornecedorId:'o1',categoria:'PDF NF',filename:'nota-o1.pdf'},
  {id:'d4',compraFornecedorId:'o2',categoria:'PDF NF',filename:'nota-o2.pdf'},
  {id:'d5',cargaId:'c2',compraFornecedorId:'o1',categoria:'PDF NF',filename:'conflito.pdf'},
  {id:'d6',cargaId:'c1',clienteId:'a',categoria:'BOLETO CLIENTE',filename:'boleto-a.pdf'}
 ],
 comunicacoes:[
  {id:'j1',cargaId:'c1',audience:'FORNECEDOR',canal:'WHATSAPP',state:'QUEUED',createdAt:'2026-11-22T12:00:00Z'},
  {id:'j2',cargaId:'c2',audience:'FORNECEDOR',canal:'EMAIL',state:'SENT',createdAt:'2026-11-22T12:30:00Z'}
 ],
 retornosFornecedor:[{id:'r1',cargaId:'c1',state:'CONFERIR',receivedAt:'2026-11-22T12:40:00Z'},{id:'r2',cargaId:'c2',state:'VINCULADO',receivedAt:'2026-11-22T12:45:00Z'}]
});

test('conciliacao e por SKU: mesma soma com produtos trocados nao fica verde',()=>{
 const r=quantityReconciliation([{produtoId:'cimento',qtd:100},{produtoId:'argamassa',qtd:50}],[{produtoId:'cimento',qtd:50},{produtoId:'argamassa',qtd:100}]);
 assert.equal(r.comprado,r.distribuido);
 assert.equal(r.status,'DIVERGENTE');
 assert.deepEqual(r.details.map(x=>x.saldo),[50,-50]);
});

test('reconcilia compra e vendas por produto apenas quando quantidades batem',()=>{
 const data=fixture(),one=buildPedidosFTDossier(data,'c1');
 assert.equal(one.reconciliation.status,'CONCILIADA');
 assert.equal(one.reconciliation.comprado,140);
 assert.equal(one.reconciliation.distribuido,140);
 assert.equal(one.clients.length,2);
 assert.equal(one.clients[0].nome,'Cliente A');
 assert.equal(one.pallets.label,'Com paletes');
 assert.equal(one.pallets.quantity,3);
});

test('documentos mensagens e respostas sao filtrados por carga, mesmo fornecedor',()=>{
 const one=buildPedidosFTDossier(fixture(),'c1'),two=buildPedidosFTDossier(fixture(),'c2');
 assert.deepEqual(one.documents.map(d=>d.id),['d1','d3','d6']);
 assert.deepEqual(two.documents.map(d=>d.id),['d2','d4']);
 assert.deepEqual(one.communications.map(d=>d.id),['j1']);
 assert.deepEqual(one.returns.map(d=>d.id),['r1']);
 assert.equal(two.reconciliation.status,'CONCILIADA');
 assert.equal(two.clients.length,1);
});

test('ausencia de pedido ou carga e paletes pendentes nao geram aprovacao falsa',()=>{
 const data=fixture();data.settings={...data.settings,operationalRules:{manualPalletRelease:true}};
 data.fornecedores[0].condicaoPaletes='COM_PALETES_SOLICITADOS_AO_VENDEDOR';
 assert.equal(buildPedidosFTDossier(data,'c1').pallets.status,'DIVERGÊNCIA COM CADASTRO');
 data.cargas[0].regraPallets='Solicitar pallets com liberação do vendedor';
 assert.equal(buildPedidosFTDossier(data,'c1').pallets.status,'AGUARDANDO LIBERAÇÃO');
 data.cargas[0].liberacaoPalletsFornecedor={evidencia:'Autorizado pelo vendedor'};
 assert.equal(buildPedidosFTDossier(data,'c1').pallets.status,'REGRA CADASTRADA');
 assert.equal(buildPedidosFTDossier(data,'inexistente'),null);
 assert.equal(quantityReconciliation([],[]).status,'PENDENTE');
});

test('painel identifica pendências reais e não mistura cargas finalizadas com abertas',()=>{
 const data=fixture();
 data.cargas[0].destinoTipo='VENDA DIRETA';
 data.cargas[0].modalidadeFrete='FOB';
 data.cargas[0].ordemRevisadaEm=null;
 data.cargas[1].finalizadaEm='2026-11-25';
 const pending=dossierPending(buildPedidosFTDossier(data,'c1'));
 for(const key of ['fornecedor','motorista','veiculo','ordem','faturamento','frete'])assert(pending.includes(key),key);
 assert(!pending.includes('saldo'));assert.deepEqual(dossierPending(buildPedidosFTDossier(data,'c2')),['finalizada']);
 data.cargas[0].status='CANCELADA';assert.deepEqual(dossierPending(buildPedidosFTDossier(data,'c1')),['cancelada']);
});

test('boletos vinculados ao grupo de venda aparecem apenas no cliente correto',()=>{
 const data=fixture();data.vendas[0].grupoPedidoId='grupo-a';
 data.documentos.push({id:'bol-a',cargaId:'c1',vendaId:'grupo-a',categoria:'BOLETO CLIENTE'});
 const one=buildPedidosFTDossier(data,'c1');
 assert(one.clients[0].documents.some(x=>x.id==='bol-a'));
 assert(!one.clients[1].documents.some(x=>x.id==='bol-a'));
 assert(!buildPedidosFTDossier(data,'c2').documents.some(x=>x.id==='bol-a'));
});


test('destino da venda vinculada prevalece na exibição sem alterar destino da compra ou unidade fiscal',()=>{
 const state=fixture();
 Object.assign(state.cargas[0],{destinoTipo:'GALPÃO',destino:'FILIAL - CALDAS NOVAS/GO',unidadeId:'GO'});
 state.vendas[0].destino='Rua da obra A, Taguatinga Sul / DF';
 state.vendas[1].destino='Rua da obra B, Goiânia / GO';
 const before=structuredClone(state),d=buildPedidosFTDossier(state,'c1');
 assert.deepEqual(d.clients.map(c=>c.delivery),[
  {addresses:['Rua da obra A, Taguatinga Sul / DF'],missing:false},
  {addresses:['Rua da obra B, Goiânia / GO'],missing:false}
 ]);
 assert.equal(d.carga.destino,'FILIAL - CALDAS NOVAS/GO');
 assert.equal(d.carga.unidadeId,'GO');
 assert.deepEqual(state,before);
});
test('não inventa endereço quando a venda não tem destino; deduplica produtos para a mesma entrega',()=>{
 const state=fixture();
 state.vendas[0].destino='Rua A';
 Object.assign(state.vendas[1],{clienteId:'a',destino:'Rua A'});
 let d=buildPedidosFTDossier(state,'c1');
 assert.deepEqual(d.clients[0].delivery,{addresses:['Rua A'],missing:false});
 state.vendas[1].destino='A DEFINIR';
 d=buildPedidosFTDossier(state,'c1');
 assert.deepEqual(d.clients[0].delivery,{addresses:['Rua A'],missing:true});
});

test('mudança no cadastro não oculta a exigência de liberação já registrada na carga',()=>{
 const data=fixture();data.settings={...data.settings,operationalRules:{manualPalletRelease:true}};
 data.fornecedores[0].condicaoPaletes='SEM_PALETES';
 data.cargas[0].regraPallets='Solicitar pallets com liberação do vendedor';
 const d=buildPedidosFTDossier(data,'c1');
 assert.equal(d.pallets.status,'DIVERGÊNCIA COM CADASTRO');
 assert.equal(d.pallets.needsRelease,true);
 assert.equal(d.pallets.rule,data.cargas[0].regraPallets);
});

 test('paletes solicitados não bloqueiam por padrão',()=>{const data=fixture();data.fornecedores[0].condicaoPaletes='COM_PALETES_SOLICITADOS_AO_VENDEDOR';data.cargas[0].regraPallets='Solicitar pallets com liberação do vendedor';const d=buildPedidosFTDossier(data,'c1');assert.equal(d.pallets.needsRelease,false);assert(!dossierPending(d).includes('paletes'));assert.equal(d.pallets.quantity,3);});

test('o dossiê recusa referências cruzadas a vendas e compras de outra OS',()=>{
 const data=fixture();
 data.documentos.push({id:'cruzado',cargaId:'c1',clienteId:'a',vendaId:'v3'});
 data.comunicacoes.push({id:'envio-cruzado',cargaId:'c1',vendaIds:['v1','v3']});
 data.retornosFornecedor.push({id:'retorno-cruzado',cargaId:'c1',compraFornecedorId:'o2'});
 data.vendas.push({id:'legado',clienteId:'a',produtoId:'p1',qtd:5});
 data.cargas[0].vendaIds.push('legado');data.cargas[1].vendaIds.push('legado','v1');
 const one=buildPedidosFTDossier(data,'c1'),two=buildPedidosFTDossier(data,'c2');
 assert.deepEqual(one.sales.map(sale=>sale.id),['v1','v2']);
 assert.deepEqual(two.sales.map(sale=>sale.id),['v3']);
 assert.deepEqual(one.documents.map(doc=>doc.id),['d1','d3','d6']);
 assert.deepEqual(one.communications.map(job=>job.id),['j1']);
 assert.deepEqual(one.returns.map(record=>record.id),['r1']);
 data.comprasFornecedor[0].cargaId='c2';
 assert.equal(buildPedidosFTDossier(data,'c1').order,null);
 assert.equal(buildPedidosFTDossier(data,'c2').order.id,'o2');
});
