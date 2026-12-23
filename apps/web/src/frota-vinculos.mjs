// Regras independentes do cadastro fiscal, pagamentos ou habilitação para cargas.
export const plateKey=value=>String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export const validPlate=value=>/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(plateKey(value));
export function parseFleetCapacity(value){
 const text=String(value??'').trim();
 if(!text)return null;
 if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(text))return NaN;
 const kg=Number(text.replaceAll('.',''));
 return Number.isSafeInteger(kg)&&kg>0&&kg<=2147483647?kg:NaN;
}
export const activeLink=link=>link&&link.fim_em==null;
export const vehicleDriver=({links=[],vehicleId})=>links.find(link=>link.veiculo_id===vehicleId&&activeLink(link))||null;
export const activeVehicleForDriver=({links=[],vehicles=[],driverId})=>{
 const link=links.find(x=>x.motorista_operacional_id===driverId&&activeLink(x));
 if(!link)return null;
 const vehicle=vehicles.find(v=>v.id===link.veiculo_id&&v.ativo!==false);
 return vehicle?{link,vehicle}:null;
};
export const canLink=({links=[],vehicleId,driverId,vehicles=[],drivers=[],allowPendingVehicle=false})=>{
 if(!driverId||!drivers.some(m=>m.id===driverId))return {ok:false,reason:'Selecione um motorista existente na base operacional.'};
 const vehicle=vehicles.find(v=>v.id===vehicleId);
 if(!vehicle||(vehicle.ativo===false&&!allowPendingVehicle))return {ok:false,reason:'Selecione um veículo cadastrado e ativo na base de veículos.'};
 const current=vehicleDriver({links,vehicleId});
 if(current)return {ok:false,reason:'Esse veículo já está vinculado. Desvincule primeiro; o vínculo anterior ficará no histórico.'};
 const driverLink=links.find(x=>x.motorista_operacional_id===driverId&&activeLink(x));
 if(driverLink)return {ok:false,reason:'Esse motorista já está vinculado a outro veículo. Desvincule antes de associar um novo caminhão.'};
 return {ok:true,reason:''};
};
export const driverName=(drivers,id)=>drivers.find(d=>d.id===id)?.nome||'Cadastro de motorista não encontrado';

export function vehicleMatchesPlate(vehicle, query) {
 const key=plateKey(query);
 return !!key&&[vehicle?.placa,...(vehicle?.placas_carretas||[])].some(plate=>plateKey(plate).includes(key));
}

export function linkedVehicleForRegistration({links,vehicles,driverId,sourceId}) {
 const link=links.find(link=>link.motorista_operacional_id===driverId&&activeLink(link))
  ||links.find(link=>sourceId&&link.motorista_operacional_id===sourceId&&activeLink(link));
 return link?vehicles.find(vehicle=>vehicle.id===link.veiculo_id):undefined;
}
