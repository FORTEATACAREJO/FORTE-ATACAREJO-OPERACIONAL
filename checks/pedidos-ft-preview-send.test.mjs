import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const operations = readFileSync(new URL('../apps/web/src/OrderOperations.jsx', import.meta.url), 'utf8');
const workspace = readFileSync(new URL('../apps/web/src/OrdersWorkspace.jsx', import.meta.url), 'utf8');

test('Pedidos FT exige prévia e confirmação explícita em um único botão de envio', () => {
 const component = operations.slice(operations.indexOf('export function ReviewedPDFSend('));
 assert.doesNotMatch(component, /Marcar como conferido|setReviewed/);
 assert.match(component, /disabled=\{!url\|\|busy\|\|working\|\|!!blocked\}/);
 assert.match(component, /onClick=\{\(\)=>perform\(async\(\)=>setStatus\(await onSend\(previewAt\.current,reviewToken\.current\)\)\)\}/);
 assert.match(component, /Conferi — /);
});

test('confirmar o PDF do fornecedor registra a conferência antes de enfileirar o envio', () => {
 assert.match(workspace, /if\(!driver\)await run\(\{action:'SUPPLIER_PREVIEW',id:order\.id\}\);\s*const queued=await run\(driver\?\{action:'DRIVER_SEND'[^\n]*:\{action:'SUPPLIER_SEND'/);
 assert.match(workspace, /onSend=\{\(\)=>sendBusiness\(order,false,channel\)\} busy=\{busy\} blocked=\{blocked\}/);
 assert.match(workspace, /key=\{JSON\.stringify\(\[purchaseSnapshot\(order\),order\.revisao,order\.numeroPedidoFornecedor,channel,email,phone\]\)\}/);
});
