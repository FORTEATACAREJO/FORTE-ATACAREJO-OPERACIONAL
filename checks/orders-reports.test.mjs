import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purchaseReport,loadReport} from '../apps/web/src/orders-reports.js';
const order={id:'o',numeroPedidoFornecedor:'OFICIAL-987',codigoFornecedor:'CLIENTE-PRIVADO',numero:'COMP-000001',fornecedor:'CSN',unidade:'Forte',origem:'Arcos',destino:'Obra',motorista:'João',motoristaSnapshot:{cpf:'123',cnhNumero:'CNH123',rntrc:'RNTRC1',proprietario:'Transportadora'},placas:['ABC1D23'],modalidadeCompra:'CSN_DIRETO',pagamento:'14 DIAS',modalidadeFrete:'FOB',regraPallets:'Com pallets',palletQuantidade:20,pesoKg:40000,fretePorTon:140,freteValor:5600,itens:[{produto:'Cimento CSN',qtd:800,pesoKg:40000,custoUnitario:22,total:17600}]};
const details={allowDriverPayment:true,payment:{favorecido:'PAGADOR_TESTE',chavePix:'PIX_PRIVADO_TESTE'}};
test('PDF do fornecedor nunca mostra frete contratado nem Pix mesmo com dados privados disponíveis',()=>{const out=purchaseReport(order,false,details).output();assert(!out.includes('PIX_PRIVADO_TESTE'));assert(!out.includes('PAGADOR_TESTE'));assert(!out.includes('Total do frete'));assert(out.includes('RNTRC1'));assert(out.includes('CSN_DIRETO'));});
test('ordem do motorista preserva pedido oficial e nunca inclui dados financeiros, mesmo gerada pelo Master',()=>{for(const allowDriverPayment of [true,false]){const out=purchaseReport(order,true,{...details,allowDriverPayment}).output();for(const secret of ['PIX_PRIVADO_TESTE','PAGADOR_TESTE','Total do frete','Total da compra','CLIENTE-PRIVADO','14 DIAS'])assert(!out.includes(secret),secret);assert(out.includes('OFICIAL-987'));assert(out.includes('ABC1D23'));}assert(purchaseReport(order,false).output().includes('CLIENTE-PRIVADO'));});
test('ordem bloqueia emissão sem pedido devolvido pelo fornecedor',()=>assert.throws(()=>purchaseReport({...order,numeroPedidoFornecedor:''},true),/número oficial/));

test('dossiê interno detalha preços históricos, exclui vendas canceladas e não inventa preços',()=>{
 const carga={id:'c',compraFornecedorId:'o',numeroOS:'OS-TESTE',fornecedor:'CIPLAN',modalidadeFrete:'CIF',vendaIds:['s','missing','cancel','other'],itens:[],placas:[]};
 const data={cargas:[carga],comprasFornecedor:[{id:'o',numero:'OS-TESTE',itens:[{produtoId:'p',produto:'ITEM-COMPRA',qtd:10,custoUnitario:12.3456,total:123.46},{produtoId:'m',produto:'ITEM-SEM-CUSTO',qtd:1}]}],vendas:[{id:'s',cargaId:'c',produtoId:'p',produto:'ITEM-VENDA',cliente:'CLIENTE-TESTE',qtd:10,precoUnitario:25.67,totalVenda:256.70,condicaoPagamento:'14 dias'},{id:'missing',cargaId:'c',produtoId:'m',produto:'ITEM-SEM-PRECO',qtd:1},{id:'cancel',cargaId:'c',status:'CANCELADA',produto:'CANCELADO-TESTE',qtd:1,precoUnitario:1},{id:'other',cargaId:'outra',produto:'OUTRA-CARGA-TESTE',qtd:1,precoUnitario:1}]};
 const out=loadReport(data,carga).output();
 for(const expected of ['ITEM-COMPRA','12,3456','123,46','CLIENTE-TESTE','ITEM-VENDA','25,67','256,70','ITEM-SEM-CUSTO','ITEM-SEM-PRECO','Pendente','14 dias'])assert(out.includes(expected),expected);
 for(const excluded of ['CANCELADO-TESTE','OUTRA-CARGA-TESTE'])assert(!out.includes(excluded),excluded);
});

