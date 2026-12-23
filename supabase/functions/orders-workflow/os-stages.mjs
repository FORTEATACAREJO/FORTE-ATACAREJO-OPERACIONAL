import {paymentInputs,reviewedPaymentSummary} from './payment-conference.mjs';
import {paymentDays} from './supplier-payment-terms.mjs';

export const OS_STAGES=['implantacao','carregamento','faturamento','conferencia','protocolo'];
export const MAX_PROTOCOL_LOADS=15;
export const MAX_PROTOCOL_NOTE=240;
export const SUPPLIER_INVOICE_TYPES=['XML NF','PDF NF','NF FORNECEDOR'];

export function pendingOSStage(load){
 return OS_STAGES.find(stage=>!load.etapasConcluidas?.[stage])||null;
}

export function loadingRevision(load){
 return JSON.stringify([load.motoristaId||'',load.veiculoId||'',load.placas||[],load.dataCarregamento||'',
  (load.itens||[]).map(({produtoId,qtd})=>[produtoId,Number(qtd)])]);
}

export function canReviewOSPayment(load,complementoOS){
 return ['conferencia','protocolo'].includes(pendingOSStage(load))||
  complementoOS===true&&Boolean(load.etapasConcluidas?.conferencia);
}

export function loadingStagePending(state,load){
 const pending=[];
 if(!load.motoristaId&&!String(load.motorista||'').trim())pending.push('Motorista registrado');
 if(!load.ordemRevisadaEm||!load.numeroPedidoFornecedor)pending.push('Ordem de carregamento gravada e conferida');
 if(!(state.documentos||[]).some(doc=>doc.cargaId===load.id&&SUPPLIER_INVOICE_TYPES.includes(doc.categoria)&&
  ['RECEBIDO','VALIDADO'].includes(doc.validationStatus)))pending.push('Nota fiscal do fornecedor anexada');
 return pending;
}

export function billingStagePending(state,load){
 const pending=new Set();
 for(const sale of state.vendas||[]){
  const linked=sale.cargaId?sale.cargaId===load.id:
   (load.vendaIds||[]).includes(sale.id)&&!(state.cargas||[]).some(other=>other.id!==load.id&&(other.vendaIds||[]).includes(sale.id));
  if(!linked||sale.excluidaEm||/CANCELAD|ANULAD|REPROVAD|EXCLUI/i.test(sale.status||''))continue;
  if(!String(sale.formaPagamento||'').trim()||!String(sale.condicaoPagamento||'').trim()){
   pending.add('Informe o pagamento de '+(sale.cliente||sale.numeroVenda||'uma venda'));
  }
 }
 return [...pending];
}

export function protocolLoadSummary(state,load){
 const sales=(state.vendas||[]).filter(sale=>{
  const linked=sale.cargaId?sale.cargaId===load.id:(load.vendaIds||[]).includes(sale.id);
  return linked&&!sale.excluidaEm&&!/CANCELAD|ANULAD|REPROVAD|EXCLUI/i.test(sale.status||'');
 });
 return {
  cargaId:load.id,
  os:load.numeroOS,
  motorista:load.motorista||load.motoristaSnapshot?.nome||'',
  clientes:[...new Set(sales.map(sale=>sale.cliente).filter(Boolean))],
  destino:load.destino||'',
  dataCarga:load.dataCarregamento||'',
  dataEntrega:load.dataEntrega||load.entregueEm||
   (sales.length&&sales.every(sale=>sale.entregueEm)?sales.map(sale=>sale.entregueEm).sort().at(-1):'')
 };
}

export function protocolStagePending(state,load){
 const pending=[];
 const hasDocument=category=>(state.documentos||[]).some(doc=>doc.cargaId===load.id&&
  !doc.ordemAnterior&&doc.categoria===category&&['RECEBIDO','VALIDADO'].includes(doc.validationStatus));
 if(load.historicoOperacao?.some(event=>event.acao==='CORREÇÃO DO CARREGAMENTO DA OS')&&!load.ordemRevisadaEm){
  pending.push({section:'carregamento',label:'Confira e grave os dados corrigidos do carregamento.'});
 }
 if(loadingStagePending(state,load).includes('Nota fiscal do fornecedor anexada')){
  pending.push({section:'carregamento',label:'Anexe a nota fiscal do fornecedor.'});
 }
 const order=(state.comprasFornecedor||[]).find(row=>load.compraFornecedorId?
  row.id===load.compraFornecedorId&&(!row.cargaId||row.cargaId===load.id):row.cargaId===load.id);
 if(paymentDays(load.condicaoFornecedor||order?.pagamento).some(day=>day>0)&&!hasDocument('BOLETO FORNECEDOR')){
  pending.push({section:'faturamento',label:'Anexe o boleto do fornecedor.'});
 }
 if(load.nfPalletsAplica===true&&!hasDocument('NF PALLETS')){
  pending.push({section:'faturamento',label:'Anexe a nota fiscal dos paletes.'});
 }
 if(load.modalidadeFrete==='FOB'&&load.freteValor!==0&&!hasDocument('COMPROVANTE FRETE')){
  pending.push({section:'faturamento',label:'Anexe o comprovante do frete FOB.'});
 }
 for(const label of billingStagePending(state,load))pending.push({section:'faturamento',label:label+'.'});
 const inputs=paymentInputs(state,load);
 for(const group of inputs.groups.values()){
  if(inputs.docs.some(item=>item.vendaId===group.id&&['RECEBIDO','VALIDADO'].includes(item.doc.validationStatus)&&
    (item.tipo==='pagamento'||group.boleto)))continue;
  const reference=[group.cliente,group.numero].filter(Boolean).join(' · ')||'venda';
  pending.push({section:'faturamento',label:(group.boleto?'Anexe o boleto ou comprovante de pagamento de ':'Anexe o comprovante de pagamento de ')+reference+'.'});
 }
 if((inputs.groups.size||inputs.docs.length)&&!pending.some(item=>item.section==='faturamento')){
  const review=reviewedPaymentSummary(state,load,inputs);
  for(const label of review?.pendencias??['Refaça a conferência dos pagamentos da OS.']){
   pending.push({section:'conferencia',label});
  }
 }
 return pending;
}
