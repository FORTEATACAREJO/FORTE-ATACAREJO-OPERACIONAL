import {matchingSupplierInvoices,matchingPalletInvoices} from '../orders-workflow/domain.mjs';
import {customerDocumentScope,classifyCustomerPdf} from './customer-documents.mjs';

const list=(state,key)=>state[key]||[];
export const openOS=load=>load.numeroOS&&load.status!=='CANCELADA'&&!load.finalizadaEm&&!load.etapasConcluidas?.conferencia;
const plate=value=>String(value||'').replace(/[^a-z\d]/gi,'').toUpperCase();

export function supplierDocumentPlan(state,load,xml,attachments){
 if(!openOS(load))return {documents:[],transport:null};
 const invoices=matchingSupplierInvoices(state,load.id,xml);
 const pallets=matchingPalletInvoices(state,load.id,xml);
 const matches=new Map([...pallets,...invoices].map(source=>[source.dossier_id,source]));
 const documents=attachments.flatMap(source=>{
  const invoice=matches.get(source.dossier_id);
  if(!invoice||source.allowed!==true)return [];
  const pallet=pallets.some(entry=>entry.id===invoice.id);
  if(source.kind==='XML_NFE'&&source.id!==invoice.id||source.kind==='DANFE'&&source.metadata?.key!==invoice.metadata.key)return [];
  if(source.kind==='BOLETO'&&(pallet||source.metadata?.valid!==true||
   source.metadata.payer_cnpj!==invoice.metadata.recipient_cnpj||!invoice.metadata.installments?.some(item=>
    item.due===source.metadata.due&&item.amount_cents===source.metadata.amount_cents)))return [];
  const categoria=pallet?'NF PALLETS':{XML_NFE:'XML NF',DANFE:'PDF NF',BOLETO:'BOLETO FORNECEDOR'}[source.kind];
  return categoria?[{source,categoria}]:[];
 });
 const plates=[...new Set(invoices.map(source=>plate(source.metadata.vehicle_plate)).filter(value=>/^[A-Z]{3}\d[A-Z\d]\d{2}$/.test(value)))];
 return {documents,transport:plates.length===1?{placa:plates[0],sourceId:invoices.find(source=>plate(source.metadata.vehicle_plate)===plates[0]).id}:null};
}

function fiscalDriverMatch(state,observedPlate,fleet){
 const matches=fleet.filter(entry=>plate(entry.placa)===observedPlate);
 if(matches.length!==1)return null;
 const vehicle=matches[0],driver=list(state,'motoristas').find(person=>person.id===vehicle.motoristaId);
 if(!driver||driver.excluidoEm||driver.status_ia==='BLOQUEADO_EXCLUSAO')return null;
 const eligible=driver.ativo!==false&&!driver.bloqueadoGestor&&
  !/PENDENTE|INATIVO|BLOQUEAD|RECUSAD|REPROVAD|CONFERENCIA/i.test(driver.statusCadastro||'');
 return {vehicle,driver,eligible};
}

export function reservationFiscalDriver(state,entry,observedPlate,fleet){
 if(!observedPlate||entry.motoristaRecebidoId||entry.placa&&plate(entry.placa)!==observedPlate)return;
 const match=fiscalDriverMatch(state,observedPlate,fleet);
 if(!match)return;
 const {driver,vehicle,eligible}=match;
 return eligible?{id:driver.id,name:driver.nome,vehicleId:vehicle.id,plate:plate(vehicle.placa)}:
  {plannedId:driver.id,name:driver.nome,plate:observedPlate,requiresReview:true};
}

export function attachFiscalTransport(state,load,transport,fleet,at){
 if(!openOS(load)||!transport||load.motoristaId||load.motorista||load.placas?.length||load.veiculoId||
    load.ordemRevisadaEm||load.ordemEnviadaEm||load.ordemMotoristaEnviada||load.fretePublicadaId||
    list(state,'comunicacoes').some(j=>j.cargaId===load.id&&j.audience==='MOTORISTA'&&['SENDING','UNCERTAIN','SENT','DELIVERED','READ'].includes(j.state)))return false;
 const match=fiscalDriverMatch(state,transport.placa,fleet);
 if(!match)return false;
 const {driver,vehicle}=match;
 if(!match.eligible){
  if(load.motoristaPrevisto?.motoristaId===driver.id&&load.motoristaPrevisto?.placa===transport.placa)return false;
  load.motoristaPrevisto={motoristaId:driver.id,nome:driver.nome,placa:transport.placa};
  return true;
 }
 const plates=[...new Set([vehicle.placa,...(vehicle.placas_carretas||[])].map(plate).filter(Boolean))];
 delete load.motoristaPrevisto;
 Object.assign(load,{motoristaId:driver.id,motorista:driver.nome,veiculoId:vehicle.id,vinculoFrotaId:vehicle.linkId,placas:plates,placa:plates[0],
  motoristaSnapshot:{nome:driver.nome,cpf:driver.cpf,telefone:driver.telefone||driver.whatsapp,capacidadeMaximaKg:vehicle.capacidade_kg},
  motoristaGmail:{sourceId:transport.sourceId,placa:transport.placa,em:at,conferenciaPendente:true}});
 load.historicoOperacao=[...(load.historicoOperacao||[]),{at,acao:'Motorista vinculado pela placa da NF-e',sourceId:transport.sourceId}];
 return true;
}

export function customerSales(state){
 const sales=[];
 for(const load of list(state,'cargas').filter(openOS)){
  const groups=new Map();
  for(const sale of list(state,'vendas').filter(v=>v.cargaId?v.cargaId===load.id:(load.vendaIds||[]).includes(v.id))){
   const id=sale.grupoPedidoId||sale.id;
   groups.set(id,[...(groups.get(id)||[]),sale]);
  }
  for(const [vendaId,rows] of groups){
   try{
    const scope=customerDocumentScope(state,load.id,vendaId);
    const total=rows.reduce((sum,row)=>sum+Math.round(Number(row.totalGeral??row.totalVenda)*100),0);
    sales.push({cargaId:load.id,vendaId,clienteId:rows[0].clienteId,numero:rows[0].numeroVenda,total,scope});
   }catch{}
  }
 }
 return sales;
}

export function matchCustomerAttachment(sales,raw,message,at){
 const evidence=(raw+' '+message).toUpperCase();
 const refs=new Set(evidence.match(/\bVEN-\d{4}-\d+\b/g)||[]);
 const matches=sales.flatMap(sale=>{
  if(at<sale.scope.created||refs.size&&!refs.has(String(sale.numero||'').toUpperCase()))return [];
  const doc=classifyCustomerPdf(raw,sale.scope);
  if(!doc)return [];
  return [{sale,doc}];
 });
 if(refs.size)return matches.length===1?matches[0]:null;
 if(matches.length!==1)return null;
 const {sale,doc}=matches[0];
 if(doc.categoria==='BOLETO CLIENTE'&&doc.valorCentavos!==sale.total)return null;
 return matches[0];
}
