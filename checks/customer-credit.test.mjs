import test from 'node:test';
import assert from 'node:assert/strict';
import {withCustomerCredit} from '../apps/web/src/customer-credit.mjs';
test('Crédito inicial de 50 mil permite ajuste individual, inclusive para zero',()=>{
 const original={id:'cliente',condicaoPagamento:'7/14/21/28'};
 const initial=withCustomerCredit(original);
 assert.equal(initial.limiteCredito,50000);
 for(const value of ['0','12500.75','100000']){
  const changed=withCustomerCredit({...initial,limiteCredito:value});
  assert.equal(withCustomerCredit(changed).limiteCredito,Number(value));
  assert.equal(changed.condicaoPagamento,original.condicaoPagamento);
 }
 assert.equal(initial.limiteCredito,50000);
 for(const value of ['',-1,'x',1.111])assert.throws(()=>withCustomerCredit({limiteCredito:value}));
});
