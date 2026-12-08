const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

test('painel preserva acesso às solicitações e rotas locais sem publicar retornos', () => {
  const source = readFileSync(resolve(__dirname, '../apps/web/src/FreteRequestsPanel.jsx'), 'utf8');
  assert.match(source, /from\('fc_frete_solicitacoes'\)/);
  assert.match(source, /from\('forte_op_frete_rotas'\)/);
  assert.match(source, /data\.freteOperacao/);
  assert.match(source, /row\.numero_pedido_fornecedor/);
  assert.match(source, /Não foi possível consultar o histórico/);
  assert.match(source, /rpc\('fc_vincular_pedido_frete'/);
  assert.match(source, /result\?\.ok!==true\|\|!result\.numero_pedido_fornecedor/);
  assert.doesNotMatch(source, /\.invoke\(|setInterval\(/);
});
