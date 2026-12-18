import {test} from 'node:test';
import assert from 'node:assert/strict';
import {supplierDocumentPlan,attachFiscalTransport,matchCustomerAttachment} from '../../../supabase/functions/gmail-central/automatic-os-documents.mjs';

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

test('retorno Votorantim extrai produto, quantidade SAP e prazo sem converter 800 sacos em 800 mil',async()=>{
 const {votorantimPurchaseDetails}=await import('../../../supabase/functions/gmail-central/supplier-intake.mjs');
 const result=votorantimPurchaseDetails('Seu pedido foi gerado em 18.12.2026. Item 000001 Quantidade: 800,000 S50. Descrição do Produto: CIMENTO TODAS AS OBRAS TOCANTINS 50 KG. Condição de Pagamento: 10 DDL. Entrega por: VCB - FABRICA SOBRADINHO. Incoterms: FOB');
 assert.equal(result.qtd,800);
 assert.equal(result.itensRecebidos[0].produto,'CIMENTO TODAS AS OBRAS TOCANTINS 50 KG');
 assert.equal(result.prazoRecebido,10);
 assert.equal(result.freteRecebido,'FOB');
});
