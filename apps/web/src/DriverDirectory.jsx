import {useEffect,useMemo,useRef,useState} from 'react';
import {supabase} from './supabase.js';
import ForteOpMigrationAudit from './ForteOpMigrationAudit.jsx';
import {isDriverSelectable,isDriverDraftSelectable,driverRegistrationWarnings} from './pedidos-ft-drivers.mjs';
import {activeVehicleForDriver,linkedVehicleForRegistration,plateKey,validPlate,vehicleMatchesPlate} from './frota-vinculos.mjs';
import {searchKey} from '../../../supabase/functions/orders-workflow/complements.mjs';
import {driverIdentityKeys,reconcileFleetDrivers} from './frota-identidade.mjs';
import FleetLinkManager from './FleetLinkManager.jsx';
import OperationalDriverApproval from './OperationalDriverApproval.jsx';
import DriverIntake from './DriverIntake.jsx';
import './driver-directory-mobile.css';

const EMPTY={placa:'',carreta1:'',carreta2:'',carreta3:'',pixFrete:'',endereco:'',nome:'',cpf:'',whatsapp:'',email:'',cnh:'',categoria_cnh:'',validade_cnh:'',rntrc:'',proprietario_nome:'',chave_pix:'',favorecido_pix:'',capacidade_operacional_kg:''};
const digits=value=>String(value||'').replace(/\D/g,'');
const legacyForm=source=>({
 endereco:source.endereco||'',nome:source.nome||'',cpf:digits(source.cpf||''),whatsapp:digits(source.telefone||source.whatsapp||''),
 email:source.email||'',cnh:digits(source.cnh_registro||source.cnh||''),categoria_cnh:source.categoria_cnh||'',
 validade_cnh:source.validade_cnh||'',rntrc:source.rntrc||'',proprietario_nome:source.proprietario_nome||'',
 chave_pix:source.chave_pix||'',
 favorecido_pix:source.favorecido_pix||source.titular_pix||'',capacidade_operacional_kg:source.capacidade_operacional_kg??''
});
const cpfValido=value=>{
 const d=digits(value);
 if(d.length!==11||/^(\d)\1{10}$/.test(d))return false;
 const dig=n=>{let t=0;for(let i=0;i<n;i++)t+=Number(d[i])*(n+1-i);const r=t*10%11;return r===10?0:r};
 return dig(9)===Number(d[9])&&dig(10)===Number(d[10]);
};
const maskCpf=value=>{const d=digits(value);return d.length===11?`***.${d.slice(3,6)}.${d.slice(6,9)}-**`:'PENDENTE';};

