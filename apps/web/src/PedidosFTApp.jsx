import {DEFAULT_SALE_TABLE,DEFAULT_CUSTOMER_DISCOUNT,discountedPrice,ensureCustomerPrices,validDiscount} from './customer-pricing.mjs';
import {withCustomerCredit} from './customer-credit.mjs';
import {mergePrices} from './ProductCatalog.jsx';
import {withCustomerTerm,registerSharedTerms,customerRegisteredTerms,supplierRegisteredTerms,supplierTermsConfirmed} from './supplier-terms-selection.mjs';
import {useCallback,useEffect,useState} from 'react';
import OrdersWorkspace from './OrdersWorkspace.jsx';
import RegistryCleanup from './RegistryCleanup.jsx';
import {validSupplierCatalog} from '../../../supabase/functions/orders-workflow/supplier-catalog.mjs';
import {loadCloudState,saveCloudState,supabase} from './supabase.js';
import './pedidos-ft-standalone.css';

export async function savePedidosFTRegistry(kind,item,original,prices=[]){
 if(!['produtos','fornecedores','clientes'].includes(kind))throw Error('Cadastro não permitido neste atalho.');
 if(kind==='produtos'&&item.precoTabela==null)item={...item,precoTabela:DEFAULT_SALE_TABLE};
 if(kind==='clientes')item=withCustomerCredit(withCustomerTerm(item));
 const latest=await loadCloudState();
 if(!latest)throw Error('Base indisponível. Nenhum cadastro foi modificado.');
 const records=latest[kind]||[];
 if(original){
  const current=records.find(r=>r.id===original.id);
  if(!current)throw Error('Cadastro foi removido por outro usuário. Atualize e confira.');
  if(JSON.stringify(current)!==JSON.stringify(original))throw Error('Outro usuário alterou este cadastro. Reabra a edição para não sobrescrever alterações.');
 }else if(records.some(r=>r.id===item.id))throw Error('Identificação de cadastro em uso. Tente novamente.');
 if(kind==='fornecedores'&&!validSupplierCatalog(item.produtosNegociados||[],latest,item.id))throw Error('Produto não vinculado ao catálogo deste fornecedor ou custo inválido. Atualize o cadastro.');
 if(kind==='produtos'){
  const norm=v=>String(v||'').trim().toLocaleLowerCase('pt-BR');
  if(!norm(item.nome)||!norm(item.marca)||!Number.isFinite(Number(item.pesoKg))||Number(item.pesoKg)<=0)throw Error('Confira nome, marca e peso do produto.');
  if(records.some(p=>p.id!==item.id&&(norm(p.nome)===norm(item.nome)&&norm(p.marca)===norm(item.marca)||norm(item.codigoInterno)&&norm(p.codigoInterno)===norm(item.codigoInterno))))throw Error('Produto ou código interno já cadastrado.');
 }else{
  const digits=v=>String(v||'').replace(/\D/g,'');const doc=digits(kind==='clientes'?item.documento:item.cnpj);
  if(doc&&records.some(p=>p.id!==item.id&&digits(kind==='clientes'?p.documento:p.cnpj)===doc))throw Error('CPF/CNPJ já cadastrado.');
 }
 const terms=kind==='fornecedores'?supplierRegisteredTerms(item):kind==='clientes'?customerRegisteredTerms(item):[];
 const next={...latest,pagamentos:registerSharedTerms(latest.pagamentos||[],terms),[kind]:original?records.map(r=>r.id===item.id?item:r):[...records,item]};
 if(kind==='produtos'&&prices.length)next.precosClientes=mergePrices(latest,item,prices);
 if(kind==='clientes'&&prices.length){
  if(prices.some(p=>!(latest.produtos||[]).some(x=>x.id===p.produtoId&&x.ativo!==false)||(p.descontoPct!=null?!validDiscount(p.descontoPct):!Number.isFinite(p.precoFinal)||p.precoFinal<=0)))throw Error('Confira produtos e preços na base atual.');
  next.precosClientes=[...(latest.precosClientes||[]).filter(p=>p.clienteId!==item.id||!prices.some(x=>x.produtoId===p.produtoId)),...prices.map(p=>({...p,id:'pc-'+crypto.randomUUID(),clienteId:item.id,ativo:true,precoTabela:Number(latest.produtos.find(x=>x.id===p.produtoId)?.precoTabela??DEFAULT_SALE_TABLE)}))];
 }
 if(kind==='produtos'||kind==='clientes')next.precosClientes=ensureCustomerPrices(next,kind,item);
 const saved=await saveCloudState(next);
 if(!saved)throw Error('Servidor não confirmou o cadastro.');
 const confirmedRecord=saved[kind]?.find(row=>row.id===item.id);
 if(!confirmedRecord)throw Error('Cadastro não localizado na releitura.');
 if(kind==='clientes'&&item.website!==undefined&&String(confirmedRecord.website||'')!==String(item.website||''))throw Error('Site da empresa não confirmado na releitura do cadastro.');
 if(kind==='fornecedores'){
  const confirmed=saved.fornecedores?.find(f=>f.id===item.id);
  if(!supplierTermsConfirmed(item,confirmed))throw Error('Condições de pagamento não confirmadas na releitura do cadastro.');
  if(Array.isArray(item.expedicoes)&&(!Array.isArray(confirmed.expedicoes)||JSON.stringify([...confirmed.expedicoes].sort())!==JSON.stringify([...item.expedicoes].sort())||String(confirmed.localCarregamentoPadrao||'')!==String(item.localCarregamentoPadrao||'')))throw Error('Expedições não confirmadas na releitura do cadastro.');
 }
 return saved;
}

