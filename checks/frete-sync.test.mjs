import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = name => readFileSync(new URL('../apps/web/src/' + name, import.meta.url), 'utf8');

test('Frete não aciona os fluxos desativados nas entradas de pedidos e cadastros', () => {
  for (const file of ['App.jsx', 'DriverDirectory.jsx', 'OrdersWorkspace.jsx',
    'PedidosFTQuickRegistry.jsx', 'FreteRequestsPanel.jsx', 'supabase.js']) {
    assert.doesNotMatch(src(file), /action:\s*['"](?:IMPORT_DRIVERS|PUBLISH_FRETE|PAYMENT_SYNC|FREIGHT_RATES)['"]|\.invoke\(['"]sync-frete-(?:acceptances|drivers)|forte-frete\.onrender\.com/, file);
  }
  assert.match(src('supabase.js'), /return cloudStore\.load\(\)/);
  assert.doesNotMatch(src('legal-acceptance.js'), /forte-frete\.onrender\.com/);
});

test('pedidos mantêm seleção local, envio e conferência fiscal', () => {
  const orders = src('OrdersWorkspace.jsx');
  assert.match(orders, /from\('fc_frota_vinculos'\)/);
  assert.match(orders, /from\('fc_veiculos'\)/);
  assert.match(src('DriverDirectory.jsx'), /<OperationalDriverApproval\b/);
  assert.match(src('DriverDirectory.jsx'), /<DriverQuickSheet\b/);
  assert.match(src('DriverQuickSheet.jsx'), /fc_completar_ficha_caminhao/);
  assert.match(orders, /action:'SUPPLIER_SEND'/);
  assert.match(orders, /action:'DRIVER_SEND'/);
  assert.match(orders, /action:'OFFICIAL_CONFIRM'/);
  assert.match(orders, /action:'SUPPLIER_DOCS_SYNC'/);
  assert.match(orders, /onNavigate\('conferencia'\)/);
});

test('frete explícito preserva zero e evita a consulta legada quando FOB está em branco', () => {
  const orders = src('OrdersWorkspace.jsx');
  assert.match(orders, /disabled=\{lo\.modalidadeFrete!=='CIF'&&!String\(loading\.fretePorTon\?\?''\)\.trim\(\)\}/);
  assert.match(orders, /action:'FREIGHT_SAVE',cargaId:lo\.id,fretePorTon:lo\.modalidadeFrete==='CIF'\?0:loading\.fretePorTon/);
});
