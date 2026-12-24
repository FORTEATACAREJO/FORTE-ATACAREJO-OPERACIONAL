import {loadDistributionItems,countsForDistribution} from '../../../supabase/functions/orders-workflow/load-sale-products.mjs';
import {operationalRules} from '../../../supabase/functions/orders-workflow/operational-rules.mjs';
import {supplierPalletRule,SUPPLIER_PALLET_OPTIONS} from './supplier-pallet-preferences.mjs';
import {documentStatus} from '../../../supabase/functions/orders-workflow/domain.mjs';
import {financialSummary} from './pedidos-ft-finance.mjs';

const rows=(state,key)=>Array.isArray(state?.[key])?state[key]:[];
const numeric=v=>Number.isFinite(Number(v))&&Number(v)>=0?Number(v):0;
const keyFor=v=>String(v?.produtoId||v?.produto||'').trim();
const isCancelled=v=>/CANCELAD/.test(String(v?.status||'').toUpperCase());
export const palletLabel=rule=>SUPPLIER_PALLET_OPTIONS.find(o=>o.orderRule===rule)?.label||rule||'Não configurado';

export function quantityReconciliation(items,sales){
 const totals=new Map();let invalid=false;
 for(const i of items||[]){
  const id=keyFor(i),q=Number(i.qtd);if(!id||!Number.isFinite(q)||q<=0||!Number.isInteger(q))invalid=true;
  if(id)totals.set(id,{produtoId:id,produto:i.produto||id,comprado:(totals.get(id)?.comprado||0)+numeric(i.qtd),distribuido:0});
 }
 for(const v of sales||[]){
  const id=keyFor(v),q=Number(v.qtd);if(!id||!Number.isFinite(q)||q<=0||!Number.isInteger(q))invalid=true;
  if(!id)continue;
  const entry=totals.get(id)||{produtoId:id,produto:v.produto||id,comprado:0,distribuido:0};
  entry.distribuido+=numeric(v.qtd);totals.set(id,entry);
 }
 const details=[...totals.values()].map(r=>({...r,saldo:r.comprado-r.distribuido}));
 const comprado=details.reduce((n,r)=>n+r.comprado,0),distribuido=details.reduce((n,r)=>n+r.distribuido,0);
 const over=details.some(r=>r.saldo<0)||invalid;
 const complete=details.length>0&&comprado>0&&!over&&details.every(r=>r.saldo===0);
 return {details,comprado,distribuido,saldo:comprado-distribuido,status:over?'DIVERGENTE':complete?'CONCILIADA':'PENDENTE'};
}

function pertainsToLoad(item,c,order,saleRefs){
 if(item.cargaId&&item.cargaId!==c.id)return false;
 if(item.compraFornecedorId&&item.compraFornecedorId!==order?.id)return false;
 const references=[item.vendaId,...(item.vendaIds||[])].filter(Boolean);
 return Boolean((item.cargaId||item.compraFornecedorId)&&references.every(id=>saleRefs.has(id)));
}

