import {useEffect,useRef,useState} from 'react';
import {supabase} from './supabase.js';
import './pedidos-ft-quick-registry.css';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export default function RegistryCleanup({onClose,onSaved}){
 const [report,setReport]=useState(null),[busy,setBusy]=useState(false),[running,setRunning]=useState(false),[error,setError]=useState(''),[filter,setFilter]=useState('TODOS'),[query,setQuery]=useState('');
 const stop=useRef(false),lock=useRef(false);
 async function invoke(action,extra={}){
  const {data,error}=await supabase.functions.invoke('orders-workflow',{body:{action,...extra}});
  if(error||data?.error){let msg=data?.error;try{if(!msg&&error?.context)msg=(await error.context.json()).error;}catch{}throw Error(msg||error?.message||'Falha na operação.');}
  if(!Array.isArray(data?.rows))throw Error('Resposta de saneamento inválida.');
  setReport(data);return data;
 }
 useEffect(()=>{stop.current=false;invoke('REGISTRY_STATUS').catch(e=>setError(e.message));return()=>{stop.current=true;};},[]);
 async function run(retry=false){
  if(lock.current)return;lock.current=true;stop.current=false;setRunning(true);setError('');
  try{
   let out=await invoke(retry?'REGISTRY_RETRY_ERRORS':'REGISTRY_STATUS');
   while(!stop.current&&out.pendentes>0){
    const until=Number(out.nextAt||0)-Date.now();
    if(until>0){await wait(Math.min(until+100,1000));continue;}
    out=await invoke('REGISTRY_NEXT');if(out.pendentes>0)await wait(700);
   }
  }catch(e){setError(e.message);}finally{lock.current=false;setRunning(false);}
 }
 async function write(reverse=false){
  if(lock.current||!report)return;
  if(!window.confirm(reverse?'Reverter somente o último lote, se os campos não tiverem sido alterados?':'Gravar '+report.prontos+' fichas sem divergências, preenchendo somente campos vazios?'))return;
  lock.current=true;setBusy(true);setError('');
  try{await invoke(reverse?'REGISTRY_REVERSE':'REGISTRY_APPLY',{confirmado:true,version:report.version,...(reverse?{batchId:report.lastBatch.id}:{})});await onSaved?.();}
  catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}
 }
 const rows=report?.rows||[],count=status=>rows.filter(r=>r.status===status).length;
 const shown=rows.filter(r=>(filter==='TODOS'||r.status===filter)&&[r.nome,r.documento].join(' ').toLowerCase().includes(query.toLowerCase()));
 const close=()=>{stop.current=true;onClose();};
 return <div className="ft-quick-backdrop"><section className="ft-quick-modal" role="dialog" aria-modal="true" aria-label="Saneamento inteligente de cadastros">
  <header><div><h2>Saneamento inteligente de cadastros</h2><p>Clientes e fornecedores • Forte Gestão</p></div><button type="button" disabled={busy} onClick={close}>Fechar</button></header>
  <p>Preenche campos vazios por CNPJ e preserva dados comerciais. CPF é validado localmente; inscrição estadual de pessoa física requer fonte autorizada. A consulta não substitui a confirmação fiscal na SEFAZ.</p>
  <div className="ft-quick-grid">{[['Cadastros',report?.total],['CNPJs a consultar',report?.pendentes],['Prontos para gravar',report?.prontos],['Divergências',count('DIVERGÊNCIA')],['Duplicados',count('DUPLICADO')],['Inválidos ou sem documento',count('INVÁLIDO')+count('SEM DOCUMENTO')],['CPF a conferir',count('CPF — CONFERÊNCIA PENDENTE')],['Erros de consulta',count('ERRO DE CONSULTA')]].map(([label,value])=><div key={label} className="ft-clean-stat"><small>{label}</small><strong>{report?value??'—':'—'}</strong></div>)}</div>
  <div className="ft-quick-actions">
   {running?<button type="button" onClick={()=>{stop.current=true;}}>Pausar análise</button>:<button type="button" className="ft-consult" disabled={busy||!report||!report.pendentes} onClick={()=>run()}>Analisar todos os CNPJs</button>}
   <button type="button" className="secondary" disabled={busy||running||!count('ERRO DE CONSULTA')} onClick={()=>run(true)}>Repetir consultas com erro</button>
   <button type="button" className="secondary" disabled={busy||running} onClick={()=>invoke('REGISTRY_STATUS').catch(e=>setError(e.message))}>Atualizar prévia</button>
   <button type="button" className="ft-registry-save" disabled={busy||running||!report?.prontos} onClick={()=>write()}>Atualizar cadastros validados</button>
   {report?.lastBatch&&!report.lastBatch.reverted&&<button type="button" className="secondary" disabled={busy||running} onClick={()=>write(true)}>Reverter último lote ({report.lastBatch.count})</button>}
  </div>
  {running&&<p role="status">Análise em andamento. Mantenha esta tela aberta; os resultados ficam salvos para continuar depois.</p>}
  {error&&<p className="ft-quick-error" role="alert">{error}</p>}
  <div className="ft-quick-grid"><label>Buscar cadastro<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nome ou documento"/></label><label>Situação<select value={filter} onChange={e=>setFilter(e.target.value)}>{['TODOS',...new Set(rows.map(r=>r.status))].map(v=><option key={v}>{v}</option>)}</select></label></div>
  <div className="ft-clean-list">{shown.map(r=><details className="ft-customer-section" key={r.kind+':'+r.id}><summary>{r.nome} — {r.status}</summary><p>{r.kind} · {r.documento||'Documento ausente'}</p>{r.error&&<p>{r.error}</p>}{r.iePendente&&<p>IE da UF principal não confirmada.</p>}{r.changes.map(c=><p key={c.campo}>{c.campo}: {String(c.valor)}</p>)}{r.conflicts.length>0&&<p>Divergências preservadas: {r.conflicts.join(', ')}</p>}{r.inscricoesEstaduais?.map((ie,i)=><p key={i}>IE {ie.uf}: {ie.numero} — {ie.ativo?'Ativa na fonte':'Inativa na fonte'}</p>)}</details>)}</div>
 </section></div>;
}
