import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyWorkflow} from '../supabase/functions/orders-workflow/domain.mjs';

const actor={empresa_id:'empresa',user_id:'operadora',nome:'Operadora',perfil:'MASTER',ativo:true,status_aprovacao:'APROVADO'};
function fixture(){
 const unit={id:'go',nome:'Filial',cnpj:'11111111000191'};
 const products=[
  {id:'extra',nome:'Extra Forte',marca:'CIPLAN',fornecedorId:'ciplan',pesoKg:40,precoTabela:32,precoNegociado:23},
  {id:'cp2',nome:'CP II',marca:'CIPLAN',fornecedorId:'ciplan',pesoKg:50,precoTabela:40,precoNegociado:29},
 ];
 const state={unidades:[unit],fornecedores:[{id:'ciplan',nome:'CIPLAN',modalidadeFrete:'CIF',
  codigosPorCnpj:{[unit.cnpj]:'242489'},condicaoPagamento:'14 DIAS'}],produtos:products,locais:[{id:'sobradinho',nome:'Sobradinho'}],
  clientes:[{id:'visao',nome:'Visão',limiteCredito:20000},{id:'gaucho',nome:'Gaúcho',limiteCredito:20000}],
  usuarios:[{id:'v1',nome:'Vendedor 1'},{id:'v2',nome:'Vendedor 2'}]};
 const command={action:'SUPPLIER_CREATE',requestId:'gravar',fornecedorId:'ciplan',unidadeId:'go',pagamento:'14 DIAS',
  itens:[{produtoId:'extra',qtd:450},{produtoId:'cp2',qtd:440}],regraPallets:'Sem pallets',palletQuantidade:0,
  origem:'Sobradinho',destino:'Obra Visão',destinoTipo:'VENDA DIRETA',modalidadeFrete:'CIF',
  clientesDestinoIds:['visao','gaucho'],distribuicaoPlanejada:[
   {clienteId:'visao',produtoId:'extra',qtd:350},{clienteId:'gaucho',produtoId:'extra',qtd:100},{clienteId:'gaucho',produtoId:'cp2',qtd:440},
  ],
  vendasImplantacao:[
   {clienteId:'visao',vendedorId:'v1',destino:'Obra Visão',formaPagamento:'BOLETO',condicaoPagamento:'14 dias',
    itens:[{produtoId:'extra',qtd:350,precoUnitario:33}]},
   {clienteId:'gaucho',vendedorId:'v2',destino:'Obra Gaúcho',formaPagamento:'PIX',condicaoPagamento:'À VISTA',
    itens:[{produtoId:'extra',qtd:100,precoUnitario:30.5},{produtoId:'cp2',qtd:440,precoUnitario:39}]},
  ]};
 return {state,command};
}
const apply=(s,b,p=actor)=>applyWorkflow(s,b,p,{id:'batch',at:'2026-12-22T20:00:00Z'});
test('grava vendas separadas com os preços, os prazos e os vendedores de cada cliente na mesma OS',()=>{
 const {state,command}=fixture();
 const out=apply(state,command);
 const {cargaId}=out.result;
 assert.equal(out.state.cargas[0].qtdSemDestino,0);
 assert.deepEqual(out.state.vendas.map(v=>[v.cargaId,v.clienteId,v.produtoId,v.qtd,v.precoUnitario,v.condicaoPagamento,v.vendedorId]),[
  [cargaId,'visao','extra',350,33,'14 dias','v1'],
  [cargaId,'gaucho','extra',100,30.5,'À VISTA','v2'],
  [cargaId,'gaucho','cp2',440,39,'À VISTA','v2'],
 ]);
 assert.equal(new Set(out.state.vendas.map(v=>v.grupoPedidoId)).size,2);
 assert.equal(apply(out.state,command).replayed,true);
 assert.equal(apply(out.state,command).state.vendas.length,3);
});
test('erro na segunda ficha preserva a OS original e valida as regras de venda',()=>{
 const {state,command}=fixture();
 const before=structuredClone(state);
 command.vendasImplantacao[1].itens[1].qtd=441;
 assert.throws(()=>apply(state,command),/Gaúcho.*quantidades/);
 assert.deepEqual(state,before);
 command.vendasImplantacao[1].itens[1].qtd=440;
 command.distribuicaoPlanejada[2].qtd=441;
 assert.throws(()=>apply(state,command),/441 sacos para 440/);
 command.distribuicaoPlanejada[2].qtd=440;
 assert.throws(()=>apply(state,command,{...actor,perfil:'OPERADOR_GERAL'}),/Preço diferente/);
 command.vendasImplantacao[1].formaPagamento='BOLETO';
 state.clientes[1].limiteCredito=1;
 assert.throws(()=>apply(state,command),/Gaúcho.*crédito/);
 assert.equal(state.vendas,undefined);
});

