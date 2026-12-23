import {useState} from 'react';
import {supabase} from './supabase.js';
import {lastDriverFreightRate} from '../../../supabase/functions/orders-workflow/freight-rates.mjs';

const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const inputFields=[['nome','Nome completo','text'],['apelido','Apelido','text'],['telefone','Telefone / WhatsApp','tel'],
 ['email','E-mail','email'],['endereco','Endereço','text']];

async function saveAction(body){
 if(!supabase)throw Error('Conexão com o Forte Gestão indisponível.');
 const {data,error}=await supabase.functions.invoke('orders-workflow',{body:{requestId:crypto.randomUUID(),...body}});
 let detail=data?.error;
 if(error&&!detail)try{detail=(await error.context?.json())?.error;}catch{}
 if(error||detail)throw Error(detail||error.message);
 return data;
}

export function DriverContactEditor({driver,onSaved}){
 const [anterior,setAnterior]=useState(()=>Object.fromEntries(inputFields.map(([key])=>[key,String(driver[key]||'')])));
 const [form,setForm]=useState(()=>({...anterior,telefone:anterior.telefone||driver.whatsapp||''}));
 const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState(null);
 async function submit(event){
  event.preventDefault();
  setBusy(true);setFeedback(null);
  try{
   const fields={...form,telefone:form.telefone.replace(/\D/g,''),nome:form.nome.trim(),apelido:form.apelido.trim(),email:form.email.trim(),endereco:form.endereco.trim()};
   await saveAction({action:'DRIVER_PROFILE_EDIT',motoristaId:driver.id,anterior,...fields});
   setAnterior(fields);setForm(fields);setFeedback({text:'Dados cadastrais atualizados.'});
   await onSaved?.();
  }catch(error){setFeedback({text:error.message,error:true});}
  finally{setBusy(false);}
 }
 return <form className="ft-driver-review" aria-label="Editar dados do motorista" onSubmit={submit}>
  <h4>Editar dados do motorista</h4>
  <div className="ft-driver-review-grid">{inputFields.map(([field,label,type])=><label key={field}>{label}
   <input type={type} required={field==='nome'} value={form[field]} disabled={busy}
    onChange={event=>setForm(previous=>({...previous,[field]:event.target.value}))}/>
  </label>)}</div>
  <button type="submit" disabled={busy}>Salvar dados do motorista</button>
  {feedback&&<p role={feedback.error?'alert':'status'}>{feedback.text}</p>}
 </form>;
}

