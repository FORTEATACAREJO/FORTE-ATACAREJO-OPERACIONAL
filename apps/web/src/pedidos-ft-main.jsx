import {createRoot} from 'react-dom/client';
import AuthGate from './AuthGate.jsx';
import PedidosFTApp from './PedidosFTApp.jsx';
import {GESTAO_NAME,GESTAO_ICON,PURCHASES_TITLE} from './gestao-brand.js';
import {startAccess} from './access-standard.js';
import {supabase} from './supabase.js';
import {initMonitoring,reactErrorOptions} from './monitoring.js';
import './styles.css';
import './App.css';
import './forte-ui.css';
import './pedidos-ft-standalone.css';

document.title=PURCHASES_TITLE;
initMonitoring();
const content=document.getElementById('root');
if(supabase){
 startAccess({client:supabase,app:'vendas',title:GESTAO_NAME,icon:GESTAO_ICON,purchasesAccess:true,content}).ready.then(()=>{
  createRoot(content,reactErrorOptions).render(
   <AuthGate title={PURCHASES_TITLE} renderWorkspace={scope=><PedidosFTApp {...scope}/>}/>
  );
 });
}else content.textContent='Conexão do módulo de compras indisponível.';
if('serviceWorker' in navigator&&import.meta.env.PROD){
 window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(console.error));
}
