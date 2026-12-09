import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ordersForUnit} from '../apps/web/src/orders-unit-scope.mjs';

test('separa Matriz MG e Filial GO pelo cadastro da unidade', () => {
  const matriz = {id: 'mg', unidadeId: 'u1', destino: 'GO'};
  const filial = {id: 'go', unidadeId: 'u2', destino: 'MG'};
  const legado = {id: 'legado', destino: 'MG'};
  const registros = Object.freeze([matriz, filial, legado]);

  assert.deepEqual(ordersForUnit(registros, 'u1'), [matriz]);
  assert.deepEqual(ordersForUnit(registros, 'u2'), [filial]);
  assert.deepEqual(ordersForUnit(registros), registros);
  assert.deepEqual(ordersForUnit(undefined, 'u1'), []);
});