export default function DriverDirectory({data,onClose,onPick,isAdmin=false,onDataRefresh,forForm,initialView='motoristas',initialDriverId='',initialMode='view',initialSearch=''}){
 const correcting=Boolean(initialDriverId&&forForm&&['edit','link-vehicle'].includes(initialMode));
 const [correction,setCorrection]=useState(initialMode==='link-vehicle'?'vehicle':'documents');
 const [query,setQuery]=useState(initialSearch);
 const [view]=useState('motoristas');
 const [reviewId,setReviewId]=useState(initialMode==='edit'?initialDriverId:'');
 const [vehicleEditorId,setVehicleEditorId]=useState(initialView==='veiculos'?initialDriverId:'');
 const [links,setLinks]=useState([]),[fleetReady,setFleetReady]=useState(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [existingSearch,setExistingSearch]=useState('');
 const [legacy,setLegacy]=useState([]),[existing,setExisting]=useState([]),[vehicles,setVehicles]=useState([]);
 const [selected,setSelected]=useState(null),[form,setForm]=useState(EMPTY),[editor,setEditor]=useState(initialMode==='new');
 const editorRef=useRef(null),initialCardRef=useRef(null);
 useEffect(()=>{if(editor&&editorRef.current)editorRef.current.scrollIntoView({block:'start',behavior:'instant'});},[editor,selected]);
 useEffect(()=>{if(fleetReady&&initialDriverId&&['edit','link-vehicle'].includes(initialMode))initialCardRef.current?.scrollIntoView({block:'start'});},[fleetReady,initialDriverId,initialMode]);
 const selectable=forForm==='fornecedor'?isDriverDraftSelectable:isDriverSelectable;
 const [freshDrivers,setFreshDrivers]=useState(null);
 const operational=freshDrivers||data?.motoristas||[];
 const {fichas,unresolved}=useMemo(()=>reconcileFleetDrivers(existing,operational),[existing,operational]);
 const term=query.trim().toLocaleLowerCase('pt-BR');
 const rows=[...fichas,...unresolved.filter(({conflict})=>!conflict).map(({driver})=>({driver,orderDriver:driver,aliases:[]}))]
  .filter(({driver})=>isAdmin||driver.ativo!==false)
  .map(({driver,orderDriver,aliases})=>{
   const linkedIds=[...new Set([driver.id,...aliases])].filter(id=>links.some(link=>link.motorista_operacional_id===id));
   const vehicle=linkedIds.length===1?linkedVehicleForRegistration({links,vehicles,driverId:linkedIds[0]}):null;
   const linkNeedsReview=linkedIds.some(id=>id!==driver.id)||aliases.some(id=>id!==driver.id);
   return {driver,orderDriver,vehicle,linkNeedsReview,capacity:vehicle?vehicle.capacidade_kg:driver.capacidade_operacional_kg};
  })
  .filter(({driver,orderDriver,vehicle})=>!term||[driver.nome,driver.cpf,driver.cnh,orderDriver?.placa1,orderDriver?.placa2,orderDriver?.placa3,orderDriver?.placa4].some(value=>searchKey(value).includes(searchKey(term)))||vehicleMatchesPlate(vehicle,term));
 const knownIds=new Set([...existing,...operational].flatMap(driverIdentityKeys).filter(key=>key.startsWith('id:')));
 const legacyRows=legacy.filter(l=>!knownIds.has('id:'+l.id_origem))
  .filter(l=>[l.dados?.nome,l.dados?.cpf,l.dados?.whatsapp].join(' ').toLocaleLowerCase('pt-BR').includes(term));
 const visibleRows=correcting?rows.filter(({driver,orderDriver})=>driver.id===initialDriverId||orderDriver?.id===initialDriverId):rows;
 const preApprovedLegacyIds=useMemo(()=>new Set((data?.preaprovacoesMotoristasLegados||[]).filter(x=>x.tipo==='PRE_APROVACAO_CADASTRAL').map(x=>x.sourceId)),[data?.preaprovacoesMotoristasLegados]);
 async function load(){
  if(!supabase)return;
  const [drivers,veiculos,vinculos]=await Promise.all([
   supabase.from('fc_motoristas').select('id,nome,cpf,whatsapp,cnh,categoria_cnh,ativo,capacidade_operacional_kg,status_ia').order('nome').limit(150),
   supabase.from('fc_veiculos').select('id,placa,tipo,ativo,placas_carretas,proprietario_nome,capacidade_kg').order('placa').limit(500),
   supabase.from('fc_frota_vinculos').select('id,motorista_operacional_id,veiculo_id,fim_em').is('fim_em',null).limit(500)
  ]);
  if(drivers.error)throw new Error('Falha ao consultar motoristas do FORTE-OP: '+drivers.error.message);
  if(veiculos.error)throw new Error('Falha ao consultar veículos do FORTE-OP: '+veiculos.error.message);
  if(vinculos.error)throw new Error('Falha ao consultar vínculos da frota: '+vinculos.error.message);
  setExisting(drivers.data||[]);setVehicles(veiculos.data||[]);setLinks(vinculos.data||[]);setFleetReady(true);
  if(isAdmin){
   const stored=await supabase.from('forte_op_motoristas_pendentes')
    .select('source_id,nome,cpf,whatsapp,endereco,email,cnh,categoria_cnh,validade_cnh,rntrc,proprietario_nome,chave_pix,favorecido_pix,capacidade_operacional_kg,situacao,requisitos_pendentes,veiculo_origem_id')
    .order('nome').limit(150);
   if(stored.error)throw new Error('Falha ao carregar motoristas pendentes: '+stored.error.message);
   setLegacy((stored.data||[]).map(item=>({id_origem:item.source_id,dados:item,situacao:item.situacao,requisitos_pendentes:item.requisitos_pendentes||[]})));
  }
 }
 useEffect(()=>{let live=true;load().catch(e=>{if(live)setMessage(e.message)});return()=>{live=false}},[isAdmin]);
 async function reloadOperational(){
  const state=await onDataRefresh?.();
  if(state?.motoristas)setFreshDrivers(state.motoristas);
  return state;
 }
 async function refresh(){
  setBusy(true);try{await Promise.all([load(),reloadOperational()]);setMessage('Consulta de motoristas e veículos atualizada. Motoristas pendentes continuam indisponíveis para expedição.')}catch(e){setMessage(e.message||String(e))}finally{setBusy(false)}
 }
 function begin(row=null){
  setSelected(row?.id_origem||null);
  setForm(row?{...EMPTY,...legacyForm(row.dados||{}),pixFrete:row.dados?.chave_pix||''}:EMPTY);
  setEditor(true);setMessage('');setExistingSearch('');
 }
 const patch=(name,value)=>{
  setForm(f=>({...f,[name]:value}));
  if(existingSearch){setExistingSearch('');setMessage('');}
 };
 function openExisting(){
  setQuery(existingSearch);
  setEditor(false);
  setExistingSearch('');
  setMessage('Confira o motorista e o veículo encontrados. Use a ficha existente para continuar no pedido.');
 }
 async function saveDraft(){
  if(!isAdmin||!selected)return setMessage('Selecione um motorista migrado para salvar o rascunho.');
  setBusy(true);setMessage('');
  try{
   const user=await supabase.auth.getUser();
   if(user.error||!user.data.user)throw Error('Sessão expirada.');
   const grant=await supabase.rpc('access_current_module',{p_app:'vendas'});
   if(grant.error||!grant.data?.allowed||!grant.data?.isAdmin)throw Error('Revisão restrita à administração.');
   const missing=[
    !cpfValido(form.cpf)?'CPF':null,
    digits(form.cnh).length!==11?'CNH':null,
    digits(form.whatsapp).length<10?'WHATSAPP':null,
    !/^(A?[CDE])$/.test(form.categoria_cnh.trim().toUpperCase())?'CATEGORIA_CNH_COMPATIVEL':null,
    'DOCUMENTOS_NAO_CONFERIDOS','APROVACAO_ADMINISTRATIVA'
   ].filter(Boolean);
   const payload={
    nome:form.nome.trim(),cpf:digits(form.cpf)||null,whatsapp:digits(form.whatsapp)||null,
    cnh:digits(form.cnh)||null,categoria_cnh:form.categoria_cnh.trim()||null,
    endereco:form.endereco.trim()||null,requisitos_pendentes:missing,
    revisado_por:user.data.user.id,revisado_em:new Date().toISOString(),updated_at:new Date().toISOString()
   };
   if(!payload.nome)throw Error('O nome do motorista é obrigatório.');
   if(digits(form.whatsapp).length<10||digits(form.whatsapp).length>13)throw Error('Informe o WhatsApp do motorista com DDD.');
   const {data:updated,error}=await supabase.from('forte_op_motoristas_pendentes')
    .update(payload).eq('source_id',selected).eq('situacao','PENDENTE_DOCUMENTOS')
    .select('source_id').maybeSingle();
   if(error)throw Error(error.message);
   if(!updated)throw Error('Cadastro não está pendente ou usuário sem permissão.');
   setMessage('Rascunho salvo sem ativar motorista. Pendências: '+missing.length+'.');
   await load();
  }catch(e){setMessage(e.message||'Erro ao salvar rascunho.');}finally{setBusy(false)}
 }
 async function prepareDriver(id,select=false){
  const {data:result,error}=await supabase.functions.invoke('orders-workflow',{body:{
   action:'DRIVER_PREPARE',motoristaId:id,requestId:crypto.randomUUID()
  }});
  if(error||result?.error){
   let detail=result?.error;
   if(!detail&&error?.context)try{detail=(await error.context.json()).error;}catch{}
   throw Error(detail||error?.message||'Falha ao atualizar o cadastro de compras.');
  }
  const state=await reloadOperational();
  const confirmed=state?.motoristas?.find(driver=>driver.id===result.motoristaId);
  if(select&&onPick){
   if(!isDriverDraftSelectable(confirmed))throw Error('A ficha ainda não apareceu em Compras. Atualize a consulta e selecione o motorista existente.');
   onPick(confirmed.id,null,confirmed);
  }
 }
 async function save(event){
  event.preventDefault();
  setExistingSearch('');
  if(!isAdmin)return setMessage('Somente Master ou Administrador pode cadastrar motorista.');
  if(!fleetReady)return setMessage('Aguarde a consulta das fichas internas antes de cadastrar.');
  if(form.cpf.trim()&&!cpfValido(form.cpf))return setMessage('CPF informado inválido. Corrija ou deixe pendente.');
  if(digits(form.whatsapp).length<10||digits(form.whatsapp).length>13)return setMessage('WhatsApp informado deve conter DDD.');
  if(form.cnh.trim()&&digits(form.cnh).length!==11)return setMessage('CNH informada deve ter 11 dígitos.');
  if(!form.nome.trim())return setMessage('Informe o nome do motorista.');
  const plate=plateKey(form.placa);
  const carretas=[form.carreta1,form.carreta2,form.carreta3].map(plateKey).filter(Boolean);
  if(!validPlate(plate)||carretas.some(p=>!validPlate(p)))return setMessage('Confira as placas do cavalo e das carretas.');
  if(new Set([plate,...carretas]).size!==1+carretas.length)return setMessage('Não repita placas no conjunto.');
  const existingPlate=[plate,...carretas].find(value=>vehicles.some(v=>
   [v.placa,...(v.placas_carretas||[])].some(p=>plateKey(p)===value)));
  if(existingPlate){
   setExistingSearch(existingPlate);
   return setMessage('A placa '+existingPlate+' já está cadastrada na Frota. Abra a ficha existente para usar o motorista no pedido.');
  }
  if(form.cpf&&[...existing,...operational].some(m=>digits(m.cpf)===digits(form.cpf))){
   setExistingSearch(digits(form.cpf));
   return setMessage('Este CPF já tem cadastro. Abra a ficha existente para continuar.');
  }
  if(!form.proprietario_nome.trim()||!form.pixFrete.trim())return setMessage('Informe o nome do proprietário e a chave Pix.');
  const capacity=form.capacidade_operacional_kg===''?null:Number(form.capacidade_operacional_kg);
  if(capacity!==null&&(!Number.isInteger(capacity)||capacity<=0||capacity>2147483647))
   return setMessage('Informe a capacidade em kg inteiros positivos ou deixe o campo em branco.');
  setBusy(true);setMessage('');
  let saved=false;
  try{
   const user=await supabase.auth.getUser();
   if(user.error||!user.data.user)throw Error('Sessão expirada.');
   const [profile,grant]=await Promise.all([
    supabase.from('fc_perfis').select('empresa_id').eq('user_id',user.data.user.id).maybeSingle(),
    supabase.rpc('access_current_module',{p_app:'vendas'})
   ]);
   if(profile.error||!profile.data?.empresa_id)throw Error('Empresa do usuário não identificada.');
   if(grant.error||!grant.data?.allowed||!grant.data?.isAdmin)throw Error('Cadastro restrito a Master ou Administrador aprovado.');
   const payload={
    ...(selected?{id:selected}:{}),empresa_id:profile.data.empresa_id,
    nome:form.nome.trim().toUpperCase(),cpf:digits(form.cpf)||null,whatsapp:digits(form.whatsapp)||null,
    cnh:digits(form.cnh)||null,categoria_cnh:form.categoria_cnh.trim()||null,
    endereco:form.endereco.trim()||null,
    status_ia:'PENDENTE_CONFERENCIA_DOCUMENTAL',ativo:false
   };
   const result=await supabase.rpc('fc_gravar_cadastro_conjunto',{
    p_motorista:payload,p_placa:plate,p_proprietario:form.proprietario_nome,p_carretas:carretas,p_pix:form.pixFrete,p_capacidade_kg:capacity
   });
   if(result.error)throw Error(result.error.code==='23505'?'Motorista ou placa já cadastrado. Confira os cadastros existentes antes de criar outro.':result.error.message);
   saved=true;
   let note='Motorista, veículo e vínculo cadastrados. A equipe pode conferir e liberar a expedição depois.';
   if(selected){
    const marked=await supabase.from('forte_op_motoristas_pendentes')
      .update({situacao:'CADASTRO_INATIVO',revisado_por:user.data.user.id,revisado_em:new Date().toISOString(),updated_at:new Date().toISOString()})
      .eq('source_id',selected);
    if(marked.error)note+=' Atenção: o status do histórico precisa ser conferido.';
   }
   setMessage(note);
   setEditor(false);setSelected(null);setForm(EMPTY);
   await load();
   if(forForm==='fornecedor')await prepareDriver(result.data,true);
  }catch(e){
   setMessage(saved?'Motorista e veículo já foram gravados. '+(e.message||'Atualize a consulta para selecionar a ficha existente.'):
    e.message||'Não foi possível gravar.');
  }finally{setBusy(false)}
 }
 const fields=[
  ['nome','Nome completo',true],['whatsapp','WhatsApp com DDD',true,'tel'],['cpf','CPF',false],
  ['cnh','Número da CNH',false],['categoria_cnh','Categoria da CNH',false],
  ['endereco','Endereço (opcional)',false],
  ['placa','Placa do cavalo',true],['carreta1','Placa da carreta 1 (opcional)',false],
  ['carreta2','Placa da carreta 2 (opcional)',false],['carreta3','Placa da carreta 3 (opcional)',false],
  ['capacidade_operacional_kg','Capacidade máxima do conjunto (kg, opcional)',false,'number'],['proprietario_nome','Nome completo do proprietário',true],['pixFrete','Chave Pix do frete',true]
 ];
 return <div className="modalBackdrop ft-driver-backdrop"><section className="modal wide ft-driver-dialog" role="dialog" aria-modal="true" aria-label="Motoristas FORTE-OP">
 <div className="modalHead ft-driver-head"><h2>{correcting?'Pendências do motorista':'MOTORISTAS E VEÍCULOS — PEDIDOS FT'}</h2><button type="button" onClick={onClose}>← VOLTAR AO PEDIDO</button></div>
 {!correcting&&<><p>Busque pelo nome, CPF ou placa e abra a ficha para editar.</p>
 <div className="rowActions">
 <button type="button" disabled={busy} onClick={refresh}>ATUALIZAR DADOS</button>
 {isAdmin&&<button type="button" disabled={busy} onClick={()=>begin()}>+ CADASTRAR MOTORISTA E VEÍCULO</button>}
 </div></>}
 {!editor&&message&&<p role="status" aria-live="polite">{message}</p>}

 {view==='motoristas'&&<>
 {!correcting&&<><p><b>Motoristas operacionais:</b> {existing.length} · <b>Veículos cadastrados:</b> {vehicles.length} · <b>Cadastros históricos:</b> {isAdmin?legacy.length:'restritos à administração'} · <b>Pré-aprovados pelo gestor:</b> {(data?.motoristas||[]).filter(m=>m.preAprovadoCadastro).length} operacionais e {preApprovedLegacyIds.size} históricos.</p>
 {onPick&&!(data?.motoristas||[]).some(selectable)&&<p role="status">Nenhum motorista ativo e aprovado para selecionar. Consulte as pendências documentais; os registros inativos continuam apenas para conferência. Vincule o conjunto no cadastro da frota após a aprovação.</p>}
 <label className="ft-driver-search">BUSCAR MOTORISTA OU PLACA<input aria-label="Buscar motorista pelo nome, CPF ou placa" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Digite nome, CPF ou placa"/></label>
 <h3 className="ft-driver-section-title">Fichas de motorista e veículo ({rows.length})</h3></>}
 <div className="ft-driver-cards">{visibleRows.map(({driver:m,orderDriver,vehicle,linkNeedsReview,capacity})=>{
   const eligible=selectable(orderDriver)&&(!isDriverSelectable(orderDriver)||m.ativo===true);
  const selectableVehicle=activeVehicleForDriver({links,vehicles,driverId:orderDriver?.id})?.vehicle;
  const editingVehicle=vehicleEditorId===m.id||Boolean(vehicleEditorId&&vehicleEditorId===orderDriver?.id);
  const showVehicle=correcting?correction==='vehicle':editingVehicle;
  const showReview=correcting?correction==='documents':reviewId===m.id||reviewId===orderDriver?.id;
  return <article className="ft-driver-card" key={m.id} ref={m.id===initialDriverId||orderDriver?.id===initialDriverId?initialCardRef:undefined}>
  <strong className="ft-driver-name">{m.nome||'NOME NÃO INFORMADO'}</strong>
  {correcting&&<div className="rowActions" role="group" aria-label="O que corrigir">
   <button type="button" aria-pressed={correction==='documents'} onClick={()=>setCorrection('documents')}>Documentos</button>
   <button type="button" aria-pressed={correction==='vehicle'} onClick={()=>setCorrection('vehicle')}>Veículo e placa</button>
  </div>}
  <span>CPF: {maskCpf(m.cpf)} · CNH: {m.cnh||m.cnhNumero?'Informada':'A conferir'}</span>
  {vehicle?<span><b>Veículo vinculado:</b> {vehicle.placa}{vehicle.placas_carretas?.length?' · Carretas '+vehicle.placas_carretas.join(' / '):''}{vehicle.proprietario_nome?' · '+vehicle.proprietario_nome:''} · Capacidade: {Number(vehicle.capacidade_kg)>0?Number(vehicle.capacidade_kg).toLocaleString('pt-BR')+' kg':'não informada'}</span>:fleetReady&&<span>Veículo a vincular</span>}
  <span>{vehicle?'Capacidade do conjunto':'Capacidade do motorista'}: {Number(capacity)>0?Number(capacity).toLocaleString('pt-BR')+' kg':'A conferir'}</span>
  {vehicle?.ativo===false&&<span>Conjunto pendente de liberação para transporte</span>}
  {isAdmin&&linkNeedsReview&&<span>Vínculo de pedido a conciliar antes de editar o conjunto.</span>}
  {!correcting&&isAdmin&&!linkNeedsReview&&<button type="button" aria-expanded={editingVehicle} onClick={()=>setVehicleEditorId(editingVehicle?'':m.id)}>{editingVehicle?'Fechar ficha do conjunto':'Editar ficha do conjunto'}</button>}
  {!linkNeedsReview&&showVehicle&&<FleetLinkManager key={m.id} drivers={[m]} isAdmin={isAdmin} initialDriverId={m.id} compact focused={correcting} onChanged={load}/>}

  
  <span className="ft-driver-status">{eligible&&isDriverSelectable(orderDriver)&&selectableVehicle?'APTO PARA EXPEDIÇÃO':orderDriver?.cadastroAdministrativoLiberado?'CADASTRO ATIVO · DOCUMENTOS A CONFERIR':orderDriver?.preAprovadoCadastro?'PRÉ-APROVADO CADASTRAL · DOCUMENTOS A CONFERIR':'INATIVO — NECESSITA APROVAÇÃO'}</span>
  {(!correcting||correction==='documents')&&<details className="ft-driver-more" open={correcting||undefined}><summary>Documentos e atualização cadastral</summary>
  {driverRegistrationWarnings(m).length>0&&<p className="ft-driver-status" role="status">Avisos: {driverRegistrationWarnings(m).join(' • ')}</p>}
  {!correcting&&isAdmin&&orderDriver&&<button type="button" className="ft-driver-approve-button" disabled={busy} onClick={()=>setReviewId(old=>old===m.id||old===orderDriver?.id?'':m.id)}>{(reviewId===m.id||reviewId===orderDriver?.id)?'FECHAR CONFERÊNCIA':isDriverSelectable(orderDriver)?'REVISAR DOCUMENTOS':'CONFERIR / LIBERAR MOTORISTA'}</button>}
  {isAdmin&&orderDriver&&<DriverIntake driver={orderDriver}/>}
  {isAdmin&&showReview&&orderDriver&&<OperationalDriverApproval driver={orderDriver} onCancel={correcting?onClose:()=>setReviewId('')} onSaved={async result=>{setMessage(result?.warning||'Conferência gravada.');await reloadOperational();setReviewId('');}}/>}
  </details>}
  {isAdmin&&!orderDriver&&forForm!=='ordem'&&<button type="button" disabled={busy} onClick={async()=>{
   setBusy(true);try{await prepareDriver(m.id,forForm==='fornecedor');setMessage('Motorista disponível para preparar pedidos.');}
   catch(e){setMessage(e.message);}finally{setBusy(false);}
  }}>Usar no pedido</button>}
  {!correcting&&onPick&&(eligible
    ?<button type="button" disabled={busy} onClick={()=>onPick(orderDriver.id,selectableVehicle||null)}>SELECIONAR PARA O PEDIDO</button>
    :<small>Cadastro disponível para conferência. Não habilitado para emissão de ordem.</small>)}
 </article>;})}</div>
 {visibleRows.length===0&&<p role="status">{correcting?(fleetReady?'A ficha deste motorista está indisponível para correção nesta OS.':'Abrindo ficha do motorista…'):'Nenhum motorista do cadastro operacional corresponde à busca.'}</p>}
 {!correcting&&<>
 {isAdmin&&fleetReady&&unresolved.length>0&&<details>
  <summary>Registros de pedidos para conciliar ({unresolved.length})</summary>
  <ul>{unresolved.map(({driver,conflict})=><li key={driver.id}>{driver.nome||'Nome não informado'} · CPF {maskCpf(driver.cpf)} · {conflict?'Identidade divergente':'Ficha interna a identificar'}</li>)}</ul>
 </details>}
 {isAdmin&&<section className="ft-driver-legacy"><h3 className="ft-driver-section-title">Cadastros antigos para regularizar ({legacyRows.length})</h3>
 <p>Histórico sem duplicar motoristas já cadastrados. Dados complementares serão tratados como avisos. A expedição real exige habilitação e conjunto conferidos.</p>
 {editor&&<p role="status">Formulário de conferência aberto logo abaixo, antes da lista de nomes.</p>}
 </section>}
 {isAdmin&&editor&&<form ref={editorRef} className="ft-driver-form" onSubmit={save} onInvalid={event=>{
  const field=event.target.labels?.[0]?.textContent?.trim();
  if(field)setMessage('Confira o campo '+field+'. '+event.target.validationMessage);
 }} style={{display:'grid',gap:12,marginTop:16}}>
 <h3>{selected?'Conferir motorista antigo':'Cadastrar motorista e veículo'}</h3><p>Salve o motorista e o veículo nesta ficha para criar o vínculo. Documentos serão conferidos antes da expedição.</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:10}}>
 {fields.map(([field,label,required,type])=><label key={field} style={{display:'grid',gap:4}}>{label}
 <input type={type||'text'} required={required} min={type==='number'?1:undefined} step={type==='number'?1:undefined} value={form[field]||''} onChange={e=>patch(field,e.target.value)}/></label>)}
 </div><p>O cadastro será gravado como <b>INATIVO</b> até conferência documental e aprovação administrativa.</p>
 {message&&<p className="ft-driver-form-feedback" role="alert">{message}</p>}
 {existingSearch&&<button type="button" onClick={openExisting}>Abrir ficha existente</button>}
 <div className="rowActions"><button type="submit" disabled={busy}>SALVAR MOTORISTA E VEÍCULO</button>{selected&&<button type="button" disabled={busy} onClick={saveDraft}>SALVAR RASCUNHO SEM ATIVAR</button>}<button type="button" onClick={()=>setEditor(false)}>CANCELAR</button></div></form>}
 {isAdmin&&<section className="ft-driver-legacy-list"><div className="ft-driver-cards">{legacyRows.map(l=><article className="ft-driver-card" key={l.id_origem}>
  <strong className="ft-driver-name">{l.dados?.nome||'NOME NÃO INFORMADO'}</strong>
  <span>CPF: {maskCpf(l.dados?.cpf)} · CNH: {digits(l.dados?.cnh).length===11?'Informada':'Pendente'}</span>
  
  <span className="ft-driver-status">{preApprovedLegacyIds.has(String(l.id_origem))?'PRÉ-APROVADO CADASTRAL · CONFERIR DOCUMENTOS':'DOCUMENTAÇÃO A CONFERIR'} ({l.requisitos_pendentes?.length||0} itens)</span>
  {existing.some(e=>e.id===l.id_origem)?<small>Cadastro inativo já criado</small>:<button type="button" disabled={busy} onClick={()=>begin(l)}>CONFERIR CADASTRO</button>}
 </article>)}</div>
 {legacyRows.length===0&&<p>Nenhum cadastro antigo corresponde à busca.</p>}</section>}
  {isAdmin&&<details><summary>Auditoria de cadastros antigos</summary><ForteOpMigrationAudit/></details>}
 </>}
 </>}

 </section></div>;
}