// O endereço de entrega vem da venda registrada, não do cadastro do comprador.
export function deliveryDestinations(sales){
 const destinations=new Map();
 let missing=false;
 for(const sale of sales){
  const address=typeof sale.destino==='string'?sale.destino.trim():'';
  const key=address.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').toUpperCase();
  if(!key||key==='A DEFINIR'||key==='NAO INFORMADO'||key==='PENDENTE'){missing=true;continue;}
  if(!destinations.has(key))destinations.set(key,address);
 }
 return {addresses:[...destinations.values()],missing};
}
export function buildPedidosFTDossier(state,cargaId){
 const c=rows(state,'cargas').find(x=>x.id===cargaId);
 if(!c)return null;
 const orders=rows(state,'comprasFornecedor').filter(order=>c.compraFornecedorId?
  order.id===c.compraFornecedorId&&(!order.cargaId||order.cargaId===c.id):order.cargaId===c.id);
 const order=orders.length===1?orders[0]:null;
 const supplier=rows(state,'fornecedores').find(x=>x.id===(c.fornecedorId||order?.fornecedorId))||null;
 const driver=rows(state,'motoristas').find(x=>x.id===c.motoristaId)||null;
 const loads=rows(state,'cargas');
 const allSales=rows(state,'vendas');
 const scopedSales=allSales.filter(sale=>sale.cargaId?sale.cargaId===c.id:
  (c.vendaIds||[]).includes(sale.id)&&!loads.some(load=>load.id!==c.id&&(load.vendaIds||[]).includes(sale.id)));
 const scopedIds=new Set(scopedSales.map(sale=>sale.id));
 const otherGroups=new Set(allSales.filter(sale=>!scopedIds.has(sale.id)).map(sale=>sale.grupoPedidoId).filter(Boolean));
 const saleRefs=new Set(scopedSales.flatMap(sale=>[sale.id,sale.grupoPedidoId&&!otherGroups.has(sale.grupoPedidoId)?sale.grupoPedidoId:null]).filter(Boolean));
 const sold=scopedSales.filter(countsForDistribution);
 const items=order?.itens?.length?order.itens:c.itensPedido?.length?c.itensPedido:c.itens||[];
 const available=loadDistributionItems(state,c);
 const reconciliation=quantityReconciliation(available,c.destinacaoExclusiva&&c.destinoTipo==='GALPÃO'&&!sold.length?available:sold);
 const finance=financialSummary({carga:c,order,sales:sold});
 const docs=rows(state,'documentos').filter(d=>pertainsToLoad(d,c,order,saleRefs));
 const chats=rows(state,'comunicacoes').filter(j=>pertainsToLoad(j,c,order,saleRefs));
 const returns=rows(state,'retornosFornecedor').filter(r=>pertainsToLoad(r,c,order,saleRefs));
 const clients=new Map();
 for(const v of sold){
  const id=String(v.clienteId||v.cliente||v.id);
  const match=rows(state,'clientes').find(x=>x.id===v.clienteId);
  if(!clients.has(id))clients.set(id,{id,nome:match?.nomeFantasia||match?.fantasia||match?.nome||v.cliente||'Cliente',cidade:match?.cidade||'',uf:match?.uf||'',items:[],documents:[],salesGroups:[],deliverySales:[]});
  clients.get(id).deliverySales.push(v);
  const group=v.grupoPedidoId||v.id;
  if(!clients.get(id).salesGroups.some(g=>g.id===group))clients.get(id).salesGroups.push({id:group,numero:v.numeroVenda||group,formaPagamento:v.formaPagamento||'',prazo:v.condicaoPagamento||''});
  clients.get(id).items.push({id:v.id,produto:v.produto,produtoId:v.produtoId,qtd:numeric(v.qtd),precoUnitario:v.precoUnitario,condicaoPagamento:v.condicaoPagamento||v.formaPagamento||'',numeroVenda:v.numeroVenda,ordemCompraCliente:v.ordemCompraCliente||'',itemOrdemCompraCliente:v.itemOrdemCompraCliente??null});
 }
 for(const d of docs){
  const client=clients.get(String(d.clienteId||''));
  if(client)client.documents.push(d);
  else if(d.vendaId){const match=[...clients.values()].find(x=>x.items.some(i=>i.id===d.vendaId)||x.salesGroups.some(g=>g.id===d.vendaId));if(match)match.documents.push(d);}
 }
 const preferenceRule=supplierPalletRule(supplier);
 const recordedRule=c.regraPallets||order?.regraPallets;
 const rule=recordedRule||preferenceRule||'';
 const pallets=typeof c.palletQuantidade==='number'?c.palletQuantidade:typeof order?.palletQuantidade==='number'?order.palletQuantidade:null;
 const palletMismatch=Boolean(preferenceRule&&recordedRule&&preferenceRule!==recordedRule);
 const requested=rule.startsWith('Solicitar')&&operationalRules(state).manualPalletRelease;
 const evidence=c.liberacaoPalletsFornecedor?.evidencia||order?.liberacaoPalletsFornecedor?.evidencia||null;
 const palletStatus=!preferenceRule?'PREFERÊNCIA NÃO CONFIGURADA':palletMismatch?'DIVERGÊNCIA COM CADASTRO':requested&&!evidence?'AGUARDANDO LIBERAÇÃO':pallets==null?'QUANTIDADE NÃO CONFERIDA':'REGRA CADASTRADA';
 const timeline=[];
 const add=(when,label,kind)=>{const t=Date.parse(when);if(Number.isFinite(t))timeline.push({when,label,kind});};
 add(order?.criadaEm||c.criadaEm,'Pedido cadastrado','PEDIDO');
 for(const j of chats) add(j.createdAt||j.sentAt,'Comunicação '+(j.canal||'')+' • '+(j.state||'pendente'),'MENSAGEM');
 for(const r of returns) add(r.receivedAt,'Resposta do fornecedor • '+(r.state||'a conferir'),'RESPOSTA');
 for(const d of docs) add(d.receivedAt||d.criadaEm,'Documento: '+(d.categoria||d.filename||'anexo'),'DOCUMENTO');
 for(const h of c.historicoOperacao||[])add(h.at,'Operação atualizada','CARGA');
 timeline.sort((a,b)=>Date.parse(b.when)-Date.parse(a.when));
 return {
  destinationClients:[...new Set([c.clienteDestinoId,...(c.clientesDestinoIds||[])].filter(Boolean))].map(id=>rows(state,'clientes').find(x=>x.id===id)).filter(Boolean).map(x=>({id:x.id,nome:x.nomeFantasia||x.nome||x.razaoSocial})),
  carga:c,order,supplier,driver,items,sales:sold,clients:[...clients.values()].map(({deliverySales,...client})=>({...client,delivery:deliveryDestinations(deliverySales)})),
  documents:docs,communications:chats,returns,reconciliation,finance,
  pallets:{rule,label:palletLabel(rule),quantity:pallets,status:palletStatus,needsRelease:requested&&!evidence,returnRecord:c.retornoPalletsFornecedor||order?.retornoPalletsFornecedor||null,evidence},
  timeline:timeline.slice(0,30)
 };
}

