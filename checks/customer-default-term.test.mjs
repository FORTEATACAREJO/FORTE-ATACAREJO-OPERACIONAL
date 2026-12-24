import test from 'node:test';
import assert from 'node:assert/strict';
import {customerDefaultTerm,customerTermText,withCustomerTerm} from '../apps/web/src/supplier-terms-selection.mjs';
import {paymentDays} from '../supabase/functions/orders-workflow/supplier-payment-terms.mjs';
test('Carteira sugere quatro vencimentos e a negociação da venda é independente',()=>{
 const client=withCustomerTerm({nome:'Cliente',prazosPagamento:['14 dias']});
 assert.equal(customerDefaultTerm(client),'7/14/21/28');
 assert.deepEqual(paymentDays(client.condicaoPagamento),[7,14,21,28]);
 assert(client.prazosPagamento.includes('14 dias'));
 assert.equal(customerTermText('10 20 30'),'10/20/30');
 assert.equal(customerTermText('7, 14, 21 dias'),'7/14/21');
 assert.equal(customerTermText('À vista'),'À VISTA');
 assert.equal(customerDefaultTerm(client),'7/14/21/28');
 assert.equal(withCustomerTerm({...client,condicaoPagamento:'12 dias'}).condicaoPagamento,'12');
 assert.equal(customerDefaultTerm({condicaoPagamento:'  '}),'7/14/21/28');
});
