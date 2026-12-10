import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {test} from 'node:test';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';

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

test('home shortcut uses the existing purchases page and requires Master access', () => {
 assert.match(read('gestao-brand.js'), /LEGACY_PURCHASES_PATH = '\/pedidos-ft\.html'/);
 assert.ok(existsSync(new URL('../apps/web/pedidos-ft.html', import.meta.url)));
 assert.match(read('App.jsx'), /showPurchases=\{isMaster && canAccessTab\("comprasFornecedor"\)\}/);
 assert.match(read('HomeCompactV47.jsx'), /label:'Compras \/ Pedidos FT'.*href:LEGACY_PURCHASES_PATH/);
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

test('synthetic home and purchases views preserve local links and refuse unauthorized access', async () => {
 const bundle = await build({
  stdin: {
   contents: `
    import {createRoot} from 'react-dom/client';
    import Home from './apps/web/src/HomeCompactV47.jsx';
    import Purchases from './apps/web/src/PedidosFTApp.jsx';
    const {perfil, vendas} = window.fixture;
    const root = createRoot(document.getElementById('root'));
    if(location.pathname === '/') {
     root.render(<Home navigation={{main:[]}} showPurchases={perfil==='MASTER'&&vendas}
      canAccess={()=>false}/>);
    } else {
     root.render(<Purchases profile={{perfil}} grants={{vendas:{allowed:vendas}}}/>);
    }
   `,
   resolveDir: process.cwd(),
   loader: 'jsx',
  },
  bundle: true,
  jsx: 'automatic',
  format: 'iife',
  outfile: 'gestao-fixture.js',
  write: false,
  plugins: [{
   name: 'synthetic-purchases',
   setup(build) {
    build.onResolve({filter:/^\.\/supabase(?:\.js)?$/}, () => ({path:'supabase',namespace:'fixture'}));
    build.onResolve({filter:/^\.\/(OrdersWorkspace|RegistryCleanup)\.jsx$/}, () => ({path:'workspace',namespace:'fixture'}));
    build.onLoad({filter:/supabase/,namespace:'fixture'}, () => ({contents:`
     export const supabase = null;
     export const applyAuthUser = state => state;
     export const saveCloudState = () => { throw Error('Unexpected write'); };
     export async function loadCloudState() { window.loads++; return {}; }
    `}));
    build.onLoad({filter:/workspace/,namespace:'fixture'}, () => ({
     loader:'jsx',
     resolveDir: process.cwd(),
     contents:'export default function Workspace({homeLink}) { return <section data-fixture-workspace>{homeLink}</section>; }',
    }));
   },
  }],
 });
 const js = bundle.outputFiles.find(file=>file.path.endsWith('.js')).text;
 const css = bundle.outputFiles.find(file=>file.path.endsWith('.css')).text;
 assert.match(css, /@media \(max-width: 480px\)\s*\{\s*\.forte-home \.home-order-actions\s*\{\s*grid-template-columns: minmax\(0, 1fr\)/);
 assert.match(read('OrdersWorkspace.jsx'), /standalone&&tab==='dossie'&&!quickRegistry&&!busy&&homeLink/);
 assert.match(read('OrdersWorkspace.jsx'), /onClick=\{backFromEditor\}/);

 for (const [perfil,vendas] of [['MASTER',true],['ADMINISTRADOR',true],['MASTER',false]]) {
  const allowed = perfil==='MASTER'&&vendas;
  let path = '/';
  for (const viewingHome of [true,false,true]) {
   const dom = new JSDOM('<div id="root"></div>', {url:new URL(path,'https://gestao.fixture'),runScripts:'outside-only'});
   try {
    const {window} = dom;
    window.fixture = {perfil,vendas};
    window.loads = 0;
    window.eval(js);
    const document = window.document;
    const rendered = viewingHome ? '.forte-home' : allowed ? '[data-fixture-workspace]' : '[role=alert]';
    for(let i=0;i<100&&!document.querySelector(rendered);i++) await new Promise(resolve=>setTimeout(resolve,5));
    assert.ok(document.querySelector(rendered));
    if (viewingHome) {
     const shortcut = document.querySelector('nav[aria-label="Compras"] a');
     assert.equal(Boolean(shortcut),allowed);
     if(shortcut) {
      assert.match(shortcut.textContent,/Compras \/ Pedidos FT/);
      assert.equal(shortcut.origin,window.location.origin);
      assert.equal(shortcut.target,'');
     }
     path = shortcut?.pathname || '/pedidos-ft.html';
    } else {
     const back = document.querySelector('a[href="/"]');
     assert.equal(back.textContent,'Voltar ao início do Forte Gestão');
     assert.equal(back.origin,window.location.origin);
     assert.equal(window.loads,allowed?1:0);
     assert.equal(document.querySelectorAll('[data-fixture-workspace]').length,allowed?1:0);
     path = back.pathname;
    }
   } finally { dom.window.close(); }
  }
 }
});
