import {useState} from 'react';
import {
 SUPPLIER_DUE_DAY_OPTIONS,SUPPLIER_PAYMENT_METHODS,formatSupplierDueDays,supplierRegisteredTerms,
 supplierPreferredTerm,supplierPaymentMethod,toggleSupplierDueDay,parseDueDays,
 parseCustomSupplierDueDays,sharedPaymentTerms,addSupplierTerm
} from './supplier-terms-selection.mjs';

export default function SupplierPaymentPreferences({supplier,registered,onChange,onRegisterTerm,onChooseTerm,catalogState={}}){
 const [candidate,setCandidate]=useState('');
 const [custom,setCustom]=useState('');
 const [customError,setCustomError]=useState('');
 const [registerBusy,setRegisterBusy]=useState(false);
 const [registerStatus,setRegisterStatus]=useState('');
 const [registerError,setRegisterError]=useState('');
 const days=parseDueDays(candidate);
 const formatted=candidate;
 const method=supplierPaymentMethod(supplier.formaPagamentoPadrao);
 const terms=supplierRegisteredTerms(supplier);
 const preferred=supplierPreferredTerm(supplier);
 const catalogTerms=sharedPaymentTerms(catalogState,'fornecedores');
 const isRegistered=supplierRegisteredTerms(registered||{}).includes(formatted);

 function prepare(term){
  setCandidate(term);
  setRegisterStatus('');
  setRegisterError('');
 }
 function addCustom(){
  const parsed=parseCustomSupplierDueDays(custom);
  if(parsed.error){setCustomError(parsed.error);return;}
  stageCondition(formatSupplierDueDays(parsed.days));
  setCustom('');
  setCustomError('');
 }
 function stageCondition(term){
  onChange(row=>addSupplierTerm(row,term));
  prepare(term);
 }
 async function registerCondition(){
  if(!formatted||!registered?.id||!onRegisterTerm||registerBusy||isRegistered)return;
  setRegisterBusy(true);
  setRegisterStatus('');
  setRegisterError('');
  try{
   await onRegisterTerm(formatted);
   onChange(row=>addSupplierTerm(row,formatted));
   setRegisterStatus('Condição '+formatted+' confirmada no cadastro do fornecedor.');
  }catch(error){
   setRegisterError(error?.message||'Não foi possível confirmar a gravação.');
  }finally{setRegisterBusy(false);}
 }

 return <fieldset className="ft-supplier-terms" disabled={registerBusy}>
  <legend>Pagamento e prazos do fornecedor</legend>
  <label>Forma de pagamento padrão
   <select value={method} onChange={e=>{const value=e.target.value;onChange(row=>({...row,prazosPagamento:supplierRegisteredTerms(row),formaPagamentoPadrao:value}));}}>
    <option value="">Selecione a forma de pagamento</option>
    {method&&!SUPPLIER_PAYMENT_METHODS.includes(method)&&<option value={method}>{method}</option>}
    {SUPPLIER_PAYMENT_METHODS.map(value=><option value={value} key={value}>{value==='BOLETO'?'Boleto convencional':value}</option>)}
   </select>
  </label>
  <label>Condição preferencial
   <select value={preferred} onChange={e=>{const term=e.target.value;onChange(row=>({...row,condicaoPagamento:term,prazosNegociadosDias:parseDueDays(term)}));}}>
    <option value="" disabled>Selecione uma condição</option>
    {terms.filter(term=>parseDueDays(term).length).map(term=><option key={term}>{term}</option>)}
    {preferred&&!terms.includes(preferred)&&<option>{preferred}</option>}
   </select>
  </label>
  <fieldset className="ft-supplier-due-options">
   <legend>Adicionar condição negociada</legend>
   <label>Condições de pagamento prontas
    <select value={catalogTerms.includes(candidate)?candidate:''} onChange={e=>prepare(e.target.value)}>
     <option value="">Selecione uma condição completa</option>
     {catalogTerms.map(term=><option key={term}>{term}</option>)}
    </select>
   </label>
   <p>Marque os vencimentos que compõem uma única condição, como 7/14/21 dias.</p>
   <div className="ft-supplier-due-grid">
    {SUPPLIER_DUE_DAY_OPTIONS.map(day=><label key={day} className="ft-supplier-due-choice">
     <input type="checkbox" checked={days.includes(day)} onChange={()=>prepare(formatSupplierDueDays(toggleSupplierDueDay(days,day)))}/>
     <span>{day===0?'À vista':day+' dias'}</span>
    </label>)}
   </div>
   <div className="ft-supplier-add-day">
    <label>Condição personalizada em dias
     <input value={custom} onChange={e=>{setCustom(e.target.value);setCustomError('');}}
      onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addCustom();}}} placeholder="Ex. 7/14/21/28"/>
    </label>
    <button type="button" className="secondary" disabled={!custom.trim()} onClick={addCustom}>Adicionar condição personalizada</button>
   </div>
   {customError&&<p role="alert">{customError}</p>}
   <p role="status">{formatted||'Selecione os vencimentos'}</p>
   <button type="button" disabled={!formatted||terms.includes(formatted)} onClick={()=>stageCondition(formatted)}>Adicionar ao cadastro</button>
   {registered?.id&&onRegisterTerm&&<button type="button" className="secondary" disabled={!formatted||isRegistered} onClick={registerCondition}>
    {registerBusy?'Registrando…':'REGISTRAR CONDIÇÃO '+formatted}
   </button>}
   {isRegistered&&onChooseTerm&&<button type="button" className="secondary" onClick={()=>onChooseTerm(formatted)}>Usar {formatted} no pedido</button>}
   {registerStatus&&<p role="status">{registerStatus}</p>}
   {registerError&&<p role="alert">{registerError}</p>}
  </fieldset>
  {terms.length>0&&<div className="ft-supplier-registered-terms">
   <strong>Condições já cadastradas neste fornecedor ou adicionadas nesta edição</strong>
   <ul>{terms.map(term=><li key={term}>{term}</li>)}</ul>
  </div>}
 </fieldset>;
}
