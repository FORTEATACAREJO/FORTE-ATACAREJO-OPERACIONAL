import {useRef,useState} from 'react';
import OrdersWorkspace from './OrdersWorkspace.jsx';
import {operationRows} from './operation-sheet-model.mjs';

const stages=[
 {id:'implantacao',name:'Implantação',action:'Marcar como implantado',done:'Implantado'},
 {id:'carregamento',name:'Carregamento',action:'Marcar como carregado',done:'Carregado'},
 {id:'faturamento',name:'Faturamento',action:'Marcar como faturado',done:'Faturado'},
 {id:'conferencia',name:'Conferência',action:'Marcar como conferido',done:'Conferido'},
 {id:'protocolo',name:'Protocolo',action:'Marcar como protocolado',done:'Protocolado'}
];

export default function HomeOrderStages({data,currentUser,canEdit,onCommit,onRefresh}){
 const [stage,setStage]=useState(null),[loadId,setLoadId]=useState('');
 const [feedback,setFeedback]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 const rows=operationRows(data).filter(row=>row.load&&row.load.status!=='CANCELADA'&&row.load.numeroOS);
 const selected=rows.find(row=>row.load.id===loadId)?.load;
 const completion=selected?.etapasConcluidas?.[stage?.id];

 function choose(next){
  setStage(stage===next?null:next);
  setLoadId('');
  setFeedback('');
 }

 async function complete(){
  if(lock.current||!selected||completion)return;
  lock.current=true;
  setBusy(true);
  setFeedback('');
  try{
   await onCommit({action:'OS_STAGE_COMPLETE',stage:stage.id,cargaId:selected.id,requestId:crypto.randomUUID()});
  }catch(error){
   setFeedback(error.message);
  }finally{
   lock.current=false;
   setBusy(false);
  }
 }

 return <>
  <nav className="home-order-stages" aria-label="Etapas da OS">
   {stages.map(item=><button key={item.id} type="button" aria-expanded={stage===item} disabled={busy} onClick={()=>choose(item)}>{item.name}</button>)}
  </nav>
  {stage&&<section className="card home-stage-panel" aria-label={stage.name}>
   {selected?<><h3>{stage.name} · {selected.numeroOS}</h3>
    <button type="button" className="secondary" disabled={busy} onClick={()=>{setLoadId('');setFeedback('');}}>Voltar às OS</button>
    {canEdit&&<OrdersWorkspace key={stage.id+selected.id} embedded data={data} currentUser={currentUser}
     focusCargaId={selected.id} operationStage={stage.id}
     initialTab={stage.id==='carregamento'?'ordem':'cargas'} onCommit={onCommit} onRefresh={onRefresh}/>}
    {feedback&&<p role="alert">{feedback}</p>}
    {completion?<p role="status"><strong>{stage.done}</strong> · {completion.usuario} · {new Date(completion.em).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</p>:
     canEdit&&<button type="button" className="home-stage-complete" disabled={busy} onClick={complete}>{busy?'Gravando…':stage.action}</button>}
   </>:<><h3>{stage.name}</h3>
    <ul>{rows.map(row=><li key={row.id}>
     <button type="button" onClick={()=>setLoadId(row.load.id)}>
      <strong>{row.load.numeroOS}</strong> {row.load.fornecedor}
      <small>{row.load.etapasConcluidas?.[stage.id]?stage.done:'Pendente'}</small>
     </button>
    </li>)}</ul>
    {!rows.length&&<p>Nenhuma OS disponível.</p>}
   </>}
  </section>}
 </>;
}
