import {purchaseSnapshot} from './communications.mjs';
// The acknowledgement belongs to one driver, vehicle, weight and current capacity.
export function capacityCheck(driver, weight,{request=false}={}) {
 const kg=Number(weight),max=Number(driver?.capacidadeMaximaKg||driver?.capacidadeAlvoKg);
 if(!driver)throw Error('Selecione o motorista/conjunto antes de enviar.');
 if(!Number.isFinite(max)||max<=0)throw Error('Cadastre a capacidade do conjunto.');
 if(!Number.isFinite(kg)||kg<=0)throw Error('Confira o peso da carga.');
 if(kg>max&&!request)throw Error('Peso acima da capacidade do conjunto. Reduza a quantidade ou selecione outro conjunto.');
 const snapshot=JSON.stringify([driver.id,driver.freteVeiculoId||'',[driver.placa1,driver.placa2||'',driver.placa3||'',driver.placa4||''],max,kg,...(kg>max?['PEDIDO_SEM_AUTORIZAR_EXPEDICAO']:[])]);
 return {weight:kg,max,remaining:max-kg,underfilled:kg<max,above:kg>max,snapshot};
}
export function requireCapacity(driver,weight,confirmation,options) {
 const check=capacityCheck(driver,weight,options);
 if(check.above&&confirmation!==check.snapshot)throw Error('Pedido acima da capacidade do conjunto. Confirme o pedido; a expedição deverá ser reduzida à capacidade aprovada.');
 if(check.underfilled&&confirmation!==check.snapshot)throw Error('A capacidade do conjunto não está completamente utilizada. Confirme Sim ou Não para continuar.');
 return check;
}
export function capacityMessage(check) {
 const kg=n=>n.toLocaleString('pt-BR')+' kg';
 if(check.above)return `O pedido tem ${kg(check.weight)} e o conjunto suporta ${kg(check.max)}. Deseja continuar com o pedido ao fornecedor? Isso não autoriza carregar acima da capacidade; ajuste a expedição antes de gerar a ordem ao motorista.`;
 return `A capacidade do conjunto não está completamente utilizada. Carga: ${kg(check.weight)}. Capacidade: ${kg(check.max)}. Faltam ${kg(check.remaining)} para completar. Deseja continuar?`;
}
// Pedido comercial pode ser comunicado antes de definir um conjunto operacional.
// Não concede habilitação, não cria protocolo nem libera ordem de carregamento.
export function isProvisionalCommercialOrder(state,order){
 const driver=(state.motoristas||[]).find(m=>m.id===order?.motoristaId);
 const status=String(driver?.statusCadastro||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
 return !!(driver?.cadastroAdministrativoLiberado===true&&driver.documentosConferidos!==true&&driver.bloqueadoGestor!==true&&!/INATIVO|BLOQUEAD|RECUSAD|REPROVADO/.test(status)&&!order.protocolo&&!order.veiculoId&&Array.isArray(order.placas)&&order.placas.length===0);
}
export function workflowCapacityCheck(state,body) {
 let driverId=body.motoristaId,weight;
 const orders=state.comprasFornecedor||[],loads=state.cargas||[];
 if(['SUPPLIER_SEND','SUPPLIER_RECEIPT','SUPPLIER_EXTERNAL_SEND'].includes(body.action)){
  const order=orders.find(o=>o.id===body.id);if(!order||order.modalidadeFrete==='CIF'||body.action==='SUPPLIER_SEND'&&body.semMotorista===true||isProvisionalCommercialOrder(state,order))return null;
  driverId=order.motoristaId;weight=order.pesoKg;
 }else if(body.action==='LOAD_ASSIGN'||body.action==='CIF_DRIVER_UPDATE'&&body.conferir===true){
  const load=loads.find(c=>c.id===body.cargaId);if(!load)return null;weight=load.pesoKg;
 }else if(['LOAD_ADJUST','LOAD_SHIPMENT','LOAD_LOGISTICS_CORRECT'].includes(body.action)){
  const load=loads.find(c=>c.id===body.cargaId);if(!load)return null;
  driverId=body.motoristaId||load.motoristaId;
  if(!driverId&&body.action==='LOAD_LOGISTICS_CORRECT'&&load.modalidadeFrete==='CIF')return null;
  weight=(body.itens||[]).reduce((sum,item)=>{const old=(load.itens||[]).find(i=>i.produtoId===item.produtoId);return sum+Number(item.qtd)*Number(old?.pesoKg)/Number(old?.qtd);},0);
 }else if(['SUPPLIER_CREATE','SUPPLIER_EDIT','LOADING_SAVE'].includes(body.action)){
  const existing=body.action==='LOADING_SAVE'?loads.find(c=>c.id===body.cargaId||c.status!=='CANCELADA'&&c.fornecedorId===body.fornecedorId&&body.numeroPedidoFornecedor&&String(c.numeroPedidoFornecedor).trim()===String(body.numeroPedidoFornecedor).trim()):null;
  weight=existing?existing.pesoKg:(body.itens||[]).reduce((sum,item)=>sum+Number(item.qtd)*Number((state.produtos||[]).find(p=>p.id===item.produtoId)?.pesoKg),0);
  if(!driverId&&body.action!=='LOADING_SAVE')return null;
 }else return null;
 return capacityCheck((state.motoristas||[]).find(m=>m.id===driverId),weight,{request:body.action.startsWith('SUPPLIER_')});
}
export function supplierDispatchCapacity(state,job,vehicle) {
 const order=(state.comprasFornecedor||[]).find(o=>o.id===job.compraFornecedorId);
 if(!order||order.status==='CANCELADO')throw Error('Pedido indisponível.');
 if(job.snapshot!==purchaseSnapshot(order))throw Error('Pedido alterado após preparar envio. Confira e prepare o envio novamente.');
 if(order.modalidadeFrete==='CIF'||job.semMotorista===true)return null;
 if(job.order?.pedidoComercialSemLiberacao===true)throw Error('Confira novamente o pedido com um motorista e conjunto aptos.');
 const driver=(state.motoristas||[]).find(m=>m.id===order.motoristaId&&m.ativo!==false);
 const status=String(driver?.statusCadastro||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
 if(/PENDENTE|ANALISE|RECUSADO|CONFERENCIA|AGUARDANDO|PRE_CADASTRO|REPROVADO|INATIVO/.test(status))throw Error('Motorista aguarda aprovação.');
 const transport=driver&&vehicle?{...driver,placa1:vehicle.placa,placa2:"",placa3:"",placa4:"",capacidadeMaximaKg:Number(vehicle.capacidade_kg)||0,capacidadeAlvoKg:0}:driver;
 const check=requireCapacity(transport,order.pesoKg,job.order?.confirmacaoCapacidade?.snapshot);
 assertSupplierTransport(order,transport);
 return check;
}

export function assertSupplierTransport(order,driver) {
 const snapshot=order.motoristaSnapshot;
 if(!driver||driver.ativo===false||driver.bloqueadoGestor===true||driver.documentosConferidos===false||!order.placas?.length||!snapshot?.cpf||!(snapshot.whatsapp||snapshot.telefone)||!(Number(snapshot.capacidadeMaximaKg||snapshot.capacidadeAlvoKg)>0))
  throw Error('Confira o cadastro do motorista e do conjunto e atualize o pedido antes de enviar ao fornecedor.');
 if(JSON.stringify(order.placas)!==JSON.stringify([driver.placa1,driver.placa2,driver.placa3,driver.placa4].filter(Boolean)))throw Error('O conjunto mudou. Atualize o pedido e confira a prévia novamente.');
}

export async function supplierDispatchVehicle(db,empresa,state,job){
 const order=(state.comprasFornecedor||[]).find(o=>o.id===job.compraFornecedorId);
 if(!order?.vinculoFrotaId||order.modalidadeFrete==='CIF'||job.semMotorista===true)return;
 const {data:link,error:linkError}=await db.from('fc_frota_vinculos').select('veiculo_id,motorista_operacional_id,fim_em')
  .eq('empresa_id',empresa).eq('id',order.vinculoFrotaId).maybeSingle();
 if(linkError||!link||link.fim_em||String(link.motorista_operacional_id)!==String(order.motoristaId)||String(link.veiculo_id)!==String(order.veiculoId))
  throw Error('O vínculo do motorista com o veículo mudou. Atualize o pedido.');
 const {data:vehicle,error:vehicleError}=await db.from('fc_veiculos').select('placa,capacidade_kg,ativo')
  .eq('empresa_id',empresa).eq('id',link.veiculo_id).maybeSingle();
 if(vehicleError||!vehicle||vehicle.ativo===false)throw Error('O veículo vinculado não está disponível.');
 return vehicle;
}
