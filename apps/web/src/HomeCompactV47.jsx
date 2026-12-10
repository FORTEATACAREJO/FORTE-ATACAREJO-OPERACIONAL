import {LEGACY_PURCHASES_PATH} from './gestao-brand.js';
import React from 'react';
import {Icon} from './ForteUI.jsx';
import './workspace-navigation.css';
import './home-shortcuts.css';

export default function HomeCompactV47({navigation,canSell,canBuy,showPurchases,canAccess,onNavigate,onSale,onPurchase,onBudget,onLoad,data={}}){
 const allowed = (screen,action='visualizar') => canAccess ? canAccess(screen,action) : navigation.main.some(item=>item.id===screen||item.screens?.includes(screen));
 const orderActions = [
  ...(canBuy&&allowed('comprasFornecedor','editar')?[{label:'Nova compra',description:'Pedido ao fornecedor',icon:'box',onClick:onPurchase,tone:'purchase'}]:[]),
  ...(canSell&&allowed('comprasFornecedor','editar')?[{label:'Nova venda',description:'Pedido do cliente',icon:'plus',onClick:onSale,tone:'sale'}]:[])
 ];
 const shortcuts = [
  ...(canSell&&allowed('balcao','editar')&&onBudget?[{label:'Novo orçamento',description:'Preparar cotação',icon:'file',onClick:onBudget}]:[]),
  ...(allowed('planejamento','editar')&&onLoad?[{label:'Nova carga',description:'Planejar carregamento',icon:'truck',onClick:onLoad}]:[])
 ];
 const summaries = [
  ...(allowed('painelUnicoVendas')?[{label:'Vendas em aberto',value:(data.vendas||[]).filter(x=>!['CONCLUIDA','CONCLUÍDA','CANCELADA','EXCLUIDA'].includes(x.status)).length,screen:'painelUnicoVendas',icon:'file'}]:[]),
  ...(allowed('painelCargas')?[{label:'Cargas cadastradas',value:(data.cargas||[]).length,screen:'painelCargas',icon:'truck'}]:[])
 ];
 const panels = navigation.main.filter(item=>item.id!=='home'&&!summaries.some(summary=>summary.screen===item.id));
 function renderShortcut(item){
  const className=`home-shortcut ${item.tone||''}`;
  const content=<><span className="home-shortcut-icon"><Icon name={item.icon}/></span><span className="home-shortcut-copy"><b>{item.label}</b><small>{item.description}</small></span></>;
  return item.href
   ? <a key={item.label} className={className} href={item.href}>{content}</a>
   : <button key={item.label} type="button" className={className} onClick={item.onClick}>{content}</button>;
 }
 return <div className="forte-home">
  <div className="home-heading"><h2>Operações</h2></div>
  {showPurchases&&<nav className="home-order-actions" aria-label="Compras">
   {renderShortcut({label:'Compras',description:'Pedidos e cargas',icon:'box',href:LEGACY_PURCHASES_PATH,tone:'purchase'})}
  </nav>}
  {orderActions.length>0&&<nav className="home-order-actions" aria-label="Criar pedido">{orderActions.map(renderShortcut)}</nav>}
  <nav className="home-shortcuts" aria-label="Atalhos principais">{shortcuts.map(renderShortcut)}</nav>
  {panels.length>0&&<section className="home-panels"><h3>Painéis de trabalho</h3><nav className="home-panel-links" aria-label="Painéis de trabalho">{panels.map(item=><button key={item.id} type="button" onClick={()=>onNavigate(item.id)}><Icon name={item.icon}/>{showPurchases&&item.id==='painelCompras'?'Painel de compras':item.label}</button>)}</nav></section>}
  {summaries.length>0&&<section className="home-summary" aria-label="Resumo da operação">{summaries.map(item=><button key={item.screen} type="button" onClick={()=>onNavigate(item.screen)}><Icon name={item.icon}/><span><strong>{item.value}</strong><span>{item.label}</span></span><span aria-hidden="true">›</span></button>)}</section>}
 </div>;
}
