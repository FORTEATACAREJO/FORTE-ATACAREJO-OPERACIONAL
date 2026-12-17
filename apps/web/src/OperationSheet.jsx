import {useForteLayer,useForteViewState} from './use-forte-navigation.js';
import SaleEditor,{SalePaymentEditor} from './SaleEditor.jsx';
import {terminalSale} from '../../../supabase/functions/orders-workflow/operation-sheet.mjs';
import {canEditPurchase} from '../../../supabase/functions/orders-workflow/complements.mjs';
import {useEffect,useMemo,useRef,useState} from 'react';
import OrdersWorkspace from './OrdersWorkspace.jsx';
import {LoadFinancialSummary} from './PedidosFT.jsx';
import {buildPedidosFTDossier} from './pedidos-ft-model.mjs';
import {operationRows,allocatedInvoice} from './operation-sheet-model.mjs';
import {supplierFreightMode} from '../../../supabase/functions/orders-workflow/supplier-freight-mode.mjs';
import {supabase,getAuthContext} from './supabase';
import {hashBlob,importSupplierDocuments} from './gmail';
import {openFile} from './fileStore';
import './operation-sheet.css';
const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const label=row=>row.load?.numeroOS||row.load?.codigo||row.external?.numeroVenda||row.sales[0]?.numeroVenda||row.id;
export default function OperationSheet({data,currentUser,canEdit=false,onCommit,onBilling,onRefresh,renderInvoiceFiles,salesNavigation,loadsOnly=false,onNewLoad,onOpenOS}){
 const [view,setView]=useForteViewState(loadsOnly?'loads-view':'sheet-view','active',currentUser?.authUserId||currentUser?.id||''),[query,setQuery]=useForteViewState(loadsOnly?'loads-query':'sheet-query','',currentUser?.authUserId||currentUser?.id||''),[selected,setSelected]=useState([]),[editor,setEditor]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 useForteLayer('operation-sheet-editor',editor,setEditor);
 const editorHeading=useRef(null);
 const editorScope=editor?.kind==='workflow'&&editor.cargaId?[editor.tab,editor.cargaId,editor.editPurchase].join(':'):'';
 useEffect(()=>{
  if(!editorScope)return;
  editorHeading.current?.focus({preventScroll:true});
  editorHeading.current?.scrollIntoView?.({block:'start'});
 },[editorScope]);

 const closeEditor=()=>{const event=new Event('forte:before-layer-close',{cancelable:true});window.dispatchEvent(event);if(!event.defaultPrevented)setEditor(null);};
 const lock=useRef(false),pending=useRef(new Map());
 const rows=useMemo(()=>operationRows(data).filter(row=>!loadsOnly||row.load),[data,loadsOnly]);const shown=rows.filter(r=>(view==='history'?r.history:!r.history)&&norm([label(r),r.load?.motorista,r.load?.numeroNotaFiscal,r.load?.numeroPedidoFornecedor,r.external?.cliente,...r.sales.flatMap(v=>[v.cliente,v.produto,v.numeroVenda])].join(' ')).includes(norm(query)));
 const picked=rows.filter(r=>!r.load&&!r.history&&selected.includes(r.id)),saleIds=picked.flatMap(r=>r.sales.map(v=>v.id));
 const [deletion,setDeletion]=useState(null);
 const [gmailSearch,setGmailSearch]=useState(null);
 const deleteDialog=useRef(null);
 useEffect(()=>{
  if(deletion)deleteDialog.current?.showModal();
 },[deletion]);
 const admin=currentUser?.master||currentUser?.admin||['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil||currentUser?.tipo||currentUser?.role);
 const canExcludeOS=!loadsOnly&&canEdit&&norm(currentUser?.perfil)==='MASTER';
 async function run(body){if(lock.current)throw Error('Aguarde a gravação atual.');lock.current=true;setBusy(true);setError('');setMessage('');const signature=JSON.stringify(body);let requestId=pending.current.get(signature);if(!requestId){requestId=crypto.randomUUID();pending.current.set(signature,requestId);}try{const out=await onCommit({...body,requestId});pending.current.delete(signature);setMessage(out.warning||'Operação gravada no servidor.');return out;}catch(e){setError(e.message);throw e;}finally{setBusy(false);lock.current=false;}}
 const action=body=>run(body).catch(()=>{});
 const canSearchGmail=!!supabase&&!loadsOnly&&canEdit&&['MASTER','ADMINISTRADOR'].includes(norm(currentUser?.perfil));
 async function searchGmail(row){
  if(lock.current)return;
  lock.current=true;
  setBusy(true);
  setGmailSearch({rowId:row.id,pending:true});
  try{
   const {count,found,incomplete}=await importSupplierDocuments(supabase,row.load.id);
   if(count)await onRefresh?.();
   const text=count===1?'1 documento vinculado para conferência.':count>1?count+' documentos vinculados para conferência.':
    found?'E-mails encontrados. Nenhum novo anexo pôde ser vinculado.':'Nenhum e-mail correspondente encontrado.';
   setGmailSearch({rowId:row.id,text:text+(incomplete?' A pesquisa foi parcial.':'')});
  }catch(e){
   setGmailSearch({rowId:row.id,error:e.message||'Não foi possível pesquisar no Gmail.'});
  }finally{
   setBusy(false);
   lock.current=false;
  }
 }
 function gmailButton(row){
  if(!canSearchGmail||!row.load||row.history||row.load.finalizadaEm)return null;
  return <button type="button" disabled={busy} onClick={()=>searchGmail(row)}>
   {gmailSearch?.rowId===row.id&&gmailSearch.pending?'Buscando no Gmail…':'Buscar no Gmail'}
  </button>;
 }
 function gmailStatus(row){
  if(gmailSearch?.rowId!==row.id)return null;
  return gmailSearch.error?<p role="alert" className="sheet-error">{gmailSearch.error}</p>:
   <p role="status">{gmailSearch.pending?'Pesquisando os documentos desta OS…':gmailSearch.text}</p>;
 }
 function deleteButton(row){
  if(row.load){
   if(!canExcludeOS||row.history||row.load.status==='CANCELADA')return null;
   return <button type="button" className="sheet-delete" disabled={busy} onClick={()=>{
    setError('');
    setDeletion({cargaId:row.load.id,number:label(row),rowId:row.id});
   }}>Excluir OS</button>;
  }
  const sale=row.sales[0];
  if(!admin||!canEdit||loadsOnly||row.history||!sale)return null;
  return <button type="button" className="sheet-delete" disabled={busy} onClick={()=>{
   setError('');
   setDeletion({vendaId:sale.grupoPedidoId||sale.id,number:sale.numeroVenda||label(row),customer:sale.cliente,rowId:row.id});
  }}>Excluir venda</button>;
 }
 async function confirmDeletion(){
  if(!deletion||busy)return;
  try{
   const target=deletion.cargaId?{action:'LOAD_CANCEL',cargaId:deletion.cargaId}:{action:'SALE_CANCEL',vendaId:deletion.vendaId};
   await run({...target,motivo:'Exclusão confirmada no painel de Vendas'});
   setSelected(old=>old.filter(id=>id!==deletion.rowId));
   setEditor(old=>old&&(old.rowId===deletion.rowId||(deletion.cargaId&&old.cargaId===deletion.cargaId))?null:old);
   setDeletion(null);
  }catch{}
 }
 const currentOS=!loadsOnly&&editor?.cargaId?rows.find(row=>row.load?.id===editor.cargaId&&!row.history):null;
 function editablePurchase(row){
  const carga=row?.load;
  if(!carga)return null;
  const order=(data.comprasFornecedor||[]).find(o=>o.id===carga.compraFornecedorId||o.cargaId===carga.id);
  return order&&canEditPurchase(data,order)?order:null;
 }
 function editOSAction(row){
  if(loadsOnly||!canEdit||!['MASTER','ADMINISTRADOR'].includes(norm(currentUser?.perfil))||
     !row.load||row.history||row.load.finalizadaEm||(!editablePurchase(row)&&!row.sales.some(v=>!terminalSale(v))))return null;
  return <button type="button" disabled={busy} onClick={()=>{
   setError('');setMessage('');setEditor({kind:'osPayment',cargaId:row.load.id});
  }}>Editar OS</button>;
 }
 function driverAction(row,caption='Motorista'){
  if(!row.load||row.history)return null;
  const active=editor?.kind==='workflow'&&editor.cargaId===row.load.id&&editor.tab==='ordem';
  return <button type="button" aria-pressed={active} disabled={busy||!canEdit} onClick={()=>workspace('ordem',row)}>{caption}</button>;
 }
 function supplierAction(row){
  if(loadsOnly||!row.load||row.history)return null;
  const active=editor?.kind==='workflow'&&editor.cargaId===row.load.id&&editor.tab==='fornecedor-os';
  return <button type="button" aria-pressed={active} disabled={busy||!canEdit}
   onClick={()=>workspace('fornecedor-os',row)}>Fornecedor</button>;
 }
 function financialAction(row){
  if(!loadsOnly&&row.load)return <button type="button" className="sheet-green" disabled={busy}
   onClick={()=>{setEditor({kind:'osFinance',cargaId:row.load.id,rowId:row.id});}}>Financeiro</button>;
  if(!row.sales.length||!onBilling)return null;
  return <button type="button" className="sheet-green" disabled={!canEdit} onClick={()=>onBilling(row.sales[0])}>Boleto / Itaú</button>;
 }
 const financialDossier=editor?.kind==='osFinance'?buildPedidosFTDossier(data,editor.cargaId):null;
 function openOperation(row){
  if(row.load&&!row.history)workspace('dossie',row);
  else setEditor({kind:'details',rowId:row.id});
 }
 function audit(row){
  return <details><summary>Histórico e auditoria</summary>{(data.workflowEvents||[]).filter(e=>
   row.sales.some(v=>e.request?.includes(v.id)||v.grupoPedidoId&&e.request?.includes(v.grupoPedidoId))||
   row.load&&e.request?.includes(row.load.id)||row.external&&e.request?.includes(row.external.id)
  ).map(e=><p key={e.requestId}>{e.at} • {e.action}</p>)}</details>;
 }
 function workspace(tab,row,{editPurchase=false}={}){
  const cargaId=row?.load?.id;
  if((tab==='dossie'||tab==='cargas')&&cargaId&&onOpenOS?.(cargaId))return;
  setEditor({kind:'workflow',tab:tab==='dossie'?'cargas':tab,cargaId:row?.load?.id||'',editPurchase,saleIds:row?row.sales.map(v=>v.id):saleIds});}
 async function upload(file,row){if(!file)return;try{if(file.size>10*1024*1024)throw Error('Anexe arquivo de até 10 MB.');if(!/\.(pdf|xml|jpg|jpeg|png|webp)$/i.test(file.name))throw Error('Use PDF, XML ou imagem.');const company=getAuthContext()?.profile?.empresa_id;if(!company)throw Error('Entre no sistema.');const hash=await hashBlob(file),path=company+'/'+crypto.randomUUID()+'/'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');const {error}=await supabase.storage.from('forte-vendas-dossies').upload(path,file);if(error)throw error;await run({action:'DOCUMENT_ADD',cargaId:row.load?.id,vendaId:row.sales[0]?.grupoPedidoId||row.sales[0]?.id,categoria:'ANEXO DA VENDA',path,hash,filename:file.name});}catch(e){setError(e.message);}}
 async function openDocument(d){try{if(d.storagePath){const {data:out,error}=await supabase.storage.from(d.storageBucket||'forte-vendas-dossies').createSignedUrl(d.storagePath,120);if(error)throw error;window.open(out.signedUrl,'_blank','noopener,noreferrer');}else await openFile(d.fileId||d.id);}catch(e){setError(e.message);}}
 const files=row=>(data.documentos||[]).filter(d=>row.load&&d.cargaId===row.load.id||row.sales.some(v=>d.vendaId===v.id||v.grupoPedidoId&&d.vendaId===v.grupoPedidoId));
 function exportCsv(){const content=[['Venda / carga','Clientes','Produtos','Quantidade','Nota fiscal','Pedido fornecedor','Motorista','Frete','Situação'],...shown.map(r=>[label(r),r.sales.map(v=>v.cliente).join(' / ')||r.external?.cliente,r.sales.map(v=>v.produto).join(' / ')||r.external?.produto,r.sales.reduce((a,v)=>a+Number(v.qtd),0),r.load?.numeroNotaFiscal,r.load?.numeroPedidoFornecedor,r.load?.motorista,r.load?.modalidadeFrete,r.load?.fase||r.external?.status||r.sales[0]?.status])].map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(';')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+content],{type:'text/csv'}));a.download=loadsOnly?'cargas.csv':'operacao-vendas.csv';a.click();URL.revokeObjectURL(a.href);}
 return <section className={`card operation-sheet ${loadsOnly?'sheet-loads':'sheet-sales'}`}>
 <header className="sheet-heading">
  <h2>{loadsOnly?'Cargas':'Vendas'}</h2>
  {loadsOnly?onNewLoad&&<button type="button" onClick={onNewLoad}>+ Nova carga</button>:
   <button type="button" className="sheet-create" disabled={!canEdit} onClick={()=>workspace('venda')}>+ Nova venda</button>}
 </header>
 <div className="sheet-controls">
  <nav className="sheet-views" aria-label="Painel operacional">
   <button type="button" aria-pressed={view==='active'} onClick={()=>{setView('active');setSelected([]);setEditor(null);}}>Em operação ({rows.filter(r=>!r.history).length})</button>
   <button type="button" aria-pressed={view==='history'} onClick={()=>{setView('history');setSelected([]);setEditor(null);}}>Histórico ({rows.filter(r=>r.history).length})</button>
  </nav>
  <details className="sheet-more">
   <summary>Opções</summary>
   <div>
    <button type="button" onClick={e=>{e.currentTarget.closest('details').open=false;setEditor({kind:'invoices',saleIds});}}>Notas SEFAZ ({(data.notasFiscais||[]).filter(n=>!allocatedInvoice(n)).length})</button>
    <button type="button" onClick={e=>{e.currentTarget.closest('details').open=false;exportCsv();}}>Exportar planilha</button>
    {salesNavigation}
   </div>
  </details>
 </div>
 <input className="sheet-search" type="search" aria-label="Buscar na planilha" placeholder={loadsOnly?'Buscar carga ou motorista':'Buscar venda ou cliente'} value={query} onChange={e=>setQuery(e.target.value)}/>
 {error&&!deletion&&<p role="alert" className="sheet-error">{error}</p>}
 {message&&<p role="status">{message}</p>}
 {!loadsOnly&&saleIds.length>0&&<div className="sheet-toolbar sheet-selection">
  <b>{picked.length} {picked.length===1?'venda avulsa selecionada':'vendas avulsas selecionadas'}</b>
  <button type="button" disabled={!canEdit} onClick={()=>workspace('fornecedor')}>Gerar pedido ao fornecedor</button>
  <button type="button" disabled={!canEdit} onClick={()=>setEditor({kind:'invoices',saleIds})}>Agrupar com uma nota fiscal</button>
  <button type="button" disabled={!canEdit} onClick={()=>setEditor({kind:'link',saleIds})}>Vincular à carga existente</button>
 </div>}
 <div className="sheet-mobile-cards" aria-label="Operações no celular">{shown.map(row=>{const c=row.load,ext=row.external;const customers=[...new Set(row.sales.map(v=>v.cliente).filter(Boolean))];const items=row.sales.length?row.sales:c?.itens||ext?.itens||[];const purchase=admin&&loadsOnly&&c&&!row.sales.length?(data.comprasFornecedor||[]).find(o=>o.id===c.compraFornecedorId||o.cargaId===c.id):null;return <article className="sheet-mobile-card" key={row.id}>
 <div className="sheet-mobile-heading"><strong>{label(row)}</strong>{!c&&!loadsOnly&&<input type="checkbox" aria-label={'Selecionar operação '+label(row)} disabled={row.history||!row.sales.length||!canEdit} checked={selected.includes(row.id)} onChange={()=>setSelected(old=>old.includes(row.id)?old.filter(x=>x!==row.id):[...old,row.id])}/>}</div>
 <strong>{customers.join(' / ')||ext?.cliente||c?.fornecedor||'Carga'}</strong>
 {items.map((v,i)=><div className="sheet-mobile-item" key={v.id||i}><span>{v.produto}</span><b>{v.qtd??v.quantidade??'—'}</b></div>)}
 <strong className="sheet-mobile-total">{purchase?'Custo da compra '+money(purchase.custoTotal):money(row.sales.reduce((a,v)=>a+Number(v.totalGeral||v.totalVenda||Number(v.qtd)*Number(v.precoUnitario)),0)||ext?.total)}</strong>
 <span className="sheet-mobile-status">{c?.fase||ext?.status||row.sales[0]?.status||'Em operação'}</span>
 <div className="sheet-mobile-actions">{c&&!loadsOnly?<button type="button" onClick={()=>openOperation(row)}>Abrir OS</button>:<>
  <button type="button" onClick={()=>setEditor({kind:'details',rowId:row.id})}>Abrir ficha</button>
  {!row.history&&c&&<button type="button" onClick={()=>workspace('dossie',row)}>Abrir OS</button>}
 </>}{!row.history&&!c&&row.sales.length>0&&<button type="button" disabled={!canEdit} onClick={()=>workspace('fornecedor',row)}>Gerar pedido</button>}{driverAction(row)}{financialAction(row)}{supplierAction(row)}{editOSAction(row)}{gmailButton(row)}{deleteButton(row)}</div>{gmailStatus(row)}
 </article>})}{!shown.length&&<p>Nenhuma operação neste filtro.</p>}</div>
 <div className="sheet-scroll sheet-desktop-table" tabIndex="0" role="region" aria-label="Planilha de operações"><table><thead><tr>{['Selecionar','Venda / carga','Cliente / produtos','Quantidade','NF / pedido','Motorista / frete','Situação','Ações na venda'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{shown.map(row=>{const c=row.load,ext=row.external;return <tr key={row.id}><td>{!c&&!loadsOnly&&<input type="checkbox" aria-label={'Selecionar '+label(row)} disabled={row.history||!row.sales.length||!canEdit} checked={selected.includes(row.id)} onChange={()=>setSelected(old=>old.includes(row.id)?old.filter(x=>x!==row.id):[...old,row.id])}/>}</td><td><b>{label(row)}</b>{c&&row.sales.map(v=><small key={v.id}>{v.numeroVenda}</small>)}</td><td>{row.sales.length?row.sales.map(v=><div key={v.id}><b>{v.cliente}</b><small>{v.produto}</small></div>):ext?<><b>{ext.cliente}</b><small>{ext.itens?.map(i=>i.produto).join(' / ')||ext.produto||'Proposta externa'}</small></>:c?.itens?.map(i=>i.produto).join(' / ')}<small>{money(row.sales.reduce((a,v)=>a+Number(v.totalGeral||v.totalVenda||Number(v.qtd)*Number(v.precoUnitario)),0)||ext?.total)}</small></td><td>{row.sales.reduce((a,v)=>a+Number(v.qtd),0)||ext?.qtd||ext?.itens?.reduce((a,i)=>a+Number(i.qtd),0)||c?.qtd||'—'}</td><td>{c?.numeroNotaFiscal||'NF a vincular'}<small>{c?.numeroPedidoFornecedor||'Pedido a gerar'}</small></td><td>{c?.motorista||'A definir'}<small>{c?.modalidadeFrete==='CIF'?'CIF • sem frete separado':c?.modalidadeFrete==='FOB'?'FOB • '+(c.freteValor===undefined?'valor a informar':money(c.freteValor)):'Modalidade a definir'}</small></td><td>{c?.fase||ext?.status||row.sales[0]?.status}<small>{row.history?'Arquivada no histórico':'Em operação'}</small></td><td><div className="sheet-actions">{c&&!loadsOnly?<button type="button" onClick={()=>openOperation(row)}>Abrir OS</button>:<>
  <button type="button" onClick={()=>setEditor({kind:'details',rowId:row.id})}>Administrar</button>
  {!row.history&&row.sales.length>0&&<button type="button" disabled={!canEdit} onClick={()=>workspace(c?'cargas':'fornecedor',row)}>{c?'Dossiê da carga':'Pedido ao fornecedor'}</button>}
 </>}{driverAction(row,'Motorista / condições')}{financialAction(row)}{supplierAction(row)}{editOSAction(row)}{gmailButton(row)}{deleteButton(row)}</div>{gmailStatus(row)}</td></tr>;})}</tbody></table>{!shown.length&&<p>Nenhuma operação neste filtro.</p>}</div>
 {editor&&<section className="sheet-editor" aria-label="Operação selecionada"><div className="sheet-toolbar"><h3 tabIndex={-1} ref={editorHeading}>{editor.kind==='invoices'?'Notas recebidas • destinação':
  editor.kind==='workflow'&&editor.tab==='ordem'&&currentOS?'Motorista · '+label(currentOS):
  editor.kind==='workflow'&&editor.tab==='fornecedor-os'&&currentOS?'Fornecedor · '+label(currentOS):
  editor.kind==='workflow'?'Operação da venda':'Administrar venda / carga'}</h3><button type="button" className="secondary" onClick={closeEditor}>Fechar detalhes</button></div>
 {currentOS&&<><div className="sheet-mobile-actions" role="group" aria-label="Ações da OS">
  <button type="button" disabled={busy} onClick={()=>openOperation(currentOS)}>Abrir OS</button>
  {driverAction(currentOS)}
  {editor.kind!=='osPayment'&&editOSAction(currentOS)}{financialAction(currentOS)}{supplierAction(currentOS)}{gmailButton(currentOS)}{deleteButton(currentOS)}
 </div>{gmailStatus(currentOS)}</>}
 {editor.kind==='osPayment'&&currentOS&&<section aria-label="Editar pagamento da venda">
  <h3>Editar OS · {label(currentOS)}</h3>
  {editablePurchase(currentOS)&&<button type="button" disabled={busy} onClick={()=>workspace('cargas',currentOS,{editPurchase:true})}>Editar pedido do fornecedor</button>}
  {error&&!deletion&&<p role="alert" className="sheet-error">{error}</p>}
  {currentOS.sales.some(v=>!terminalSale(v))&&<SalePaymentEditor key={currentOS.id} row={currentOS} run={run} busy={busy} onSaved={()=>openOperation(currentOS)}/>}
 </section>}
 {financialDossier&&<section aria-label="Financeiro da OS">
  <LoadFinancialSummary finance={financialDossier.finance} reconciled={financialDossier.reconciliation.status==='CONCILIADA'}/>
 </section>}
 {editor.kind==='workflow'&&<OrdersWorkspace key={[editor.tab,editor.cargaId,editor.editPurchase,editor.saleIds.join(',')].join(':')} embedded data={data} currentUser={currentUser} onCommit={async b=>{const out=await onCommit(b);if(b.action==='SUPPLIER_CREATE'&&out.cargaId)setEditor({...editor,tab:'cargas',cargaId:out.cargaId});if(b.action==='SUPPLIER_EDIT'&&editor.editPurchase)setEditor({...editor,tab:'cargas',editPurchase:false});return out;}} initialTab={editor.tab==='fornecedor-os'?'cargas':editor.tab} focusCargaId={editor.cargaId} initialPurchaseEdit={editor.editPurchase} showScopedSupplier={editor.tab==='fornecedor-os'} saleIds={editor.saleIds} onNavigate={id=>{if(id==='conferencia')setEditor({kind:'invoices',saleIds:editor.saleIds});else workspace(id==='clientes'?'venda':'cargas');}} onBilling={onBilling} onRefresh={onRefresh} allowSaleAttachment={canEdit} renderLoadAudit={!loadsOnly&&editor.cargaId?load=>{
  const row=rows.find(item=>item.load?.id===load.id);
  return row?audit(row):null;
 }:undefined}/>}
 {editor.kind==='invoices'&&<InvoiceInbox data={data} saleIds={editor.saleIds} run={run} busy={busy||!canEdit} renderInvoiceFiles={renderInvoiceFiles}/>}
 {editor.kind==='link'&&<><p>As vendas selecionadas serão administradas no dossiê da carga escolhida.</p><label>Carga de destino<select aria-label="Carga de destino" defaultValue="" onChange={e=>{const cargaId=e.target.value;if(cargaId)run({action:'SALES_LINK',cargaId,vendaIds:editor.saleIds}).then(()=>{setSelected([]);setEditor({kind:'workflow',tab:'cargas',cargaId,saleIds:editor.saleIds});}).catch(()=>{});}}><option value="">Selecione...</option>{(data.cargas||[]).filter(c=>!c.finalizadaEm&&c.status!=='CANCELADA').map(c=><option key={c.id} value={c.id}>{c.codigo} • {c.fornecedor} • {c.qtd}</option>)}</select></label></>}
 {editor.kind==='details'&&(()=>{const row=rows.find(r=>r.id===editor.rowId);if(!row)return <p>Atualize a seleção.</p>;const ext=row.external;return <><h3>{label(row)}</h3>{ext&&!row.history&&<><p>{ext.cliente} • {money(ext.total)} • {ext.status}</p><ExternalReview key={ext.id} external={ext} busy={busy||!canEdit} run={run}/></>}{row.sales.map(v=><p key={v.id}>{v.numeroVenda} • {v.cliente} • {v.qtd} {v.produto} • {v.status}</p>)}{!row.history&&row.sales.length>0&&<div className="sheet-toolbar"><button type="button" disabled={!canEdit} onClick={()=>workspace(row.load?'cargas':'fornecedor',row)}>Abrir OS completa</button><button type="button" disabled={!canEdit||!!row.load} onClick={()=>setEditor({kind:'edit',rowId:row.id})}>Editar venda</button><label>Anexar documento<input type="file" accept=".pdf,.xml,.jpg,.jpeg,.png,.webp" disabled={!canEdit||busy} onChange={e=>{upload(e.target.files?.[0],row);e.target.value='';}}/></label></div>}<h4>Anexos da venda / carga</h4>{files(row).map(d=><p key={d.id}><button type="button" className="secondary" onClick={()=>openDocument(d)}>{d.categoria||'Documento'}</button> <span>{d.validationStatus||'Recebido'}</span><small className="sheet-file-name">{d.filename||d.nome}</small></p>)}{row.load&&<>{row.load.cancelamento&&<p>Motivo do cancelamento: {row.load.cancelamento.motivo}</p>}<p>{row.load.modalidadeFrete==='CIF'?'CIF: sem cobrança ou comprovante de frete separado.':'FOB: informar o frete combinado; comprovante no dossiê quando houver pagamento de frete.'}</p><button type="button" disabled={!canEdit} onClick={()=>workspace('cargas',row)}>Abrir dossiê nesta tela</button></>}{audit(row)}</>;})()}
 {editor.kind==='edit'&&<SaleEditor key={editor.rowId} row={rows.find(r=>r.id===editor.rowId)} run={run} busy={busy||!canEdit} onSaved={()=>setEditor({kind:'details',rowId:editor.rowId})}/>}
 </section>}
 {deletion&&<dialog ref={deleteDialog} className="sheet-delete-dialog" aria-labelledby="sheet-delete-title"
  onCancel={event=>{event.preventDefault();if(!busy)setDeletion(null);}}>
  <h3 id="sheet-delete-title">Excluir {deletion.cargaId?'OS '+deletion.number.replace(/^OS[-\s]+/i,''):'venda '+deletion.number}?</h3>
  {deletion.customer&&<p>{deletion.customer}</p>}
  <p>{deletion.cargaId?'A OS será cancelada e ficará no Histórico com os anexos.':'A venda sairá de Em operação e ficará no Histórico com os anexos.'}</p>
  {error&&<p role="alert" className="sheet-error">{error}</p>}
  <div className="sheet-delete-actions">
   <button type="button" autoFocus disabled={busy} onClick={()=>setDeletion(null)}>Voltar</button>
   <button type="button" className="sheet-delete sheet-delete-confirm" disabled={busy} onClick={confirmDeletion}>{busy?'Excluindo…':'Confirmar exclusão'}</button>
  </div>
 </dialog>}
 </section>;
}
function ExternalReview({external,run,busy}){const [form,setForm]=useState({destino:external.destino||'',formaPagamento:'',condicaoPagamento:external.condicao||''});return <><div className="sheet-form"><label>Endereço / obra<input value={form.destino} onChange={e=>setForm({...form,destino:e.target.value})}/></label><label>Recebimento<select value={form.formaPagamento} onChange={e=>setForm({...form,formaPagamento:e.target.value})}><option value="">Selecione...</option>{['PIX','DINHEIRO','TRANSFERÊNCIA','CARTÃO','BOLETO','A PRAZO'].map(t=><option key={t}>{t}</option>)}</select></label><label>Prazo<input value={form.condicaoPagamento} onChange={e=>setForm({...form,condicaoPagamento:e.target.value})}/></label></div><button type="button" disabled={busy} onClick={()=>run({action:'EXTERNAL_ACCEPT',vendaId:external.id,...form}).catch(()=>{})}>Aprovar e receber na planilha</button><button type="button" disabled={busy} onClick={()=>{const motivo=prompt('Motivo da reprovação:');if(motivo)run({action:'EXTERNAL_REJECT',vendaId:external.id,motivo}).catch(()=>{});}}>Reprovar venda externa</button></>;}

function InvoiceInbox({data,saleIds,run,busy,renderInvoiceFiles}){
 const [history,setHistory]=useState(false),[noteId,setNoteId]=useState(''),[mapping,setMapping]=useState([]),[unit,setUnit]=useState(''),[supplier,setSupplier]=useState(''),[pallet,setPallet]=useState(''),[palletQty,setPalletQty]=useState('');
 const mode=supplierFreightMode((data.fornecedores||[]).find(f=>f.id===supplier));
 const notes=(data.notasFiscais||[]).filter(n=>allocatedInvoice(n)===history),note=(data.notasFiscais||[]).find(n=>n.id===noteId);
 function choose(n){setNoteId(n.id);setPallet(n.palletAplica==='SIM'?'SIM':n.palletAplica==='NÃO'||n.palletAplica==='NAO'?'NAO':'');setPalletQty(n.quantidadePaletes||'');setMapping((n.produtos||[]).map((i,index)=>({index,produtoId:(data.produtos||[]).find(p=>norm(p.nome)===norm(i.produto))?.id||''})));setSupplier((data.fornecedores||[]).find(f=>String(f.cnpj||'').replace(/\D/g,'')===String(n.emitenteCnpj||'').replace(/\D/g,'')&&f.cnpj)?.id||'');}
 return <><p>Galpão: entrada de estoque para venda balcão. Carga direta: uma NF agrupa as vendas selecionadas, sem entrada no galpão. Quantidades e unidades devem corresponder.</p><button type="button" className="secondary" onClick={()=>{setHistory(!history);setNoteId('');}}>{history?'Voltar às notas pendentes':'Ver notas já destinadas'}</button><div className="sheet-scroll"><table><thead><tr><th>NF</th><th>Fornecedor</th><th>Produtos</th><th>Valor</th><th>Destino</th></tr></thead><tbody>{notes.map(n=><tr key={n.id}><td><button type="button" onClick={()=>choose(n)}>{n.numero||n.id}</button></td><td>{n.emitente}</td><td>{n.produtos?.map(i=>i.quantidade+' '+i.produto).join(' / ')}</td><td>{money(n.valorNf)}</td><td>{n.destinacao||'Pendente'}</td></tr>)}</tbody></table>{!notes.length&&<p>Nenhuma nota neste filtro.</p>}</div>{note&&<div><h4>NF {note.numero} • {note.emitente}</h4><p>{saleIds.length} item(ns) de venda selecionado(s).</p>{!allocatedInvoice(note)&&<><div className="sheet-form"><label>Unidade de destino<select aria-label="Unidade da nota" value={unit} onChange={e=>setUnit(e.target.value)}><option value="">Selecione...</option>{(data.unidades||[]).filter(u=>u.ativo!==false).map(u=><option key={u.id} value={u.id}>{u.nome}</option>)}</select></label><label>Fornecedor<select value={supplier} onChange={e=>setSupplier(e.target.value)}><option value="">Selecione...</option>{(data.fornecedores||[]).filter(f=>f.ativo!==false).map(f=><option key={f.id} value={f.id}>{f.nome}</option>)}</select></label><label>Frete do fornecedor<input aria-label="Frete do fornecedor na NF" readOnly value={mode||"NÃO CONFIGURADO — EDITAR FORNECEDOR"}/></label><label>A nota contém pallets?<select value={pallet} onChange={e=>setPallet(e.target.value)}><option value="">Conferir na nota...</option><option value="NAO">Sem pallets</option><option value="SIM">Com pallets</option></select></label>{pallet==='SIM'&&<label>Quantidade de pallets<input type="number" min="1" step="1" value={palletQty} onChange={e=>setPalletQty(e.target.value)}/></label>}</div>{(note.produtos||[]).map((item,index)=><label key={index}>{item.quantidade} {item.unidade||''} • {item.produto}<select aria-label={'Produto da nota '+(index+1)} value={mapping[index]?.produtoId||''} onChange={e=>setMapping(old=>old.map(m=>m.index===index?{...m,produtoId:e.target.value}:m))}><option value="">Vincular ao produto cadastrado...</option>{(data.produtos||[]).filter(p=>p.ativo!==false).map(p=><option key={p.id} value={p.id}>{p.nome} • {p.unidadeMedida||p.unidadeVenda||p.unidade||'Confira unidade'}</option>)}</select></label>)}<div className="sheet-toolbar"><button type="button" disabled={busy} onClick={()=>run({action:'INVOICE_STOCK',notaId:note.id,unidadeId:unit,mapeamento:mapping}).then(()=>setNoteId('')).catch(()=>{})}>Incorporar ao estoque do galpão / balcão</button><button type="button" disabled={busy||!saleIds.length||(!mode&&!note?.cargaId)} onClick={()=>run({action:'INVOICE_ALLOCATE',notaId:note.id,vendaIds:saleIds,unidadeId:unit,modalidadeFrete:mode,fornecedorId:supplier,palletAplica:pallet===''?null:pallet==='SIM',quantidadePaletes:palletQty,mapeamento:mapping}).then(()=>setNoteId('')).catch(()=>{})}>Agrupar vendas nesta nota fiscal</button></div></>}{allocatedInvoice(note)&&<p>{note.status} • {note.destinacao} • documentos preservados no dossiê.</p>}</div>}<details><summary>Importar XML, conferir arquivos e dossiês recebidos</summary>{renderInvoiceFiles?.()}</details></>;
}
