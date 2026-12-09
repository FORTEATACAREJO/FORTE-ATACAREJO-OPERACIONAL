import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {test} from 'node:test';

const read = file => readFileSync(new URL('../apps/web/src/' + file, import.meta.url), 'utf8');

test('shared identity is applied by both entries and uses an existing icon', () => {
 const brand = read('gestao-brand.js');
 assert.match(brand, /GESTAO_NAME = 'FORTE GESTÃO'/);
 const icon = brand.match(/GESTAO_ICON = '([^']+)'/)[1];
 assert.ok(existsSync(new URL('../apps/web/public' + icon, import.meta.url)));
 assert.match(read('main.jsx'), /document.title=GESTAO_NAME/);
 assert.match(read('pedidos-ft-main.jsx'), /document.title=PURCHASES_TITLE/);
 for (const entry of ['main.jsx', 'pedidos-ft-main.jsx']) {
  assert.match(read(entry), /title:GESTAO_NAME,icon:GESTAO_ICON/);
 }
});

test('mobile shortcut uses the existing purchases page and requires Master access', () => {
 assert.match(read('gestao-brand.js'), /LEGACY_PURCHASES_PATH = '\/pedidos-ft\.html'/);
 assert.ok(existsSync(new URL('../apps/web/pedidos-ft.html', import.meta.url)));
 assert.match(read('App.jsx'), /showMobilePurchases=\{isMaster && canAccessTab\("comprasFornecedor"\)\}/);
 assert.match(read('HomeCompactV47.jsx'), /showMobilePurchases\?\[\{label:'Compras no celular'.*href:LEGACY_PURCHASES_PATH/);
 assert.match(read('PedidosFTApp.jsx'), /profile\.perfil==='MASTER'&&grants\.vendas\?\.allowed/);
});

test('branding preserves the purchases invitation and compact admin behavior', () => {
 const entry = read('pedidos-ft-main.jsx');
 assert.match(entry, /startAccess\(\{client:supabase,app:'vendas',.*purchasesAccess:true/);
 assert.match(entry, /<AuthGate .*renderWorkspace=\{scope=><PedidosFTApp/);
 const access = read('access-standard.js');
 assert.match(access, /genericInvitation\|\|\(purchasesAccess&&invitationParams\.get\("cadastro"\)==="1"\)/);
 assert.match(access, /const compact=purchasesAccess&&typeof HTMLDialogElement/);
});
