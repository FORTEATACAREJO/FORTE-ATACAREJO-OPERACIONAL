export const OS_STAGES=['implantacao','carregamento','faturamento','conferencia','protocolo'];
export const MAX_PROTOCOL_LOADS=15;
export const MAX_PROTOCOL_NOTE=240;
export const SUPPLIER_INVOICE_TYPES=['XML NF','PDF NF','NF FORNECEDOR'];

export function pendingOSStage(load){
 return OS_STAGES.find(stage=>!load.etapasConcluidas?.[stage])||null;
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
