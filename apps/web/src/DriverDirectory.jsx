import {DriverContactEditor,DriverFreightPanel} from './DriverProfileFields.jsx';
import {useEffect,useMemo,useRef,useState} from 'react';
import {supabase} from './supabase.js';
import ForteOpMigrationAudit from './ForteOpMigrationAudit.jsx';
import {isDriverSelectable,isDriverDraftSelectable,driverRegistrationWarnings} from './pedidos-ft-drivers.mjs';
import {activeVehicleForDriver,linkedVehicleForRegistration,parseFleetCapacity,plateKey,validPlate,vehicleMatchesPlate} from './frota-vinculos.mjs';
import {searchKey} from '../../../supabase/functions/orders-workflow/complements.mjs';
import {driverIdentityKeys,reconcileFleetDrivers} from './frota-identidade.mjs';
import FleetLinkManager from './FleetLinkManager.jsx';
import OperationalDriverApproval from './OperationalDriverApproval.jsx';
import DriverIntake from './DriverIntake.jsx';
import './driver-directory-mobile.css';

const EMPTY={placa:'',carreta1:'',carreta2:'',carreta3:'',pixFrete:'',responsavel_documento:'',responsavel_whatsapp:'',endereco:'',nome:'',cpf:'',whatsapp:'',email:'',cnh:'',categoria_cnh:'',validade_cnh:'',rntrc:'',proprietario_nome:'',chave_pix:'',favorecido_pix:'',capacidade_operacional_kg:''};
const digits=value=>String(value||'').replace(/\D/g,'');
const legacyForm=source=>({
 endereco:source.endereco||'',nome:source.nome||'',cpf:digits(source.cpf||''),whatsapp:digits(source.telefone||source.whatsapp||''),
 email:source.email||'',cnh:digits(source.cnh_registro||source.cnh||''),categoria_cnh:source.categoria_cnh||'',
 validade_cnh:source.validade_cnh||'',rntrc:source.rntrc||'',proprietario_nome:source.proprietario_nome||'',
 chave_pix:source.chave_pix||'',
 favorecido_pix:source.favorecido_pix||source.titular_pix||'',capacidade_operacional_kg:source.capacidade_operacional_kg==null?'':String(Number(source.capacidade_operacional_kg))
});
const cpfValido=value=>{
 const d=digits(value);
 if(d.length!==11||/^(\d)\1{10}$/.test(d))return false;
 const dig=n=>{let t=0;for(let i=0;i<n;i++)t+=Number(d[i])*(n+1-i);const r=t*10%11;return r===10?0:r};
 return dig(9)===Number(d[9])&&dig(10)===Number(d[10]);
};
const maskCpf=value=>{const d=digits(value);return d.length===11?`***.${d.slice(3,6)}.${d.slice(6,9)}-**`:'PENDENTE';};