test('dossiê imprime pedido oficial, produtos separados e apenas dados vinculados à carga',()=>{
 const carga={id:'c',codigo:'FC-000001',compraFornecedorId:'o',modalidadeFrete:'CIF',vendaIds:['v1','v2','v3']};
 const data={
  cargas:[carga],
  comprasFornecedor:[{...order,cargaId:'c'}],
  clientes:[{id:'cliente',nome:'Cliente teste'}],
  vendas:[
   {id:'v1',cargaId:'c',clienteId:'cliente',produtoId:'p1',produto:'Cimento de teste',qtd:1},
   {id:'v2',cargaId:'c',clienteId:'cliente',produtoId:'p2',produto:'Argamassa de teste',qtd:2},
   {id:'v3',cargaId:'outra',clienteId:'cliente',produtoId:'p3',produto:'VENDA DE OUTRA CARGA',qtd:1}
  ],
  documentos:[
   {cargaId:'c',compraFornecedorId:'o',categoria:'PDF NF',filename:'incluir.pdf'},
   {cargaId:'c',compraFornecedorId:'outro',categoria:'PDF NF',filename:'nao-incluir.pdf'}
  ]
 };
 const output=loadReport(data,carga).output();
 assert.match(output,/PEDIDO OFICIAL DO FORNECEDOR/);
 assert.match(output,/OFICIAL-987/);
 assert.match(output,/Cimento de teste/);
 assert.match(output,/Argamassa de teste/);
 assert.match(output,/incluir\.pdf/);
 assert.doesNotMatch(output,/nao-incluir\.pdf|VENDA DE OUTRA CARGA/);
});

test('prévia interna distingue as placas da OS, imprime o Pix cadastrado e detalha faturamento e resultado',async()=>{
 const {internalLoadPreviewData}=await import('../supabase/functions/order-communications/order-document.mjs');
 const sections=internalLoadPreviewData({
  c:{modalidadeFrete:'CIF',placas:[],pesoKg:40000},
  order,sales:[{cliente:'Cliente A',clienteId:'a',produto:'Cimento',qtd:800,precoUnitario:30,totalVenda:24000,totalGeral:24000,numeroVenda:'VENDA 7'}],
  docs:[{categoria:'PDF NF',filename:'compra.pdf',validationStatus:'VALIDADO'}],os:'OS-000002'
 },{plates:['ABC1D23','DEF4G56'],pix:'PIX DO VEÍCULO',capacidade_kg:40000});
 const content=sections.flatMap(section=>section.rows).join('\n');
 assert.match(content,/Placas da ordem: ABC1D23/);
 assert.match(content,/Placas do cadastro atual: ABC1D23 \/ DEF4G56/);
 assert.match(content,/Chave Pix cadastrada no veículo: PIX DO VEÍCULO/);
 assert.match(content,/Cliente A • VENDA 7/);
 assert.match(content,/Frete CIF: Incluído na compra/);
 assert.match(content,/Resultado após frete: R\$\s6\.400,00/);
 assert.match(content,/compra\.pdf • VALIDADO/);
});

test('prévia reflete PDF e XML validados apesar da fase antiga da carga',async()=>{
 const {internalLoadPreviewData}=await import('../supabase/functions/order-communications/order-document.mjs');
 const c={fase:'AGUARDANDO NOTAS FISCAIS',nfPreenchimento:{numero:'123',conferenciaPendente:true}};
 const docs=['PDF NF','XML NF'].map(categoria=>({categoria,validationStatus:'VALIDADO'}));
 const preview=internalLoadPreviewData({c,sales:[],docs,os:'OS-000003'});
 assert(preview[0].rows.some(row=>row.includes('PDF e XML da NF-e validados')));
 assert(!preview[0].rows.some(row=>row.includes(c.fase)));
 assert(preview[1].rows.some(row=>row.includes('Conferência dos custos pendente')));
 const partial=internalLoadPreviewData({c,sales:[],docs:docs.slice(0,1),os:'OS-000003'});
 assert(partial[0].rows.some(row=>row.includes('falta XML NF')));
});