export const pendingTypes=[
 ['fornecedor','Aguardando fornecedor',1],['paletes','Liberação de paletes pendente',1],['motorista','Motorista ou documentos pendentes',2],['veiculo','Veículo a definir',2],['ordem','Ordem de carregamento pendente',2],['saldo','Mercadoria disponível para venda',4],['faturamento','Documentos fiscais pendentes',5],['frete','Frete pendente',5],['fechamento','Conferência do fechamento',5],['finalizada','Finalizadas',6],['cancelada','Canceladas',6]
];
export function dossierPending(d){
 if(!d)return [];
 const {carga:c,driver,order,reconciliation,finance,pallets,sales}=d;
 if(isCancelled(c))return ['cancelada'];if(c.finalizadaEm)return ['finalizada'];
 const keys=[];
 if(!String(c.numeroPedidoFornecedor||order?.numeroPedidoFornecedor||'').trim())keys.push('fornecedor');
 if(!driver||driver.ativo!==true||driver.documentosConferidos!==true)keys.push('motorista');
 if(!(c.placas||[]).some(Boolean))keys.push('veiculo');
 if(pallets.needsRelease)keys.push('paletes');
 if(!c.ordemRevisadaEm||!c.ordemMotoristaEnviada)keys.push('ordem');
 if(c.destinoTipo!=='GALPÃO'&&reconciliation.details.some(i=>i.saldo>0))keys.push('saldo');
 const docsState={documentos:d.documents,comunicacoes:d.communications};
 if(['XML NF','PDF NF','BOLETO FORNECEDOR','NF PALLETS'].some(t=>!['VALIDADO','NÃO SE APLICA'].includes(documentStatus(docsState,c,t))))keys.push('faturamento');
 if(finance.statusFrete==='FRETE_PENDENTE'||finance.statusFrete==='MODALIDADE_PENDENTE'||c.modalidadeFrete==='FOB'&&!['VALIDADO','NÃO SE APLICA'].includes(documentStatus(docsState,c,'COMPROVANTE FRETE')))keys.push('frete');
 if(!keys.length&&c.destinoTipo!=='A DEFINIR'&&(c.destinoTipo!=='VENDA DIRETA'||reconciliation.status==='CONCILIADA'))keys.push('fechamento');
 return keys;
}