function paymentFile(categoria,filename,hash){
 return {categoria,filename,path:'empresa/'+filename,hash:hash.repeat(64)};
}

test('grava boleto e vários comprovantes com o cliente e a venda corretos e permite completar depois',()=>{
 const {state,command}=fixture();
 command.vendasImplantacao[0].documentosPagamento=[paymentFile('BOLETO CLIENTE','boleto.pdf','a')];
 command.vendasImplantacao[1].documentosPagamento=['b','c'].map((hash,i)=>
  paymentFile('COMPROVANTE PAGAMENTO CLIENTE','pix-'+i+'.pdf',hash));
 const out=apply(state,command);
 const {cargaId,vendasImplantacao:[visao,gaucho]}=out.result;
 assert.deepEqual(out.state.documentos.map(d=>[d.cargaId,d.vendaId,d.clienteId,d.categoria,d.validationStatus]),[
  [cargaId,visao.vendaId,'visao','BOLETO CLIENTE','RECEBIDO'],
  [cargaId,gaucho.vendaId,'gaucho','COMPROVANTE PAGAMENTO CLIENTE','RECEBIDO'],
  [cargaId,gaucho.vendaId,'gaucho','COMPROVANTE PAGAMENTO CLIENTE','RECEBIDO'],
 ]);
 assert.equal(apply(out.state,command).state.documentos.length,3);
 const {state:updated}=applyWorkflow(out.state,{action:'DOCUMENT_ADD',requestId:'anexar-depois',cargaId,
  vendaId:visao.vendaId,complementoOS:true,...paymentFile('COMPROVANTE PAGAMENTO CLIENTE','pagamento.pdf','d')},
 actor,{id:'anexo-posterior',at:'2026-12-23T10:00:00Z'});
 assert.equal(updated.documentos.at(-1).clienteId,'visao');
 assert.equal(updated.documentos.length,4);
 const standalone=fixture();
 delete standalone.command.vendasImplantacao;
 const saved=apply(standalone.state,standalone.command);
 const sale=applyWorkflow(saved.state,{...command.vendasImplantacao[0],action:'SALE_CREATE',requestId:'venda-individual',
  osVendaId:saved.result.cargaId,vendaNaImplantacao:true,itens:[{produtoId:'extra',marca:'CIPLAN',qtd:350,precoUnitario:33}]},
 actor,{id:'venda-individual',at:'2026-12-23T10:00:00Z'});
 assert.equal(sale.state.documentos[0].vendaId,sale.result.id);
});

test('um anexo de categoria indevida ou de outra empresa não grava vendas parciais',()=>{
 const {state,command}=fixture();
 const before=structuredClone(state);
 command.vendasImplantacao[1].documentosPagamento=[paymentFile('BOLETO FORNECEDOR','boleto.pdf','a')];
 assert.throws(()=>apply(state,command),/Gaúcho.*boletos e comprovantes/);
 command.vendasImplantacao[1].documentosPagamento=[{...paymentFile('BOLETO CLIENTE','boleto.pdf','a'),path:'outra/boleto.pdf'}];
 assert.throws(()=>apply(state,command),/Gaúcho.*outra empresa/);
 assert.deepEqual(state,before);
});
