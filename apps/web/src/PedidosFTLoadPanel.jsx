import FtActionIcon from './FtActionIcon.jsx';
import {useRef,useState} from 'react';
import {buildPedidosFTDossier,dossierPending,pendingTypes} from './pedidos-ft-model.mjs';
import {loadReport,reportPDF} from './orders-reports';

const statuses=['Pendentes','Concluídas','Canceladas'];
const tones={'Pendentes':'warn','Concluídas':'good','Canceladas':'bad'};
const marks={'':'☰','Pendentes':'◷','Concluídas':'✓','Canceladas':'×'};
export function OperationIcon({symbol}){return <span className="ft-operation-icon" aria-hidden="true">{symbol}</span>;}
export function OperationStatusTabs({status,onChange}){
 return <nav className="ft-operation-status" aria-label="Situação das operações">
  {['',...statuses].map(value=><button type="button" key={value} className={'ft-outline ft-'+(tones[value]||'neutral')} aria-pressed={status===value} onClick={()=>onChange(value)}><OperationIcon symbol={marks[value]}/>{value||'Todas'}</button>)}
 </nav>;
}
const searchKey=value=>String(value??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export const operationStatus=load=>load.status==='CANCELADA'?statuses[2]:load.finalizadaEm?statuses[1]:statuses[0];
const reference=(load,order)=>order?.numero||load.numeroOS||'OS não vinculada';

export function LoadCloseConfirmation({load,onClose,busy=false}){
 const [checked,setChecked]=useState(false),[observation,setObservation]=useState(''),[saving,setSaving]=useState(false),[status,setStatus]=useState('');
 const lock=useRef(false);
 if(load.status==='CANCELADA')return null;
 if(load.finalizadaEm)return <div><span className="ft-pill ft-good">FINALIZADA</span><small>Concluída por {load.finalizadaPor||'Responsável não informado'} em {new Date(load.finalizadaEm).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small>{load.fechamentoPedro?.observacao&&<small>Observação: {load.fechamentoPedro.observacao}</small>}</div>;
 if(!onClose)return null;
 async function finish(){if(lock.current||!checked)return;lock.current=true;setSaving(true);setStatus('');try{await onClose(load.id,observation.trim());setChecked(false);setStatus('Confirmação registrada. Confira o status da carga.');}catch(e){setStatus(e.message||'Não foi possível finalizar.');}finally{lock.current=false;setSaving(false);}}
 return <div className="ft-close-confirmation"><label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" style={{width:18,height:18,flexShrink:0}} checked={checked} disabled={busy||saving} onChange={e=>setChecked(e.target.checked)}/> Conferi e imprimi o dossiê completo</label>{checked&&<><label>Observação (opcional)<textarea value={observation} maxLength={500} disabled={saving||busy} onChange={e=>setObservation(e.target.value)}/></label><button type="button" className="ft-primary ft-approve-action" disabled={busy||saving} onClick={finish}>{saving?'Finalizando…':'Confirmar carga finalizada'}</button></>}{status&&<p role="status">{status}</p>}</div>;
}

export function TestOrderPurge({load,os,onPurge,busy,initiallyOpen=false}){
 const [marked,setMarked]=useState(false),[confirmation,setConfirmation]=useState(''),[motivo,setMotivo]=useState(''),[status,setStatus]=useState(''),[saving,setSaving]=useState(false);
 const lock=useRef(false);
 if(!onPurge)return null;
 async function purge(){if(lock.current||!marked||confirmation!==os||motivo.trim().length<5)return;lock.current=true;setSaving(true);setStatus('');try{if(!confirm('Confirmo que esta OS é somente teste. A remoção é exclusivamente interna: não cancela pedidos externos, notas fiscais ou boletos, nem apaga documentos originais. Confirmar?'))return;await onPurge(load.id,os,motivo.trim(),true,true);setMarked(false);}catch(e){setStatus(e.message||'Exclusão bloqueada.');}finally{lock.current=false;setSaving(false);}}
 return <details open={initiallyOpen||undefined}><summary>Excluir pedido de teste — MASTER</summary><p className="ft-hint">Exclui a OS e o pedido interno sem efeitos externos. Vendas serão desvinculadas e preservadas. Documentos importados do Gmail podem ser desvinculados com preservação dos originais. Estoque, faturamento, cobranças e efeitos logísticos efetivos continuam protegidos. Envio de teste concluído pode ser removido do sistema após confirmação; a mensagem original permanece no destinatário.</p><label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" style={{width:18,height:18,flexShrink:0}} checked={marked} disabled={busy||saving} onChange={e=>setMarked(e.target.checked)}/> Confirmo que esta carga é somente de teste</label>{marked&&<><label>Digite {os} para confirmar<input value={confirmation} disabled={busy||saving} onChange={e=>setConfirmation(e.target.value)} autoComplete="off"/></label><label>Motivo da exclusão<textarea value={motivo} maxLength={500} disabled={busy||saving} onChange={e=>setMotivo(e.target.value)}/></label><button type="button" className="ft-outline ft-cancel-action" disabled={busy||saving||confirmation!==os||motivo.trim().length<5} onClick={purge}>{saving?'Excluindo…':'Excluir definitivamente esta OS'}</button></>}{status&&<p role="alert">{status}</p>}</details>;
}
export default function PedidosFTLoadPanel({data,cargas,showReports,onOpen,onClose,onPurge,onPurgeBatch,busy=false,pendingFilter=''}){
 const [selected,setSelected]=useState([]),[batchStatus,setBatchStatus]=useState(''),[batchBusy,setBatchBusy]=useState(false);
 const batchLock=useRef(false);
 const [query,setQuery]=useState('');
 const [status,setStatus]=useState(()=>showReports||pendingFilter?'':'Pendentes');
 const suppliers=new Map((data.fornecedores||[]).map(supplier=>[supplier.id,supplier.nome]));
 const orders=data.comprasFornecedor||[];
 const ordersById=new Map(orders.map(order=>[order.id,order]));
 const ordersByLoad=new Map(orders.map(order=>[order.cargaId,order]));
 const records=cargas.map(load=>{
  const order=ordersById.get(load.compraFornecedorId)||ordersByLoad.get(load.id);
  return {
   load,
   supplier:load.fornecedor||suppliers.get(load.fornecedorId)||order?.fornecedor,
   official:load.numeroPedidoFornecedor||order?.numeroPedidoFornecedor,
   os:reference(load,order),
   status:operationStatus(load),
  };
 });
 const term=searchKey(query);
 const filtered=records.filter(({load,supplier,official,os,status:current})=>
  (!pendingFilter||dossierPending(buildPedidosFTDossier(data,load.id)).includes(pendingFilter))&&
  (!status||status===current)&&
  searchKey([os,supplier,official,load.motorista].join(' ')).includes(term)
 );
 const visibleSelected=filtered.filter(r=>selected.includes(r.load.id)).map(r=>r.load.id);
 const allSelected=filtered.length>0&&visibleSelected.length===filtered.length;
 async function purgeBatch(){
  if(batchLock.current||!visibleSelected.length||!confirm('Excluir '+visibleSelected.length+' operação(ões)? Confirme que todas são testes. A remoção é exclusivamente interna: não cancela pedidos externos, notas fiscais ou boletos, nem apaga documentos originais. Vendas e auditoria serão preservadas. Se houver vínculo impeditivo, nenhuma será excluída.'))return;
  batchLock.current=true;setBatchBusy(true);setBatchStatus('');
  try{await onPurgeBatch(visibleSelected,'Exclusão em lote de operações de teste confirmada pelo MASTER');setSelected([]);setBatchStatus('Exclusão confirmada pelo servidor.');}
  catch(e){setBatchStatus(e.message||'Exclusão bloqueada.');}
  finally{batchLock.current=false;setBatchBusy(false);}
 }
 function downloadSummary(){
  const sections=statuses.map(title=>({
   title,
   rows:filtered.filter(record=>record.status===title).map(({load,supplier,official,os})=>
    [os,supplier,official&&'Pedido '+official,load.fase].filter(Boolean).join(' • ')
   ),
  })).filter(section=>section.rows.length);
  reportPDF('RESUMO DE CARGAS — FORTE GESTÃO',sections).save('Resumo de cargas do Forte Gestão.pdf');
 }
 return <section className="ft-card" aria-label={showReports?'Relatórios':'Todas as cargas'}>
  {pendingFilter&&<p><b>{pendingTypes.find(t=>t[0]===pendingFilter)?.[1]}</b></p>}
  <OperationStatusTabs status={status} onChange={setStatus}/>
  <label>Buscar carga<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="OS, fornecedor, pedido ou motorista"/></label>
  <p className="ft-hint">{filtered.length} de {records.length} cargas</p>
  {!showReports&&onPurgeBatch&&filtered.length>0&&<div><label><input type="checkbox" checked={allSelected} disabled={busy||batchBusy} onChange={e=>setSelected(e.target.checked?filtered.map(r=>r.load.id):[])}/> Selecionar todas as cargas exibidas</label><button type="button" className="ft-outline ft-cancel-action ft-action ft-action-delete" disabled={busy||batchBusy||!visibleSelected.length} onClick={purgeBatch}><FtActionIcon kind="delete"/>{batchBusy?'Excluindo…':'Excluir selecionadas ('+visibleSelected.length+')'}</button>{batchStatus&&<p role="status">{batchStatus}</p>}</div>}
  {showReports&&<button type="button" className="ft-primary" disabled={!filtered.length} onClick={downloadSummary}>Baixar resumo das cargas em PDF</button>}
  {filtered.length?<ul className="ft-doc-list ft-load-list">
   {filtered.map(({load,supplier,official,os,status:current})=><li key={load.id}>
    <div>
     {!showReports&&onPurgeBatch&&<label><input type="checkbox" aria-label={'Selecionar '+os} checked={selected.includes(load.id)} disabled={busy||batchBusy} onChange={e=>setSelected(old=>e.target.checked?[...new Set([...old,load.id])]:old.filter(id=>id!==load.id))}/> Selecionar</label>}
     <b>{os}{supplier&&' · '+supplier}</b>
     <span className={'ft-pill '+('ft-'+tones[current])}>{current==='Concluídas'?'FINALIZADA':current}</span>
     {current!=='Concluídas'&&load.fase&&<small>{load.fase}</small>}
     {official&&<small>Pedido oficial {official}</small>}
     {!showReports&&<LoadCloseConfirmation load={load} onClose={onClose} busy={busy}/>}
     {!showReports&&<TestOrderPurge load={load} os={os} onPurge={onPurge} busy={busy}/>}
    </div>
    {showReports
     ?<button type="button" className="ft-outline" aria-label={'Baixar PDF da carga '+os} onClick={()=>loadReport(data,load).save(os+'-DOSSIE.pdf')}>Baixar PDF</button>
     :<button type="button" className="ft-outline" aria-label={'Abrir carga '+os} onClick={()=>onOpen(load.id)}><OperationIcon symbol="📄"/>Abrir dossiê</button>}
   </li>)}
  </ul>:<p>Nenhuma carga encontrada.</p>}
 </section>;
}
