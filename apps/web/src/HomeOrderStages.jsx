import OSGmailDocuments,{PalletGmailSearch} from './OSGmailDocuments.jsx';
import {useEffect,useRef,useState} from 'react';
import {
 MAX_PROTOCOL_LOADS,MAX_PROTOCOL_NOTE,billingStagePending,loadingStagePending,pendingOSStage,protocolLoadSummary,protocolStagePending
} from '../../../supabase/functions/orders-workflow/os-stages.mjs';
import {loadSaleProducts} from '../../../supabase/functions/orders-workflow/load-sale-products.mjs';
import {paymentInputs} from '../../../supabase/functions/orders-workflow/payment-conference.mjs';
import {isOwnWarehouseDestination} from '../../../supabase/functions/orders-workflow/warehouse-invoice-cost.mjs';
import OrdersWorkspace,{PrintOSDocuments} from './OrdersWorkspace.jsx';
import {compareOperationalOS,implantationIntake} from './implantation-intake.mjs';
import {supabase} from './supabase';
import {operationRows} from './operation-sheet-model.mjs';
import {buildPedidosFTDossier} from './pedidos-ft-model.mjs';
import {protocolLoadDate,protocolPDF} from './os-protocol-pdf.mjs';
import {supplierInvoiceValueWarning} from '../../../supabase/functions/gmail-central/supplier-invoice-preview.mjs';

