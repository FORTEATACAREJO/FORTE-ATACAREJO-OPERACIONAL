import {lastDriverFreightRate} from '../../../supabase/functions/orders-workflow/freight-rates.mjs';
import {supplierConfirmationChannel} from '../../../supabase/functions/orders-workflow/communications.mjs';
import {useState} from 'react';
import {supplierProducts,supplierTerms,supplierExpeditions} from '../../../supabase/functions/orders-workflow/domain.mjs';
import {supplierBuyerCode} from '../../../supabase/functions/orders-workflow/supplier-buyer-codes.mjs';
import {supplierFreightMode} from '../../../supabase/functions/orders-workflow/supplier-freight-mode.mjs';
import {paymentBaseDate,paymentSchedule,paymentScheduleText} from '../../../supabase/functions/orders-workflow/supplier-payment-terms.mjs';
import {activeVehicleForDriver} from './frota-vinculos.mjs';
import {isDriverDraftSelectable} from './pedidos-ft-drivers.mjs';

const fmt=n=>Number(n).toLocaleString('pt-BR');
const ficticio={motorista:'FICTÍCIO',placas:['ABC1234'],provisorio:true};
const initial=()=>({supplier:'',unit:'',date:paymentBaseDate(new Date()),term:'',origin:'',driver:'FICTICIO',freightRate:'',items:[]});
const unitsPerPallet=product=>{
 const size=Number(product?.palletQtd||product?.qtdPorPallet||product?.sacosPorPallet||product?.unidadesPorPallet);
 return Number.isSafeInteger(size)&&size>0?size:0;
};
const searchKey=value=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const isCiplan=s=>/CIPLAN/i.test(String(s?.nome||s?.id||''));
export function transportPreview(freight,ciplan,transport){
 return freight==='FOB'&&!ciplan?{motorista:transport.motorista,placas:[...transport.placas],provisorio:transport.provisorio}:{};
}
function readDraft(key){
 if(!key)return null;
 try{
  const saved=JSON.parse(localStorage.getItem(key));
  if(!saved?.form||!Array.isArray(saved.form.items)||!Number.isFinite(Date.parse(saved.savedAt)))return null;
  return saved;
 }catch{return null;}
}
export default function PedidosFTAgentEntry({data={},fleetLinks=[],fleetVehicles=[],busy=false,onContinuePurchase,draftKey,manual=false}){
 const [driverQuery,setDriverQuery]=useState('');
 const [draft,setDraft]=useState(()=>readDraft(draftKey)),[draftStatus,setDraftStatus]=useState('');
 function saveDraft(){
  const saved={form,savedAt:new Date().toISOString()};
  try{
   localStorage.setItem(draftKey,JSON.stringify(saved));setDraft(saved);
   setDraftStatus('Rascunho salvo neste aparelho.');
  }catch{setDraftStatus('Não foi possível salvar o rascunho neste aparelho.');}
 }
 function restoreDraft(){
  if(!draft)return;
  setForm({...initial(),...draft.form});setDriverQuery('');setReview(null);setApproved(false);setOpen(true);
  setDraftStatus('Rascunho reaberto para edição.');
 }
 const [open,setOpen]=useState(true),[form,setForm]=useState(initial),[review,setReview]=useState(null),[approved,setApproved]=useState(false);
 const suppliers=(data.fornecedores||[]).filter(s=>s.id&&s.ativo!==false);
 const units=(data.unidades||[]).filter(u=>u.id&&u.ativo!==false&&u.cnpj);
 const supplier=suppliers.find(s=>s.id===form.supplier),unit=units.find(u=>u.id===form.unit);
 const code=supplierBuyerCode(supplier,unit);
 const channel=supplierConfirmationChannel(supplier)||(supplier?.emailPedidos||supplier?.email?'EMAIL':'WHATSAPP');
 const title=manual?'Pedido manual ao fornecedor':'Agente Master — pedido ao fornecedor';
 const ciplan=isCiplan(supplier),freight=ciplan?'CIF':supplierFreightMode(supplier);
 const products=supplier?supplierProducts(data,supplier.id):[];
 const terms=supplier?supplierTerms(data,supplier.id):[];
 const origins=supplier?supplierExpeditions(data,supplier.id):[];
 const drivers=(data.motoristas||[]).filter(isDriverDraftSelectable);
 const driver=drivers.find(d=>d.id===form.driver);
 const query=searchKey(driverQuery);
 const matchingDrivers=drivers.filter(d=>{
  if(!query)return true;
  const linked=activeVehicleForDriver({links:fleetLinks,vehicles:fleetVehicles,driverId:d.id})?.vehicle;
  return [d.nome,d.cpf,d.placa1,d.placa2,d.placa3,d.placa4,linked?.placa,...(linked?.placas_carretas||[])].some(value=>searchKey(value).includes(query));
 });
 const driverChoices=driver&&!matchingDrivers.includes(driver)?[driver,...matchingDrivers]:matchingDrivers;
 const vehicle=driver&&activeVehicleForDriver({links:fleetLinks,vehicles:fleetVehicles,driverId:driver.id})?.vehicle;
 const legacy=driver?[driver.placa1,driver.placa2,driver.placa3,driver.placa4].filter(Boolean):[];
 const plates=vehicle?.placa?[vehicle.placa,...(vehicle.placas_carretas?.length?vehicle.placas_carretas:legacy[0]===vehicle.placa?legacy.slice(1):[])]:legacy;
 const transport=form.driver==='FICTICIO'?ficticio:{motorista:driver?.nome||'',placas:plates,provisorio:false};
 const lines=form.items.map(i=>{const p=products.find(p=>p.id===i.id);return {id:i.id,produto:p?.nome||'',pesoKg:Number(p?.pesoKg||0),qtd:Number(i.qtd),pallet:unitsPerPallet(p)};});
 const total=lines.reduce((a,b)=>a+b.qtd,0),weight=lines.reduce((a,b)=>a+b.qtd*b.pesoKg,0);
 const schedule=paymentSchedule(form.term,form.date);
 const errors=[];
 if(!supplier||!unit||!code)errors.push('Selecione fornecedor, CNPJ e código cadastrado.');
 if(!freight||!origins.some(o=>o.nome===form.origin)||!terms.includes(form.term)||!schedule.vencimentosPagamento.length)errors.push('Confira frete, expedição, data e pagamento.');
 if(!lines.length||lines.some(l=>!l.produto||!Number.isInteger(l.qtd)||l.qtd<=0||l.qtd>2000||l.pesoKg<=0))errors.push('Selecione os produtos e informe de 1 a 2.000 sacos por item.');
 for(const line of lines.filter(line=>line.produto)){
  if(!line.pallet)errors.push('Cadastre a quantidade por palete de '+line.produto+'.');
  else if(line.qtd>0&&line.qtd%line.pallet!==0)errors.push(line.produto+' — use múltiplos de '+fmt(line.pallet)+' sacos.');
 }
 if(freight==='FOB'&&driver&&form.freightRate&&!(Number(form.freightRate)>0))errors.push('Confira o frete por tonelada.');
 if(!transport.motorista||!transport.placas[0])errors.push('Selecione motorista com veículo vinculado ou FICTÍCIO.');
 const update=patch=>{setForm(f=>({...f,...patch}));setReview(null);setApproved(false);};
 const close=()=>{setOpen(false);setReview(null);setApproved(false);};
 function prepare(){
  if(errors.length||busy||review)return;
  const external={fornecedor:supplier.nome,comprador:'FORTE ATACAREJO LTDA',cnpj:unit.cnpj,codigo:code,data:form.date,pagamento:form.term,vencimentos:schedule.vencimentosPagamento,expedicao:form.origin,frete:freight,produtos:lines,totalSacos:total,pesoTotalKg:weight,...transportPreview(freight,ciplan,transport)};
  setReview({external,internal:{motorista:transport.motorista,placas:[...transport.placas],provisorio:transport.provisorio}});setApproved(false);
 }
 return <section className="ft-card" aria-label={manual?title:"Agente Master — compras"}>
  <div className="ft-card-heading"><h3>{title}</h3><button type="button" className={open?'ft-outline':'ft-primary'} disabled={busy} aria-expanded={open} onClick={()=>open?close():setOpen(true)}>{open?'Recolher formulário':'Abrir formulário do agente'}</button></div>
  {draftKey&&<div className="ow-actions">
  <button type="button" className="ft-outline" disabled={busy} onClick={saveDraft}>Salvar rascunho</button>
  {draft&&<button type="button" className="ft-outline" disabled={busy} onClick={restoreDraft}>Retomar rascunho</button>}
  {draftStatus&&<p role="status">{draftStatus}</p>}
 </div>}
 <p className="ft-hint">Confira a prévia e continue para gravar o pedido. {manual?'O botão de envio fica na OS, pelo canal cadastrado.':'O envio é confirmado na OS.'}</p>
  {open&&<div>
   <label>Fornecedor<select aria-label="Fornecedor" value={form.supplier} disabled={!!review} onChange={e=>{const id=e.target.value;const next=suppliers.find(s=>s.id===id);const origin=supplierExpeditions(data,id).find(o=>o.nome===next?.localCarregamentoPadrao)?.nome||'';update({supplier:id,items:[],origin,term:id?supplierTerms(data,id)[0]||'':''});}}><option value="">Selecione</option>{suppliers.map(s=><option key={s.id} value={s.id}>{s.nome}</option>)}</select></label>
   <label>Comprador<select aria-label="Comprador" value="FORTE ATACAREJO LTDA" disabled={!!review} onChange={()=>{}}><option>FORTE ATACAREJO LTDA</option></select></label>
   <label>Código no fornecedor<select aria-label="Código no fornecedor" value={code} disabled={!!review} onChange={()=>{}}><option value={code}>{code||'A confirmar no cadastro do fornecedor'}</option></select></label>
   <label>Empresa / CNPJ<select aria-label="Empresa / CNPJ" value={form.unit} disabled={!!review} onChange={e=>update({unit:e.target.value})}><option value="">Selecione</option>{units.map(u=><option key={u.id} value={u.id}>{u.nome} — {u.cnpj}</option>)}</select></label>
   <label>Data do pedido<input type="date" value={form.date} disabled={!!review} onChange={e=>update({date:e.target.value})}/></label>
   <label>Pagamento<select aria-label="Pagamento" value={form.term} disabled={!!review} onChange={e=>update({term:e.target.value})}><option value="">Selecione</option>{terms.map(t=><option key={t} value={t}>{t}</option>)}</select></label>
   <p>Vencimentos previstos: {paymentScheduleText(schedule)||'A definir'}</p>
   <label>Expedição<select aria-label="Expedição" value={form.origin} disabled={!!review} onChange={e=>update({origin:e.target.value})}><option value="">Selecione</option>{origins.map(o=><option key={o.nome} value={o.nome}>{o.nome}</option>)}</select></label>
   <label>Frete<select aria-label="Frete" value={freight} disabled={!!review} onChange={()=>{}}><option value={freight}>{freight||'A confirmar no cadastro'}</option></select></label>
   <h4>Produtos comprados</h4>
   {form.items.map((i,index)=><div className="ft-client" key={index}><label>Produto {index+1}<select aria-label={'Produto '+(index+1)} value={i.id} disabled={!!review} onChange={e=>update({items:form.items.map((x,j)=>index===j?{...x,id:e.target.value,qtd:unitsPerPallet(products.find(p=>p.id===e.target.value))||''}:x)})}><option value="">Selecione</option>{products.filter(p=>p.id===i.id||!form.items.some(x=>x.id===p.id)).map(p=><option key={p.id} value={p.id}>{p.nome} — {p.pesoKg} kg</option>)}</select></label><label>Quantidade (sacos)<input type="number" inputMode="numeric" min={lines[index].pallet||1} max="2000" step={lines[index].pallet||1} aria-label={'Quantidade (sacos) '+(index+1)} value={i.qtd} disabled={!!review} onChange={e=>update({items:form.items.map((x,j)=>index===j?{...x,qtd:e.target.value}:x)})}/></label>{lines[index].pallet>0&&<label>Selecionar quantidade<select aria-label={'Selecionar quantidade '+(index+1)} disabled={!!review}
    value={Number(i.qtd)>0&&Number(i.qtd)<=2000&&Number(i.qtd)%lines[index].pallet===0?String(Number(i.qtd)):''}
    onChange={e=>{if(e.target.value)update({items:form.items.map((x,j)=>index===j?{...x,qtd:e.target.value}:x)});}}>
     <option value="">Escolha um múltiplo</option>
     {Array.from({length:Math.floor(2000/lines[index].pallet)},(_,n)=>(n+1)*lines[index].pallet).map(qty=><option key={qty} value={qty}>{fmt(qty)} sacos</option>)}
    </select></label>}{i.id&&<small>{lines[index].pallet?fmt(lines[index].pallet)+' sacos por palete':'Quantidade por palete não cadastrada'}</small>}<button type="button" className="ft-outline" disabled={!!review} onClick={()=>update({items:form.items.filter((_,j)=>j!==index)})}>Excluir produto</button></div>)}
   <button type="button" className="ft-outline" disabled={!!review||form.items.length>=products.length} onClick={()=>update({items:[...form.items,{id:'',qtd:''}]})}>+ Incluir produto</button>
   <p><strong>{fmt(total)} sacos · {fmt(weight)} kg</strong></p>
   <h4>Motorista e veículo</h4>
   <label>Buscar motorista<input type="search" placeholder="Nome, CPF ou placa" value={driverQuery} disabled={!!review} onChange={e=>setDriverQuery(e.target.value)}/></label>
   {query&&!matchingDrivers.length&&<p role="status">Nenhum motorista encontrado para essa busca.</p>}
   <label>Motorista<select aria-label="Motorista" value={form.driver} disabled={!!review} onChange={e=>update({driver:e.target.value,freightRate:lastDriverFreightRate(data.cargas,e.target.value)})}><option value="FICTICIO">FICTÍCIO — a contratar</option>{driverChoices.map(d=><option key={d.id} value={d.id}>{d.nome}</option>)}</select></label>
   {freight==='FOB'&&driver&&<label>Frete combinado (R$ por tonelada)<input type="number" inputMode="decimal" min="0.01" step="0.01" value={form.freightRate} disabled={!!review} onChange={e=>update({freightRate:e.target.value})}/></label>}
   <p>Placa do cavalo: <b>{transport.placas[0]||'A vincular'}</b></p><p>Carretas: {transport.placas.slice(1).join(' / ')||'—'}</p>
   <p className="ft-hint">{ciplan||freight==='CIF'?'Motorista e placas exclusivos do registro interno.':transport.provisorio?'FOB: dados provisórios; substituir após contratação e somente usar se o fornecedor aceitar.':'FOB: dados do transporte seguem na prévia externa.'}</p>
   {!review&&<><ul>{errors.map(e=><li key={e}>{e}</li>)}</ul><button type="button" className="ft-primary" disabled={busy||!!errors.length} onClick={prepare}>Gerar prévia do pedido</button></>}
   {review&&<section aria-label="Prévia exata do pedido ao fornecedor" className="ft-client">
    <h4>Prévia do pedido ao fornecedor</h4>
    {Object.entries({Fornecedor:review.external.fornecedor,Comprador:review.external.comprador,CNPJ:review.external.cnpj,'Código do cliente':review.external.codigo,Data:review.external.data.split('-').reverse().join('/'),Pagamento:review.external.pagamento,Vencimentos:paymentScheduleText({vencimentosPagamento:review.external.vencimentos}),Expedição:review.external.expedicao,Frete:review.external.frete}).map(([label,value])=><div className="ft-line" key={label}><span>{label}</span><b>{value}</b></div>)}
    {review.external.produtos.map(p=><div className="ft-line" key={p.id}><span>{p.produto} — {p.pesoKg} kg</span><b>{fmt(p.qtd)} sacos · {fmt(p.qtd/p.pallet)} palete(s)</b></div>)}
    <p><b>{fmt(review.external.totalSacos)} sacos · {fmt(review.external.pesoTotalKg)} kg</b></p>
    {review.external.motorista&&<><p>Motorista: {review.external.motorista}</p><p>Placas: {review.external.placas.join(' / ')}</p>{review.external.provisorio&&<p className="ft-warning">Dados provisórios — substituir antes da expedição; uso condicionado ao aceite do fornecedor.</p>}</>}
    <h4>Registro interno — não transmitido</h4><p>{review.internal.motorista} · {review.internal.placas.join(' / ')}</p>
    {review.external.frete==='FOB'&&form.freightRate&&<p>Frete interno: {Number(form.freightRate).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} por tonelada</p>}
    {manual&&<p>Canal de envio: <strong>{channel==='EMAIL'?'E-mail':'WhatsApp'}</strong></p>}
    {onContinuePurchase?<button type="button" className="ft-primary" disabled={busy} onClick={()=>onContinuePurchase({
     fornecedorId:form.supplier,unidadeId:form.unit,pagamento:review.external.pagamento,origem:review.external.expedicao,
     modalidadeFrete:review.external.frete,motoristaId:review.internal.provisorio?'':form.driver,fretePorTon:review.external.frete==='FOB'&&!review.internal.provisorio?form.freightRate:'',
     itens:review.external.produtos.map(item=>({produtoId:item.id,qtd:item.qtd}))
    })}>Continuar para gravar a OS</button>:
    !approved?<button type="button" className="ft-primary" onClick={()=>setApproved(true)}>Simular aprovação</button>:<p role="status">Aprovação simulada.</p>}
    <button type="button" className="ft-outline" onClick={()=>{setReview(null);setApproved(false);}}>Corrigir pedido</button>
    <button type="button" className="ft-outline" onClick={()=>{setForm(initial());setDriverQuery('');setReview(null);setApproved(false);}}>Cancelar pedido</button>
   </section>}
  </div>}
 </section>;
}
