// Conciliação de leitura. IDs de pedidos, documentos e vínculos históricos são preservados.
export function driverIdentityKeys(driver){
 const keys=[];
 for(const id of [driver.id,driver.freteMotoristaId]){
  if(id)keys.push('id:'+id);
 }
 const cpf=String(driver.cpf||'').replace(/\D/g,'');
 if(cpf.length===11&&!/^(\d)\1+$/.test(cpf))keys.push('cpf:'+cpf);
 return keys;
}

export function reconcileFleetDrivers(registered,snapshots){
 const index=new Map();
 for(const driver of registered){
  for(const key of driverIdentityKeys(driver)){
   if(!index.has(key))index.set(key,new Set());
   index.get(key).add(driver);
  }
 }
 const byDriver=new Map(registered.map(driver=>[driver,[]]));
 const unresolved=[];
 for(const snapshot of snapshots){
  const keys=driverIdentityKeys(snapshot);
  const matches=new Set(keys.flatMap(key=>[...(index.get(key)||[])]));
  const [driver]=matches;
  const cpf=keys.find(key=>key.startsWith('cpf:'));
  const registeredCpf=driver&&driverIdentityKeys(driver).find(key=>key.startsWith('cpf:'));
  if(matches.size!==1||(cpf&&registeredCpf&&cpf!==registeredCpf)){
   unresolved.push({driver:snapshot,conflict:matches.size>0});
   continue;
  }
  byDriver.get(driver).push(snapshot);
 }
 return {
  fichas:registered.map(driver=>{
   const candidates=byDriver.get(driver);
   const orderDriver=candidates.find(snapshot=>snapshot.id===driver.id)
    ||(candidates.length===1?candidates[0]:null);
   return {driver,orderDriver,aliases:candidates.map(snapshot=>snapshot.id)};
  }),
  unresolved
 };
}