export default function PedidosFTApp({profile,data,initialTab,onRefresh,onCommit,onNavigate,onBilling,onStateChange,dossierNavigation,focusCargaId,onOpenImplantation}){
 const [registryCleanup,setRegistryCleanup]=useState(false);
 const [channels,setChannels]=useState(null);
 const [checkingChannels,setCheckingChannels]=useState(false);

 const saveRegistry=useCallback(async (...args)=>{
  const saved=await savePedidosFTRegistry(...args);
  onStateChange(saved);
  return saved;
 },[onStateChange]);
 function openUsers(){
  document.querySelector('.forte-access-admin .fa-admin-button')?.click();
 }
 async function checkChannels(){
  setCheckingChannels(true);setChannels(null);
  try{
   const {data:out,error}=await supabase.functions.invoke('order-communications',{body:{action:'CHANNEL_STATUS',scope:'SUPPLIER'}});
   if(error||out?.error){
    let detail=out?.error||error?.message||'Não foi possível conferir os canais.';
    if(error?.context)try{detail=(await error.context.clone().json()).error||detail;}catch{}
    throw Error(detail);
   }
   setChannels(out);
  }catch(e){setChannels({error:e.message||'Falha ao consultar os canais.'});}
  finally{setCheckingChannels(false);}
 }
 useEffect(()=>{
  const closeOutside=event=>{
   const menu=document.querySelector('.pedidos-ft-standalone .ft-admin-tools[open]');
   if(menu&&!menu.contains(event.target))menu.open=false;
  };
  document.addEventListener('pointerdown',closeOutside);
  return ()=>document.removeEventListener('pointerdown',closeOutside);
 },[]);
 function closeTools(event){
  const menu=event.currentTarget.closest('details');
  if(menu?.open){
   menu.open=false;
   menu.querySelector('summary')?.focus();
  }
 }
 const extraActions=<>
  <button type="button" onClick={event=>{closeTools(event);setRegistryCleanup(true);}}>Saneamento de cadastros</button>
  <button type="button" disabled={checkingChannels} onClick={event=>{closeTools(event);checkChannels();}}>Conferir e-mail de pedidos</button>
 </>;
 return <div className="pedidos-ft-page pedidos-ft-integrated">
  <section className="pedidos-ft-standalone">
   {registryCleanup&&<RegistryCleanup onClose={()=>setRegistryCleanup(false)} onSaved={onRefresh}/>}
   {channels&&<section className="ft-channel-check" role="status"><header><h3>Verificação do e-mail de pedidos</h3><button type="button" onClick={()=>setChannels(null)}>Fechar</button></header>{channels.error?<p className="ft-warning">{channels.error}</p>:<><p><strong>E-mail Hostinger:</strong> {channels.email?.ready?'✓ Caixa autorizada':'⚠ Verificação pendente'} — {channels.email?.detail}</p><small>A conferência consulta a autorização da caixa corporativa.</small></>}</section>}
   {data?<OrdersWorkspace standalone onOpenImplantation={onOpenImplantation} focusCargaId={focusCargaId} dossierNavigation={dossierNavigation} extraActions={extraActions} initialTab={initialTab} data={data}
    currentUser={profile} onRefresh={onRefresh} onCommit={onCommit} onSaveRegistry={saveRegistry} onManageUsers={openUsers}
    onNavigate={onNavigate} onBilling={onBilling}/>:<p role="status">Carregando as compras…</p>}
  </section>
 </div>;
}
