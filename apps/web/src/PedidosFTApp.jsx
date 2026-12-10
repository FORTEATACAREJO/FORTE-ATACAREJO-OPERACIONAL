import {PURCHASES_TITLE} from './gestao-brand.js';
import {registerSharedTerms,customerRegisteredTerms,supplierRegisteredTerms,supplierTermsConfirmed} from './supplier-terms-selection.mjs';
import {paymentKey} from '../../../supabase/functions/orders-workflow/supplier-payment-terms.mjs';
import {useCallback,useEffect,useState} from 'react';
import OrdersWorkspace from './OrdersWorkspace.jsx';
import RegistryCleanup from './RegistryCleanup.jsx';
import {validSupplierCatalog} from '../../../supabase/functions/orders-workflow/supplier-catalog.mjs';
import {applyAuthUser,loadCloudState,saveCloudState,supabase} from './supabase.js';

export default function PedidosFTApp({profile,grants}){
 const allowed=profile.perfil==='MASTER'&&grants.vendas?.allowed;
 const [data,setData]=useState(null);
 const [notice,setNotice]=useState('');
 const [registryCleanup,setRegistryCleanup]=useState(false);
 const [channels,setChannels]=useState(null);
 const [checkingChannels,setCheckingChannels]=useState(false);
 const refresh=useCallback(async()=>{
  const state=await loadCloudState();
  if(!state)throw Error('Base do Forte Gestão indisponível. Tente novamente.');
  setData(applyAuthUser(state));
  return state;
 },[]);
 useEffect(()=>{
  if(allowed)refresh().catch(error=>setNotice(error.message));
 },[allowed,refresh]);

 const saveRegistry=useCallback(async(kind,item,original,prices=[])=>{
  if(!['produtos','fornecedores','clientes'].includes(kind))throw Error('Cadastro não permitido neste atalho.');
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
  if(kind==='clientes'&&prices.length){
   if(prices.some(p=>!(latest.produtos||[]).some(x=>x.id===p.produtoId&&x.ativo!==false)||!Number.isFinite(p.precoFinal)||p.precoFinal<=0))throw Error('Confira produtos e preços na base atual.');
   next.precosClientes=[...(latest.precosClientes||[]).filter(p=>p.clienteId!==item.id||!prices.some(x=>x.produtoId===p.produtoId)),...prices.map(p=>({...p,id:'pc-'+crypto.randomUUID(),clienteId:item.id,ativo:true}))];
  }
  const saved=await saveCloudState(next);
  if(!saved)throw Error('Servidor não confirmou o cadastro.');
  const confirmedRecord=saved[kind]?.find(row=>row.id===item.id);
  if(!confirmedRecord)throw Error('Cadastro não localizado na releitura.');
  if(kind==='clientes'&&item.website!==undefined&&String(confirmedRecord.website||'')!==String(item.website||''))throw Error('Site da empresa não confirmado na releitura do cadastro.');
  setData(applyAuthUser(saved));
  if(kind==='fornecedores'){
   const confirmed=saved.fornecedores?.find(f=>f.id===item.id);
   if(!supplierTermsConfirmed(item,confirmed))throw Error('Condições de pagamento não confirmadas na releitura do cadastro.');
   if(Array.isArray(item.expedicoes)&&(!Array.isArray(confirmed.expedicoes)||JSON.stringify([...confirmed.expedicoes].sort())!==JSON.stringify([...item.expedicoes].sort())||String(confirmed.localCarregamentoPadrao||'')!==String(item.localCarregamentoPadrao||'')))throw Error('Expedições não confirmadas na releitura do cadastro.');
  }
  return saved;
 },[]);
 function openUsers(){
  const details=document.querySelector('.ft-admin-tools');
  if(details)details.open=true;
  const button=document.querySelector('.ft-admin-tools .fa-admin-button');
  button?.click();
 }
 async function commit(body){
  const {data:receipt,error}=await supabase.functions.invoke('orders-workflow',{body});
  let message=receipt?.error;
  if(!message&&error?.context){
   try{message=(await error.context.json()).error;}catch{}
  }
  if(error||message)throw Error(message||error.message);
  try{const state=await refresh();if(body.action==='SUPPLIER_TERM'&&!state.fornecedores?.find(f=>f.id===body.fornecedorId)?.prazosPagamento?.some(t=>paymentKey(t)===paymentKey(body.pagamento)))throw Error('Condição não confirmada na releitura.');if(body.action==='TEST_ORDER_PURGE'&&(state.cargas||[]).some(c=>c.id===body.cargaId))throw Error('Exclusão não confirmada: a OS continua no servidor.');}catch(e){setNotice('A operação foi recebida. Atualize as cargas para conferir.');if(['SUPPLIER_TERM','TEST_ORDER_PURGE','OPERATIONAL_RULES_SAVE'].includes(body.action))throw e;}
  return receipt;
 }
 async function checkChannels(){
  setCheckingChannels(true);setChannels(null);
  try{
   const {data:out,error}=await supabase.functions.invoke('order-communications',{body:{action:'CHANNEL_STATUS'}});
   if(error||out?.error){
    let detail=out?.error||error?.message||'Não foi possível conferir os canais.';
    if(error?.context)try{detail=(await error.context.clone().json()).error||detail;}catch{}
    throw Error(detail);
   }
   setChannels(out);
  }catch(e){setChannels({error:e.message||'Falha ao consultar os canais.'});}
  finally{setCheckingChannels(false);}
 }
 async function signOut(){
  const {error}=await supabase.auth.signOut();
  if(error)setNotice('Não foi possível sair. Tente novamente.');
  else window.location.reload();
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
 const homeLink=<a href="/">Voltar ao início do Forte Gestão</a>;
 const extraActions=<>
  {allowed&&<button type="button" onClick={event=>{closeTools(event);setRegistryCleanup(true);}}>Saneamento de cadastros</button>}
  <div data-forte-top-actions/>
  {allowed&&<button type="button" disabled={checkingChannels} onClick={event=>{closeTools(event);checkChannels();}}>Conferir e-mail / WhatsApp</button>}
  <button type="button" onClick={event=>{closeTools(event);signOut();}}>Sair</button>
 </>;
 return <main className="pedidos-ft-standalone">
  {(!allowed||!data)&&<header className="pedidos-ft-toolbar">
   {homeLink}
   <details className="ft-admin-tools"><summary aria-label="Mais opções">⋮</summary><div className="ft-toolbar-menu">{extraActions}</div></details>
  </header>}
  {!allowed?<section className="ft-guard" role="alert"><h1>{PURCHASES_TITLE}</h1><p>Acesso exclusivo para usuários Master autorizados.</p></section>:
   <>
    {registryCleanup&&<RegistryCleanup onClose={()=>setRegistryCleanup(false)} onSaved={refresh}/>}
    {notice&&<p role="alert" className="ft-warning">{notice}</p>}
    {channels&&<section className="ft-channel-check" role="status"><header><h3>Verificação de e-mail e WhatsApp Business</h3><button type="button" onClick={()=>setChannels(null)}>Fechar</button></header>{channels.error?<p className="ft-warning">{channels.error}</p>:<><p><strong>E-mail Hostinger:</strong> {channels.email?.ready?'✓ Caixa autorizada':'⚠ Verificação pendente'} — {channels.email?.detail}</p><p><strong>WhatsApp Business:</strong> {channels.whatsapp?.connected?'✓ Conexão cadastrada':'⚠ Conexão não confirmada'}</p><p><strong>Pedido ao fornecedor em PDF:</strong> {channels.whatsapp?.fornecedor?.ready?'✓ Modelo aprovado':'⚠ Modelo pendente'} — {channels.whatsapp?.fornecedor?.detail}</p><p><strong>Ordem ao motorista em PDF:</strong> {channels.whatsapp?.motorista?.ready?'✓ Modelo aprovado':'⚠ Modelo pendente'} — {channels.whatsapp?.motorista?.detail}</p><small>Essa conferência não dispara mensagens. O aceite de envio não comprova a entrega ao destinatário.</small></>}</section>}
    {data?<OrdersWorkspace standalone homeLink={registryCleanup?null:homeLink} extraActions={extraActions} initialTab="dossie" data={data}
     currentUser={profile}
     onRefresh={refresh} onCommit={commit} onSaveRegistry={saveRegistry} onManageUsers={openUsers}
     onNavigate={()=>setNotice('Esta operação está disponível na área principal do Forte Gestão.')}
     onBilling={()=>setNotice('As cobranças são emitidas na área principal do Forte Gestão.')}/>:<section className="ft-guard">
     <h1>{PURCHASES_TITLE}</h1>
     {notice?<button type="button" onClick={()=>{setNotice('');refresh().catch(error=>setNotice(error.message));}}>Tentar novamente</button>:<p role="status">Carregando as cargas…</p>}
    </section>}
   </>}
 </main>;
}
