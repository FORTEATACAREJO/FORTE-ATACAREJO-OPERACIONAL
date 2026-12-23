import {useEffect,useMemo,useRef,useState} from 'react';
import {supabase} from './supabase.js';
import {activeLink,canLink,driverName,parseFleetCapacity,plateKey,validPlate,vehicleDriver,vehicleMatchesPlate} from './frota-vinculos.mjs';
import {isDriverDraftSelectable} from './pedidos-ft-drivers.mjs';
import './frota-vinculos.css';

const emptyVehicle={capacidade_kg:'',placa:'',proprietario_nome:'',carreta1:'',carreta2:'',carreta3:'',chave_pix:'',responsavel_documento:'',responsavel_whatsapp:'',transportadora_nome:'',transportadora_cnpj:'',transportadora_whatsapp:''};
const emptyLink={motorista_operacional_id:'',veiculo_id:'',observacao:''};
const pretty=v=>v?new Date(v).toLocaleString('pt-BR'):'';
const vehicleNotices=v=>[!v.proprietario_nome?'Proprietário a conferir':null,!v.crlv_referencia?'CRLV a conferir':null,!v.rntrc?'RNTRC a conferir':null,!(Number(v.capacidade_kg)>0)?'Capacidade a conferir':null,v.ativo===false?'Veículo não liberado para transporte':null].filter(Boolean);
const carrierLabel=(vehicle,link)=>link?.transportadora_nome_snapshot||vehicle?.transportadora_nome||'Transportadora não informada';

