import React from 'react';
import {Icon} from './ForteUI.jsx';
import './workspace-navigation.css';
import './home-shortcuts.css';

export default function HomeCompactV47({onNewOrder,orderStages}){
 return <div className="forte-home">
  <div className="home-heading">
   <h2>Operações</h2>
   {onNewOrder&&<button type="button" className="home-new-order" onClick={onNewOrder}><Icon name="plus"/>Novo pedido</button>}
  </div>
  {orderStages||<p>Abra o menu para acessar os módulos disponíveis.</p>}
 </div>;
}
