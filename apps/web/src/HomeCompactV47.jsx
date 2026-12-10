import {LEGACY_PURCHASES_PATH} from './gestao-brand.js';
import React from 'react';
import {Icon} from './ForteUI.jsx';
import './workspace-navigation.css';
import './home-shortcuts.css';

export const CENTRAL_FORTE_URL = 'https://site-forte-atacarejo.onrender.com/central.html';

export default function HomeCompactV47({navigation,canSell,canBuy,showPurchases,canAccess,onNavigate,onSale,onPurchase,onBudget,onLoad,unread=0,data={}}){
 const allowed = (screen,action='visualizar') => canAccess ? canAccess(screen,action) : navigation.main.some(item=>item.id===screen||item.screens?.includes(screen));
 const orderActions = [
  ...(canBuy&&allowed('comprasFornecedor','editar')?[{label:'Nova compra',description:'Pedido ao fornecedor',icon:'box',onClick:onPurchase,tone:'purchase'}]:[]),
  ...(canSell&&allowed('comprasFornecedor','editar')?[{label:'Nova venda',description:'Pedido do cliente',icon:'plus',onClick:onSale,tone:'sale'}]:[])
 ];
 const shortcuts = [
  {label:'Central Forte',description:'Outros sistemas FORTE',icon:'grid',href:CENTRAL_FORTE_URL,tone:'central'},
  ...(allowed('whatsapp')?[{label:'WhatsApp',description:'Mensagens e respostas',icon:'chat',onClick:()=>onNavigate('whatsapp'),tone:'whatsapp',badge:unread}]:[]),
  ...(canSell&&allowed('balcao','editar')?[{label:'Venda balcão',description:'Caixa e venda rápida',icon:'money',onClick:()=>onNavigate('balcao')},...(onBudget?[{label:'Novo orçamento',description:'Preparar cotação',icon:'file',onClick:onBudget}]:[])]:[]),
  ...(allowed('planejamento','editar')&&onLoad?[{label:'Nova carga',description:'Planejar carregamento',icon:'truck',onClick:onLoad}]:[]),
  ...(allowed('paletes')?[{label:'Pallets',description:'Conferir e distribuir',icon:'box',onClick:()=>onNavigate('paletes')}]:[])
 ];
 const summaries = [
  ...(allowed('painelUnicoVendas')?[{label:'Vendas em aberto',value:(data.vendas||[]).filter(x=>!['CONCLUIDA','CONCLUÍDA','CANCELADA','EXCLUIDA'].includes(x.status)).length,screen:'painelUnicoVendas',icon:'file'}]:[]),
  ...(allowed('painelCargas')?[{label:'Cargas cadastradas',value:(data.cargas||[]).length,screen:'painelCargas',icon:'truck'}]:[])
 ];
 function renderShortcut(item){
  const className=`home-shortcut ${item.tone||''}`;
  const content=<><span className="home-shortcut-icon"><Icon name={item.icon}/></span><span className="home-shortcut-copy"><b>{item.label}</b><small>{item.description}</small></span>{item.badge>0&&<span className="home-unread" aria-label={`${item.badge} mensagens não lidas`}>{item.badge>99?'99+':item.badge}</span>}</>;
  return item.href
   ? <a key={item.label} className={className} href={item.href}>{content}</a>
   : <button key={item.label} type="button" className={className} onClick={item.onClick}>{content}</button>;
 }
 return <div className="forte-home">
  <div className="home-heading"><h2>Operações</h2></div>
  {showPurchases&&<nav className="home-order-actions" aria-label="Compras">
   {renderShortcut({label:'Compras / Pedidos FT',description:'Pedidos e cargas',icon:'box',href:LEGACY_PURCHASES_PATH,tone:'purchase'})}
  </nav>}
  {orderActions.length>0&&<nav className="home-order-actions" aria-label="Criar pedido">{orderActions.map(renderShortcut)}</nav>}
  <nav className="home-shortcuts" aria-label="Atalhos principais">{shortcuts.map(renderShortcut)}</nav>
  {navigation.main.length>1&&<section className="home-panels"><h3>Painéis de trabalho</h3><nav className="home-panel-links" aria-label="Painéis de trabalho">{navigation.main.filter(item=>item.id!=='home').map(item=><button key={item.id} type="button" onClick={()=>onNavigate(item.id)}><Icon name={item.icon}/>{item.label}</button>)}</nav></section>}
  {summaries.length>0&&<section className="home-summary" aria-label="Resumo da operação">{summaries.map(item=><button key={item.screen} type="button" onClick={()=>onNavigate(item.screen)}><Icon name={item.icon}/><span><strong>{item.value}</strong><span>{item.label}</span></span><span aria-hidden="true">›</span></button>)}</section>}
 </div>;
}