const moeda=centavos=>centavos==null?'A conferir':(centavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

function PaymentReview({review}){
 return <section aria-label="Resultado da conferência de pagamentos">
  {review.vendas.map(venda=><div className="ow-record" key={venda.id}>
   <strong>{venda.cliente} · {venda.numero}</strong>
   <p>Venda {moeda(venda.total)} · Documentado na OS {moeda(venda.documentado??(venda.recebido+(venda.boleto?venda.aberto:0)))}</p>
   <p>Recebido {moeda(venda.recebido)} · Boletos emitidos {moeda(venda.emitido)} · Boletos em aberto {moeda(venda.aberto)}</p>
  </div>)}
  {review.documentos.length>0&&<details>
   <summary>Números e valores dos documentos</summary>
   <ul>{review.documentos.map(doc=><li key={doc.documentoId}>
    {doc.arquivo} · {moeda(doc.valorCentavos)} · {doc.reference||'Número a conferir'}
   </li>)}</ul>
  </details>}
  {review.pendencias.length>0?<ul>{review.pendencias.map(issue=><li key={issue}>{issue}</li>)}</ul>:
   <p role="status">Valores conferem. Revise os originais e toque em Conferido para gravar os números.</p>}
 </section>;
}

const deliveredStage={id:'entregueElaine',name:'Entregue/Elaine'};
const stages=[
 {id:'implantacao',name:'Implantação',action:'Implantado'},
 {id:'carregamento',name:'Carregamento',action:'Carregado'},
 {id:'faturamento',name:'Faturamento',action:'Faturado'},
 {id:'conferencia',name:'Conferência',action:'Conferido'},
 {id:'protocolo',name:'Protocolo'},
 deliveredStage
];

const editSections=[
 {id:'implantacao',name:'Implantação',tab:'cargas'},
 {id:'carregamento',name:'Carregamento',tab:'ordem'},
 {id:'faturamento',name:'Faturamento',tab:'cargas'},
 {id:'conferencia',name:'Conferência',tab:'cargas'},
];

const finishOSEditActions=new Set([
 'SUPPLIER_EDIT','LOAD_LOGISTICS_CORRECT','LOAD_SHIPMENT','LOADING_SAVE','SALE_PAYMENT_EDIT','FREIGHT_SAVE',
]);

export default function HomeOrderStages({data,currentUser,canEdit,onCommit,onRefresh,onSaveRegistry,renderHeading,renderTools}){
 const [stage,setStage]=useState(stages[0]),[loadId,setLoadId]=useState('');
 const [openOverview,setOpenOverview]=useState(true);
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [picked,setPicked]=useState([]),[note,setNote]=useState('');
 const [handoff,setHandoff]=useState(null);
 const [editingOS,setEditingOS]=useState(null);
 const [implantationSale,setImplantationSale]=useState(null);
 const [implantationCustomer,setImplantationCustomer]=useState(null);
 const lock=useRef(false),pendingRequest=useRef(null);
 const stageHeading=useRef(null),focusSearchedLoad=useRef(false);
 useEffect(()=>{
  if(!focusSearchedLoad.current||!loadId)return;
  focusSearchedLoad.current=false;
  stageHeading.current?.focus();
 },[loadId,stage]);
 const intakeLock=useRef(false),refreshIntake=useRef(null),intakeManual=useRef(false);
 const [intakeBusy,setIntakeBusy]=useState(false),[intakeNotice,setIntakeNotice]=useState('');
 const [customerMailbox,setCustomerMailbox]=useState(null);
 const [fiscalCards,setFiscalCards]=useState({});
 const [fiscalUnavailable,setFiscalUnavailable]=useState(false);
 const canPrint=String(currentUser?.perfil||'').toUpperCase()==='MASTER';
 const canSync=!!supabase&&['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil);
 const loads=operationRows(data).map(row=>row.load).filter(load=>load?.numeroOS&&load.status!=='CANCELADA').sort(compareOperationalOS);
 const queues=Object.fromEntries(stages.map(({id})=>[id,[]]));
 for(const load of loads){
  const queue=load.etapasConcluidas?.protocolo?deliveredStage.id:pendingOSStage(load);
  if(queue)queues[queue].push(load);
 }
 const rows=stage?queues[stage.id]:[];
 const editLoad=editingOS&&loads.find(load=>load.id===editingOS.cargaId);
 const editSection=editingOS&&editSections.find(item=>item.id===editingOS.section);
 const selected=rows.find(load=>load.id===loadId);
 const linkedSales=selected?buildPedidosFTDossier(data,selected.id)?.sales||[]:[];
 const saleGroups=[...new Map(linkedSales.map(sale=>[sale.grupoPedidoId||sale.id,sale])).values()];
 const plannedIds=selected?.clientesDestinoIds??[selected?.clienteDestinoId].filter(Boolean);
 const plannedCustomers=plannedIds.map(id=>(data.clientes||[]).find(row=>row.id===id)).filter(Boolean);
 const nextCustomer=plannedCustomers.find(cliente=>cliente.ativo!==false&&!linkedSales.some(sale=>sale.clienteId===cliente.id));
 const hasDistributionBalance=Boolean(stage.id==='implantacao'&&selected?.destinoTipo==='VENDA DIRETA'&&
  !selected.finalizadaEm&&loadSaleProducts(data,selected.id).length>0);
 const editingImplantationSale=stage?.id==='implantacao'&&selected&&implantationSale?.cargaId===selected.id;
 function purchaseSavedForImplantation(cargaId,clienteId){
  setLoadId(cargaId);
  setImplantationSale(null);
  setImplantationCustomer(clienteId?{cargaId,clienteId}:null);
 }
 const reservations=implantationIntake(data);
 const draft=stage?.id==='implantacao'?reservations.find(row=>row.id===loadId):null;
 const allOpen=openOverview&&stage.id==='implantacao';
 const queueLoads=allOpen?loads.filter(load=>!load.finalizadaEm&&pendingOSStage(load)):rows;
 const queueEntries=[
  ...(stage.id==='implantacao'?reservations.map(entry=>({os:entry.os,reservation:entry})):[]),
  ...queueLoads.map(load=>({os:load.numeroOS,load})),
 ].sort(compareOperationalOS);
 const payment=selected&&stage.id==='conferencia'?paymentInputs(data,selected):null;
 const paymentRequired=payment&&(payment.docs.length>0||payment.groups.size>0);
 const review=selected?.conferenciaPagamento;
 const paymentCurrent=paymentRequired&&review?.signature===payment.signature;
 const checks=selected&&stage.id==='carregamento'?loadingStagePending(data,selected):
  selected&&stage.id==='faturamento'?billingStagePending(data,selected):
  paymentRequired?paymentCurrent?review.pendencias:['Faça a conferência dos pagamentos da OS.']:[];
 const protocolRows=stage?.id==='protocolo'?rows.map(load=>({...protocolLoadSummary(data,load),pending:protocolStagePending(data,load)})):[];
 const protocolsById=new Map((data.protocolosOS||[]).map(protocol=>[protocol.id,protocol]));
 const selectedRows=protocolRows.filter(row=>picked.includes(row.cargaId));
 const selectedIds=selectedRows.map(row=>row.cargaId);
 const selectedPending=selectedRows.some(row=>row.pending.length);
 const nextStage=stages[stages.indexOf(stage)+1];
 const handoffReady=handoff&&queues[handoff.next.id].some(load=>load.id===handoff.cargaId);

 refreshIntake.current=async (manual=false)=>{
  if(!canSync||intakeLock.current)return;
  intakeLock.current=true;
  setIntakeBusy(true);
  intakeManual.current=manual;
  if(manual)setIntakeNotice('');
  try{
   const {data:result,error}=await supabase.functions.invoke('gmail-central',{body:{action:'SYNC_SUPPLIER_INTAKE'}});
   if(error||result?.error)throw Error(result?.error||error?.message||'Não foi possível consultar as cargas recebidas.');
   const warnings=result.warnings||[];
   setFiscalUnavailable(warnings.includes('Gmail fiscal indisponível.'));
   setCustomerMailbox(result.customerMailbox||null);
   if(result.fiscalCards)setFiscalCards(result.fiscalCards);
   await onRefresh?.();
   setIntakeNotice(warnings.concat(result.incomplete?['Consulta parcial do Gmail.']:[]).join(' ')||
    (manual?'Cargas recebidas atualizadas.':''));
  }catch(error){setIntakeNotice(error.message);}
  finally{intakeLock.current=false;setIntakeBusy(false);}
 };
 useEffect(()=>{
  if(!canSync)return;
  const syncVisible=()=>{if(document.visibilityState==='visible')refreshIntake.current?.();};
  refreshIntake.current?.();
  const timer=setInterval(syncVisible,120000);
  document.addEventListener('visibilitychange',syncVisible);
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',syncVisible);};
 },[canSync]);

 async function connectMailbox(action,mailboxName){
  const popup=window.open('','_blank');
  if(popup)popup.opener=null;
  try{
   const {data:result,error}=await supabase.functions.invoke('gmail-central',{body:{action}});
   if(error||!result?.url)throw Error(result?.error||`Não foi possível abrir a autorização do ${mailboxName}.`);
   if(popup)popup.location.replace(result.url);
   else window.location.assign(result.url);
  }catch(error){
   popup?.close();
   setIntakeNotice(error.message);
  }
 }

 async function openFiscalDocument(sourceId){
  const popup=window.open('','_blank');
  if(popup)popup.opener=null;
  try{
   const {data:result,error}=await supabase.functions.invoke('gmail-central',{body:{action:'DOWNLOAD',id:sourceId}});
   if(error||!result?.signedUrl)throw Error('Não foi possível abrir o documento fiscal.');
   if(popup)popup.location.replace(result.signedUrl);
   else window.location.assign(result.signedUrl);
  }catch(error){
   popup?.close();
   setIntakeNotice(error.message);
  }
 }

 function choose(next){
  setOpenOverview(false);
  if(stage===next)return;
  setStage(next);
  setEditingOS(null);
  setLoadId('');
  setError('');
  setMessage('');
  setHandoff(null);
  setImplantationSale(null);
 }

 async function save(body,onSaved){
  if(lock.current)return;
  lock.current=true;
  setBusy(true);
  setError('');
  setMessage('');
  const signature=JSON.stringify(body);
  if(pendingRequest.current?.signature!==signature)pendingRequest.current={signature,id:crypto.randomUUID()};
  try{
   const result=await onCommit({...body,requestId:pendingRequest.current.id});
   pendingRequest.current=null;
   onSaved(result);
  }catch(error){
   setError(error.message);
  }finally{
   lock.current=false;
   setBusy(false);
  }
 }

 function download(protocol){
  protocolPDF(protocol).save(protocol.numero+'.pdf');
 }

 function complete(){
  if(!selected||checks.length)return;
  save({action:'OS_STAGE_COMPLETE',stage:stage.id,cargaId:selected.id},()=>{
   setLoadId('');
   setHandoff({cargaId:selected.id,numeroOS:selected.numeroOS,next:nextStage});
   setMessage(stage.id==='implantacao'?selected.numeroOS+' implantada após conferência. Disponível em Carregamento.':selected.numeroOS+' encaminhada para '+nextStage.name+'.');
  });
 }

 function openNextStage(){
  if(!handoffReady)return;
  const {next,cargaId}=handoff;
  choose(next);
  if(next.id==='protocolo')setPicked([cargaId]);
  else setLoadId(cargaId);
 }

 function openOperationalLoad(cargaId){
  if(busy)return true;
  const next=stages.find(item=>queues[item.id].some(load=>load.id===cargaId));
  if(!next)return false;
  choose(next);
  setEditingOS(null);
  setError('');
  setMessage('');
  setHandoff(null);
  setImplantationSale(null);
  if(cargaId===loadId&&stage===next)stageHeading.current?.focus();
  else focusSearchedLoad.current=true;
  setLoadId(cargaId);
  return true;
 }

 function finishOSEdit(cargaId,confirmation){
  setEditingOS(null);
  setLoadId(cargaId);
  setError('');
  setMessage(confirmation);
  stageHeading.current?.focus();
 }

 async function commitOSEdit(body){
  const returnsToStage=finishOSEditActions.has(body.action);
  if(returnsToStage)setBusy(true);
  try{
   const result=await onCommit(body);
   if(returnsToStage&&result?.cargaId===editLoad.id){
    finishOSEdit(editLoad.id,result.warning||'Alterações gravadas nesta OS.');
   }
   return result;
  }finally{
   if(returnsToStage)setBusy(false);
  }
 }

 function editOSButton(load,pendingSection){
  if(!canEdit||!load)return null;
  return <button type="button" className="secondary" disabled={busy}
   aria-label={'Editar '+load.numeroOS} onClick={()=>{
    const section=pendingSection||(editSections.some(item=>item.id===stage.id)?stage.id:'faturamento');
    setEditingOS({cargaId:load.id,section});
   }}>{pendingSection?'Corrigir pendência':'Editar OS'}</button>;
 }

 function osSections(load,activeSection){
  if(!canEdit||!load)return null;
  return <nav className="home-os-sections" aria-label="Seções desta OS">
   {editSections.map(item=><button type="button" className="secondary" key={item.id} aria-pressed={item.id===activeSection}
    disabled={busy} onClick={()=>{setMessage('');setError('');setEditingOS({cargaId:load.id,section:item.id});}}>{item.name}</button>)}
  </nav>;
 }

 function generateProtocol(){
  if(!selectedIds.length||selectedPending)return;
  save({action:'OS_PROTOCOL_CREATE',cargaIds:selectedIds,observacao:note.trim()},({protocolo})=>{
   setPicked([]);
   setNote('');
   choose(deliveredStage);
   setMessage(protocolo.numero+' gerado. OS encaminhadas para '+deliveredStage.name+'.');
   download(protocolo);
  });
 }

 const searchButton=canSync&&<button type="button" className="home-gmail-search" disabled={busy||intakeBusy} onClick={()=>refreshIntake.current?.(true)}>
  {intakeBusy?'Buscando…':'Buscar no Gmail'}
 </button>;
 return <>
  {renderHeading?renderHeading(searchButton):searchButton}
  {intakeNotice&&(stage.id==='implantacao'||intakeManual.current)&&<p role="status" className="home-intake-notice">{intakeNotice}</p>}
  {canSync&&fiscalUnavailable&&<button type="button" className="secondary"
   onClick={()=>connectMailbox('CONNECT','Gmail Fiscal')}>Autorizar Gmail Fiscal</button>}
  <nav className="home-order-stages" aria-label="Etapas da OS">
   {stages.map(item=><button key={item.id} type="button" aria-expanded={stage===item} disabled={busy} onClick={()=>choose(item)}>
    {item.name} <span className="home-stage-count">{queues[item.id].length+(item.id==='implantacao'?reservations.length:0)}</span>
   </button>)}
  </nav>
  {stage&&<section className="card home-stage-panel" aria-label={stage.name}>
   <h3 ref={stageHeading} tabIndex={-1}>{stage.id==='implantacao'?(allOpen&&!selected&&!draft?'OS em aberto':'Cargas a implantar'):stage.name}{(selected?.numeroOS||draft?.os)&&' · '+(selected?.numeroOS||draft?.os)}</h3>
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
   {canEdit&&editLoad&&editSection?<section aria-label={'Editar '+editLoad.numeroOS}>
    <div className="home-stage-actions">
     <button type="button" className="secondary" disabled={busy} onClick={()=>{setEditingOS(null);setMessage('');setError('');}}>Voltar à etapa atual</button>
     <strong>Editar OS · {editLoad.numeroOS}</strong>
    </div>
    {osSections(editLoad,editSection.id)}
    <OSGmailDocuments key={editLoad.id} load={editLoad} currentUser={currentUser} onRefresh={onRefresh} busy={busy} canEdit={canEdit}/>
    <OrdersWorkspace key={editLoad.id+':editar:'+editSection.id} embedded editOSCorrections
     data={data} currentUser={currentUser} focusCargaId={editLoad.id} operationStage={editSection.id}
     initialTab={editSection.tab} onCommit={commitOSEdit} onRefresh={onRefresh}
     returnStageName={stage.name} onFinishOSEdit={()=>finishOSEdit(editLoad.id,'Documentos gravados nesta OS.')}
     onSaveRegistry={editSection.id==='implantacao'?onSaveRegistry:undefined}/>
    {editSection.id==='conferencia'&&canSync&&
     (editLoad.etapasConcluidas?.conferencia||pendingOSStage(editLoad)==='conferencia')&&<section aria-label="Conferência dos pagamentos">
      <button type="button" disabled={busy} onClick={()=>save({action:'PAYMENT_CONFERENCE_ANALYZE',cargaId:editLoad.id,complementoOS:true},
       ()=>setMessage('Leitura concluída. Confira os valores e os números dos documentos.'))}>Conferir pagamentos com IA</button>
      {editLoad.conferenciaPagamento?.signature===paymentInputs(data,editLoad).signature&&<>
       <PaymentReview review={editLoad.conferenciaPagamento}/>
       {editLoad.etapasConcluidas?.conferencia&&<button type="button" className="secondary"
        disabled={busy||Boolean(editLoad.conferenciaPagamento.pendencias.length)}
        onClick={()=>save({action:'PAYMENT_CONFERENCE_CONFIRM',cargaId:editLoad.id},
         ()=>finishOSEdit(editLoad.id,'Revisão da conferência gravada nesta OS.'))}>Gravar revisão da conferência</button>}
      </>}
     </section>}
   </section>:handoff?<div className="home-stage-actions">
    <button type="button" disabled data-stage-action="done">{stage.action}</button>
    <button type="button" data-stage-action={handoffReady?'ready':'blocked'} disabled={!handoffReady} onClick={openNextStage}>
     Abrir {handoff.next.name} · {handoff.numeroOS}
    </button>
    {editOSButton(loads.find(load=>load.id===handoff.cargaId))}
    <button type="button" className="secondary" onClick={()=>{setHandoff(null);setMessage('');}}>Voltar às OS</button>
   </div>:stage.id==='protocolo'?<>
    {protocolRows.length>0?<div className="home-protocol-table" tabIndex={0} role="region" aria-label="OS conferidas para gerar protocolo">
     <table><thead><tr><th scope="col">Selecionar</th><th scope="col">OS</th><th scope="col">Motorista</th><th scope="col">Cliente / destino</th><th scope="col">Data</th><th scope="col">Pendências</th>{(canPrint||canEdit)&&<th scope="col">Ações</th>}</tr></thead>
      <tbody>{protocolRows.map(row=>{
       const checked=selectedIds.includes(row.cargaId);
       const load=rows.find(item=>item.id===row.cargaId);
       const blocked=row.pending.length>0;
       return <tr key={row.cargaId} className={blocked?'home-protocol-pending':undefined} aria-current={row.cargaId===loadId?true:undefined}>
        <td><input type="checkbox" aria-label={'Selecionar '+row.os} checked={checked} disabled={!canEdit||busy||(!checked&&(blocked||selectedIds.length>=MAX_PROTOCOL_LOADS))}
         onChange={e=>setPicked(ids=>e.target.checked?[...ids,row.cargaId]:ids.filter(id=>id!==row.cargaId))}/></td>
        <th scope="row">{row.os}</th><td>{row.motorista||'—'}</td><td>{row.clientes.join(' / ')||row.destino||'—'}</td><td>{protocolLoadDate(row)}</td>
        <td>{blocked?<ul>{row.pending.map((issue,index)=><li key={index}>{issue.label}</li>)}</ul>:'Liberada'}</td>
        {load&&(canPrint||canEdit)&&<td>{editOSButton(load,row.pending[0]?.section)}
         {canEdit&&isOwnWarehouseDestination(load,data.unidades||[])&&<button type="button" className="secondary" disabled={busy}
          onClick={()=>setEditingOS({cargaId:load.id,section:'conferencia'})}>Ver custo da NF-e</button>}
         {canPrint&&!blocked&&<PrintOSDocuments data={data} load={load}/>}</td>}
       </tr>;
      })}</tbody>
     </table>
    </div>:<p>Nenhuma OS conferida aguardando protocolo.</p>}
    {canEdit&&protocolRows.length>0&&<div className="home-protocol-form">
     <label>Observação do protocolo<textarea rows={2} maxLength={MAX_PROTOCOL_NOTE} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label>
     <small>{selectedIds.length} de até {MAX_PROTOCOL_LOADS} OS por folha A4</small>
     <p>Regularize as OS em vermelho antes de imprimir o protocolo. As OS incluídas no protocolo seguem para Entregue/Elaine.</p>
     {selectedPending&&<p role="alert">A seleção tem OS com pendências. Regularize essas OS ou desmarque-as para continuar.</p>}
     <button type="button" className="home-stage-complete" disabled={busy||!selectedIds.length||selectedPending}
      data-stage-action={selectedIds.length&&!selectedPending?'ready':'blocked'} onClick={generateProtocol}>{busy?'Gerando…':'Gerar protocolo'}</button>
    </div>}
    {(data.protocolosOS||[]).length>0&&<details>
     <summary>Protocolos gerados</summary>
     <ul>{[...data.protocolosOS].reverse().map(protocol=><li key={protocol.id}>
      <button type="button" onClick={()=>download(protocol)}>{protocol.numero} · Baixar PDF
       <small>{protocol.cargas.map(c=>c.os).join(', ')}</small>
      </button>
      {canPrint&&<ul>{protocol.cargas.map(entry=>{
       const load=(data.cargas||[]).find(item=>item.id===entry.cargaId);
       return load&&<li key={entry.cargaId}>{entry.os}<PrintOSDocuments data={data} load={load}/></li>;
      })}</ul>}
     </li>)}</ul>
    </details>}
   </>:stage===deliveredStage?<>
    {rows.length?<ul>{rows.map(load=>{
     const protocol=protocolsById.get(load.protocoloOSId);
     return <li key={load.id} className="ow-record" aria-current={load.id===loadId?true:undefined}>
      <strong>{load.numeroOS}</strong>
      <small>{protocol?.numero||load.etapasConcluidas.protocolo.numero}</small>
      {editOSButton(load)}
      {protocol&&<button type="button" onClick={()=>download(protocol)}>Baixar PDF · {protocol.numero}</button>}
     </li>;
    })}</ul>:<p>Nenhuma OS encaminhada para Elaine.</p>}
   </>:draft?<>
    <button type="button" className="secondary" onClick={()=>setLoadId('')}>Voltar às OS</button>
    {draft.freightReceiptGmail&&<button type="button" className="secondary"
     onClick={()=>openFiscalDocument(draft.freightReceiptGmail.sourceId)}>Abrir comprovante de frete</button>}
    {draft.existing?.length?<p>Confira o pedido na OS já aberta. {draft.existing.map(order=><button type="button" key={order.id}
     disabled={!order.cargaId||!rows.some(load=>load.id===order.cargaId)} onClick={()=>setLoadId(order.cargaId)}>{order.numero}</button>)}</p>:
     canEdit&&<>
      <PalletGmailSearch key={draft.id} reservationId={draft.id} fiscal={fiscalCards[draft.id]||draft.fiscalGmail}
       currentUser={currentUser} canEdit={canEdit} busy={busy} onRefresh={onRefresh}
       onFiscal={fiscal=>setFiscalCards(cards=>({...cards,[draft.id]:fiscal}))}/>
      <OrdersWorkspace key={draft.id} standalone data={data} currentUser={currentUser}
       initialTab="fornecedor" initialSupplierIntakeId={draft.id} initialIntakeFiscal={fiscalCards[draft.id]||draft.fiscalGmail}
       onCommit={onCommit} onImplantationPurchaseSaved={purchaseSavedForImplantation} onRefresh={onRefresh} onSaveRegistry={onSaveRegistry}/>
      <button type="button" className="home-stage-complete" data-stage-action="blocked" disabled>Implantado</button>
     </>}
   </>:canEdit&&editingImplantationSale?<OrdersWorkspace key={'implantacao-venda-'+selected.id} embedded
    data={data} currentUser={currentUser} focusCargaId={selected.id} operationStage="implantacao" initialTab="venda"
    initialSaleCustomerId={implantationSale.clienteId} onCommit={onCommit} onRefresh={onRefresh} onSaveRegistry={onSaveRegistry}
    onCloseImplantationSale={notice=>{setImplantationSale(null);if(notice)setMessage(notice);}}/>
   :selected?<>
    <button type="button" className="secondary" disabled={busy} onClick={()=>{setLoadId('');setError('');}}>Voltar às OS</button>
    {osSections(selected)}
    <OSGmailDocuments key={selected.id} load={selected} currentUser={currentUser} onRefresh={onRefresh} busy={busy} canEdit={canEdit}/>
    {saleGroups.length>0&&<section aria-label="Vendas vinculadas à OS" className="ow-record">
     <h4>Vendas vinculadas</h4>
     <ul>{saleGroups.map(sale=>{
      const vendedor=sale.vendedorNome||sale.vendedor||
       (data.usuarios||[]).find(usuario=>usuario.id===sale.vendedorId)?.nome;
      return <li key={sale.grupoPedidoId||sale.id}>
       {[sale.numeroVenda,sale.cliente].filter(Boolean).join(' · ')}
       {vendedor&&<small>Vendedor: {vendedor}</small>}
      </li>;
     })}</ul>
    </section>}
    {selected.destinoTipo==='VENDA DIRETA'&&plannedCustomers.length>0&&<section aria-label="Clientes do pedido" className="ow-record">
     <h4>Clientes do pedido</h4>
     <ul>{plannedCustomers.map(cliente=><li key={cliente.id}>
      {cliente.nomeFantasia||cliente.nome||cliente.razaoSocial}
      <ul>{(selected.distribuicaoPlanejada||[]).filter(row=>row.clienteId===cliente.id).map(row=><li key={row.produtoId}>
       {data.produtos?.find(product=>product.id===row.produtoId)?.nome||row.produtoId} · {row.qtd} sacos
      </li>)}</ul>
      {canEdit&&hasDistributionBalance&&cliente.ativo!==false&&<button type="button" className="secondary"
       onClick={()=>setImplantationSale({cargaId:selected.id,clienteId:cliente.id})}>Lançar venda deste cliente</button>}
     </li>)}</ul>
    </section>}
    {canEdit&&stage.id==='implantacao'&&selected.destinoTipo!=='GALPÃO'&&(saleGroups.length===0||hasDistributionBalance)&&
     <button type="button" onClick={()=>setImplantationSale({cargaId:selected.id,
      clienteId:nextCustomer?.id||(implantationCustomer?.cargaId===selected.id&&saleGroups.length===0?implantationCustomer.clienteId:'')})}>
      {saleGroups.length?'Lançar venda para outro cliente':'Lançar venda'}
     </button>}
    {selected.divergenciaValorNFe&&<p role="alert">{stage.id==='implantacao'?'Valor da NF-e diverge do combinado. Confira os documentos da OS.':supplierInvoiceValueWarning(selected.divergenciaValorNFe)}</p>}
    {!selected.motoristaId&&!selected.motorista&&selected.motoristaPrevisto&&<p role="status">
     Motorista previsto · {selected.motoristaPrevisto.nome} · {selected.motoristaPrevisto.placa}. Cadastro a regularizar.
    </p>}
    {canEdit&&stage.id==='conferencia'&&canPrint&&
     <PrintOSDocuments key={selected.id} data={data} load={selected}/>}
    {canEdit&&<OrdersWorkspace key={stage.id+selected.id} embedded data={data} currentUser={currentUser}
     focusCargaId={selected.id} operationStage={stage.id}
     initialTab={stage.id==='carregamento'?'ordem':'cargas'} onCommit={onCommit} onRefresh={onRefresh}
     onImplantationPurchaseSaved={stage.id==='implantacao'?purchaseSavedForImplantation:undefined} onSaveRegistry={stage.id==='implantacao'?onSaveRegistry:undefined}/>}
    {canEdit&&paymentRequired&&canSync&&<section className={!paymentCurrent?'ow-blocking-section':undefined} aria-label="Conferência dos pagamentos">
     <button type="button" disabled={busy} onClick={()=>save({action:'PAYMENT_CONFERENCE_ANALYZE',cargaId:selected.id},
      ()=>setMessage('Leitura concluída. Confira os valores e os números dos documentos.'))}>
      {busy?'Processando…':'Conferir pagamentos com IA'}
     </button>
     {paymentCurrent&&<PaymentReview review={review}/>}
    </section>}
    {checks.length>0&&!paymentCurrent&&<p id="stage-pending" className="ow-blocking-note">Pendências: {checks.join(' · ')}</p>}
    {canEdit&&<div className="home-stage-actions">
     <button type="button" className="home-stage-complete" disabled={busy||checks.length>0}
      data-stage-action={checks.length?'blocked':'ready'}
      aria-describedby={checks.length&&!paymentCurrent?'stage-pending':undefined} onClick={complete}>{busy?'Gravando…':stage.id==='implantacao'?'Conferir e implantar':stage.action}</button>
     <button type="button" data-stage-action="blocked" disabled>Abrir {nextStage.name}</button>
    </div>}
   </>:<>
    {stage.id==='implantacao'&&canSync&&customerMailbox&&<div>
     {!customerMailbox.authorized&&<button type="button" className="secondary" onClick={()=>connectMailbox('CONNECT_CUSTOMER_MAILBOX','Gmail Entradas Forte Atacarejo')}>Autorizar Gmail Entradas Forte Atacarejo</button>}
    </div>}
    {allOpen?<h4>OS em aberto</h4>:<button type="button" className="secondary"
     onClick={()=>{choose(stages[0]);setLoadId('');setOpenOverview(true);}}>Ver todas as OS em aberto</button>}
    <ul className="home-stage-queue">{queueEntries.map(({reservation:entry,load})=>{
     if(entry){
     const fiscal=entry.fiscalGmail||fiscalCards[entry.id];
     const numbers=fiscal?.numbers||(fiscal?.number?[fiscal.number]:[]);
     const documents=fiscal?.documents||(fiscal?.danfeId?[{id:fiscal.danfeId,kind:'DANFE',number:fiscal.number}]:[]);
     const driver=entry.motoristaRecebidoNome||fiscal?.driver?.name;
     const plate=entry.placa||fiscal?.driver?.plate||fiscal?.plate;
     return <li key={entry.id}>
      <button type="button" disabled={!canEdit} onClick={()=>{setError('');setMessage('');setLoadId(entry.id);}}>
       <strong>{entry.os||entry.fornecedor}</strong> {entry.os&&entry.fornecedor+' · '}Pedido {entry.numero}
       <small>Implantação · {entry.channel||'Retorno'}{numbers.length>0&&' · NF-e '+numbers.join(' / ')}{fiscal?.palletNumbers?.length>0&&' · NF-e de paletes '+fiscal.palletNumbers.join(' / ')}</small>
       {(driver||plate)&&<small>{[driver,plate].filter(Boolean).join(' · ')}</small>}
       {fiscal?.driver?.requiresReview&&<small>Motorista previsto · cadastro a regularizar</small>}
      </button>
      {documents.map(doc=><button key={doc.id} type="button" className="secondary" onClick={()=>openFiscalDocument(doc.id)}>Abrir {doc.kind} · {doc.category==='NF PALLETS'?'NF-e de paletes':'NF-e'} {doc.number}</button>)}
      {entry.freightReceiptGmail&&<button type="button" className="secondary"
       onClick={()=>openFiscalDocument(entry.freightReceiptGmail.sourceId)}>Abrir comprovante de frete</button>}
     </li>;
     }
     const currentStage=stages.find(item=>item.id===pendingOSStage(load));
     const notes=currentStage?.id==='implantacao'?[...new Set([load.nfPreenchimento?.numero,
      ...(data.documentos||[]).filter(doc=>doc.cargaId===load.id&&['XML NF','PDF NF'].includes(doc.categoria||doc.tipo)&&doc.validationStatus!=='REJEITADO')
       .map(doc=>doc.numeroNotaFiscal)].filter(Boolean))]:[];
     const plannedDriver=!load.motoristaId&&!load.motorista&&load.motoristaPrevisto;
     const transport=currentStage?.id==='implantacao'?[load.motoristaSnapshot?.nome||load.motorista||(data.motoristas||[]).find(driver=>driver.id===load.motoristaId)?.nome||plannedDriver?.nome,
      load.placas?.[0]||load.placa||plannedDriver?.placa].filter(Boolean):[];
     return <li key={load.id}>
      <button type="button" onClick={()=>openOperationalLoad(load.id)}>
       <strong>{load.numeroOS}</strong> {load.fornecedor}
       {allOpen&&<small>{currentStage?.name}</small>}
       {notes.length>0&&<small>NF-e {notes.join(' · ')}</small>}
       {transport.length>0&&<small>{transport.join(' · ')}</small>}
      </button>
     </li>;
    })}</ul>
    {!queueEntries.length&&<p>{allOpen?'Nenhuma OS em aberto.':'Nenhuma OS aguardando esta etapa.'}</p>}
   </>}
  </section>}
  {renderTools?.(openOperationalLoad)}
 </>;
}
