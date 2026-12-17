import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyCustomerPdf,customerDocumentQueries,customerDocumentScope} from '../../../supabase/functions/gmail-central/customer-documents.mjs';

const issuer='11222333000181',payer='12345678909';
const state={
 unidades:[{id:'unit',cnpj:issuer}],
 cargas:[{id:'c',unidadeId:'unit',vendaIds:['item']},{id:'other',unidadeId:'unit'}],
 clientes:[{id:'client',nome:'Cliente Teste',razaoSocial:'Comércio do Cliente',nomeFantasia:'Loja Teste',cpf:payer}],
 vendas:[{id:'item',grupoPedidoId:'sale',numeroVenda:'VEN-2026-000001',clienteId:'client',cargaId:'c',
  criadoEm:'2026-12-16T16:00:00Z',status:'APROVADO',formaPagamento:'BOLETO'}]
};
const scope=customerDocumentScope(state,'c','sale');

test('customer Gmail search starts at the sale and rejects a sale from another OS',()=>{
 const [names,taxId]=customerDocumentQueries(scope);
 assert.match(names,/after:\d+.*"Comércio do Cliente".*"Comercio do Cliente".*"Cliente Teste".*"Loja Teste"/);
 assert.match(taxId,/"12345678909" "123\.456\.789-09"/);
 assert.doesNotMatch(names+' '+taxId,/VEN-2026|OS-/);
 assert.throws(()=>customerDocumentScope(state,'other','sale'),/venda ativa desta OS/);
 assert.throws(()=>customerDocumentScope({...state,vendas:[{...state.vendas[0],clienteId:'outro'}]},'c','sale'),/CPF\/CNPJ/);
});

test('DANFE must show the client as recipient and the unit as issuer',()=>{
 const base='352612'+issuer+'55001000000123100000123';
 let sum=0,weight=2;
 for(const digit of [...base].reverse()){sum+=Number(digit)*weight;weight=weight===9?2:weight+1;}
 const digit=11-sum%11;
 const key=base+(digit>=10?0:digit);
 const text='DANFE\nCHAVE DE ACESSO '+key+'\nDESTINATÁRIO / REMETENTE\nCliente Teste CPF 123.456.789-09\nFATURA';
 assert.equal(classifyCustomerPdf(text,scope)?.categoria,'NF VENDA PDF');
 assert.equal(classifyCustomerPdf(text,{...scope,payer:'11122233344'}),null);
 assert.equal(classifyCustomerPdf(text,{...scope,issuer:'99999999000199'}),null);
});

test('boleto must identify the payer and the Forte unit and must not be offered for Pix',()=>{
 const text='Beneficiário FORTe 11.222.333/0001-81\nPagador / Sacado Cliente 123. 456. 789 - 09\nAutenticação\n'+
  '00190.00009 01234.567897 23456.789173 6 37370000000100';
 const document=classifyCustomerPdf(text,scope);
 assert.equal(document?.categoria,'BOLETO CLIENTE');
 assert.equal(classifyCustomerPdf(text,{...scope,boleto:false}),null);
 assert.equal(classifyCustomerPdf(text.replace('123. 456. 789 - 09','111.222.333-44'),scope),null);
});