function FreightAmounts({load,loads,sales,canEdit,onSaved}){
 const [feedback,setFeedback]=useState(null),[busy,setBusy]=useState(false);
 const [agreed,setAgreed]=useState(()=>String(load.fretePorTon??lastDriverFreightRate(loads,load.motoristaId)??''));
 const [saleId,setSaleId]=useState(sales.length===1?sales[0].id:'');
 const sale=sales.find(row=>row.id===saleId);
 const proposal=load.fretePropostasCliente?.[saleId];
 const [drafts,setDrafts]=useState({});
 const quote=drafts[saleId]??String(proposal?.taxa??sale?.fretePorTon??'');
 const closed=Boolean(load.finalizadaEm||load.etapasConcluidas?.protocolo);
 const allowed=canEdit&&!closed&&!busy;
 async function submit(action,fields,message){
  setBusy(true);setFeedback(null);
  try{
   await saveAction({action,cargaId:load.id,...fields});
   await onSaved?.();setFeedback({text:message});
  }catch(error){setFeedback({text:error.message,error:true});}
  finally{setBusy(false);}
 }
 return <>
  <p>Peso da carga: {Number(load.pesoKg||0).toLocaleString('pt-BR')} kg</p>
  {load.modalidadeFrete==='FOB'?<form onSubmit={event=>{
   event.preventDefault();
   if(allowed&&Number(agreed)>0)submit('FREIGHT_AGREEMENT',{fretePorTon:agreed,motoristaEsperado:load.motoristaId},'Frete combinado registrado.');
  }}>
   <label>Frete combinado com o motorista (R$/t)<input type="number" min="0.01" step="0.01" value={agreed} disabled={!allowed}
    onChange={event=>setAgreed(event.target.value)}/></label>
   {load.fretePorTon==null&&Number(agreed)>0&&<p>Sugestão do último frete registrado para este motorista.</p>}
   {Number(agreed)>0&&<p>Total pelo peso da OS: {currency.format(Number(agreed)*Number(load.pesoKg||0)/1000)}</p>}
   {allowed&&<button type="submit" disabled={Number(agreed)<=0||Number(agreed)===Number(load.fretePorTon)}>Salvar frete combinado</button>}
  </form>:<p>Frete do motorista: {load.modalidadeFrete==='CIF'?'CIF':'modalidade a definir'}</p>}
  {sales.length>0?<form onSubmit={event=>{
   event.preventDefault();
   if(allowed&&sale&&quote.trim()!=='')submit('CUSTOMER_FREIGHT_PROPOSAL',
    {motoristaId:load.motoristaId,vendaId:sale.id,taxa:quote,anterior:proposal?.taxa},'Proposta de frete registrada.');
  }}>
   <label>Cliente e venda<select value={saleId} onChange={event=>setSaleId(event.target.value)}>
    <option value="">Selecione a venda</option>
    {sales.map(row=><option key={row.id} value={row.id}>{[row.cliente,row.numeroVenda].filter(Boolean).join(' · ')}</option>)}
   </select></label>
   {sale&&<>
    <label>Frete proposto ao cliente (R$/t)<input type="number" min="0" step="0.01" value={quote}
     disabled={!allowed} onChange={event=>setDrafts(previous=>({...previous,[saleId]:event.target.value}))}/></label>
    {quote!==''&&<p>Total proposto para esta venda: {currency.format(Number(quote)*sale.pesoKg/1000)}</p>}
    {allowed&&<button type="submit" disabled={quote.trim()===''||Number(quote)<0||Number(quote)===proposal?.taxa}>Salvar proposta ao cliente</button>}
   </>}
  </form>:<p>Vincule uma venda para registrar a proposta de frete ao cliente.</p>}
  {feedback&&<p role={feedback.error?'alert':'status'}>{feedback.text}</p>}
 </>;
}

export const driverFreightLoads=(data,driverId)=>(data?.cargas||[]).filter(load=>load.motoristaId===driverId&&load.status!=='CANCELADA');

export function DriverFreightPanel({data,driverId,initialCargaId,canEdit,onSaved}){
 const loads=driverFreightLoads(data,driverId);
 const [cargaId,setCargaId]=useState(initialCargaId);
 const load=loads.find(row=>row.id===cargaId)||(!cargaId&&loads.length===1?loads[0]:null);
 const sales=new Map();
 if(load)for(const row of data.vendas||[]){
  const id=row.grupoPedidoId||row.id;
  if(!row.clienteId||row.excluidaEm||/CANCELAD|ANULAD|REPROVAD|EXCLUI/i.test(row.status||'')||
   (row.cargaId?row.cargaId!==load.id:!(load.vendaIds||[]).includes(row.id)&&!(load.vendaIds||[]).includes(id)))continue;
  const group=sales.get(id)||{id,cliente:row.cliente,numeroVenda:row.numeroVenda,fretePorTon:row.fretePorTon,pesoKg:0};
  group.pesoKg+=Number(row.pesoKg||0);
  sales.set(id,group);
 }
 return <section className="ft-driver-review" aria-label="Fretes do motorista por OS">
  <h4>Frete da OS</h4>
  {loads.length?<label>Ordem de serviço<select value={load?.id||''} onChange={event=>setCargaId(event.target.value)}>
   <option value="">Selecione a OS</option>
   {loads.map(row=><option key={row.id} value={row.id}>{row.numeroOS||row.codigo}</option>)}
  </select></label>:<p>Nenhuma OS vinculada a este motorista.</p>}
  {load&&<FreightAmounts key={load.id} load={load} loads={loads} sales={[...sales.values()]} canEdit={canEdit} onSaved={onSaved}/>}
 </section>;
}
