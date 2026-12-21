import {test} from 'node:test';
import assert from 'node:assert/strict';
import {supplierDocumentPlan,attachFiscalTransport,matchCustomerAttachment,reservationFiscalDriver,reservationInvoiceFields} from '../../../supabase/functions/gmail-central/automatic-os-documents.mjs';
import {supplierInvoiceValueDifference,supplierInvoiceValueWarning} from '../../../supabase/functions/gmail-central/supplier-invoice-preview.mjs';

test('NF e boleto entram na OS aberta e a placa vincula somente o motorista inequívoco',()=>{
 const load={id:'c',fornecedorId:'f',unidadeId:'u',numeroOS:'OS-000014'};
 const state={cargas:[load],fornecedores:[{id:'f',cnpj:'11111111000191'}],unidades:[{id:'u',cnpj:'22222222000191'}],
  motoristas:[{id:'m',nome:'Motorista Teste'}]};
 const xml={id:'x',kind:'XML_NFE',allowed:true,dossier_id:'d',metadata:{key:'1'.repeat(44),issuer_cnpj:'11111111000191',
  recipient_cnpj:'22222222000191',order_references:['OS-000014'],protocol:{status:'100'},vehicle_plate:'ABC1D23',installments:[{due:'2026-12-30',amount_cents:2000}]}};
 const boleto={id:'b',kind:'BOLETO',allowed:true,dossier_id:'d',metadata:{valid:true,payer_cnpj:'22222222000191',due:'2026-12-30',amount_cents:2000}};
 const wrong={...boleto,id:'wrong',metadata:{...boleto.metadata,amount_cents:2100}};
 const plan=supplierDocumentPlan(state,load,[xml],[xml,boleto,wrong]);
 assert.deepEqual(plan.documents.map(x=>x.categoria),['XML NF','BOLETO FORNECEDOR']);
 const vehicle={id:'v',linkId:'l',motoristaId:'m',placa:'ABC1D23'};
 assert.equal(attachFiscalTransport(state,load,plan.transport,[vehicle,vehicle],'2026-12-18'),false);
 assert.equal(attachFiscalTransport(state,load,plan.transport,[vehicle],'2026-12-18'),true);
 assert.equal(load.motoristaId,'m');
 assert.equal(load.ordemRevisadaEm,undefined);
 assert.equal(attachFiscalTransport(state,load,plan.transport,[vehicle],'2026-12-18'),false);
 assert.deepEqual(supplierDocumentPlan(state,{...load,etapasConcluidas:{conferencia:{}}},[xml],[xml,boleto]).documents,[]);
});

test('NF-e grava o motorista previsto e só vincula para expedição após aprovação',()=>{
 const driver={id:'m',nome:'Motorista Teste',ativo:false,statusCadastro:'PENDENTE_DOCUMENTOS'};
 const state={motoristas:[driver]};
 const fleet=[{placa:'ABC1D23',motoristaId:'m',id:'v'}];
 const load={numeroOS:'OS-000009'};
 const transport={placa:'ABC1D23',sourceId:'nf'};
 assert.deepEqual(reservationFiscalDriver(state,load,transport.placa,fleet),
  {plannedId:'m',name:'Motorista Teste',plate:'ABC1D23',requiresReview:true});
 assert.equal(attachFiscalTransport(state,load,transport,fleet,'2026-12-20'),true);
 assert.deepEqual(load.motoristaPrevisto,{motoristaId:'m',nome:'Motorista Teste',placa:'ABC1D23'});
 assert.equal(attachFiscalTransport(state,load,transport,fleet,'2026-12-20'),false);
 assert.equal(load.motoristaId,undefined);
 assert.equal(reservationFiscalDriver(state,load,transport.placa,[...fleet,...fleet]),undefined);
 assert.equal(reservationFiscalDriver(state,{...load,placa:'ABC1D24'},transport.placa,fleet),undefined);
 Object.assign(driver,{ativo:true,statusCadastro:'APROVADO'});
 assert.deepEqual(reservationFiscalDriver(state,load,transport.placa,fleet),
  {id:'m',name:'Motorista Teste',vehicleId:'v',plate:'ABC1D23'});
 assert.equal(attachFiscalTransport(state,load,transport,fleet,'2026-12-20'),true);
 assert.equal(load.motoristaId,'m');
 assert.equal(load.motoristaPrevisto,undefined);
});

test('NF-e preenche CNPJ comprador e os prazos a partir da emissão e dos vencimentos oficiais',()=>{
 const invoice={metadata:{recipient_cnpj:'11111111000191',issued_at:'2026-12-16T16:28:35-03:00',
  installments:[{due:'2026-12-30'},{due:'2027-01-06'}]}};
 assert.deepEqual(reservationInvoiceFields([invoice]),{buyerCnpj:'11111111000191',payment:{
  term:'14/21 dias',dataBasePagamento:'2026-12-16',
  vencimentosPagamento:[{dias:14,vencimento:'2026-12-30'},{dias:21,vencimento:'2027-01-06'}]
 }});
 const incomplete={metadata:{...invoice.metadata,installments:[{due:'2026-13-30'}]}};
 assert.equal(reservationInvoiceFields([incomplete]).payment,undefined);
 assert.equal(reservationInvoiceFields([invoice,incomplete]).payment,undefined);
 assert.equal(reservationInvoiceFields([{metadata:{...invoice.metadata,installments:[]}}]).payment,undefined);
 assert.deepEqual(reservationInvoiceFields([]),{});
});