export default function FleetLinkManager({drivers=[],isAdmin=false,initialDriverId='',onChanged,compact=false,focused=false,initialEditLinked=false,editorOnly=false,linkOnly=false}){
 const [vehicles,setVehicles]=useState([]),[links,setLinks]=useState([]),[registeredDrivers,setRegisteredDrivers]=useState([]);
 const [vehicle,setVehicle]=useState(emptyVehicle),[editingVehicleId,setEditingVehicleId]=useState('');
 const [choice,setChoice]=useState(()=>({...emptyLink,motorista_operacional_id:initialDriverId}));
 const [vehicleQuery,setVehicleQuery]=useState(''),[driverQuery,setDriverQuery]=useState('');
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[loaded,setLoaded]=useState(false);
 const allDrivers=useMemo(()=>[...new Map([...drivers,...registeredDrivers].map(d=>[d.id,d])).values()],[drivers,registeredDrivers]);
 const capacityKg=parseFleetCapacity(vehicle.capacidade_kg);
 const vehicleById=useMemo(()=>new Map(vehicles.map(v=>[v.id,v])),[vehicles]);
 const ordered=useMemo(()=>[...links].sort((a,b)=>String(b.inicio_em).localeCompare(String(a.inicio_em))),[links]);
 const current=ordered.filter(activeLink),history=ordered.filter(l=>!activeLink(l));
 const driverLink=current.find(l=>l.motorista_operacional_id===choice.motorista_operacional_id);
 const displayedVehicleId=driverLink?.veiculo_id||choice.veiculo_id;
 const selectedVehicle=vehicleById.get(displayedVehicleId);
 const selectedDriver=allDrivers.find(d=>d.id===choice.motorista_operacional_id);
 const vehicleLink=vehicleDriver({links:current,vehicleId:displayedVehicleId});
 const check=canLink({links,vehicleId:choice.veiculo_id,driverId:choice.motorista_operacional_id,drivers:allDrivers,vehicles,allowPendingVehicle:true});
 const normalize=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
 const shownDrivers=allDrivers.filter(d=>d.id===choice.motorista_operacional_id||normalize(d.nome).includes(normalize(driverQuery)));
 const shownVehicles=vehicles.filter(v=>v.id===displayedVehicleId||vehicleMatchesPlate(v,vehicleQuery)||normalize(v.proprietario_nome).includes(normalize(vehicleQuery)));
 function selectDriver(id){setChoice(v=>({...v,motorista_operacional_id:id,veiculo_id:''}));}

 async function load(){
  if(!supabase)throw Error('Supabase não configurado.');
  const [vr,lr,dr]=await Promise.all([
   supabase.from('fc_veiculos').select('id,empresa_id,placa,tipo,marca_modelo,capacidade_kg,proprietario_nome,crlv_referencia,transportadora_nome,transportadora_cnpj,transportadora_whatsapp,rntrc,ativo,placas_carretas').order('placa').limit(500),
   supabase.from('fc_frota_vinculos').select('id,empresa_id,motorista_operacional_id,veiculo_id,transportadora_nome_snapshot,transportadora_cnpj_snapshot,inicio_em,fim_em,observacao').order('inicio_em',{ascending:false}).limit(1000),
   supabase.from('fc_motoristas').select('id,nome,ativo').order('nome').limit(500)
  ]);
  for(const item of [vr,lr,dr])if(item.error)throw Error('Falha ao consultar veículos e vínculos: '+item.error.message);
  setVehicles(vr.data||[]);setLinks(lr.data||[]);setRegisteredDrivers(dr.data||[]);setLoaded(true);setLoading(false);
 }
 useEffect(()=>{let live=true;load().catch(e=>{if(live){setMessage(e.message);setLoading(false);}});return()=>{live=false;};},[]);
 async function admin(){
  if(!isAdmin)throw Error('Somente Master ou Administrador pode alterar cadastros.');
  const user=await supabase.auth.getUser();
  if(user.error||!user.data.user)throw Error('Sessão expirada. Faça login novamente.');
  const [profile,grant]=await Promise.all([
   supabase.from('fc_perfis').select('empresa_id').eq('user_id',user.data.user.id).maybeSingle(),
   supabase.rpc('access_current_module',{p_app:'vendas'})
  ]);
  if(profile.error||!profile.data?.empresa_id||grant.error||!grant.data?.allowed||!grant.data?.isAdmin)
   throw Error('Sem permissão de administrador na empresa ativa.');
  return {userId:user.data.user.id,empresaId:profile.data.empresa_id};
 }
 async function transact(task){
  setBusy(true);setLoaded(false);setMessage('');
  try{const status=await task();await load();if(status){await onChanged?.();setMessage(status);}}
  catch(e){setMessage(e.message||'Não foi possível concluir a operação.');}
  finally{setBusy(false);}
 }
 async function editExisting(row){
  setBusy(true);setMessage('');
  try{
   await admin();
   const result=await supabase.from('fc_veiculo_pix').select('chave_pix,responsavel_documento,responsavel_whatsapp').eq('veiculo_id',row.id).maybeSingle();
   if(result.error)throw Error(result.error.message);
   const [carreta1='',carreta2='',carreta3='']=row.placas_carretas||[];
   setVehicle({capacidade_kg:row.capacidade_kg==null?'':String(Number(row.capacidade_kg)),placa:row.placa,proprietario_nome:row.proprietario_nome||'',carreta1,carreta2,carreta3,chave_pix:result.data?.chave_pix||'',responsavel_documento:result.data?.responsavel_documento||'',responsavel_whatsapp:result.data?.responsavel_whatsapp||'',transportadora_nome:row.transportadora_nome||'',transportadora_cnpj:row.transportadora_cnpj||'',transportadora_whatsapp:row.transportadora_whatsapp||''});
   setEditingVehicleId(row.id);
  }catch(e){setMessage(e.message);}
  finally{setBusy(false);}
 }
 const openedEditor=useRef(false);
 useEffect(()=>{
  if(!initialEditLinked||!isAdmin||!selectedVehicle||openedEditor.current)return;
  openedEditor.current=true;
  editExisting(selectedVehicle);
 },[initialEditLinked,isAdmin,selectedVehicle]);
 function cancelEdit(){setEditingVehicleId('');setVehicle(emptyVehicle);}
 async function saveCapacity(){
  await transact(async()=>{
   const {empresaId}=await admin();
   const current=vehicleById.get(editingVehicleId);
   const kg=capacityKg;
   if(!current||!Number.isSafeInteger(kg)||kg<=0||kg>2147483647)throw Error('Informe a capacidade em kg inteiros positivos.');
   const update=supabase.from('fc_veiculos').update({capacidade_kg:kg,updated_at:new Date().toISOString()})
    .eq('empresa_id',empresaId).eq('id',current.id);
   const scoped=current.capacidade_kg==null?update.is('capacidade_kg',null):update.eq('capacidade_kg',current.capacidade_kg);
   const result=await scoped.select('id,capacidade_kg').single();
   if(result.error||Number(result.data?.capacidade_kg)!==kg)throw Error('A capacidade não foi confirmada. Atualize a ficha e tente novamente.');
   return 'Capacidade do conjunto salva.';
  });
 }
 async function saveVehicle(event){
  event.preventDefault();
  await transact(async()=>{
   const plate=plateKey(vehicle.placa);
   const carretas=[vehicle.carreta1,vehicle.carreta2,vehicle.carreta3].map(plateKey).filter(Boolean);
   if(!validPlate(plate))throw Error('Informe a placa do cavalo. AAA1B23 é um exemplo de formato.');
   if(carretas.some(p=>!validPlate(p)))throw Error('Confira as placas das carretas.');
   if(!vehicle.proprietario_nome.trim())throw Error('Informe o nome completo do proprietário.');
   if(!vehicle.chave_pix.trim())throw Error('Informe a chave Pix do frete.');
   if(Number.isNaN(capacityKg))throw Error('Informe a capacidade em kg inteiros, como 40000 ou 40.000.');
   if(new Set([plate,...carretas]).size!==1+carretas.length)throw Error('Não repita placas no conjunto.');
   await admin();
   const args={
    p_placa:plate,p_proprietario:vehicle.proprietario_nome,p_carretas:carretas,p_pix:vehicle.chave_pix,
    p_capacidade_kg:capacityKg,p_responsavel:{documento:vehicle.responsavel_documento,whatsapp:vehicle.responsavel_whatsapp},
    p_transportadora:{nome:vehicle.transportadora_nome,cnpj:vehicle.transportadora_cnpj.replace(/\D/g,''),whatsapp:vehicle.transportadora_whatsapp.replace(/\D/g,'')}
   };
   if(!editingVehicleId&&(!selectedDriver||driverLink))throw Error('Selecione um motorista sem caminhão vinculado para gravar o conjunto.');
   const result=editingVehicleId?
    await supabase.rpc('fc_gravar_ficha_veiculo',{p_id:editingVehicleId,...args}):
    await supabase.rpc('fc_gravar_conjunto_do_motorista',{p_motorista_id:selectedDriver.id,...args});
   if(result.error)throw Error(result.error.code==='23505'?'Já existe uma ficha com esta placa ou vínculo. Atualize e use a ficha existente.':result.error.message);
   cancelEdit();
   return editingVehicleId?'Ficha do veículo salva.':'Caminhão cadastrado e vinculado ao motorista.';
  });
 }
 async function linkDriver(event){
  event.preventDefault();
  await transact(async()=>{
   const {empresaId,userId}=await admin();
   const check=canLink({links,vehicleId:choice.veiculo_id,driverId:choice.motorista_operacional_id,drivers:allDrivers,vehicles,allowPendingVehicle:true});
   if(!check.ok)throw Error(check.reason);
   const selectedVehicle=vehicles.find(v=>v.id===choice.veiculo_id);
   const result=await supabase.from('fc_frota_vinculos').insert({
    empresa_id:empresaId,motorista_operacional_id:choice.motorista_operacional_id,
    veiculo_id:choice.veiculo_id,transportadora_id:null,
    transportadora_nome_snapshot:selectedVehicle.transportadora_nome||null,
    transportadora_cnpj_snapshot:selectedVehicle.transportadora_cnpj||null,
    vinculado_por:userId,observacao:choice.observacao.trim()||null
   }).select('id').single();
   if(result.error)throw Error(result.error.code==='23505'?'O veículo já possui motorista vinculado. Atualize e confira o histórico.':result.error.message);
   setChoice(v=>({...emptyLink,motorista_operacional_id:v.motorista_operacional_id}));
   return 'Motorista vinculado ao veículo. A transportadora é a cadastrada na ficha do veículo. A liberação para transporte segue separada.';
  });
 }
 async function unlinkDriver(id){
  if(!globalThis.confirm?.('Desvincular o motorista do veículo? O histórico será preservado.'))return;
  await transact(async()=>{
   const {userId}=await admin();
   const result=await supabase.from('fc_frota_vinculos')
    .update({fim_em:new Date().toISOString(),desvinculado_por:userId})
    .eq('id',id).is('fim_em',null).select('id');
   if(result.error)throw Error(result.error.message);
   if(result.data?.length!==1)throw Error('Vínculo já encerrado ou não acessível.');
   return 'Vínculo encerrado. Motorista, veículo, transportadora e histórico foram preservados.';
  });
 }
 const linkForm=<>
  <h3>{compact?'Conjunto veicular':'Vincular motorista e veículo'}</h3>
  {!compact&&<p>Selecione o motorista, escolha o veículo e confirme o vínculo.</p>}
  <form className="ft-fleet-pair-form" onSubmit={linkDriver} aria-label="Vincular motorista a veículo">
   <div className="ft-fleet-pair-grid">
    {!compact&&<section className="ft-fleet-column" aria-label="Motoristas">
     <h4>1. Escolha o motorista</h4>
     {!initialDriverId&&<input type="search" aria-label="Buscar motorista" placeholder="Nome" value={driverQuery} onChange={e=>setDriverQuery(e.target.value)}/>}
     <div className="ft-fleet-select-list" role="group" aria-label="Selecionar motorista">
      {(initialDriverId?shownDrivers.filter(d=>d.id===initialDriverId):shownDrivers).map(d=>{const l=current.find(l=>l.motorista_operacional_id===d.id);return <button key={d.id} type="button" aria-pressed={choice.motorista_operacional_id===d.id} disabled={busy||!!initialDriverId&&d.id!==initialDriverId} onClick={()=>selectDriver(d.id)}>
       <strong>{d.nome}</strong><small>{l?'Vinculado · '+(vehicleById.get(l.veiculo_id)?.placa||'Veículo a conferir'):'Sem vínculo'}{d.ativo===false?(isDriverDraftSelectable(d)?' · Liberado para preparar pedido':' · Cadastro inativo'):''}</small>
      </button>;})}
      {!shownDrivers.length&&<p>Nenhum motorista encontrado.</p>}
     </div>
    </section>}
    <section className="ft-fleet-column" aria-label="Veículos">
     <h4>{compact?'Placa do conjunto':'2. Escolha o veículo'}</h4>
     {!selectedDriver&&<p>Selecione um motorista para buscar a placa.</p>}
     <input type="search" disabled={!selectedDriver||!!driverLink||busy} aria-label="Buscar veículo pela placa" placeholder="Placa do cavalo ou da carreta" value={vehicleQuery} onChange={e=>setVehicleQuery(e.target.value)}/>
     <div className="ft-fleet-select-list" role="group" aria-label="Selecionar veículo">
      {selectedDriver&&(!focused||vehicleQuery.trim()||displayedVehicleId)&&(compact?shownVehicles.filter(v=>driverLink?v.id===displayedVehicleId:!vehicleDriver({links:current,vehicleId:v.id})):shownVehicles).map(v=>{const l=vehicleDriver({links:current,vehicleId:v.id});return <button key={v.id} type="button" aria-pressed={displayedVehicleId===v.id} disabled={busy||loading||!!driverLink} onClick={()=>setChoice(s=>({...s,veiculo_id:v.id}))}>
       <strong>{v.placa}</strong>{!!v.placas_carretas?.length&&<small>Carretas: {v.placas_carretas.join(' / ')}</small>}<small>{v.tipo}</small><small>{l?'Vinculado · '+driverName(allDrivers,l.motorista_operacional_id):v.ativo===false?'Cadastro pendente · vínculo para planejamento':'Disponível'}</small>
      </button>;})}
      {selectedDriver&&focused&&!vehicleQuery.trim()&&!displayedVehicleId&&<small>Digite a placa para localizar o veículo cadastrado.</small>}
      {selectedDriver&&(!focused||vehicleQuery.trim())&&!shownVehicles.length&&<p>{loading?'Consultando veículos…':'Nenhum veículo encontrado.'}</p>}
     </div>
    </section>
   </div>
   <div className="ft-fleet-pair-summary" aria-label="Vínculo selecionado">
    <strong>{selectedDriver?.nome||'Selecione o motorista'}</strong><span>{driverLink?'Vinculado':'↔'}</span><strong>{selectedVehicle?.placa||'Selecione o veículo'}</strong>
   </div>
   {selectedVehicle?.ativo===false&&<p role="status">Vínculo disponível para planejamento. A expedição exige veículo liberado.</p>}
   {selectedVehicle&&<small>Transportadora: {carrierLabel(selectedVehicle,vehicleLink)}</small>}
   {!driverLink&&choice.motorista_operacional_id&&choice.veiculo_id&&!check.ok&&<p role="alert">{check.reason}</p>}
   {isAdmin&&!driverLink&&<label className="ft-fleet-note">Observação (opcional)<input value={choice.observacao} onChange={e=>setChoice(v=>({...v,observacao:e.target.value}))} placeholder="Ex.: substituição de motorista"/></label>}
    <div className="ft-fleet-pair-center">
     {driverLink?<><span className="ft-fleet-pair-status">VINCULADO</span>{isAdmin&&<button type="button" className="ft-fleet-unlink" disabled={busy||loading||!loaded} onClick={()=>unlinkDriver(driverLink.id)}>Desvincular</button>}</>:<button type="submit" className="ft-fleet-connect" aria-label="VINCULAR MOTORISTA" disabled={!isAdmin||busy||loading||!loaded||!check.ok}>Vincular motorista e veículo</button>}
    </div>
   <small>O vínculo permanece até ser encerrado manualmente. Vincular não libera o transporte; a ordem precisa ser conferida.</small>
  </form>
 </>;
 const linksHistory=<>
  <h3>Vínculos atuais ({current.length})</h3>
  <div className="ft-fleet-items">{(compact?current.filter(l=>l.motorista_operacional_id===initialDriverId):current).map(l=><article key={l.id}>
   <b>{driverName(allDrivers,l.motorista_operacional_id)}</b>
   <span>{vehicleById.get(l.veiculo_id)?.placa||'Veículo não encontrado'} · {carrierLabel(vehicleById.get(l.veiculo_id),l)}</span>
   <small>Vinculado em {pretty(l.inicio_em)}. Vínculo não autoriza expedição.</small>
   {isAdmin&&<button type="button" disabled={busy||!loaded} onClick={()=>unlinkDriver(l.id)}>DESVINCULAR E MANTER HISTÓRICO</button>}
  </article>)}</div>
  {current.length===0&&<p>Nenhum motorista vinculado. Não haverá associação automática pela placa.</p>}
  <h3>Histórico de vínculos ({history.length})</h3>
  <div className="ft-fleet-items">{(compact?history.filter(l=>l.motorista_operacional_id===initialDriverId):history).map(l=><article key={l.id}>
   <b>{driverName(allDrivers,l.motorista_operacional_id)}</b>
   <span>{vehicleById.get(l.veiculo_id)?.placa||'Veículo não encontrado'} · {carrierLabel(vehicleById.get(l.veiculo_id),l)}</span>
   <small>{pretty(l.inicio_em)} até {pretty(l.fim_em)}</small>
  </article>)}</div>
 </>;
 return <section className="ft-fleet-manager" aria-label="Veículos e vínculo de motoristas">
  <p role="status" aria-live="polite">{message}</p>
  {loading&&<p>Consultando veículos…</p>}
  {!loading&&!loaded&&<button type="button" disabled={busy} onClick={()=>transact(async()=>null)}>Atualizar veículos e vínculos</button>}
  {initialDriverId&&!compact&&<p className="ft-fleet-linked">Motorista da carga: <strong>{driverName(allDrivers,initialDriverId)}</strong>. Vincule uma placa existente ou cadastre um veículo abaixo. O vínculo não altera automaticamente uma ordem já gravada; volte à carga para conferir e salvar a ordem.</p>}
  {!compact?linkForm:(!linkOnly||loaded)&&!driverLink&&isAdmin&&<form className="ft-fleet-form" onSubmit={linkDriver} aria-label="Usar caminhão já cadastrado">
   <label>Usar caminhão já cadastrado<select aria-label="Caminhão disponível" value={choice.veiculo_id}
    disabled={busy||loading} onChange={event=>setChoice(current=>({...current,veiculo_id:event.target.value}))}>
    <option value="">Selecione a placa</option>
    {vehicles.filter(vehicle=>!vehicleDriver({links:current,vehicleId:vehicle.id})).map(vehicle=><option key={vehicle.id} value={vehicle.id}>
     {[vehicle.placa,...(vehicle.placas_carretas||[])].join(' · ')}
    </option>)}
   </select></label>
   <button type="submit" disabled={busy||loading||!loaded||!check.ok}>Salvar caminhão nesta ficha</button>
  </form>}
  {!linkOnly&&compact&&driverLink&&selectedVehicle&&isAdmin&&!editingVehicleId&&<button type="button" disabled={busy} onClick={()=>editExisting(selectedVehicle)}>Editar dados do conjunto</button>}
  {(!linkOnly||(loaded&&!driverLink))&&<details open={compact&&(!!editingVehicleId||!focused&&!driverLink)?true:undefined}><summary>{focused&&!driverLink?'Cadastrar veículo':compact?'Dados do conjunto veicular':'Cadastro e consulta de veículos'}</summary>
  <h3>Cadastro de veículos</h3>
  {!compact&&<p>Transportadora e proprietário ficam nesta mesma ficha.</p>}
  {isAdmin&&(!compact||!driverLink||editingVehicleId)&&<form className="ft-fleet-form" noValidate onSubmit={saveVehicle} aria-label="Cadastro do veículo com transportadora">
   <label>Placa do cavalo<input required value={vehicle.placa} onChange={e=>setVehicle(v=>({...v,placa:e.target.value}))} placeholder="AAA1B23" maxLength={8}/></label>
   {['carreta1','carreta2','carreta3'].map((key,index)=><label key={key}>Placa da carreta {index+1} (opcional)<input value={vehicle[key]} onChange={e=>setVehicle(v=>({...v,[key]:e.target.value}))} maxLength={8}/></label>)}
   <label>Capacidade máxima do conjunto (kg)<input type="text" inputMode="numeric" value={vehicle.capacidade_kg} onChange={e=>setVehicle(v=>({...v,capacidade_kg:e.target.value}))}/></label>
   {editingVehicleId&&<button type="button" disabled={busy||!(capacityKg>0)||
    capacityKg===Number(vehicleById.get(editingVehicleId)?.capacidade_kg)} onClick={saveCapacity}>Salvar somente a capacidade</button>}
   <fieldset className="ft-driver-form-group ft-driver-form-wide">
   <legend>Responsável / proprietário</legend>
   <div className="ft-driver-form-fields">
   <label className="ft-driver-form-wide">Nome completo do proprietário<input required value={vehicle.proprietario_nome} onChange={e=>setVehicle(v=>({...v,proprietario_nome:e.target.value}))}/></label>
   <label>CPF ou CNPJ do responsável<input inputMode="numeric" value={vehicle.responsavel_documento} onChange={e=>setVehicle(v=>({...v,responsavel_documento:e.target.value}))}/></label>
   <label>WhatsApp do responsável<input type="tel" value={vehicle.responsavel_whatsapp} onChange={e=>setVehicle(v=>({...v,responsavel_whatsapp:e.target.value}))}/></label>
   <label className="ft-driver-form-wide">Chave Pix do frete<input required autoComplete="off" value={vehicle.chave_pix} onChange={e=>setVehicle(v=>({...v,chave_pix:e.target.value}))}/></label>
   </div></fieldset>
   <details><summary>Transportadora (opcional)</summary>
   {[['transportadora_nome','Nome da transportadora'],['transportadora_cnpj','CNPJ da transportadora'],['transportadora_whatsapp','WhatsApp da transportadora']].map(([key,label])=><label key={key}>{label}<input value={vehicle[key]} onChange={e=>setVehicle(v=>({...v,[key]:e.target.value}))}/></label>)}
   </details>
   {message&&<p>{message}</p>}
   <div className="ft-fleet-actions">
    <button type="submit" disabled={busy}>{editingVehicleId?'SALVAR ALTERAÇÕES DO VEÍCULO':'CADASTRAR E VINCULAR CAMINHÃO'}</button>
    {editingVehicleId&&<button type="button" disabled={busy} onClick={cancelEdit}>CANCELAR EDIÇÃO</button>}
   </div>
  </form>}
  {!compact&&<h3>Veículos cadastrados ({vehicles.length})</h3>}
  {!editorOnly&&<div className="ft-fleet-items">{(compact?vehicles.filter(v=>v.id===displayedVehicleId):vehicles).map(v=><article key={v.id}>
   <b>{v.placa} · {v.tipo}</b>
   {!!v.placas_carretas?.length&&<span>Carretas: {v.placas_carretas.join(' / ')}</span>}
   <span>Transportadora: {v.transportadora_nome||'A preencher na ficha do veículo'}</span>
   <small>{v.proprietario_nome||'Proprietário a conferir'} · {v.capacidade_kg?Number(v.capacidade_kg).toLocaleString('pt-BR')+' kg':'Capacidade a conferir'}</small>
   {vehicleNotices(v).length>0&&<small role="status">Avisos: {vehicleNotices(v).join(' • ')}</small>}
   {isAdmin&&<button type="button" disabled={busy} onClick={()=>editExisting(v)}>EDITAR VEÍCULO</button>}
  </article>)}</div>}
  </details>}
  {linkOnly&&driverLink&&selectedVehicle&&<div className="ft-fleet-pair-summary">
   <strong>{selectedVehicle.placa}</strong>
   {isAdmin&&<button type="button" disabled={busy||!loaded} onClick={()=>unlinkDriver(driverLink.id)}>Desvincular</button>}
  </div>}
  {!focused&&!linkOnly&&(compact?<details><summary>Vínculos e histórico</summary>{linksHistory}</details>:linksHistory)}
 </section>;
}