function registeredPlates(vehicle,driver){
 const plates=vehicle?[vehicle.placa,...(vehicle.placas_carretas||[])]:[driver?.placa1,driver?.placa2,driver?.placa3,driver?.placa4];
 return [...new Set(plates.map(plateKey).filter(Boolean))];
}
export default function DriverDirectory({data,onClose,onPick,isAdmin=false,onDataRefresh,forForm,initialView='motoristas',initialDriverId='',initialMode='view',initialSearch='',initialCargaId='',currentUser}){
 const correcting=Boolean(initialDriverId&&forForm&&['edit','link-vehicle'].includes(initialMode));
 const [correction,setCorrection]=useState(initialMode==='link-vehicle'?'vehicle':'documents');
 const [query,setQuery]=useState(initialSearch);
 const [openedDriverId,setOpenedDriverId]=useState(initialDriverId);
 const [reviewId,setReviewId]=useState(initialMode==='edit'?initialDriverId:'');
 const [vehicleEditorId,setVehicleEditorId]=useState(initialView==='veiculos'?initialDriverId:'');
 const [links,setLinks]=useState([]),[fleetReady,setFleetReady]=useState(false);
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [existingSearch,setExistingSearch]=useState('');
 const [truckId,setTruckId]=useState(''),[departing,setDeparting]=useState(null),[savedDriverId,setSavedDriverId]=useState('');
 const [legacy,setLegacy]=useState([]),[existing,setExisting]=useState([]),[vehicles,setVehicles]=useState([]);
 const [selected,setSelected]=useState(null),[form,setForm]=useState(EMPTY),[editor,setEditor]=useState(initialMode==='new');
 const editorRef=useRef(null),initialCardRef=useRef(null),dialogRef=useRef(null);
 useEffect(()=>{if(editor&&editorRef.current)editorRef.current.scrollIntoView({block:'start',behavior:'instant'});},[editor,selected]);
 useEffect(()=>{if(fleetReady&&initialDriverId&&['edit','link-vehicle'].includes(initialMode))initialCardRef.current?.scrollIntoView({block:'start'});},[fleetReady,initialDriverId,initialMode]);
 const selectable=forForm==='fornecedor'?isDriverDraftSelectable:isDriverSelectable;
 const [freshData,setFreshData]=useState(null);
 const [contactEditorId,setContactEditorId]=useState('');
 const canEditContact=isAdmin||currentUser?.permissoes?.editarMotoristas===true;
 const canEditFreight=isAdmin||currentUser?.permissoes?.editarFrete===true;
 const [removedIds,setRemovedIds]=useState([]);
 const operational=freshData?.motoristas||data?.motoristas||[];
 const {fichas,unresolved}=useMemo(()=>reconcileFleetDrivers(existing,operational),[existing,operational]);
 const term=query.trim().toLocaleLowerCase('pt-BR');
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
 const rows=[...fichas,...unresolved.filter(({conflict})=>!conflict).map(({driver})=>({driver,orderDriver:driver,aliases:[]}))]
  .filter(({driver,orderDriver,aliases})=>!removedIds.includes(driver.id)&&!aliases.some(id=>removedIds.includes(id))&&driver.status_ia!=='BLOQUEADO_EXCLUSAO'&&!driver.excluidoEm&&!orderDriver?.excluidoEm&&(isAdmin||driver.ativo!==false))
  .map(({driver,orderDriver,aliases})=>{
   const linkedIds=[...new Set([driver.id,...aliases])].filter(id=>links.some(link=>link.motorista_operacional_id===id));
   const vehicle=linkedIds.length===1?linkedVehicleForRegistration({links,vehicles,driverId:linkedIds[0]}):null;
   const linkNeedsReview=linkedIds.some(id=>id!==driver.id)||aliases.some(id=>id!==driver.id);
   const selectableVehicle=activeVehicleForDriver({links,vehicles,driverId:orderDriver?.id})?.vehicle;
   const validity=String(orderDriver?.cnhValidade||orderDriver?.validade_cnh||driver.validade_cnh||'').slice(0,10);
   const expired=/^\d{4}-\d{2}-\d{2}$/.test(validity)&&validity<today;
   const dispatchRestricted=!isDriverSelectable(orderDriver)||driver.ativo!==true||
    orderDriver?.bloqueadoGestor===true||orderDriver?.documentosConferidos===false||expired||
    (fleetReady&&(!selectableVehicle||!(Number(selectableVehicle.capacidade_kg)>0)));
   return {driver,orderDriver,vehicle,linkNeedsReview,selectableVehicle,dispatchRestricted,
    capacity:vehicle?vehicle.capacidade_kg:driver.capacidade_operacional_kg};
  })
  .filter(({driver,orderDriver,vehicle})=>!term||[driver.nome,orderDriver?.nome,driver.apelido,orderDriver?.apelido,driver.cpf,driver.cnh,orderDriver?.placa1,orderDriver?.placa2,orderDriver?.placa3,orderDriver?.placa4].some(value=>searchKey(value).includes(searchKey(term)))||vehicleMatchesPlate(vehicle,term))
  .sort((a,b)=>String(a.orderDriver?.nome||a.driver.nome||'').localeCompare(String(b.orderDriver?.nome||b.driver.nome||''),'pt-BR',{sensitivity:'base'}));
 const knownIds=new Set([...existing,...operational].flatMap(driverIdentityKeys).filter(key=>key.startsWith('id:')));
 const legacyRows=legacy.filter(l=>!knownIds.has('id:'+l.id_origem)&&!removedIds.includes(l.id_origem)&&!l.requisitos_pendentes?.includes('EXCLUIDO_DO_CADASTRO'))
  .filter(l=>[l.dados?.nome,l.dados?.cpf,l.dados?.whatsapp].join(' ').toLocaleLowerCase('pt-BR').includes(term));
 const openedDriver=openedDriverId&&rows.find(({driver,orderDriver})=>driver.id===openedDriverId||orderDriver?.id===openedDriverId);
 const visibleRows=openedDriver?[openedDriver]:[];
 const showList=!correcting&&!openedDriverId;
 function openSheetEditor(section,id){
  setContactEditorId(section==='contact'?id:'');
  setVehicleEditorId(section==='vehicle'?id:'');
  setReviewId(section==='documents'?id:'');
 }
 function openDriver(id){
  setOpenedDriverId(id);
  setReviewId('');
  setContactEditorId('');
  setVehicleEditorId('');
  setMessage('');
  dialogRef.current?.scrollTo?.({top:0});
 }
 function backToList(){
  setOpenedDriverId('');
  setReviewId('');
  setContactEditorId('');
  setVehicleEditorId('');
  setMessage('');
  dialogRef.current?.scrollTo?.({top:0});
 }
 async function load(){
  if(!supabase)return;
  const [drivers,veiculos,vinculos]=await Promise.all([
   supabase.from('fc_motoristas').select('id,nome,cpf,whatsapp,cnh,categoria_cnh,ativo,capacidade_operacional_kg,status_ia,validade_cnh,endereco,apelido,email').order('nome').limit(150),
   supabase.from('fc_veiculos').select('id,placa,tipo,ativo,placas_carretas,proprietario_nome,capacidade_kg,marca_modelo,crlv_referencia,rntrc,transportadora_nome').order('placa').limit(500),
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
  if(state?.motoristas)setFreshData(state);
  return state;
 }
 async function refresh(){
  setBusy(true);try{await Promise.all([load(),reloadOperational()]);setMessage('Consulta de motoristas e veículos atualizada. Motoristas pendentes continuam indisponíveis para expedição.')}catch(e){setMessage(e.message||String(e))}finally{setBusy(false)}
 }
 async function removeDriver(id,name,historical=false){
  if(!isAdmin||busy)return;
  if(!window.confirm('Excluir '+name+' do cadastro ativo? O histórico das OSs e dos documentos será preservado. Se houver um caminhão vinculado, ele ficará disponível para outro motorista.'))return;
  setBusy(true);
  setMessage('');
  try{
   const {data:receipt,error}=await supabase.rpc('fc_excluir_motorista',{p_motorista_id:id,p_historico:historical});
   if(error)throw Error(error.message);
   if(!receipt?.ids?.includes(id))throw Error('O servidor não confirmou a exclusão.');
   setRemovedIds(previous=>[...new Set([...previous,...receipt.ids])]);
   if(correcting){onClose?.();return;}
   backToList();
   setEditor(false);
   setSelected(null);
   const refreshed=await Promise.allSettled([load(),reloadOperational()]);
   setMessage(refreshed.some(result=>result.status==='rejected')
    ?'Motorista excluído. Atualize os dados para recarregar toda a lista.'
    :'Motorista excluído. O histórico foi preservado.');
  }catch(error){
   setMessage(error.message||'Não foi possível excluir o motorista.');
  }finally{setBusy(false);}
 }
 function begin(row=null){
  setTruckId('');setDeparting(null);setSavedDriverId('');
  setSelected(row?.id_origem||null);
  setForm(row?{...EMPTY,...legacyForm(row.dados||{}),pixFrete:row.dados?.chave_pix||''}:EMPTY);
  setEditor(true);setMessage('');setExistingSearch('');
 }
 const assignedTruck=vehicles.find(vehicle=>vehicle.id===truckId);
 const freeTrucks=vehicles.filter(vehicle=>!links.some(link=>link.veiculo_id===vehicle.id));
 const matchingFreeTrucks=query.trim()?freeTrucks.filter(vehicle=>vehicleMatchesPlate(vehicle,query)):[];
 const availableDrivers=fichas.filter(({driver,aliases})=>driver.status_ia!=='BLOQUEADO_EXCLUSAO'&&
  !removedIds.includes(driver.id)&&!links.some(link=>[driver.id,...aliases].includes(link.motorista_operacional_id)));
 function replaceDriver(driver,vehicle){
  const link=links.find(item=>item.veiculo_id===vehicle.id);
  if(!link)return;
  begin();
  setTruckId(vehicle.id);
  setDeparting({id:link.motorista_operacional_id,nome:driver.nome});
  backToList();
 }
 const patch=(name,value)=>{
  setForm(f=>({...f,[name]:value}));
  if(existingSearch){setExistingSearch('');setMessage('');}
 };
 function openExisting(){
  setQuery(existingSearch);
  const match=rows.find(({driver,orderDriver,vehicle})=>digits(existingSearch).length===11?
   [driver.cpf,orderDriver?.cpf].some(cpf=>digits(cpf)===digits(existingSearch)):
   [vehicle?.placa,...(vehicle?.placas_carretas||[])].some(plate=>plateKey(plate)===plateKey(existingSearch)));
  if(match)openDriver(match.driver.id);
  else{
   const free=freeTrucks.find(v=>[v.placa,...(v.placas_carretas||[])].some(p=>plateKey(p)===plateKey(existingSearch)));
   if(free){
    setTruckId(free.id);setExistingSearch('');setMessage('Caminhão existente selecionado. Preencha os dados do motorista nesta ficha.');
    return;
   }
  }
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
  if(!savedDriverId&&(digits(form.whatsapp).length<10||digits(form.whatsapp).length>13))return setMessage('WhatsApp informado deve conter DDD.');
  if(!savedDriverId&&form.cnh.trim()&&digits(form.cnh).length!==11)return setMessage('CNH informada deve ter 11 dígitos.');
  if(!savedDriverId&&!form.nome.trim())return setMessage('Informe o nome do motorista.');
  const plate=plateKey(form.placa);
  const carretas=[form.carreta1,form.carreta2,form.carreta3].map(plateKey).filter(Boolean);
  if(!truckId&&(!validPlate(plate)||carretas.some(p=>!validPlate(p))))return setMessage('Confira as placas do cavalo e das carretas.');
  if(!truckId&&new Set([plate,...carretas]).size!==1+carretas.length)return setMessage('Não repita placas no conjunto.');
  const existingPlate=!truckId&&[plate,...carretas].find(value=>vehicles.some(v=>
   [v.placa,...(v.placas_carretas||[])].some(p=>plateKey(p)===value)));
  if(existingPlate){
   setExistingSearch(existingPlate);
   return setMessage('A placa '+existingPlate+' já está cadastrada na Frota. Abra a ficha existente para usar o motorista no pedido.');
  }
  if(!savedDriverId&&!cpfValido(form.cpf))return setMessage('Informe um CPF válido para cadastrar a ficha única do motorista.');
  if(!savedDriverId&&[...existing,...operational].some(m=>digits(m.cpf)===digits(form.cpf))){
   setExistingSearch(digits(form.cpf));
   return setMessage('Este CPF já tem cadastro. Abra a ficha existente para continuar.');
  }
  if(!truckId&&(!form.proprietario_nome.trim()||!form.pixFrete.trim()))return setMessage('Informe o nome do proprietário e a chave Pix.');
  const capacity=parseFleetCapacity(form.capacidade_operacional_kg);
  if(!truckId&&Number.isNaN(capacity))
   return setMessage('Informe a capacidade em kg inteiros, como 40000 ou 40.000, ou deixe em branco.');
  if(truckId&&!assignedTruck)return setMessage('Selecione um caminhão cadastrado.');
  if(departing&&!window.confirm('Registrar a saída de '+departing.nome+' e manter o caminhão '+assignedTruck.placa+' na ficha do próximo motorista? As OS anteriores mantêm o histórico.'))return;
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
   const result=truckId?await supabase.rpc('fc_assumir_caminhao',{
    p_veiculo_id:truckId,p_motorista_atual:departing?.id||null,p_motorista_id:savedDriverId||null,
    p_novo_motorista:savedDriverId?null:payload
   }):await supabase.rpc('fc_gravar_cadastro_conjunto',{
    p_motorista:payload,p_placa:plate,p_proprietario:form.proprietario_nome,p_carretas:carretas,p_pix:form.pixFrete,p_capacidade_kg:capacity,p_responsavel:{documento:form.responsavel_documento,whatsapp:form.responsavel_whatsapp}
   });
   if(result.error)throw Error(result.error.code==='23505'?'Motorista ou placa já cadastrado. Confira os cadastros existentes antes de criar outro.':result.error.message);
   saved=true;
   let note=truckId?'Ficha do caminhão '+assignedTruck.placa+' atualizada com o motorista.':
    'Ficha do motorista e do caminhão cadastrada. Confira os documentos antes da expedição.';
   if(selected){
    const marked=await supabase.from('forte_op_motoristas_pendentes')
      .update({situacao:'CADASTRO_INATIVO',revisado_por:user.data.user.id,revisado_em:new Date().toISOString(),updated_at:new Date().toISOString()})
      .eq('source_id',selected);
    if(marked.error)note+=' Atenção: o status do histórico precisa ser conferido.';
   }
   setEditor(false);setSelected(null);setForm(EMPTY);setTruckId('');setDeparting(null);setSavedDriverId('');
   await Promise.all([load(),reloadOperational()]);
   if(truckId)openDriver(result.data);
   else if(forForm==='fornecedor')await prepareDriver(result.data,true);
   setMessage(note);
  }catch(e){
   setMessage(saved?'Motorista e veículo já foram gravados. '+(e.message||'Atualize a consulta para selecionar a ficha existente.'):
    e.message||'Não foi possível gravar.');
  }finally{setBusy(false)}
 }
 const formGroups=[
  {label:'Motorista',show:!savedDriverId,fields:[
   ['nome','Nome completo',true,'text','Nome do motorista',true],['cpf','CPF',true,'text','000.000.000-00'],
   ['cnh','Número da CNH',false,'text','Nº do registro'],['whatsapp','WhatsApp com DDD',true,'tel','(00) 00000-0000']
  ]},
  {label:'Veículo',show:!truckId,fields:[
   ['placa','Placa do cavalo',true,'text','ABC1D23'],['carreta1','Placa da carreta 1 (opcional)',false,'text','ABC1D23'],
   ['carreta2','Placa da carreta 2 (opcional)',false,'text','ABC1D23'],['carreta3','Placa da carreta 3 (opcional)',false,'text','ABC1D23'],
   ['capacidade_operacional_kg','Capacidade total de carga do conjunto (kg)',false,'text','Ex.: 32000',true]
  ]},
  {label:'Responsável / proprietário',show:!truckId,fields:[
   ['proprietario_nome','Nome completo do proprietário',true,'text','Nome completo ou razão social',true],
   ['responsavel_documento','CPF ou CNPJ do responsável',false,'text','CPF ou CNPJ'],
   ['responsavel_whatsapp','WhatsApp do responsável',false,'tel','(00) 00000-0000'],
   ['pixFrete','Chave Pix do frete',true,'text','CPF, CNPJ, telefone, e-mail ou chave aleatória',true]
  ]}
 ];
 return <div className="modalBackdrop ft-driver-backdrop"><section ref={dialogRef} className="modal wide ft-driver-dialog" role="dialog" aria-modal="true" aria-label="Motoristas FORTE-OP">
 <div className="modalHead ft-driver-head"><h2>{correcting?'Corrigir ficha':openedDriverId?'Ficha do motorista':'Motoristas e caminhões'}</h2><button type="button" onClick={!correcting&&openedDriverId?backToList:onClose}>{!correcting&&openedDriverId?"← VOLTAR À LISTA":forForm?"← VOLTAR AO PEDIDO":"← FECHAR"}</button></div>
 {showList&&<><p>Busque por nome, CPF ou placa. Cada ficha reúne um motorista e seu caminhão.</p>
 <div className="rowActions">
 <button type="button" disabled={busy} onClick={refresh}>ATUALIZAR DADOS</button>
 {isAdmin&&<button type="button" disabled={busy} onClick={()=>begin()}>+ CADASTRAR MOTORISTA E VEÍCULO</button>}
 </div></>}
 {!editor&&message&&<p role="status" aria-live="polite">{message}</p>}

 {showList&&<>
 {onPick&&!(data?.motoristas||[]).some(selectable)&&<p role="status">Nenhum motorista ativo e aprovado para selecionar. Consulte as pendências documentais; os registros inativos continuam apenas para conferência. Vincule o conjunto no cadastro da frota após a aprovação.</p>}
 <label className="ft-driver-search">BUSCAR MOTORISTA OU PLACA<input aria-label="Buscar motorista pelo nome, CPF ou placa" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Digite nome, CPF ou placa"/></label>
 <h3 className="ft-driver-section-title">Motoristas ({rows.length})</h3>
 <ul className="ft-driver-names">{rows.map(({driver,orderDriver,vehicle,dispatchRestricted})=>{
  const nickname=orderDriver?.apelido||driver.apelido;
  const plates=registeredPlates(vehicle,orderDriver||driver);
  return <li key={driver.id} className={`ft-driver-summary${dispatchRestricted?' ft-driver-summary-restricted':''}`}>
   <button type="button" onClick={()=>openDriver(driver.id)}>{orderDriver?.nome||driver.nome||'Nome não informado'}</button>
   <div className="ft-driver-summary-meta">
    {dispatchRestricted&&<strong className="ft-driver-restriction">Restrição para expedição</strong>}
    {nickname&&<span>Apelido: {nickname}</span>}
    {!vehicle&&fleetReady&&<span>Vínculo do caminhão pendente</span>}
    <span>{plates.length?(vehicle?'Placas: ':'Placas em pedidos: ')+plates.join(' · '):'Sem placa cadastrada'}</span>
   </div>
  </li>;
 })}</ul>
 {!rows.length&&!matchingFreeTrucks.length&&<p role="status">Nenhum motorista corresponde à busca.</p>}
 {isAdmin&&matchingFreeTrucks.length>0&&<ul className="ft-driver-names" aria-label="Caminhões livres encontrados">
  {matchingFreeTrucks.map(vehicle=><li key={vehicle.id}><button type="button" disabled={busy} onClick={()=>{
   begin();setTruckId(vehicle.id);
  }}>Usar caminhão {vehicle.placa} em uma ficha</button></li>)}
 </ul>}</>}
 <div className="ft-driver-cards ft-driver-open-sheet">{visibleRows.map(({driver:m,orderDriver,vehicle,linkNeedsReview,capacity,selectableVehicle,dispatchRestricted})=>{
   const eligible=selectable(orderDriver)&&(!isDriverSelectable(orderDriver)||m.ativo===true);
  const editingVehicle=vehicleEditorId===m.id||Boolean(vehicleEditorId&&vehicleEditorId===orderDriver?.id);
  const showVehicle=correcting?correction==='vehicle':editingVehicle;
  const showReview=correcting?correction==='documents':reviewId===m.id||reviewId===orderDriver?.id;
  const intakeDriver={...m,...orderDriver,apelido:orderDriver?.apelido||m.apelido,id:orderDriver?.id||'frota:'+m.id,
   whatsapp:orderDriver?.whatsapp||orderDriver?.telefone||m.whatsapp,
   cpf:cpfValido(orderDriver?.cpf)?orderDriver.cpf:m.cpf||'',
   cnhNumero:[orderDriver?.cnhNumero,orderDriver?.cnh,m.cnh].map(digits).find(value=>value.length===11&&!/^0+$/.test(value))||'',
   cnhCategoria:orderDriver?.cnhCategoria||orderDriver?.categoria_cnh||m.categoria_cnh||'',
   cnhValidade:orderDriver?.cnhValidade||orderDriver?.validade_cnh||m.validade_cnh||''};
  const warnings=driverRegistrationWarnings({...intakeDriver,enderecoInformado:intakeDriver.enderecoInformado??Boolean(intakeDriver.endereco)});
  if(fleetReady&&!vehicle)warnings.push(linkNeedsReview?'Vínculo do veículo a conciliar':'Veículo a vincular');
  if(vehicle?.ativo===false)warnings.push('Conjunto pendente de liberação');
  if(!(Number(capacity)>0))warnings.push('Capacidade do conjunto a informar');
  const plates=registeredPlates(vehicle,orderDriver||m);
  return <article className="ft-driver-card" key={m.id} ref={m.id===initialDriverId||orderDriver?.id===initialDriverId?initialCardRef:undefined}>
  <header className="ft-driver-sheet-heading">
   <h3 className="ft-driver-name">{intakeDriver.nome||'Nome não informado'}</h3>
   {intakeDriver.apelido&&<span><b>Apelido</b> {intakeDriver.apelido}</span>}
   <span><b>{vehicle?'Placas do conjunto':'Placas registradas nos pedidos'}</b> {plates.length?plates.join(' · '):'A informar'}</span>
  </header>
  {correcting&&<div className="rowActions" role="group" aria-label="O que corrigir">
   <button type="button" aria-pressed={correction==='documents'} onClick={()=>setCorrection('documents')}>Documentos</button>
   <button type="button" aria-pressed={correction==='vehicle'} onClick={()=>setCorrection('vehicle')}>Veículo e placa</button>
  </div>}
  <span className="ft-driver-status">{!dispatchRestricted&&selectableVehicle?'APTO PARA EXPEDIÇÃO':orderDriver?.cadastroAdministrativoLiberado?'CADASTRO ATIVO · DOCUMENTOS A CONFERIR':orderDriver?.preAprovadoCadastro?'PRÉ-APROVADO CADASTRAL · DOCUMENTOS A CONFERIR':dispatchRestricted?'RESTRIÇÃO PARA EXPEDIÇÃO':'CONFERINDO O CONJUNTO'}</span>
  {!correcting&&<div className="ft-driver-sheet-actions" role="group" aria-label="Editar ficha">
   {canEditContact&&orderDriver&&<button type="button" aria-expanded={contactEditorId===m.id}
    onClick={()=>openSheetEditor(contactEditorId===m.id?'':'contact',m.id)}>Editar motorista</button>}
   {isAdmin&&!linkNeedsReview&&<button type="button" aria-expanded={editingVehicle}
    onClick={()=>openSheetEditor(editingVehicle?'':'vehicle',m.id)}>{vehicle?'Editar veículo':'Vincular veículo'}</button>}
   {isAdmin&&orderDriver&&<button type="button" aria-expanded={showReview}
    onClick={()=>openSheetEditor(showReview?'':'documents',m.id)}>Documentos</button>}
  </div>}
  {canEditContact&&orderDriver&&contactEditorId===m.id&&<DriverContactEditor key={orderDriver.id} driver={orderDriver} onSaved={reloadOperational}/>}
  {!linkNeedsReview&&showVehicle&&<FleetLinkManager key={m.id} drivers={[m]} isAdmin={isAdmin} initialDriverId={m.id} compact focused={correcting} initialEditLinked={Boolean(vehicle)&&!correcting} editorOnly={Boolean(vehicle)&&!correcting} onChanged={load}/>}
  {isAdmin&&showReview&&orderDriver&&<OperationalDriverApproval key={intakeDriver.id} driver={intakeDriver} onCancel={correcting?onClose:()=>setReviewId('')} onSaved={async result=>{setMessage(result?.warning||'Conferência gravada.');await reloadOperational();setReviewId('');}}/>}
  {!correcting&&!contactEditorId&&!editingVehicle&&!showReview&&<>
   {vehicle&&<p className="ft-driver-sheet-capacity">{Number(capacity)>0?Number(capacity).toLocaleString('pt-BR')+' kg':'Capacidade a conferir'}{vehicle.proprietario_nome&&' · '+vehicle.proprietario_nome}</p>}
   {isAdmin&&linkNeedsReview&&<p>Vínculo de pedido a conciliar antes de editar o veículo.</p>}
   <details className="ft-driver-sheet-section"><summary>Dados do motorista e do veículo</summary>
    <div className="ft-driver-sheet-section-body">
  <span>CPF: {isAdmin&&intakeDriver.cpf?intakeDriver.cpf:maskCpf(intakeDriver.cpf)} · CNH: {isAdmin?(intakeDriver.cnhNumero||intakeDriver.cnh||'A conferir'):intakeDriver.cnhNumero||intakeDriver.cnh?'Informada':'A conferir'}</span>
  <span>Categoria: {intakeDriver.cnhCategoria||intakeDriver.categoria_cnh||'A conferir'} · Validade: {intakeDriver.cnhValidade||intakeDriver.validade_cnh||'A conferir'}</span>
  <span>WhatsApp: {intakeDriver.whatsapp||'A informar'}</span>
  {intakeDriver.email&&<span>E-mail: {intakeDriver.email}</span>}
  {intakeDriver.endereco&&<span>Endereço: {intakeDriver.endereco}</span>}
  <section className="ft-driver-pending" aria-label="Veículo vinculado">
   <h4>Veículo e capacidade</h4>
   {vehicle?<>
    <span>Placa do cavalo: {vehicle.placa}</span>
    <span>Placas das carretas: {(vehicle.placas_carretas||[]).join(' · ')||'A informar'}</span>
    <span>Tipo e modelo: {[vehicle.tipo,vehicle.marca_modelo].filter(Boolean).join(' · ')||'A informar'}</span>
    <span>Proprietário: {vehicle.proprietario_nome||'A informar'}</span>
    <span>Transportadora: {vehicle.transportadora_nome||'A informar'}</span>
    <span>CRLV: {vehicle.crlv_referencia||'A conferir'} · RNTRC: {vehicle.rntrc||'A conferir'}</span>
   </>:<span>Veículo a vincular.</span>}
   <span>Capacidade máxima do conjunto: {vehicle&&Number(capacity)>0?Number(capacity).toLocaleString('pt-BR')+' kg':'A conferir'}</span>
  </section>
    </div>
   </details>
   <details className="ft-driver-sheet-section"><summary>Pendências ({warnings.length})</summary>
    <div className="ft-driver-sheet-section-body">
    {warnings.length?<ul>{warnings.map(warning=><li key={warning}>{warning}</li>)}</ul>:<p>Nenhuma pendência cadastral identificada.</p>}
    </div>
   </details>
  </>}
  {(!correcting&&!contactEditorId&&!editingVehicle&&!showReview||initialCargaId)&&
   <details className="ft-driver-sheet-section" open={initialCargaId?true:undefined}><summary>Frete da OS</summary>
  {(!correcting||initialCargaId)&&<DriverFreightPanel key={orderDriver?.id||m.id} data={freshData||data}
   driverId={orderDriver?.id||m.id} initialCargaId={initialCargaId} canEdit={canEditFreight} onSaved={reloadOperational}/>}

  
   </details>}
  {isAdmin&&!correcting&&<details className="ft-driver-sheet-section"><summary>Mais ações</summary>
   <div className="ft-driver-sheet-section-body">
    {vehicle&&<button type="button" disabled={busy} onClick={()=>replaceDriver(m,vehicle)}>Registrar saída e substituir motorista</button>}
  {isAdmin&&<DriverIntake key={intakeDriver.id} driver={intakeDriver} hasPending={warnings.length>0}/>}
  <button type="button" className="ft-driver-delete" disabled={busy} onClick={()=>removeDriver(m.id,m.nome||'este motorista')}>Excluir motorista</button>
   </div>
  </details>}
  {isAdmin&&correcting&&correction==='documents'&&<details className="ft-driver-sheet-section"><summary>Pendências ({warnings.length})</summary>
   <div className="ft-driver-sheet-section-body">
    {warnings.length>0&&<ul>{warnings.map(warning=><li key={warning}>{warning}</li>)}</ul>}
  {isAdmin&&<DriverIntake key={intakeDriver.id} driver={intakeDriver} hasPending={warnings.length>0}/>}
   </div>
  </details>}
  {isAdmin&&!orderDriver&&forForm!=='ordem'&&<button type="button" disabled={busy} onClick={async()=>{
   setBusy(true);try{await prepareDriver(m.id,forForm==='fornecedor');setMessage('Motorista disponível para preparar pedidos.');}
   catch(e){setMessage(e.message);}finally{setBusy(false);}
  }}>Usar no pedido</button>}
  {!correcting&&onPick&&(eligible
    ?<button type="button" disabled={busy} onClick={()=>onPick(orderDriver.id,selectableVehicle||null)}>SELECIONAR PARA O PEDIDO</button>
    :<small>Cadastro disponível para conferência. Não habilitado para emissão de ordem.</small>)}
 </article>;})}</div>
 {openedDriverId&&!openedDriver&&<p role="status">{fleetReady?'Ficha indisponível nesta consulta.':'Abrindo ficha do motorista…'}</p>}
 {showList&&<>
 {isAdmin&&fleetReady&&unresolved.some(({driver})=>!driver.excluidoEm&&!removedIds.includes(driver.id))&&<details>
  <summary>Registros de pedidos para conciliar ({unresolved.length})</summary>
  <ul>{unresolved.filter(({driver})=>!driver.excluidoEm&&!removedIds.includes(driver.id)).map(({driver,conflict})=><li key={driver.id}>{driver.nome||'Nome não informado'} · CPF {maskCpf(driver.cpf)} · {conflict?'Identidade divergente':'Ficha interna a identificar'}</li>)}</ul>
 </details>}
 {isAdmin&&<section className="ft-driver-legacy"><h3 className="ft-driver-section-title">Cadastros antigos para regularizar ({legacyRows.length})</h3>
 <p>Histórico sem duplicar motoristas já cadastrados. Dados complementares serão tratados como avisos. A expedição real exige habilitação e conjunto conferidos.</p>
 {editor&&<p role="status">Formulário de conferência aberto logo abaixo, antes da lista de nomes.</p>}
 </section>}
 {isAdmin&&editor&&<form ref={editorRef} className="ft-driver-form" onSubmit={save} onInvalid={event=>{
  const field=event.target.labels?.[0]?.textContent?.trim();
  if(field)setMessage('Confira o campo '+field+'. '+event.target.validationMessage);
 }} style={{display:'grid',gap:12,marginTop:16}}>
 <h3>{departing?'Substituir motorista do caminhão '+assignedTruck?.placa:selected?(form.nome||'Motorista histórico'):'Ficha do motorista e caminhão'}</h3>
 {selected&&<section className="ft-driver-pending" aria-label="Pendências do cadastro histórico">
  <h4>Pendências</h4>
  <ul>{[...new Set([...(legacy.find(item=>item.id_origem===selected)?.requisitos_pendentes||[]),...driverRegistrationWarnings(form)])].map(warning=><li key={warning}>{warning}</li>)}</ul>
  <DriverIntake key={selected} driver={{...form,id:'historico:'+selected}} hasPending allowInternalImport={false}/>
 </section>}
 {departing?<p>Saída de {departing.nome}. A ficha do caminhão e o histórico ficam disponíveis. Revise as OS em andamento que usavam o motorista anterior.</p>:
  freeTrucks.length>0&&<label>Caminhão da ficha<select value={truckId} onChange={event=>{setTruckId(event.target.value);setSavedDriverId('');}}>
   <option value="">Cadastrar caminhão novo</option>
   {freeTrucks.map(v=><option key={v.id} value={v.id}>{v.placa} {v.tipo||''}</option>)}
  </select></label>}
 {truckId&&!selected&&availableDrivers.length>0&&<label>Motorista da ficha<select value={savedDriverId} onChange={event=>setSavedDriverId(event.target.value)}>
  <option value="">Cadastrar novo motorista</option>
  {availableDrivers.map(({driver,orderDriver})=><option key={driver.id} value={driver.id}>{orderDriver?.nome||driver.nome}</option>)}
 </select></label>}
 <div className="ft-driver-form-groups">
 {formGroups.filter(group=>group.show).map(({label,fields})=><fieldset key={label} className="ft-driver-form-group">
  <legend>{label}</legend>
  <div className="ft-driver-form-fields">
   {fields.map(([field,caption,required,type,placeholder,wide])=><label key={field} className={wide?'ft-driver-form-wide':undefined}>
    {caption}<input type={type} required={required}
     inputMode={['cpf','cnh','capacidade_operacional_kg','responsavel_documento'].includes(field)?'numeric':undefined}
     autoComplete={field==='pixFrete'?'off':undefined}
     placeholder={placeholder} value={form[field]||''} onChange={event=>patch(field,event.target.value)}/>
   </label>)}
   {label==='Motorista'&&<details className="ft-driver-form-wide"><summary>Dados complementares</summary>
    <div className="ft-driver-form-fields">
     <label>Categoria da CNH<input value={form.categoria_cnh} onChange={event=>patch('categoria_cnh',event.target.value)}/></label>
     <label>Endereço (opcional)<input value={form.endereco} onChange={event=>patch('endereco',event.target.value)}/></label>
    </div>
   </details>}
  </div>
 </fieldset>)}
 </div>
 {message&&<p className="ft-driver-form-feedback" role="alert">{message}</p>}
 {existingSearch&&<button type="button" onClick={openExisting}>Abrir ficha existente</button>}
 <div className="rowActions"><button type="submit" disabled={busy}>{departing?'Confirmar substituição':'Salvar'}</button>{selected&&<button type="button" className="ft-driver-delete" disabled={busy} onClick={()=>removeDriver(selected,form.nome||'este motorista',true)}>Excluir motorista</button>}{selected&&<button type="button" disabled={busy} onClick={saveDraft}>SALVAR RASCUNHO SEM ATIVAR</button>}<button type="button" onClick={()=>setEditor(false)}>CANCELAR</button></div></form>}
 {isAdmin&&<section className="ft-driver-legacy-list"><ul className="ft-driver-names">{legacyRows.map(l=><li key={l.id_origem}>
  <button type="button" title={l.dados?.nome} onClick={()=>begin(l)}>{l.dados?.nome||'Nome não informado'}</button>
 </li>)}</ul>
 {legacyRows.length===0&&<p>Nenhum cadastro antigo corresponde à busca.</p>}</section>}
  {isAdmin&&<details><summary>Auditoria de cadastros antigos</summary><ForteOpMigrationAudit/></details>}
 </>}

 </section></div>;
}
