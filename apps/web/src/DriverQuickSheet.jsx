import {useState} from 'react';
import {supabase} from './supabase.js';
import {parseFleetCapacity,plateKey,validPlate} from './frota-vinculos.mjs';

const details = [
 {label:'Motorista', fields:[['nome','Nome completo'],['cpf','CPF','numeric'],['cnh','CNH','numeric'],['whatsapp','WhatsApp','tel']]},
 {label:'Veículo', fields:[['placa','Placa do cavalo'],['carreta1','Carreta 1'],['carreta2','Carreta 2'],['carreta3','Carreta 3'],['capacidade','Capacidade do conjunto (kg)','numeric']]},
 {label:'Responsável', fields:[['proprietario','Proprietário'],['documento','CPF ou CNPJ','numeric'],['contato','WhatsApp do responsável','tel'],['pix','Chave Pix']]},
];
const driverFields=details[0].fields.map(([key])=>key);
const vehicleFields=details.slice(1).flatMap(group=>group.fields.map(([key])=>key));

export default function DriverQuickSheet({driver,operationalId,driverId,vehicle,canAddVehicle,canEdit,isAdmin,onSaved,onDelete,children}){
 const [form,setForm]=useState(null),[baseline,setBaseline]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [carreta1='',carreta2='',carreta3='']=vehicle?.placas_carretas||[];
 const saved={
  nome:driver.nome||'',cpf:driver.cpf||'',cnh:driver.cnhNumero||'',whatsapp:driver.whatsapp||'',
  placa:vehicle?.placa||'',carreta1,carreta2,carreta3,
  capacidade:vehicle?.capacidade_kg==null?'':String(Number(vehicle.capacidade_kg)),
  proprietario:vehicle?.proprietario_nome||'',documento:'',contato:'',pix:'',
 };
 async function edit(){
  setBusy(true);setMessage('');
  try{
   let next=saved;
   if(vehicle){
    const {data,error}=await supabase.from('fc_veiculo_pix').select('chave_pix,responsavel_documento,responsavel_whatsapp').eq('veiculo_id',vehicle.id).maybeSingle();
    if(error)throw Error(error.message);
    next={...saved,documento:data?.responsavel_documento||'',contato:data?.responsavel_whatsapp||'',pix:data?.chave_pix||''};
   }
   setBaseline(next);setForm(next);
  }catch(error){setMessage(error.message);}
  finally{setBusy(false);}
 }
 async function save(event){
  event.preventDefault();
  if(busy)return;
  setMessage('');setBusy(true);
  try{
   const driverPatch=Object.fromEntries(driverFields.filter(key=>form[key]!==baseline[key]).map(key=>[key,form[key]]));
   let vehiclePatch=null;
   if((vehicle||canAddVehicle)&&vehicleFields.some(key=>form[key]!==baseline[key])){
    const placa=plateKey(form.placa),carretas=[form.carreta1,form.carreta2,form.carreta3].map(plateKey).filter(Boolean);
    const capacidade=parseFleetCapacity(form.capacidade);
    if(!validPlate(placa)||carretas.some(plate=>!validPlate(plate))||new Set([placa,...carretas]).size!==carretas.length+1)
     throw Error('Confira as placas. Cada placa do conjunto deve ser diferente.');
    if(Number.isNaN(capacidade))throw Error('Informe a capacidade total em kg inteiros.');
    vehiclePatch={placa,carretas,capacidade,proprietario:form.proprietario,pix:form.pix,
     responsavel:{documento:form.documento,whatsapp:form.contato}};
   }
   if(Object.keys(driverPatch).length||vehiclePatch){
    const payload={p_motorista:driverId,p_operacional:operationalId||null,p_dados:driverPatch,p_conjunto:vehiclePatch};
    const {error}=vehiclePatch&&!vehicle?await supabase.rpc('fc_completar_ficha_caminhao',payload):
     await supabase.rpc('fc_salvar_ficha_simples_motorista',{...payload,p_veiculo:vehiclePatch?vehicle.id:null,
      p_veiculo_atualizado:vehiclePatch?vehicle.updated_at:null});
    if(error)throw Error(error.message);
   }
   setForm(null);setBaseline(null);setMessage('Ficha salva.');
   try{await onSaved?.();}catch{setMessage('Ficha salva. Atualize a lista para ver os dados.');}
  }catch(error){setMessage(error.message);}
  finally{setBusy(false);}
 }
 return <form className="ft-driver-simple-sheet" aria-label="Cadastro do motorista e veículo" onSubmit={save}>
  {form?<div className="ft-driver-form-groups">
   {details.filter((_,index)=>index===0||vehicle||canAddVehicle).map(({label,fields})=>{
    const isExtra=([key])=>key==='documento'||key==='contato'||key.startsWith('carreta')&&!baseline[key];
    const extras=fields.filter(isExtra);
    const renderField=([key,caption,mode])=><label key={key}>{caption}
     <input value={form[key]} inputMode={mode} autoComplete={key==='pix'?'off':undefined} disabled={busy}
      onChange={event=>setForm({...form,[key]:event.target.value})}/>
    </label>;
    return <fieldset className="ft-driver-form-group" key={label}><legend>{label}</legend>
     <div className="ft-driver-form-fields">
      {fields.filter(field=>!isExtra(field)).map(renderField)}
      {extras.length>0&&<details className="ft-driver-form-wide"><summary>{label==='Veículo'?'Adicionar carreta':'Dados adicionais do proprietário'}</summary>
       <div className="ft-driver-form-fields">{extras.map(renderField)}</div>
      </details>}
     </div>
    </fieldset>;
   })}
  </div>:<>
   <h3>{saved.nome||'Motorista'}</h3>
   <dl className="ft-driver-sheet-data">
    <div><dt>CPF</dt><dd>{isAdmin?saved.cpf||'—':saved.cpf?'Informado':'—'}</dd></div>
    <div><dt>CNH</dt><dd>{isAdmin?saved.cnh||'—':saved.cnh?'Informada':'—'}</dd></div>
    <div><dt>WhatsApp</dt><dd>{saved.whatsapp||'—'}</dd></div>
    <div><dt>Placas</dt><dd>{[saved.placa,carreta1,carreta2,carreta3].filter(Boolean).join(' · ')||'—'}</dd></div>
    <div><dt>Capacidade do conjunto</dt><dd>{saved.capacidade?Number(saved.capacidade).toLocaleString('pt-BR')+' kg':'—'}</dd></div>
    <div><dt>Proprietário</dt><dd>{saved.proprietario||'—'}</dd></div>
   </dl>
  </>}
  <div className="ft-driver-simple-actions">
   {form?<><button type="submit" disabled={busy}>Salvar</button><button type="button" disabled={busy} onClick={()=>{setForm(null);setBaseline(null);setMessage('');}}>Cancelar</button></>:
    <>{canEdit&&<button type="button" disabled={busy} onClick={edit}>Editar</button>}{isAdmin&&<button type="button" className="ft-driver-delete" disabled={busy} onClick={onDelete}>Excluir</button>}</>}
  </div>
  {!form&&children}
  {message&&<p role="status">{message}</p>}
 </form>;
}
