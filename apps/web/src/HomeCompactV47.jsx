import React,{cloneElement,isValidElement,useState} from 'react';
import {compareOperationalOS} from './implantation-intake.mjs';
import {Icon} from './ForteUI.jsx';
import {searchKey} from '../../../supabase/functions/orders-workflow/complements.mjs';
import './workspace-navigation.css';
import './home-shortcuts.css';

export default function HomeCompactV47({onNewOrder,orderStages,loads=[],onOpenLoad,onOpenLoads,shortcuts=[]}){
 const [query,setQuery]=useState('');
 const term=searchKey(query);
 const number=term.match(/^(?:os)?0*(\d+)$/)?.[1];
 const matches=onOpenLoad&&term?loads.filter(load=>[load.numeroOS,load.codigo,load.numeroPedidoFornecedor].some(value=>{
  const reference=searchKey(value);
  return reference.includes(term)||Boolean(number&&reference.match(/^(?:os)?0*(\d+)$/)?.[1]===number);
 })).sort(compareOperationalOS).slice(0,6):[];

 function openLoad(load,openOperationalLoad){
  setQuery('');
  if(!openOperationalLoad?.(load.id))onOpenLoad(load.id);
 }

 const loadPanel=openOperationalLoad=>(onOpenLoad||onOpenLoads)&&<section className="home-desktop-loads" aria-labelledby="home-load-shortcuts-title">
  <h3 id="home-load-shortcuts-title">OS e cargas</h3>
  <div className="home-desktop-load-actions">
   {onOpenLoad&&<form onSubmit={event=>{event.preventDefault();if(matches.length===1)openLoad(matches[0],openOperationalLoad);}}>
    <label htmlFor="home-load-search">Buscar OS registrada</label>
    <input id="home-load-search" type="search" value={query} onChange={event=>setQuery(event.target.value)}
     placeholder="Número da OS ou do pedido"/>
   </form>}
   {onOpenLoads&&<button type="button" className="home-open-loads" onClick={onOpenLoads}><Icon name="truck"/>Abrir painel de cargas</button>}
  </div>
  {onOpenLoad&&term&&(matches.length?<ul className="home-desktop-load-results">
   {matches.map(load=><li key={load.id}><button type="button" onClick={()=>openLoad(load,openOperationalLoad)}>
    <strong>{load.numeroOS||load.codigo||load.numeroPedidoFornecedor}</strong>
    <span>{[load.fornecedor||load.marca,load.motorista,load.fase].filter(Boolean).join(' · ')}</span>
   </button></li>)}
  </ul>:<p role="status">Nenhuma OS encontrada.</p>)}
 </section>;

 const renderHeading=search=><div className="home-heading">
   <h2>Operações</h2>
   {search}
   {onNewOrder&&<button type="button" className="home-new-order" onClick={onNewOrder}><Icon name="plus"/>Novo pedido</button>}
  </div>;
 const renderTools=openOperationalLoad=><>{loadPanel(openOperationalLoad)}
  {shortcuts.length>0&&<nav className="home-work-shortcuts" aria-label="Atalhos de trabalho">
   {shortcuts.map(({id,label,open})=><button key={id} type="button" onClick={open}>{label}</button>)}
  </nav>}</>;
 return <div className="forte-home">
  {isValidElement(orderStages)?cloneElement(orderStages,{renderHeading,renderTools}):<>
   {renderHeading()}
   {renderTools()}
   <p>Abra o menu para acessar os módulos disponíveis.</p>
  </>}
 </div>;
}
