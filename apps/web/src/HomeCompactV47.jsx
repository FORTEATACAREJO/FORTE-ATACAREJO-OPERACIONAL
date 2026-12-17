import React from 'react';
import {Icon} from './ForteUI.jsx';
import './workspace-navigation.css';
import './home-shortcuts.css';

export default function HomeCompactV47({navigation,canSell,canBuy,canAccess,onNavigate,onSale,onPurchase,data={},orderStages}){
 const allowed = (screen,action='visualizar') => canAccess ? canAccess(screen,action) : navigation.main.some(item=>item.id===screen||item.screens?.includes(screen));
 const canCreateOrder=allowed('comprasFornecedor','editar');
 const onNewOrder=canCreateOrder?(canBuy&&onPurchase?onPurchase:canSell?onSale:undefined):undefined;
 const summaries = [
  ...(allowed('painelUnicoVendas')?[{label:'Vendas em aberto',value:(data.vendas||[]).filter(x=>!['CONCLUIDA','CONCLUÍDA','CANCELADA','EXCLUIDA'].includes(x.status)).length,screen:'painelUnicoVendas',icon:'file'}]:[]),
  ...(allowed('painelCargas')?[{label:'Cargas cadastradas',value:(data.cargas||[]).length,screen:'painelCargas',icon:'truck'}]:[])
 ];
 const panels = navigation.main.filter(item=>item.id!=='home'&&!summaries.some(summary=>summary.screen===item.id));
 return <div className="forte-home">
  <div className="home-heading"><h2>Operações</h2></div>
  {orderStages}
  {onNewOrder&&<button type="button" className="home-new-order" onClick={onNewOrder}><Icon name="plus"/><b>Novo pedido</b></button>}
  {panels.length>0&&<section className="home-panels"><h3>Painéis de trabalho</h3><nav className="home-panel-links" aria-label="Painéis de trabalho">{panels.map(item=><button key={item.id} type="button" onClick={()=>onNavigate(item.id)}><Icon name={item.icon}/>{item.label}</button>)}</nav></section>}
  {summaries.length>0&&<section className="home-summary" aria-label="Resumo da operação">{summaries.map(item=><button key={item.screen} type="button" onClick={()=>onNavigate(item.screen)}><Icon name={item.icon}/><span><strong>{item.value}</strong><span>{item.label}</span></span><span aria-hidden="true">›</span></button>)}</section>}
 </div>;
}
