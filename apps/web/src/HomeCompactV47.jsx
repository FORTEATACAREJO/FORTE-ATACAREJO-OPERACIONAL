import React,{cloneElement,isValidElement} from 'react';
import {Icon} from './ForteUI.jsx';
import './workspace-navigation.css';
import './home-shortcuts.css';

export default function HomeCompactV47({onNewOrder,orderStages}){
 const renderHeading=search=><div className="home-heading">
   <h2>Operações</h2>
   {search}
   {onNewOrder&&<button type="button" className="home-new-order" onClick={onNewOrder}><Icon name="plus"/>Novo pedido</button>}
  </div>;
 return <div className="forte-home">
  {isValidElement(orderStages)?cloneElement(orderStages,{renderHeading}):<>
   {renderHeading()}
   <p>Abra o menu para acessar os módulos disponíveis.</p>
  </>}
 </div>;
}