test('aviso compara o total fiscal ao combinado em centavos e informa a direção da diferença',()=>{
 const lines=[{qtd:450,custoUnitario:25},{qtd:440,custoUnitario:30}];
 const difference=supplierInvoiceValueDifference(2465107,lines);
 assert.deepEqual(difference,{combinadoCentavos:2445000,fiscalCentavos:2465107,diferencaCentavos:20107});
 assert.match(supplierInvoiceValueWarning(difference),/24\.450,00.*24\.651,07.*201,07 a mais/);
 assert.match(supplierInvoiceValueWarning(supplierInvoiceValueDifference(2444999,lines)),/0,01 a menos/);
 assert.equal(supplierInvoiceValueDifference(2445000,lines),null);
 assert.equal(supplierInvoiceValueDifference(2465107,[...lines,{qtd:10}]),null);
 assert.equal(supplierInvoiceValueDifference(undefined,lines),null);
 assert.equal(reservationInvoiceFields([{metadata:{total_cents:2465107}},{metadata:{total_cents:100}}]).totalFiscalCentavos,2465207);
});

test('boleto de cliente só é incorporado com venda inequívoca e identificação do cliente e da unidade',()=>{
 const pdf='Beneficiário FORTE 11.222.333/0001-81\nPagador / Sacado Cliente 123.456.789-09\nAutenticação\n'+
  '00190.00009 01234.567897 23456.789173 6 37370000000100';
 const sale={numero:'VEN-2026-000009',total:100,scope:{issuer:'11222333000181',payer:'12345678909',boleto:true,created:100}};
 const another={...sale,numero:'VEN-2026-000010'};
 assert.equal(matchCustomerAttachment([sale,another],pdf,'Boleto de cliente',101),null);
 assert.equal(matchCustomerAttachment([sale,another],pdf,'Boleto VEN-2026-000009',101).sale,sale);
 assert.equal(matchCustomerAttachment([sale],pdf,'Boleto de cliente',101).doc.categoria,'BOLETO CLIENTE');
 assert.equal(matchCustomerAttachment([{...sale,total:200}],pdf,'Boleto de cliente',101),null);
 assert.equal(matchCustomerAttachment([sale],pdf,'Boleto de cliente',99),null);
});

test('OS nas instruções do boleto identifica a venda correta, inclusive com duas vias e zeros à esquerda',()=>{
 const line='00190.00009 01234.567897 23456.789173 6 37370000000100';
 const copy='RECIBO DO PAGADOR\nBeneficiário FORTE 11.222.333/0001-81\n'+
  'INSTRUÇÕES DE RESPONSABILIDADE DO BENEFICIÁRIO\nOS 000015\n'+
  'Pagador: Cliente 123.456.789-09\nAutenticação\n'+line;
 const pdf=copy+'\n'+copy.replace('OS 000015','OS-15');
 const sale={numero:'VEN-2026-000009',total:100,
  scope:{os:'15',issuer:'11222333000181',payer:'12345678909',boleto:true,created:100}};
 const another={...sale,numero:'VEN-2026-000010',scope:{...sale.scope,os:'16'}};
 assert.equal(matchCustomerAttachment([sale,another],pdf,'Boleto',101).sale,sale);
 assert.equal(matchCustomerAttachment([sale],pdf,'Boleto',101).doc.referenciaOS,'15');
 assert.equal(matchCustomerAttachment([another],pdf,'Boleto',101),null);
 assert.equal(matchCustomerAttachment([sale,another],pdf+'\nOS 16','Boleto',101),null);
 assert.equal(matchCustomerAttachment([sale,another],pdf,'Boleto VEN-2026-000010',101),null);
 assert.equal(matchCustomerAttachment([sale,{...sale,numero:'VEN-2026-000011'}],pdf,'Boleto',101),null);
 assert.equal(matchCustomerAttachment([{...sale,total:200}],pdf,'Boleto',101),null);
 const installment={...sale,total:200,bills:[{valor:1,vencimento:'2026-12-28'}]};
 assert.equal(matchCustomerAttachment([installment],pdf+'\nVencimento 28/12/2026','Boleto',101).sale,installment);
});

test('retorno Votorantim extrai produto, quantidade SAP e prazo sem converter 800 sacos em 800 mil',async()=>{
 const {votorantimPurchaseDetails}=await import('../../../supabase/functions/gmail-central/supplier-intake.mjs');
 const result=votorantimPurchaseDetails('Seu pedido foi gerado em 18.12.2026. Item 000001 Quantidade: 800,000 S50. Descrição do Produto: CIMENTO TODAS AS OBRAS TOCANTINS 50 KG. Condição de Pagamento: 10 DDL. Entrega por: VCB - FABRICA SOBRADINHO. Incoterms: FOB');
 assert.equal(result.qtd,800);
 assert.equal(result.itensRecebidos[0].produto,'CIMENTO TODAS AS OBRAS TOCANTINS 50 KG');
 assert.equal(result.prazoRecebido,10);
 assert.equal(result.freteRecebido,'FOB');
});
