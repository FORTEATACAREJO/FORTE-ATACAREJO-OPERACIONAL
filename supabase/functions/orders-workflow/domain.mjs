import {CSN_FISCAL_BRANCH} from '../gmail-central/intake.mjs';
import {ciplanPortalBuyer,ciplanPortalFreight,ciplanPortalItems,existingCiplanOrders} from '../gmail-central/ciplan-portal.mjs';
import {queueInternalCancellation} from './internal-os-cancellation.mjs';
import {saveOperationalRules} from './operational-rules.mjs';
import {confirmPaymentSummary,paymentSummary,registerCashReceipt} from './payment-conference.mjs';
import {OS_STAGES,MAX_PROTOCOL_LOADS,MAX_PROTOCOL_NOTE,canReviewOSPayment,loadingRevision,billingStagePending,loadingStagePending,pendingOSStage,protocolLoadSummary,protocolStagePending} from './os-stages.mjs';
import {assertSupplierTransport} from './capacity.mjs';
import {purgeTestOrder} from './purge-test-order.mjs';
import {checkLoadSaleProducts,validatePlannedDistribution,loadDistributionItems,belongsToLoad,countsForDistribution} from './load-sale-products.mjs';
import {assertOfficialNumberAvailable,officialNumberKey,releaseOfficialNumber} from './official-number.mjs';
import {customerPurchaseOrder} from './customer-purchase-order.mjs';
import {paymentDays,paymentLabel,paymentKey,paymentOptions,paymentSchedule,registerSharedTerms} from './supplier-payment-terms.mjs';
import {supplierPalletRule} from './supplier-pallet-preferences.mjs';
import {supplierBuyerCode,requireSupplierBuyerCode,buyerCnpj} from './supplier-buyer-codes.mjs';
import {isResaleProduct,supplierProducts,supplierProductTerms} from './supplier-catalog.mjs';
export {isResaleProduct,supplierProducts} from './supplier-catalog.mjs';
import {queueDriverOrder} from './driver-dispatch.mjs';
import {linkFreightReceipt,receiptSyncResult} from './freight-receipts.mjs';
import {sheetAction,linkSales,unlinkSale,terminalSale,clientDestinations} from './operation-sheet.mjs';
import {requireCapacity,isProvisionalCommercialOrder} from './capacity.mjs';
import {PURCHASE_MODES,driverSnapshot,supplierSnapshot,canEditPurchase,palletReleaseNeeded,supplierWasSent} from './complements.mjs';
import {supplierOrderWithoutDriver,CUSTOMER_AUTOMATIC_MESSAGES_ENABLED,purchaseSnapshot,queueCustomer,queueLoading,itemsText,phone} from './communications.mjs';
import {assignOrderProtocol} from './order-protocol.mjs';
import {requireSupplierFreightMode,assertFreightSnapshot} from './supplier-freight-mode.mjs';
import {assertVotorantimBuyer} from './votorantim-buyer.mjs';
export const norm = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
export const PALLETS = ['Com pallets', 'Sem pallets', 'Leva pallets', 'Solicitar pallets com liberação do vendedor'];
export const CLIENT_PAYMENT_DOCUMENTS = ['BOLETO CLIENTE','COMPROVANTE PAGAMENTO CLIENTE'];
export function salePaymentDocuments(documents){
 if(documents===undefined)return [];
 if(!Array.isArray(documents)||documents.length>20||documents.some(doc=>!CLIENT_PAYMENT_DOCUMENTS.includes(doc?.categoria)))
  fail('Confira os boletos e comprovantes de pagamento (até 20 arquivos por inclusão).');
 return documents;
}
export const CLIENT_BILLING_DOCUMENTS = ['BOLETO CLIENTE','COMPROVANTE PAGAMENTO CLIENTE','RECIBO A RECEBER','NF VENDA PDF'];
export const DOCUMENTS = ['XML NF', 'PDF NF', 'BOLETO FORNECEDOR', 'BOLETO CLIENTE', 'NF PALLETS', 'COMPROVANTE FRETE', 'COMPROVANTE PAGAMENTO CLIENTE', 'RECIBO A RECEBER', 'NF VENDA PDF', 'COMPROVANTE ENVIO FORNECEDOR', 'COMPROVANTE ENVIO MOTORISTA', 'COMPROVANTE ENTREGA', 'ANEXO DA VENDA'];
const active = x => x.ativo !== false;
const arr = (s,k) => s[k] || [];
const cents = n => Math.round(Number(n) * 100) / 100;
const fail = msg => { throw new Error(msg); };
const text = (v,label) => String(v || '').trim() || fail(`Informe ${label}.`);
const num = (v,label,zero=false) => { const n=Number(v); if(!Number.isFinite(n)||(zero?n<0:n<=0))fail(`Confira ${label}.`); return n; };
const integer = (v,label,zero=false) => {const n=num(v,label,zero);if(!Number.isSafeInteger(n))fail(`${label} deve ser inteiro.`);return n;};
const byId = (s,k,id,label) => arr(s,k).find(x=>x.id===id&&active(x)) || fail(`${label} não localizado ou inativo.`);
const cpfValidoOperacional = value => {
 const d=String(value||'').replace(/\D/g,'');
 if(d.length!==11||/^(\d)\1{10}$/.test(d))return false;
 const digit=n=>{let value=0;for(let i=0;i<n;i++)value+=Number(d[i])*(n+1-i);const r=value*10%11;return r===10?0:r;};
 return digit(9)===Number(d[9])&&digit(10)===Number(d[10]);
};
const dataCnh = value=>{
 const v=String(value||'').slice(0,10);
 return /^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))?v:'';
};

const privileged = p => ['MASTER','ADMINISTRADOR'].includes(p.perfil);
export function supplierTerms(s,id,selected=''){
 const f=arr(s,'fornecedores').find(x=>x.id===id)||{};
 // Historicamente formaPagamentoPadrao também continha "14 DIAS". Preservar
 // esse legado como prazo, mas não incluir BOLETO/PIX como vencimentos.
 const legacy=norm(f.formaPagamentoPadrao);
 const isMethod=/^(BOLETO|PIX|TRANSFERENCIA|DEPOSITO|DINHEIRO|CARTAO|A COMBINAR|A PRAZO)$/.test(legacy);
 return paymentOptions([
  f.condicaoPagamento,
  ...(Array.isArray(f.prazosPagamento)?f.prazosPagamento:[f.prazosPagamento]),
  ...(!isMethod?[f.formaPagamentoPadrao]:[]),
  ...arr(s,'custosFornecedor').filter(c=>active(c)&&c.fornecedorId===id).map(c=>c.condicaoPagamento)
 ],selected);
}
export function supplierExpeditions(s,id) {
 const f=arr(s,'fornecedores').find(x=>x.id===id);
 const locations=arr(s,'locais').filter(active);
 return Array.isArray(f?.expedicoes)?locations.filter(l=>f.expedicoes.includes(l.id)):locations;
}
function assertSupplierExpedition(s,id,origin){
 const f=arr(s,'fornecedores').find(x=>x.id===id);
 if(Array.isArray(f?.expedicoes)&&!supplierExpeditions(s,id).some(l=>norm(l.nome)===norm(origin)))fail('Selecione uma expedição cadastrada neste fornecedor.');
}
export function supplierLocationPrices(s,id,product) {
 const supplier=arr(s,'fornecedores').find(f=>f.id===id);
 return (Array.isArray(supplier?.cotacoesPorLocal)?supplier.cotacoesPorLocal:[]).filter(row=>row?.produtoId===product);
}
export function supplierCost(s,id,product,mode='PADRAO',origin='',unitId='') {
 const f=arr(s,'fornecedores').find(x=>x.id===id);
 if(Array.isArray(f?.expedicoes)&&!supplierExpeditions(s,id).some(l=>norm(l.nome)===norm(origin)))return undefined;
 const scoped=supplierLocationPrices(s,id,product);
 if(scoped.length){
  const unit=arr(s,'unidades').find(u=>u.id===unitId);
  const location=arr(s,'locais').find(l=>active(l)&&norm(l.nome)===norm(origin));
  if(!location||!unit)return undefined;
  const matches=scoped.filter(q=>q.unidadeId===unitId&&q.cnpjComprador===buyerCnpj(unit)&&q.localCarregamentoId===location.id&&q.ativo!==false&&Number.isFinite(Number(q.precoUnitarioExibido))&&Number(q.precoUnitarioExibido)>0&&/^\d{4}-\d{2}-\d{2}$/.test(q.dataCotacao||''));
  const latest=matches.reduce((best,row)=>!best||row.dataCotacao>=best.dataCotacao?row:best,null);
  return latest?Number(latest.precoUnitarioExibido):undefined;
 }
 const negotiated=supplierProductTerms(s,id,product);
 if(negotiated)return negotiated.custoUnitario;
 const p=arr(s,'produtos').find(p=>p.id===product);
 return mode==='CSN_DIRETO'?p?.precoNegociadoCsnDireto:mode==='CSN_FIBRA'?p?.precoNegociadoCsnFibra:p?.precoNegociado;
}
export function unitsPerPallet(p){
 if(!p)return 0;
 const configured=[p.palletQtd,p.qtdPorPallet,p.sacosPorPallet,p.unidadesPorPallet,p.quantidadePorPallet].map(Number).find(n=>Number.isSafeInteger(n)&&n>0);
 if(configured)return configured;
 const name=norm(p.nome||''),category=norm(p.categoria||'');
 if(/ARGAMASSA|\bARGA\b|\bMASSA PRONTA\b/.test(category+' '+name))return 100;
 const kg=Number(p.pesoKg)||Number(name.match(/\b(40|50)\s*KG\b/)?.[1]);
 if(kg===40)return 50;
 if(kg===50)return 40;
 return 0;
}
export function palletQuantity(s,items,rule) {if(rule===PALLETS[1])return 0;return (items||[]).reduce((total,i)=>{const p=arr(s,'produtos').find(p=>p.id===i.produtoId),q=Number(i.qtd||0);if(!q)return total;const per=unitsPerPallet(p);if(!Number.isSafeInteger(per)||per<=0)fail('Cadastre a quantidade por pallet do produto '+(p?.nome||'selecionado')+'.');return total+Math.ceil(q/per);},0);}
export function salePrice(s,client,product,loadId,purchaseItems){
 const p=arr(s,'produtos').find(x=>x.id===product);
 const negotiated=arr(s,'precosClientes').find(x=>active(x)&&x.clienteId===client&&x.produtoId===product);
 const load=loadId&&arr(s,'cargas').find(row=>row.id===loadId);
 const order=load&&arr(s,'comprasFornecedor').find(row=>load.compraFornecedorId?
  row.id===load.compraFornecedorId&&(!row.cargaId||row.cargaId===load.id):row.cargaId===load.id);
 const override=Number((purchaseItems??order?.itens)?.find(item=>item.produtoId===product)?.precoTabelaOS);
 const tablePrice=override>0?override:p?.precoTabela??0;
 return negotiated?.precoFinal??cents(Number(tablePrice)*(1-Number(negotiated?.descontoPct||0)/100));
}
function linkedTransport(linkedVehicle){
 const trailers=Array.isArray(linkedVehicle.placas_carretas)?linkedVehicle.placas_carretas:[];
 return {
  placa1:linkedVehicle.placa,placa2:trailers[0]||'',placa3:trailers[1]||'',placa4:trailers[2]||'',
  capacidadeMaximaKg:Number(linkedVehicle.capacidade_kg)||0,
  capacidadeAlvoKg:Number(linkedVehicle.capacidade_kg)||0,
  veiculoId:linkedVehicle.id,vinculoFrotaId:linkedVehicle.vinculoId,
  transportadoraNome:linkedVehicle.transportadora_nome||'',
  transportadoraCnpj:linkedVehicle.transportadora_cnpj||''
 };
}
export function validDriver(s,id,weight,pedido=false,linkedVehicle=null){
 const original=byId(s,'motoristas',id,'Motorista');
 // O veículo vinculado vem exclusivamente da consulta autenticada do servidor.
 const m=linkedVehicle?{...original,...linkedTransport(linkedVehicle)}:original;
 if(/PENDENTE|ANALISE|RECUSAD|CONFERENCIA|AGUARDANDO|INATIVO|BLOQUEAD/.test(norm(m.statusCadastro)))fail('Motorista aguarda aprovação.');
 if(m.documentosConferidos===true&&!linkedVehicle)fail('Motorista aprovado sem veículo vinculado. Vincule o veículo na aba Veículos antes de emitir ordem.');
 const capacity=num(m.capacidadeMaximaKg||m.capacidadeAlvoKg,'capacidade do conjunto');
 if(weight>capacity&&!pedido)fail('Peso acima da capacidade do conjunto.');
 if(!m.placa1)fail('Cadastre a placa do conjunto.');
 return m;
}
function pallets(s,b,p,at){if(!PALLETS.includes(b.regraPallets))fail('Selecione uma das quatro regras de pallets.');const suggested=palletQuantity(s,b.itens,b.regraPallets);const custom=b.palletQuantidadeAjustada;const qty=custom==null||custom===''?suggested:integer(custom,'Quantidade de pallets',true);if(b.regraPallets===PALLETS[1]&&qty!==0)fail('Sem pallets exige quantidade zero.');if(b.regraPallets!==PALLETS[1]&&qty<=0)fail('Informe a quantidade de pallets.');const reason=qty!==suggested?text(b.justificativaPallets,'justificativa do ajuste de pallets'):'';return {regraPallets:b.regraPallets,pallet:b.regraPallets,palletQuantidade:qty,pallets:qty,palletQuantidadeSugerida:suggested,palletQuantidadeAjustada:qty!==suggested?qty:'',justificativaPallets:reason,aprovacaoPallets:null,liberacaoPalletsFornecedor:null};}

function purchaseItems(s,b,p,at){assertSupplierExpedition(s,b.fornecedorId,b.origem);const mode=b.modalidadeCompra||'PADRAO';if(!PURCHASE_MODES.includes(mode))fail('Modalidade de compra inválida.');if(mode!=='PADRAO'&&!norm(byId(s,'fornecedores',b.fornecedorId,'Fornecedor').nome).includes('CSN'))fail('Direto/Fibra disponíveis somente para CSN.');const allowed=supplierProducts(s,b.fornecedorId);if(!b.itens?.length)fail('Inclua ao menos um produto.');const seen=new Set();return b.itens.map(i=>{if(seen.has(i.produtoId))fail('Consolide quantidades do mesmo produto.');seen.add(i.produtoId);const prod=allowed.find(x=>x.id===i.produtoId)||fail('Produto não vinculado ao fornecedor.');const qtd=integer(i.qtd,'Quantidade'),pesoKg=qtd*num(prod.pesoKg,'peso cadastrado do produto');const fiscal=b.internalSupplierInvoice?.items.find(line=>line.produtoId===prod.id);const cost=fiscal?.custoUnitario??supplierCost(s,b.fornecedorId,prod.id,mode,b.origem,b.unidadeId);if(cost==null&&supplierLocationPrices(s,b.fornecedorId,prod.id).length)fail('Cadastre o preço do produto para a unidade de expedição e CNPJ comprador selecionados.');const price=num(cost,'preço negociado no cadastro de produtos');if(i.custoUnitario!=null&&i.custoUnitario!==''&&Math.round(Number(i.custoUnitario)*10000)!==Math.round(price*10000))fail('Preço negociado mudou no cadastro; selecione novamente o produto.');return {produtoId:prod.id,produto:prod.nome,marca:prod.marca,unidadeMedida:prod.unidadeMedida||prod.unidade||'sacos',qtd,pesoKg,custoUnitario:price,total:fiscal?fiscal.totalFiscalCentavos/100:cents(qtd*price)};});}
function officialUnique(s,f,n,except,orderId){assertOfficialNumberAvailable(s,n,{cargaId:except,orderId});}
function next(s,key,prefix,collection,field){let seq=Number(s.settings?.[key]||1);const used=new Set(arr(s,collection).map(x=>x[field]));let code;do{code=prefix+String(seq++).padStart(6,'0');}while(used.has(code));s.settings={...s.settings,[key]:seq};return code;}
export function nextOS(s){
 // O contador da OS é permanente por empresa: não reinicia por ano,
 // não reutiliza os números cancelados e considera códigos importados.
 const max=[...arr(s,'comprasFornecedor'),...arr(s,'ciplanPortalOrders').map(row=>({numero:row.os})),
  ...arr(s,'supplierIntake').map(row=>({numero:row.os})),...arr(s,'cargas').flatMap(c=>[{numero:c.numeroOS},{numero:c.codigo}])].reduce((value,o)=>{
  const match=/^OS-(\d+)$/.exec(String(o.numero||''));
  return match?Math.max(value,Number(match[1])):value;
 },0);
 const stored=Number(s.settings?.nextOsSeq||1);
 s.settings={...s.settings,nextOsSeq:Math.max(Number.isSafeInteger(stored)&&stored>0?stored:1,max+1)};
 return next(s,'nextOsSeq','OS-','comprasFornecedor','numero');
}
function purchaseResponsible(profile){
 return {userId:profile.user_id,nome:profile.nome||'',cpf:profile.cpf||'',whatsapp:profile.whatsapp||''};
}
function ensureLoad(s,order,id,at){let c=arr(s,'cargas').find(x=>x.compraFornecedorId===order.id||x.id===order.cargaId);if(c)return c;const f=byId(s,'fornecedores',order.fornecedorId,'Fornecedor');const os=order.numero||nextOS(s);c={id,codigo:os,compraFornecedorId:order.id,numeroOS:os,fornecedorId:f.id,fornecedor:f.nome,marca:order.itens.map(i=>i.marca).filter(Boolean).join(' / '),itens:order.itens,itensPedido:structuredClone(order.itens),pesoPedidoKg:order.pesoKg,qtdPedida:order.qtd,produtoId:order.itens[0].produtoId,produto:order.itens.map(i=>i.produto).join(' / '),qtd:order.itens.reduce((a,i)=>a+i.qtd,0),pesoKg:order.pesoKg,qtdSemDestino:order.itens.reduce((a,i)=>a+i.qtd,0),motoristaId:order.motoristaId,motorista:order.motorista,veiculoId:order.veiculoId||'',vinculoFrotaId:order.vinculoFrotaId||'',transportadoraNome:order.transportadoraNome||'',placas:order.placas,unidadeId:order.unidadeId,unidade:order.unidade,origem:order.origem,localCarregamento:order.origem,destino:order.destino,destinoTipo:order.destinoTipo,modalidadeFrete:order.modalidadeFrete,condicaoFornecedor:order.pagamento,dataBasePagamento:order.dataBasePagamento,vencimentosPagamento:structuredClone(order.vencimentosPagamento||[]),modalidadeCompra:order.modalidadeCompra||'PADRAO',motoristaSnapshot:structuredClone(order.motoristaSnapshot),codigoFornecedor:order.codigoFornecedor||order.fornecedorSnapshot?.codigoCliente||order.fornecedorSnapshot?.codigoForte||'',fornecedorSnapshot:structuredClone(order.fornecedorSnapshot),liberacaoPalletsFornecedor:order.liberacaoPalletsFornecedor,regraPallets:order.regraPallets,pallet:order.pallet,palletQuantidade:order.palletQuantidade,aprovacaoPallets:order.aprovacaoPallets,nfPalletsAplica:order.nfPalletsAplica,numeroPedidoFornecedor:order.numeroPedidoFornecedor||'',vendaIds:[],status:'VERMELHO',fase:order.numeroPedidoFornecedor?'AGUARDANDO NOTAS FISCAIS':'AGUARDANDO RETORNO DO FORNECEDOR',criadaEm:at};s.cargas=[...arr(s,'cargas'),c];order.cargaId=c.id;order.codigoCarga=c.codigo;return c;}
export function documentStatus(s,c,type){if(type==='COMPROVANTE ENTREGA'){const ids=c.vendaIds||[],jobs=arr(s,'comunicacoes').filter(j=>j.kind==='ENTREGA'&&j.cargaId===c.id&&j.reply?.answer==='SIM');if(ids.length&&ids.every(id=>jobs.some(j=>j.vendaIds.includes(id))))return 'VALIDADO';}if(type==='COMPROVANTE FRETE'&&(c.modalidadeFrete==='CIF'||c.freteValor===0))return 'NÃO SE APLICA';if(type==='NF PALLETS'&&c.nfPalletsAplica===false)return 'NÃO SE APLICA';const docs=arr(s,'documentos').filter(d=>d.cargaId===c.id&&d.categoria===type&&!d.ordemAnterior);return docs.some(d=>d.validationStatus==='VALIDADO')?'VALIDADO':docs.length?'RECEBIDO — CONFERIR':'PENDENTE';}
function saveAgreedFreight(c,input,{id,at,userId}){
 const rate=num(input,'frete por tonelada');
 const before={fretePorTon:c.fretePorTon,freteValor:c.freteValor};
 Object.assign(c,{fretePorTon:rate,freteValor:cents(Number(c.pesoKg)/1000*rate),freteFonte:'COMBINADO',freteTarifaId:null,freteRegistradoEm:at,freteRegistradoPor:userId,freteMotoristaId:c.motoristaId});
 c.historicoFinanceiro=[...(c.historicoFinanceiro||[]),{id,at,actor:userId,antes:before,fretePorTon:rate,freteValor:c.freteValor,motoristaId:c.motoristaId}];
}
export function supplierInvoiceReady(documents,c,nf){
 return Boolean(nf?.chave&&nf.sourceId&&nf.itens?.length&&documents.some(d=>d.cargaId===c.id&&d.categoria==='XML NF'&&d.gmailSourceId===nf.sourceId&&d.validationStatus==='VALIDADO')&&documents.some(d=>d.cargaId===c.id&&d.categoria==='PDF NF'&&d.validationStatus==='VALIDADO'));
}
export function applyWorkflow(original,b,p,{id,at}){
 if(!p.ativo||p.status_aprovacao!=='APROVADO'||p.trocar_senha||!['MASTER','ADMINISTRADOR','OPERADOR_GERAL','VENDEDOR_INTERNO'].includes(p.perfil))fail('Acesso ativo e aprovado necessário.');
 if(['SUPPLIER_CANCEL','LOAD_CANCEL'].includes(b.action)&&p.perfil!=='MASTER')fail('Somente o perfil MASTER pode excluir o pedido e anular a OS.');
 const requestedAction=b.action;
 const request=JSON.stringify(Object.fromEntries(Object.entries(b).filter(([k])=>!k.startsWith('internal'))));
 const key=text(b.requestId,'identificador da operação');if(key.length>100)fail('Identificador inválido.');
 const prior=arr(original,'workflowEvents').find(e=>e.requestId===key);if(prior){if(prior.actor!==p.user_id||prior.action!==b.action||prior.request!==request)fail('Identificador já utilizado por outra operação.');return {state:original,result:prior.result,replayed:true};}
 let s=structuredClone(original),result={},capacityDecision=null;
 function record(){
  s.auditoria=[...arr(s,'auditoria'),{id:id+'-aud',acao:requestedAction,detalhe:JSON.stringify(result),usuario:p.nome,userId:p.user_id,dataHora:at}];
  s.workflowEvents=[...arr(s,'workflowEvents'),{requestId:key,request,actor:p.user_id,action:requestedAction,result,at}];
  return {state:s,result};
 }
 const operationDriver=(id,weight,pedido=false)=>validDriver(s,id,weight,pedido,
   b.internalFleetVehicle?.motoristaId===id?b.internalFleetVehicle:null);
 const confirmCapacity=(m,weight)=>{const check=requireCapacity(m,weight,b.capacityConfirmation,{request:b.action.startsWith('SUPPLIER_')});capacityDecision={...check,actor:p.user_id,at};return capacityDecision;};
 const purchase=()=>arr(s,'comprasFornecedor').find(x=>x.id===b.id&&(b.action==='SUPPLIER_CANCEL'||x.status!=='CANCELADO'))||fail('Pedido não localizado.');
 const load=()=>arr(s,'cargas').find(x=>x.id===b.cargaId&&x.status!=='CANCELADA')||fail('Carga não localizada.');
 if(b.action==='PAYMENT_CONFERENCE_ANALYZE'){
  if(!privileged(p)||!b.internalPaymentReadings)fail('Leitura de pagamentos indisponível.');
  const c=load();
  if(!canReviewOSPayment(c,b.complementoOS))fail('A conferência de pagamentos ainda não está disponível para esta OS.');
  c.conferenciaPagamento={...paymentSummary(s,c,b.internalPaymentReadings),analisadoEm:at};
  result={cargaId:c.id,pendencias:c.conferenciaPagamento.pendencias.length};
  return record();
 }
 if(b.action==='PAYMENT_CONFERENCE_CONFIRM'){
  const c=load();
  if(!privileged(p)||!c.etapasConcluidas?.conferencia)fail('Apenas a administração pode gravar a revisão de uma conferência concluída.');
  confirmPaymentSummary(s,c,at,p.user_id);
  result={cargaId:c.id};
  return record();
 }
 if(b.action==='OS_STAGE_COMPLETE'){
  if(!OS_STAGES.includes(b.stage)||b.stage==='protocolo')fail('Etapa inválida.');
  const c=load();
  if(!c.numeroOS)fail('Esta carga ainda não tem uma OS.');
  const completed=c.etapasConcluidas?.[b.stage];
  const completion=completed||{em:at,usuario:p.nome,usuarioId:p.user_id};
  result={cargaId:c.id,stage:b.stage,completion};
  if(completed)return {state:original,result,replayed:true};
  if(pendingOSStage(c)!==b.stage)fail('Conclua a etapa anterior antes de avançar.');
  if(b.stage==='carregamento'){
   const pending=loadingStagePending(s,c);
   if(pending.length)fail('Carregamento pendente: '+pending.join(', ')+'.');
  }
  if(b.stage==='faturamento'){
   const pending=billingStagePending(s,c);
   if(pending.length)fail(pending.join('. ')+'.');
  }
  if(b.stage==='conferencia')confirmPaymentSummary(s,c,at,p.user_id);
  c.etapasConcluidas={...c.etapasConcluidas,[b.stage]:completion};
  return record();
 }
 if(b.action==='OS_PROTOCOL_CREATE'){
  if(!Array.isArray(b.cargaIds)||!b.cargaIds.length||b.cargaIds.length>MAX_PROTOCOL_LOADS||
   new Set(b.cargaIds).size!==b.cargaIds.length||b.cargaIds.some(value=>typeof value!=='string')){
   fail('Selecione de 1 a '+MAX_PROTOCOL_LOADS+' OS diferentes por protocolo.');
  }
  const observacao=String(b.observacao??'').trim();
  if(observacao.length>MAX_PROTOCOL_NOTE)fail('A observação aceita até '+MAX_PROTOCOL_NOTE+' caracteres.');
  const loads=b.cargaIds.map(loadId=>arr(s,'cargas').find(c=>c.id===loadId));
  if(loads.some(c=>!c?.numeroOS||c.status==='CANCELADA'||pendingOSStage(c)!=='protocolo'||c.protocoloOSId)){
   fail('Uma das OS selecionadas saiu da fila de protocolo. Atualize a lista e confira a seleção.');
  }
  const blocked=loads.map(load=>({os:load.numeroOS,issues:protocolStagePending(s,load)})).filter(row=>row.issues.length);
  if(blocked.length)fail('Protocolo bloqueado. '+blocked.map(row=>row.os+' — '+row.issues.map(issue=>issue.label).join(' ')).join(' | '));
  for(const load of loads)if(!load.conferenciaPagamento?.confirmadoEm)confirmPaymentSummary(s,load,at,p.user_id);
  const history=arr(s,'protocolosOS');
  const sequencia=history.reduce((max,entry)=>Math.max(max,Number(entry.sequencia)||0),0)+1;
  const numero='PROT-'+String(sequencia).padStart(6,'0');
  const protocolo={id,sequencia,numero,observacao,em:at,usuario:p.nome,usuarioId:p.user_id,cargas:loads.map(c=>protocolLoadSummary(s,c))};
  for(const c of loads){
   c.protocoloOSId=id;
   c.etapasConcluidas={...c.etapasConcluidas,protocolo:{em:at,usuario:p.nome,usuarioId:p.user_id,numero}};
  }
  s.protocolosOS=[...history,protocolo];
  result={protocolo};
  return record();
 }
 const creditRequest=b.action==='SALE_CREATE'&&b.creditRequestId?arr(s,'solicitacoesCredito').find(r=>r.id===b.creditRequestId&&r.status==='PENDENTE'):null;
 if(b.action==='SALE_CREATE'&&b.creditRequestId){
  if(p.perfil!=='MASTER'||!creditRequest||b.novoLimiteCredito==null)fail('Solicitação de crédito indisponível para aprovação.');
  b={...creditRequest.venda,action:'SALE_CREATE',requestId:b.requestId,novoLimiteCredito:b.novoLimiteCredito};
 }
 const external=b.action==='EXTERNAL_ACCEPT'?arr(s,'vendasExternas').find(v=>v.id===b.vendaId):null;
 if(b.action==='EXTERNAL_ACCEPT'){
  if(!privileged(p)&&p.permissoes?.aprovarVendasExternas!==true)fail('Sem permissão para aprovar vendas externas.');
  if(!external||external.vendaInternaId||!['AGUARDANDO APROVAÇÃO','APROVADA'].includes(external.status))fail('Proposta indisponível ou já convertida.');
  const source=external.itens?.length?external.itens:[external];
  b={...b,action:'SALE_CREATE',clienteId:external.clienteId,vendedorId:external.vendedorId,destino:b.destino||external.destino,fretePorTon:0,itens:source.map(i=>({produtoId:i.produtoId,marca:arr(s,'produtos').find(p=>p.id===i.produtoId)?.marca,qtd:i.qtd,precoUnitario:i.precoAutorizado??i.precoUnitario}))};
 }
 const sheet=sheetAction(s,b,p,{id,at});
 if(sheet){result=sheet;if(requestedAction==='SALE_EDIT'){const rows=arr(s,'vendas').filter(v=>v.id===b.vendaId||v.grupoPedidoId===b.vendaId);for(const j of arr(s,'comunicacoes').filter(j=>j.vendaIds?.some(id=>rows.some(v=>v.id===id))&&['QUEUED','BLOCKED','FAILED'].includes(j.state)))Object.assign(j,{state:'CANCELLED',reason:'PEDIDO EDITADO'});queueCustomer(s,rows,'AJUSTE',id,at);}
 }else if(b.action==='OPERATIONAL_RULES_SAVE'){
  result=saveOperationalRules(s,p,b.rules);
 }else if(b.action==='DRIVER_PREPARE'){
  if(!privileged(p))fail('Cadastro de compras restrito a Master ou Administrador.');
  const driver=b.internalRegisteredDriver;
  if(!driver||driver.id!==b.motoristaId||!String(driver.nome||'').trim())fail('Motorista não localizado no cadastro da empresa.');
  if(/INATIVO|BLOQUEAD|RECUSAD|REPROVAD/.test(norm(driver.status_ia)))fail('Cadastro bloqueado. Confira a ficha do motorista.');
  const records=arr(s,'motoristas');
  const cpf=String(driver.cpf||'').replace(/\D/g,'');
  const matches=records.filter(m=>m.id===driver.id||m.freteMotoristaId===driver.id||
   (cpf.length===11&&String(m.cpf||'').replace(/\D/g,'')===cpf));
  if(matches.length>1||(matches.length===1&&matches[0].id!==driver.id))fail('Já existe uma ficha de compras para este CPF. Consulte o cadastro existente.');
  const old=matches[0];
  if(old?.bloqueadoGestor||/INATIVO|BLOQUEAD|RECUSAD|REPROVAD/.test(norm(old?.statusCadastro)))fail('Cadastro bloqueado pelo gestor.');
  if(!old)s.motoristas=[...records,{id:driver.id,nome:driver.nome,cpf,telefone:driver.whatsapp||'',whatsapp:driver.whatsapp||'',
   cnhNumero:driver.cnh||'',cnhCategoria:driver.categoria_cnh||'',ativo:false,statusCadastro:'PENDENTE_DOCUMENTOS',
   cadastroAdministrativoLiberado:true,documentosConferidos:false,elegivelParaCarga:false}];
  else old.cadastroAdministrativoLiberado=true;
  result={motoristaId:driver.id,warning:'Cadastro disponível para preparar o pedido. Confira a documentação antes da expedição.'};
 }else if(b.action==='DRIVER_PROFILE_EDIT'){
  if(!privileged(p)&&p.permissoes?.editarMotoristas!==true)fail('Sem autorização para editar o cadastro do motorista.');
  const driver=arr(s,'motoristas').find(m=>m.id===b.motoristaId&&!m.excluidoEm)||fail('Motorista não localizado.');
  const fields=['nome','apelido','email','endereco','telefone'];
  const before=Object.fromEntries(fields.map(key=>[key,String(driver[key]||'')]));
  if(!fields.every(key=>String(b.anterior?.[key]??'')===before[key]))fail('A ficha foi atualizada. Reabra o motorista antes de salvar.');
  const nome=text(b.nome,'nome do motorista'), apelido=String(b.apelido??'').trim(),
   email=String(b.email??'').trim(), endereco=String(b.endereco??'').trim(),
   telefone=String(b.telefone??'').replace(/\D/g,'');
  if(nome.length>160||apelido.length>100||endereco.length>300||email.length>254)fail('Confira o tamanho dos campos do cadastro.');
  if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('Informe um e-mail válido.');
  if(telefone&&(telefone.length<10||telefone.length>13))fail('Informe o telefone com DDD.');
  Object.assign(driver,{nome,apelido,email,endereco,telefone,whatsapp:telefone,enderecoInformado:Boolean(endereco)});
  result={motoristaId:driver.id};
 }else if(b.action==='DRIVER_REVIEW'){
  if(!privileged(p))fail('Somente Master ou Administrador pode conferir e habilitar motoristas.');
  const m=arr(s,'motoristas').find(x=>String(x.id)===String(b.motoristaId))||fail('Motorista não localizado no cadastro operacional.');
  if(!m.id||!String(m.nome||'').trim())fail('Cadastro de motorista inválido.');
  if(m.bloqueadoGestor===true||norm(m.statusCadastro)==='INATIVO')fail('Cadastro bloqueado pelo gestor.');
  const approved=b.aprovar===true,cpf=String(b.cpf||'').replace(/\D/g,''),
   cnh=String(b.cnhNumero||'').replace(/\D/g,''),
   categoria=norm(b.cnhCategoria).replace(/\s/g,''),
   validity=dataCnh(b.cnhValidade),
   telefone=String(b.telefone||'').replace(/\D/g,'');
  if(cpf&&!cpfValidoOperacional(cpf))fail('CPF inválido; confira os dígitos.');
  if(cpf&&arr(s,'motoristas').some(other=>other.id!==m.id&&String(other.cpf||'').replace(/\D/g,'')===cpf))fail('CPF já cadastrado em outra ficha. Confira o cadastro existente.');
  if(cnh&&cnh.length!==11)fail('CNH deve conter 11 dígitos.');
  if(categoria&&!/^(A?[CDE])$/.test(categoria))fail('Categoria CNH inválida para veículo de carga; utilize C, D, E, AC, AD ou AE.');
  if(b.cnhValidade&&!validity)fail('Data de validade da CNH inválida.');
  if(telefone&&telefone.length<10)fail('Telefone incompleto. Informe DDD.');
  if(approved){
   if(!cpfValidoOperacional(cpf)||cnh.length!==11||!/^(A?[CDE])$/.test(categoria))
    fail('Para habilitar, confira CPF válido, registro da CNH e categoria de carga.');
   if(validity&&validity<=at.slice(0,10))fail('CNH vencida. Não é possível habilitar esse motorista.');
   if(b.documentosConferidos!==true||b.confirmacaoResponsavel!==true)
    fail('Confirme expressamente a conferência dos documentos originais e sua responsabilidade.');
  }
  Object.assign(m,{
   cpf:cpf||'',cnhNumero:cnh||'',cnhCategoria:categoria||'',cnhValidade:validity||'',
   telefone:telefone||'',statusCadastro:approved?'APROVADO':'PENDENTE_DOCUMENTOS',
   ativo:approved,documentosConferidos:approved,elegivelParaCarga:approved,
   cadastroAdministrativoLiberado:approved||m.cadastroAdministrativoLiberado===true,
   ultimaRevisaoCadastro:{responsavel:p.user_id,em:at,tipo:approved?'APROVACAO_DOCUMENTAL':'RASCUNHO'}
  });
  if(approved){
   m.aprovacaoOperacional={responsavel:p.user_id,em:at,referenciaConferencia:String(b.referenciaConferencia||'').trim()||'Conferência documental confirmada pelo responsável autenticado.',documentosConferidos:true};
  }else m.aprovacaoOperacional=null;
  result={motoristaId:m.id,aprovado:approved,warning:approved?
   'Motorista habilitado documentalmente. Para gerar ordem, confira o conjunto ativo na ficha do motorista.':
   'Cadastro salvo como pendente, sem liberar motorista para ordens.'};
 }else if(b.action==='DRIVERS_IMPORTED'){
  const imported=b.internalDrivers||[];
  // A sincronização de frete não pode apagar a aprovação documental feita
  // por um administrador no FORTE OP nem reativar cadastros não conferidos.
  const preserved=arr(s,'motoristas').filter(m=>m.origemCadastro!=='FORTE FRETE'||m.documentosConferidos===true&&m.aprovacaoOperacional?.responsavel||m.cadastroAdministrativoLiberado===true||norm(m.statusCadastro)==='INATIVO');
  const preservedIds=new Set(preserved.map(m=>m.id));
  const preservedSources=new Set(preserved.map(m=>m.freteMotoristaId).filter(Boolean));
  s.motoristas=[...preserved,...imported.filter(m=>!preservedIds.has(m.id)&&!preservedSources.has(m.freteMotoristaId))];
  result={count:imported.length};
 }else if(b.action==='FRETE_PUBLISHED'){
  const c=load();if(palletReleaseNeeded(c,s))fail('Liberação de pallets pendente.');Object.assign(c,{fretePublicadaId:b.internalReceipt.id,fretePublicadaEm:at,ordemMotoristaEnviada:true,ordemEnviadaEm:b.internalReceipt.enviadaEm,ordemCanal:'FORTE FRETE',ordemDestinatario:b.internalReceipt.motoristaId,fase:'ORDEM DISPONÍVEL NO FORTE FRETE'});result={cargaId:c.id,freteId:b.internalReceipt.id};
 }else if(['SUPPLIER_CREATE','SUPPLIER_EDIT'].includes(b.action)){
  const old=b.action==='SUPPLIER_EDIT'?purchase():null;if(old&&!canEditPurchase(s,old))fail('Carga movimentada, faturada, cancelada ou com envio em curso. Confira antes de editar.');const editReason=old?String(b.motivo??'').trim():'';
  const inbound=b.intakeId&&arr(s,'supplierIntake').find(row=>row.id===b.intakeId);
  if(b.intakeId){
   if(old||!inbound?.os||!/^OS-\d+$/.test(inbound.os)||b.ciplanPortalNumber||b.fornecedorId!==inbound.fornecedorId||
    officialNumberKey(b.numeroPedidoFornecedor)!==officialNumberKey(inbound.numero)||
    arr(s,'comprasFornecedor').some(order=>order.numero===inbound.os)||arr(s,'cargas').some(c=>c.numeroOS===inbound.os))fail('Atualize a entrada e confira o pedido original da OS.');
   if(inbound.cnpjComprador&&inbound.cnpjComprador!==buyerCnpj(byId(s,'unidades',b.unidadeId,'Unidade')))fail('Confira o CNPJ comprador informado no e-mail.');
   if(inbound.qtd&&b.itens?.reduce((sum,item)=>sum+Number(item.qtd),0)!==inbound.qtd)fail('Confira a quantidade informada no e-mail.');
   b={...b,origemPreenchimento:inbound.channel+' — '+inbound.contact+' — '+inbound.messageId};
  }
  const portal=b.ciplanPortalNumber&&arr(s,'ciplanPortalOrders').find(row=>row.numero===b.ciplanPortalNumber);
  if(b.ciplanPortalNumber){
   if(old||!privileged(p)||!portal||b.fornecedorId!=='f-ciplan'||b.numeroPedidoFornecedor!==portal.numero||b.gmailInvoiceSourceId)fail('Atualize os pedidos recebidos da Ciplan e abra a confirmação novamente.');
   if(existingCiplanOrders(s,portal).length)fail('Confira primeiro a confirmação na OS CIPLAN existente com os mesmos produtos, quantidades, frete e prazo.');
   if(b.unidadeId!==ciplanPortalBuyer(s)?.id)fail('Selecione a filial de Caldas Novas como unidade compradora.');
   if(portal.frete!==ciplanPortalFreight)fail('O e-mail informa frete diferente de CIF. Confira o pedido no portal CIPLAN.');
   if(!String(b.destino||'').trim()||b.destinoTipo==='A DEFINIR')fail('Informe o destino da carga antes de gravar.');
   const expected=ciplanPortalItems(portal,supplierProducts(s,'f-ciplan'));
   if(b.itens?.length!==expected.length||expected.some((line,index)=>Number(b.itens[index].qtd)!==Number(line.qtd)||
      line.produtoId&&b.itens[index].produtoId!==line.produtoId))fail('Confira os produtos e as quantidades com o e-mail da Ciplan.');
   b={...b,origemPreenchimento:'PORTAL CIPLAN — Gmail fiscal'};
  }
  const f=byId(s,'fornecedores',b.fornecedorId,'Fornecedor'),u=byId(s,'unidades',b.unidadeId,'Unidade');assertVotorantimBuyer(f.id,u);
  const selectedTerm=text(b.pagamento,'prazo');const keepHistorical=old?.fornecedorId===f.id&&paymentKey(old.pagamento)===paymentKey(selectedTerm);if(!keepHistorical&&!paymentDays(selectedTerm).length&&!supplierTerms(s,f.id).some(t=>paymentKey(t)===paymentKey(selectedTerm)))fail('Informe um prazo válido, como 14 dias ou 7/14/21.');const payment=keepHistorical?old.pagamento:paymentLabel(selectedTerm);const schedule=paymentSchedule(payment,old?.dataBasePagamento||old?.criadaEm||at);
  const itens=purchaseItems(s,b,p,at),pesoKg=itens.reduce((a,i)=>a+i.pesoKg,0);
  for(const [index,item] of itens.entries()){
   const previous=old?.itens?.find(row=>row.produtoId===item.produtoId)?.precoTabelaOS;
   const input=b.itens[index].precoTabelaOS;
   const price=input===undefined?previous:input===''||input===null?undefined:num(input,'preço de tabela');
   if(price!==previous&&p.perfil!=='MASTER')fail('Somente o MASTER pode alterar o preço de tabela do pedido.');
   if(price!==undefined){
    if(Math.abs(price-cents(price))>1e-8)fail('Informe o preço de tabela com até duas casas decimais.');
    item.precoTabelaOS=price;
   }
  }
  const candidate=b.motoristaId?(arr(s,'motoristas').find(m=>m.id===b.motoristaId)||fail('Motorista não localizado.')):null;
  const provisional=candidate?.cadastroAdministrativoLiberado===true&&candidate.documentosConferidos!==true&&!/INATIVO|BLOQUEAD|RECUSAD/.test(norm(candidate.statusCadastro));
  const m=provisional?{id:candidate.id,nome:candidate.nome,cpf:candidate.cpf,telefone:candidate.telefone,...(b.internalFleetVehicle?.motoristaId===candidate.id?linkedTransport(b.internalFleetVehicle):{})}:candidate?operationDriver(candidate.id,pesoKg,true):null;
  if(m&&!provisional)confirmCapacity(m,pesoKg);
  const sameSupplier=old?.fornecedorId===f.id;
  const supplierFreight=portal?.frete||(sameSupplier&&old.modalidadeFrete)||requireSupplierFreightMode(f);
  assertFreightSnapshot(b.modalidadeFrete,supplierFreight);
  const palletRule=(sameSupplier&&old.regraPallets)||supplierPalletRule(f);
  if(palletRule&&b.regraPallets&&b.regraPallets!==palletRule)fail('Use a condição de paletes do fornecedor ou a já gravada no pedido.');
  if(palletRule)b={...b,regraPallets:palletRule};
  if(b.destinacaoExclusiva===true||old?.destinacaoExclusiva){
   const priorLoad=old&&arr(s,'cargas').find(c=>c.id===old.cargaId);
   const informed=String(b.destino||'').trim();
   const destinationCustomerChanged=Boolean(b.clienteDestinoId&&b.clienteDestinoId!==old?.clienteDestinoId&&!(priorLoad?.vendaIds||[]).length);
   const ownUnit=!old&&b.destinoTipo==='GALPÃO'&&arr(s,'unidades').find(unit=>unit.id===b.destinoEstoqueUnidadeId&&unit.ativo!==false&&unit.nome===informed);
   b={...b,destinoTipo:priorLoad?.destinoTipo||(ownUnit?'GALPÃO':b.destinoTipo==='VENDA DIRETA'?'VENDA DIRETA':'A DEFINIR'),
    destinoEstoqueUnidadeId:priorLoad?.destinoEstoqueUnidadeId||ownUnit?.id||'',
    destino:(!destinationCustomerChanged&&priorLoad?.destino)||(informed&&informed!=='A DEFINIR'?informed:u.nome)};
  }
  if(!String(b.destino||'').trim())b={...b,destino:u.nome};
  const previousCustomerIds=old?.clientesDestinoIds??[old?.clienteDestinoId].filter(Boolean);
  if(b.clientesDestinoIds!==undefined&&!Array.isArray(b.clientesDestinoIds))fail('Selecione os clientes do pedido.');
  const requestedCustomerIds=b.clientesDestinoIds??(b.clienteDestinoId===undefined?previousCustomerIds:
   [b.clienteDestinoId,...previousCustomerIds.slice(1)].filter(Boolean));
  const clientesDestinoIds=b.destinoTipo==='VENDA DIRETA'?[...new Set(requestedCustomerIds)]:[];
  const priorLoad=old&&arr(s,'cargas').find(load=>load.id===old.cargaId||load.compraFornecedorId===old.id);
  const planned=b.distribuicaoPlanejada??priorLoad?.distribuicaoPlanejada??[];
  const fiscalCheck=priorLoad&&(priorLoad.nfPreenchimento?.itens?.length||priorLoad.nfQuantidadesPorProduto?.length);
  const distribuicaoPlanejada=validatePlannedDistribution(b.destinoTipo==='VENDA DIRETA'?planned:[],
   fiscalCheck?loadDistributionItems(s,priorLoad):itens,clientesDestinoIds);
  for(const customerId of clientesDestinoIds){
   if(typeof customerId!=='string'||!customerId.trim())fail('Selecione os clientes do pedido.');
   if(!previousCustomerIds.includes(customerId))byId(s,'clientes',customerId,'Cliente do pedido');
  }
  const clienteDestinoId=clientesDestinoIds[0]||'';
  if(!['GALPÃO','VENDA DIRETA','A DEFINIR'].includes(b.destinoTipo))fail('Selecione o tipo de destino.');
  const order={id:old?.id||id,numero:old?.numero||portal?.os||inbound?.os||nextOS(s),fornecedorId:f.id,fornecedor:f.nome,unidadeId:u.id,unidade:u.nome,modalidadeCompra:b.modalidadeCompra||'PADRAO',fornecedorSnapshot:supplierSnapshot(f,u),cnpjComprador:buyerCnpj(u),motoristaSnapshot:driverSnapshot(m),confirmacaoCapacidade:capacityDecision,codigoFornecedor:supplierBuyerCode(f,u),itens,pesoKg,custoTotal:cents(itens.reduce((a,i)=>a+i.total,0)),qtd:itens.reduce((a,i)=>a+i.qtd,0),produto:itens.map(i=>i.produto).join(' / '),motoristaId:m?.id||'',motorista:m?.nome||'',veiculoId:m?.veiculoId||'',vinculoFrotaId:m?.vinculoFrotaId||'',transportadoraNome:m?.transportadoraNome||'',placas:m?[m.placa1,m.placa2,m.placa3,m.placa4].filter(Boolean):[],origem:text(b.origem,'expedição'),destino:text(b.destino,'destino'),destinoTipo:b.destinoTipo,modalidadeFrete:supplierFreight,pagamento:payment,...schedule,...pallets(s,b,p,at),nfPalletsAplica:b.regraPallets!==PALLETS[1],origemPreenchimento:b.origemPreenchimento||'MANUAL',protocolo:old?.protocolo||'',protocoloMotoristaId:old?.protocoloMotoristaId||'',protocoloDataReferencia:old?.protocoloDataReferencia||'',protocoloGeradoEm:old?.protocoloGeradoEm||'',protocoloHistorico:structuredClone(old?.protocoloHistorico||[]),status:'RASCUNHO — NÃO ENVIADO',criadaEm:old?.criadaEm||at,criadaPor:old?.criadaPor||p.nome,...(old?(old.responsavelPedido?{responsavelPedido:old.responsavelPedido}:{}):{responsavelPedido:purchaseResponsible(p)}),revisao:old?(old.revisao||0)+1:0,historico:[...(old?.historico||[]),{id,acao:old?'EDIÇÃO':'CRIAÇÃO',at,actor:p.user_id,motivo:editReason,...(old?{antes:purchaseSnapshot(old)}:{})}]};
  if(old?.numeroPedidoFornecedor){
   Object.assign(order,{numeroPedidoFornecedor:old.numeroPedidoFornecedor,pedidoRegistradoExternamente:true,evidenciaRetorno:old.evidenciaRetorno,confirmadoEm:old.confirmadoEm,confirmadoPor:old.confirmadoPor});
  }
  if(old){const c=arr(s,'cargas').find(c=>c.id===old.cargaId||c.compraFornecedorId===old.id);if(c?.vendaIds?.length&&(c.fornecedorId!==order.fornecedorId||c.unidadeId!==order.unidadeId))fail('Carga com vendas vinculadas: mantenha fornecedor e unidade.');for(const v of arr(s,'vendas').filter(v=>c?.vendaIds?.includes(v.id))){const i=order.itens.find(i=>i.produtoId===v.produtoId);const qty=arr(s,'vendas').filter(x=>c.vendaIds.includes(x.id)&&x.produtoId===v.produtoId).reduce((a,x)=>a+Number(x.qtd),0);if(!i||qty>i.qtd)fail('Ajuste primeiro as vendas vinculadas.');}order.cargaId=c?.id||old.cargaId;order.codigoCarga=c?.codigo||old.codigoCarga;if(c)Object.assign(c,{...order,itensPedido:structuredClone(order.itens),pesoPedidoKg:order.pesoKg,qtdPedida:order.qtd,condicaoFornecedor:order.pagamento,localCarregamento:order.origem,qtdSemDestino:order.qtd-arr(s,'vendas').filter(v=>c.vendaIds?.includes(v.id)).reduce((a,v)=>a+Number(v.qtd),0),id:c.id,codigo:c.codigo,compraFornecedorId:old.id,status:'VERMELHO',ordemRevisadaEm:null,ordemRevisadaPor:null,vendaIds:c.vendaIds||[],fase:'PEDIDO EDITADO — CONFERIR ESPELHO'});for(const j of arr(s,'comunicacoes').filter(j=>j.compraFornecedorId===old.id&&['QUEUED','BLOCKED','FAILED'].includes(j.state))){j.state='CANCELLED';j.reason='PEDIDO EDITADO';}s.comprasFornecedor=arr(s,'comprasFornecedor').map(x=>x.id===old.id?order:x);}else s.comprasFornecedor=[...arr(s,'comprasFornecedor'),order];const c=ensureLoad(s,order,id+'-carga',at);
  Object.assign(order,{clienteDestinoId,clientesDestinoIds});
  Object.assign(c,{clienteDestinoId,clientesDestinoIds:[...clientesDestinoIds]});
  if(!old&&supplierFreight==='FOB'&&m&&String(b.fretePorTon??'').trim()){
   if(!privileged(p)&&p.permissoes?.editarFrete!==true)fail('Sem autorização para registrar o frete interno.');
   saveAgreedFreight(c,b.fretePorTon,{id,at,userId:p.user_id});
  }if(b.distribuicaoPlanejada!==undefined||distribuicaoPlanejada.length){
   c.distribuicaoPlanejada=distribuicaoPlanejada;
   order.distribuicaoPlanejada=structuredClone(distribuicaoPlanejada);
  }
  if(b.destinacaoExclusiva===true||c.destinacaoExclusiva){order.destinacaoExclusiva=true;c.destinacaoExclusiva=true;}if(m&&!provisional)assignOrderProtocol(s,order,c,m,at);if(b.vendaIds?.length)linkSales(s,c,b.vendaIds);if(c.destinacaoExclusiva&&c.destinoTipo==='GALPÃO'){c.qtdSemDestino=0;if(b.destinoEstoqueUnidadeId)c.destinoEstoqueUnidadeId=b.destinoEstoqueUnidadeId;}c.fase='PEDIDO EM CONFERÊNCIA — ENVIO PENDENTE';if(b.internalSupplierInvoice){const nf=b.internalSupplierInvoice;const fiscal={chave:nf.key,numero:nf.invoiceNumber,totalCentavos:nf.totalFiscalCentavos,emitidaEm:nf.issuedAt,sourceId:nf.sourceId,itens:structuredClone(nf.items),parcelas:structuredClone(nf.installments||[]),conferenciaPendente:true};order.nfPreenchimento=fiscal;c.nfPreenchimento=structuredClone(fiscal);for(const line of order.itens){const actual=nf.items.find(i=>i.produtoId===line.produtoId);line.totalFiscalCentavos=actual.totalFiscalCentavos;line.custoFiscalUnitario=actual.totalFiscalCentavos/100/actual.qtd;}c.itens=structuredClone(order.itens);c.itensPedido=structuredClone(order.itens);order.historico.push({id,acao:'NF-E IMPORTADA PARA CONCILIAÇÃO',chave:nf.key,at,actor:p.user_id});}const official=String(b.numeroPedidoFornecedor??'').trim();if(official){officialUnique(s,f.id,official,c.id,order.id);const evidence=portal?('Portal CIPLAN | Gmail '+portal.messageId+' | '+portal.subject+' | '+portal.receivedAt):'Número oficial informado no cadastro do pedido'+(String(b.origemPreenchimento||'').startsWith('IA')?' — leitura conferida pelo usuário':' — preenchimento manual');Object.assign(order,{numeroPedidoFornecedor:official,evidenciaRetorno:evidence,confirmadoEm:at,confirmadoPor:p.nome,pedidoRegistradoExternamente:true,status:'AGUARDANDO NOTAS FISCAIS'});order.historico.push({id,acao:'CONFIRMAÇÃO DO NÚMERO NO CADASTRO',numero:official,evidencia:evidence,at,actor:p.user_id});Object.assign(c,{numeroPedidoFornecedor:official,fase:'AGUARDANDO NOTAS FISCAIS',pedidoConfirmadoEm:at,pedidoConfirmadoPor:p.nome,evidenciaPedido:evidence});}if(portal)s.ciplanPortalOrders=arr(s,'ciplanPortalOrders').filter(row=>row.numero!==portal.numero);result={id:order.id,numero:order.numero,cargaId:c.id,clienteDestinoId,clientesDestinoIds};
  if(b.vendasImplantacao!==undefined){
   const sales=b.vendasImplantacao;
   if(c.destinoTipo!=='VENDA DIRETA'||!Array.isArray(sales)||!sales.length||sales.length>50||
      new Set(sales.map(row=>row?.clienteId)).size!==sales.length)fail('Confira as fichas de venda da implantação.');
   const registered=[];
   for(const [index,sale] of sales.entries()){
    if(!clientesDestinoIds.includes(sale?.clienteId)||!Array.isArray(sale.itens))fail('Confira o cliente e os produtos da venda.');
    const customer=byId(s,'clientes',sale.clienteId,'Cliente');
    const plannedItems=distribuicaoPlanejada.filter(row=>row.clienteId===sale.clienteId);
    if(!plannedItems.length||plannedItems.length!==sale.itens.length||
       new Set(sale.itens.map(row=>row?.produtoId)).size!==plannedItems.length||
       plannedItems.some(plan=>!sale.itens.some(item=>item?.produtoId===plan.produtoId&&Number(item.qtd)===plan.qtd)))
     fail(customer.nome+' — confira as quantidades da ficha de venda.');
    try{
     const out=applyWorkflow(s,{action:'SALE_CREATE',requestId:id+'-venda-'+index,vendaNaImplantacao:true,
      osVendaId:c.id,clienteId:customer.id,vendedorId:sale.vendedorId,destino:sale.destino,
      documentosPagamento:sale.documentosPagamento,
      condicaoPagamento:sale.condicaoPagamento,formaPagamento:sale.formaPagamento,
      itens:sale.itens.map(item=>({produtoId:item.produtoId,qtd:item.qtd,precoUnitario:item.precoUnitario,
       marca:byId(s,'produtos',item.produtoId,'Produto').marca}))},p,{id:id+'-venda-'+index,at});
     s=out.state;
     registered.push({clienteId:customer.id,vendaId:out.result.id});
    }catch(error){fail(customer.nome+' — '+error.message);}
   }
   result.vendasImplantacao=registered;
  }
 }else if(b.action==='TEST_ORDERS_PURGE'){
  if(p.perfil!=='MASTER')fail('Exclusão definitiva exclusiva do MASTER.');
  if(b.testeConfirmado!==true||b.confirmacao!=='EXCLUIR OPERAÇÕES DE TESTE')fail('Confirme a exclusão das operações de teste.');
  if(!Array.isArray(b.cargaIds)||!b.cargaIds.length||b.cargaIds.length>100||b.cargaIds.some(x=>typeof x!=='string'||!x)||new Set(b.cargaIds).size!==b.cargaIds.length)fail('Selecione entre 1 e 100 operações distintas.');
  const removidas=[];
  for(const cargaId of b.cargaIds){
   const c=arr(s,'cargas').find(x=>x.id===cargaId);
   if(!c)fail('Uma das operações não foi localizada. Nada foi excluído.');
   const o=arr(s,'comprasFornecedor').find(x=>x.id===c.compraFornecedorId||x.cargaId===c.id);
   try{removidas.push(purgeTestOrder(s,{cargaId,confirmacao:o?.numero||c.numeroOS,testeConfirmado:true,motivo:b.motivo,envioTesteConfirmado:b.envioTesteConfirmado===true,vinculosTesteConfirmados:b.vinculosTesteConfirmados===true},p));}
   catch(e){fail((o?.numero||c.numeroOS||cargaId)+': '+e.message+' Nenhuma operação do lote foi excluída.');}
  }
  result={count:removidas.length,removidas,warning:removidas.length+' operação(ões) de teste excluída(s). Vendas desvinculadas, cadastros e auditoria preservados.'};
 }else if(b.action==='TEST_ORDER_PURGE'){
  result=purgeTestOrder(s,b,p);
 }else if(b.action==='SUPPLIER_CANCEL'||b.action==='LOAD_CANCEL'){
  const order=b.action==='SUPPLIER_CANCEL'?purchase():null;
  const cargo=order?arr(s,'cargas').find(c=>c.id===order.cargaId||c.compraFornecedorId===order.id):load();
  const linkedOrder=order||arr(s,'comprasFornecedor').find(o=>o.id===cargo?.compraFornecedorId||cargo&&o.cargaId===cargo.id);
  if(linkedOrder?.status==='CANCELADO'||cargo?.status==='CANCELADA')fail('Operação já cancelada.');
  const jobs=arr(s,'comunicacoes').filter(j=>(linkedOrder&&j.compraFornecedorId===linkedOrder.id)||(cargo&&j.cargaId===cargo.id));
  if(jobs.some(j=>j.state==='SENDING'))fail('Há um envio em andamento. Aguarde a conclusão e cancele novamente.');
  const motivo=text(b.motivo,'motivo do cancelamento');
  const cancelamento={id,at,actor:p.user_id,motivo};
  const revisarTransporte=Boolean(cargo?.fretePublicadaId||cargo?.ordemEnviadaEm||cargo?.ordemMotoristaEnviada);
  const revisarFiscal=Boolean(cargo&&(cargo.finalizadaEm||cargo.numeroNotaFiscal||cargo.nfPreenchimento||
    arr(s,'documentos').some(d=>d.cargaId===cargo.id&&['XML NF','PDF NF'].includes(d.categoria))));
  const revisarContatos=Boolean(linkedOrder&&supplierWasSent(s,linkedOrder)||jobs.some(j=>['SENT','DELIVERED','READ','UNCERTAIN'].includes(j.state)));
  if(linkedOrder){
   Object.assign(linkedOrder,{status:'CANCELADO',canceladoEm:at,canceladoPor:p.user_id});
   linkedOrder.historico=[...(linkedOrder.historico||[]),{...cancelamento,acao:'CANCELAMENTO'}];
  }
  if(cargo){
   Object.assign(cargo,{status:'CANCELADA',fase:'CANCELADA',cancelamento:{...cancelamento,revisarTransporte,revisarFiscal,revisarContatos}});
   // Keep the evidence and sale links once there may have been physical or fiscal movement.
   if(!revisarTransporte&&!revisarFiscal){
    for(const venda of arr(s,'vendas').filter(v=>v.cargaId===cargo.id)){
     venda.cargaId='';
     venda.destinoPainel='AGUARDANDO ROTEAMENTO';
    }
    cargo.vendaIds=[];
   }
  }
  for(const job of jobs.filter(j=>['QUEUED','BLOCKED','FAILED'].includes(j.state))){
   Object.assign(job,{state:'CANCELLED',reason:'OPERAÇÃO CANCELADA'});
  }
  const reviews=[revisarTransporte&&'transporte',revisarFiscal&&'documentos fiscais e estoque',revisarContatos&&'destinatários já contatados'].filter(Boolean);
  const notificationId=cargo?queueInternalCancellation(s,cargo,linkedOrder):null;
  result={id:linkedOrder?.id,cargaId:cargo?.id,notificationId,warning:reviews.length
   ?'OS anulada internamente. Confira '+reviews.join(', ')+'.'
   :'OS anulada. O histórico foi preservado.'};
 }else if(b.action==='PALLETS_RELEASE'){
  if(!privileged(p)&&p.permissoes?.liberarPallets!==true)fail('Sem permissão para registrar a liberação.');const c=load();if(c.finalizadaEm)fail('Carga finalizada.');if(!String(c.regraPallets).startsWith('Solicitar'))fail('Esta carga não solicita liberação.');c.liberacaoPalletsFornecedor={evidencia:text(b.evidencia,'referência da autorização do fornecedor'),at,actor:p.user_id};const o=arr(s,'comprasFornecedor').find(o=>o.id===c.compraFornecedorId);if(o)o.liberacaoPalletsFornecedor=structuredClone(c.liberacaoPalletsFornecedor);result={cargaId:c.id};
 }else if(b.action==='SUPPLIER_EMAIL_REVIEW'){
  if(!privileged(p))fail('Conferência de retorno restrita ao Master e Administrador.');
  const r=arr(s,'retornosFornecedor').find(x=>x.providerId===b.providerId&&x.channel==='EMAIL'&&x.state==='CONFERIR');
  if(!r)fail('Retorno indisponível para conferência.');
  const o=arr(s,'comprasFornecedor').find(x=>x.id===b.id);
  const c=arr(s,'cargas').find(x=>o&&x.id===o.cargaId);
  if(!o||!c||r.compraFornecedorId&&r.compraFornecedorId!==o.id||r.unidadeId&&r.unidadeId!==c.unidadeId)fail('Confira a OS e a unidade do retorno.');
  Object.assign(r,{state:'VINCULADO',reason:'Conferido por '+p.nome,compraFornecedorId:o.id,cargaId:c.id,unidadeId:c.unidadeId,unidade:o.unidade,reviewedAt:at,reviewedBy:p.user_id});
  for(const a of (r.attachments||[]).filter(a=>a.path&&a.hash&&['XML NF','PDF NF','BOLETO FORNECEDOR'].includes(a.category))){
   if(!arr(s,'documentos').some(d=>d.hash===a.hash&&d.cargaId===c.id)){
    s.documentos=[...arr(s,'documentos'),{id:'email:'+c.id+':'+a.hash,cargaId:c.id,compraFornecedorId:o.id,unidadeId:c.unidadeId,categoria:a.category,validationStatus:'RECEBIDO',filename:a.filename,hash:a.hash,storagePath:a.path,storageBucket:'forte-vendas-dossies',origem:'EMAIL FORNECEDOR'}];
   }
  }
  result={id:o.id,cargaId:c.id};
 }else if(b.action==='SUPPLIER_NOTIFY_CANCEL'){
  const o=arr(s,'comprasFornecedor').find(x=>x.id===b.id&&x.status==='CANCELADO');
  const c=arr(s,'cargas').find(x=>o&&x.id===o.cargaId&&x.status==='CANCELADA');
  if(!o||!c)fail('Cancele a OS internamente antes de avisar o fornecedor.');
  const supplier=byId(s,'fornecedores',o.fornecedorId,'Fornecedor');
  const to=String(supplier.emailPedidos||supplier.email||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))fail('Cadastre o e-mail de pedidos do fornecedor.');
  const key=o.id+':CANCELAMENTO:EMAIL';
  s.comunicacoes??=[];
  const prior=s.comunicacoes.find(j=>j.id===key);
  if(!prior){
   const message='Forte Atacarejo solicita o cancelamento de '+o.numero+' · '+o.unidade+(o.numeroPedidoFornecedor?' · pedido oficial '+o.numeroPedidoFornecedor:'')+'. Motivo: '+String(c.cancelamento?.motivo||'Cancelado internamente')+'. Responda confirmando o cancelamento.';
   s.comunicacoes.push({id:key,key,kind:'FORNECEDOR',supplierPurpose:'CANCELAMENTO',audience:'FORNECEDOR',canal:'EMAIL',to,compraFornecedorId:o.id,cargaId:c.id,unidadeId:o.unidadeId,unidade:o.unidade,reference:o.numero,order:structuredClone(o),subject:'Solicitação de cancelamento '+o.numero+' — '+o.unidade,message,state:'QUEUED',createdAt:at});
  }
  result={id:o.id,jobIds:[key]};
 }else if(b.action==='SUPPLIER_PREVIEW'){
  const o=purchase();o.espelhoConferido={snapshot:purchaseSnapshot(o),semMotorista:b.semMotorista===true,at,actor:p.user_id};result={id:o.id};
 }else if(b.action==='SUPPLIER_SEND'){
  const o=purchase(),semMotorista=b.semMotorista===true;if(o.pedidoRegistradoExternamente&&officialNumberKey(o.numeroPedidoFornecedor)&&!o.revisao&&b.reenviar!==true)fail('Pedido já registrado na indústria. Confirme o reenvio desta OS.');if(o.espelhoConferido?.snapshot!==purchaseSnapshot(o)||o.espelhoConferido?.actor!==p.user_id||Boolean(o.espelhoConferido.semMotorista)!==semMotorista)fail('Abra e confira o espelho atualizado antes de enviar.');if(o.modalidadeFrete!=='CIF'&&!semMotorista){const driver=operationDriver(o.motoristaId,o.pesoKg);o.confirmacaoCapacidade=confirmCapacity(driver,o.pesoKg);assertSupplierTransport(o,driver);}
  if(b.canal!=='EMAIL')fail('Pedido ao fornecedor é enviado exclusivamente pelo e-mail corporativo.');const f=byId(s,'fornecedores',o.fornecedorId,'Fornecedor');const buyer=byId(s,'unidades',o.unidadeId,'Unidade');assertVotorantimBuyer(f.id,buyer);const code=requireSupplierBuyerCode(f,buyer);if(o.codigoFornecedor!==code||o.cnpjComprador!==buyerCnpj(buyer))fail('O código do CNPJ comprador mudou. Edite o pedido e confira novamente o espelho antes de enviar.');
  const to=String(f.emailPedidos||f.email||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))fail('Cadastre o e-mail de pedidos do fornecedor.');
  s.comunicacoes??=[];
  const originalKey=o.id+':'+(o.revisao||0)+(semMotorista?':SEM-MOTORISTA':'')+':FORNECEDOR:EMAIL';
  const prior=s.comunicacoes.filter(j=>j.compraFornecedorId===o.id&&j.audience==='FORNECEDOR'&&j.canal==='EMAIL');
  if(prior.some(j=>j.state==='SENDING'))fail('Há um envio em andamento. Aguarde sua conclusão.');
  const baseJob=prior.find(j=>j.id===originalKey);
  const resend=b.reenviar===true&&baseJob&&['SENT','DELIVERED','READ','UNCERTAIN','FAILED'].includes(baseJob.state);
  const inQueue=prior.find(j=>j.id.startsWith(originalKey+':')&&['QUEUED','BLOCKED'].includes(j.state));
  const jobKey=inQueue?.id||(resend?originalKey+':'+id:originalKey);
  if((!baseJob||resend)&&!inQueue){
   const kind=resend?'REENVIO':o.revisao>0&&prior.length?'CORREÇÃO':'PEDIDO';
   const transport=semMotorista?'. Motorista a definir':o.modalidadeFrete==='CIF'?'':'. Motorista: '+(o.motorista||'A definir')+'. Placas: '+((o.placas||[]).join(' / ')||'A definir');
   s.comunicacoes.push({id:jobKey,key:jobKey,kind:'FORNECEDOR',audience:'FORNECEDOR',canal:'EMAIL',to,compraFornecedorId:o.id,cargaId:o.cargaId,unidadeId:o.unidadeId,unidade:o.unidade,reference:o.numero,snapshot:purchaseSnapshot(o),order:semMotorista?supplierOrderWithoutDriver(o):structuredClone(o),semMotorista,subject:kind+' '+o.numero+' — '+o.unidade,message:'Forte Atacarejo — '+kind+' '+o.numero+' · '+o.unidade+'. '+itemsText(o.itens)+'. Expedição: '+o.origem+transport+'. Pagamento: '+o.pagamento+'. Confira o PDF e confirme o número oficial pelo botão do e-mail ou em resposta com a nossa OS.',state:'QUEUED',createdAt:at});
   if(!o.numeroPedidoFornecedor)o.status='ENVIO PENDENTE';
  }else if(baseJob.state==='BLOCKED'&&String(baseJob.reason).startsWith('CAPACIDADE:')){
   Object.assign(baseJob,{state:'QUEUED',reason:'',snapshot:purchaseSnapshot(o),order:structuredClone(o)});
  }
  result={id:o.id,queued:1,jobIds:[jobKey]};

 }else if(b.action==='CUSTOMER_CONSENT'){
  const c=byId(s,'clientes',b.clienteId,'Cliente');const evidence=text(b.evidencia,'evidência da autorização do cliente');c.whatsappAutorizado=b.autorizado===true;c.whatsappAutorizacao={actor:p.user_id,at,evidencia:evidence};for(const j of arr(s,'comunicacoes').filter(j=>j.clienteId===c.id&&['QUEUED','BLOCKED'].includes(j.state))){j.to=phone(c.whatsapp||c.telefone);j.state=!CUSTOMER_AUTOMATIC_MESSAGES_ENABLED?'CANCELLED':c.whatsappAutorizado&&j.to?'QUEUED':'BLOCKED';j.reason=j.state==='CANCELLED'?'ENVIOS AUTOMÁTICOS AO CLIENTE DESATIVADOS — USO INTERNO':j.state==='BLOCKED'?'CONTATO OU AUTORIZAÇÃO PENDENTE':'';}result={id:c.id};
 }else if(b.action==='SALE_ADJUST'){
  const v=arr(s,'vendas').find(v=>v.id===b.vendaId&&v.status!=='CANCELADA')||fail('Venda não localizada.');const c=arr(s,'cargas').find(c=>c.id===v.cargaId);if(c?.finalizadaEm||v.status==='ENTREGUE')fail('Entrega finalizada não pode ser ajustada.');
  const group=arr(s,'vendas').filter(x=>(x.grupoPedidoId||x.id)===(v.grupoPedidoId||v.id)),ids=group.map(x=>x.id);if(arr(s,'boletosClientes').some(t=>(ids.includes(t.vendaId)||t.vendaId===v.grupoPedidoId)&&(t.nossoNumero||t.idCobranca))||arr(s,'contasReceber').some(t=>ids.includes(t.vendaId)&&t.idCobranca)||v.nf||v.numeroNF||v.chaveNfe||v.nfeId||c&&arr(s,'documentos').some(d=>d.cargaId===c.id&&['XML NF','PDF NF'].includes(d.categoria)))fail('Pedido com documento fiscal ou cobrança emitida exige revisão antes de alterar.');
  const qty=integer(b.qtd,'Quantidade ajustada');if(qty>=Number(v.qtd))fail('O ajuste para carregamento deve reduzir a quantidade.');const reason=text(b.motivo,'motivo do ajuste'),previous=itemsText(group),oldQty=v.qtd,weightPerUnit=num(v.pesoKg,'peso original')/oldQty;v.qtd=qty;v.pesoKg=qty*weightPerUnit;v.totalVenda=cents(qty*num(v.precoUnitario,'preço'));v.freteValor=cents(v.pesoKg/1000*Number(v.fretePorTon||0));v.totalGeral=cents(v.totalVenda+(v.freteIncluso?0:v.freteValor));v.ajustes=[...(v.ajustes||[]),{id,antes:oldQty,depois:qty,motivo:reason,actor:p.user_id,at}];
  for(const j of arr(s,'comunicacoes').filter(j=>j.vendaIds?.includes(v.id)&&['QUEUED','BLOCKED','FAILED'].includes(j.state))){j.state='CANCELLED';j.reason='SUBSTITUÍDA PELO PEDIDO AJUSTADO';}queueCustomer(s,group,'AJUSTE',id,at,previous);result={id:v.id,antes:oldQty,depois:qty,saldoPendente:0};
 }else if(b.action==='LOAD_LOGISTICS_CORRECT'){
  const c=load();
  if(!c.numeroOS)fail('Abra uma OS registrada para corrigir o carregamento.');
  if(b.revisao!==loadingRevision(c))fail('O carregamento mudou. Reabra esta seção antes de gravar.');
  const currentItems=arr(c,'itens');
  const o=arr(s,'comprasFornecedor').find(o=>o.id===c.compraFornecedorId);
  const ordered=arr(c,'itensPedido').length?c.itensPedido:arr(o||{},'itens').length?o.itens:currentItems;
  const reason=text(b.motivo,'o motivo da correção');
  if(reason.length>500)fail('O motivo da correção deve ter até 500 caracteres.');
  const date=String(b.dataCarregamento||c.dataCarregamento||'');
  if(date){
   const parsed=Date.parse(date+'T12:00:00Z');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,10)!==date)fail('Data de carregamento inválida.');
  }
  if(!Array.isArray(b.itens)||!currentItems.length||b.itens.length!==currentItems.length||
     new Set(b.itens.map(i=>i?.produtoId)).size!==currentItems.length)fail('Confira os produtos da carga.');
  const items=currentItems.map(item=>{
   const update=b.itens.find(i=>i?.produtoId===item.produtoId);
   const limit=ordered.find(i=>i.produtoId===item.produtoId);
   if(!update||!limit)fail('Produto diferente do pedido original.');
   const qty=integer(update.qtd,'Quantidade de '+item.produto);
   if(qty===Number(item.qtd))return item;
   if(qty>Number(limit.qtd))fail('A quantidade de '+item.produto+' supera a do pedido ao fornecedor.');
   return {...item,qtd:qty,pesoKg:qty*num(limit.pesoKg,'peso pedido')/Number(limit.qtd),total:cents(qty*Number(item.custoUnitario||0))};
  });
  const changedQty=items.some((item,index)=>item!==currentItems[index]);
  const weight=changedQty?items.reduce((sum,item)=>sum+Number(item.pesoKg),0):Number(c.pesoKg);
  const requestedDriver=String(b.motoristaId||c.motoristaId||'');
  const driver=requestedDriver?operationDriver(requestedDriver,weight):null;
  const plates=driver?[driver.placa1,driver.placa2,driver.placa3,driver.placa4].filter(Boolean):c.placas||[];
  const changedDriver=Boolean(driver&&(driver.id!==c.motoristaId||driver.nome!==c.motorista||
   String(c.veiculoId||'')!==String(driver.veiculoId||'')||JSON.stringify(plates)!==JSON.stringify(c.placas||[])));
  const changedDate=date!==String(c.dataCarregamento||'');
  if(!changedQty&&!changedDriver&&!changedDate)fail('Altere o motorista, a quantidade ou a data para gravar uma correção.');
  if((changedDriver||changedQty)&&!driver&&c.modalidadeFrete!=='CIF')fail('Selecione o motorista desta carga.');
  if(driver&&(changedDriver||changedQty))confirmCapacity(driver,weight);
  if(c.fretePublicadaId&&(changedDriver||changedQty))fail('Regularize o frete publicado antes de corrigir o motorista ou a quantidade.');
  if(arr(s,'comunicacoes').some(j=>j.cargaId===c.id&&j.audience==='MOTORISTA'&&['SENDING','UNCERTAIN'].includes(j.state)))
   fail('Confira o envio em andamento antes de corrigir o carregamento.');
  const docs=arr(s,'documentos').filter(d=>d.cargaId===c.id&&!d.ordemAnterior);
  if((changedDriver||changedQty)&&docs.some(d=>d.categoria==='COMPROVANTE FRETE'&&d.validationStatus==='VALIDADO'))
   fail('Regularize o frete já validado antes de alterar motorista ou quantidade.');
  let nextPallets={};
  const sales=arr(s,'vendas').filter(v=>belongsToLoad(v,c)&&countsForDistribution(v));
  if(changedQty){
   if(c.estoqueConsolidado)fail('A quantidade desta NF-e já entrou no estoque. Regularize a entrada antes de corrigir a carga.');
   for(const item of items){
    const sold=sales.filter(v=>v.produtoId===item.produtoId).reduce((sum,v)=>sum+Number(v.qtd||0),0);
    if(sold>item.qtd)fail('Ajuste primeiro as vendas vinculadas de '+item.produto+'.');
   }
   nextPallets=pallets(s,{...c,itens:items,palletQuantidadeAjustada:c.nfPalletsAplica===true?c.palletQuantidade:'',
    justificativaPallets:'Quantidade de paletes constante no documento original'},p,at);
   if(nextPallets.palletQuantidade===Number(c.palletQuantidade)){
    nextPallets.liberacaoPalletsFornecedor=c.liberacaoPalletsFornecedor;
    nextPallets.aprovacaoPallets=c.aprovacaoPallets;
   }
  }
  const snapshot=()=>({motoristaId:c.motoristaId,motorista:c.motorista,placas:c.placas,veiculoId:c.veiculoId,
   dataCarregamento:c.dataCarregamento,itens:arr(c,'itens').map(({produtoId,qtd})=>({produtoId,qtd})),
   pesoKg:c.pesoKg,ordemRevisadaEm:c.ordemRevisadaEm,ordemEnviadaEm:c.ordemEnviadaEm,protocolo:c.protocolo});
  const before=snapshot();
  if(changedQty){
   const total=items.reduce((sum,item)=>sum+item.qtd,0);
   Object.assign(c,nextPallets,{itensPedido:structuredClone(ordered),pesoPedidoKg:c.pesoPedidoKg||ordered.reduce((sum,item)=>sum+Number(item.pesoKg),0),
    qtdPedida:c.qtdPedida||ordered.reduce((sum,item)=>sum+Number(item.qtd),0),itens:items,pesoKg:weight,qtd:total,
    qtdSemDestino:c.destinoTipo==='GALPÃO'?0:Math.max(0,total-sales.reduce((sum,sale)=>sum+Number(sale.qtd||0),0))});
  }
  if(changedDriver){
   if(c.protocolo)c.protocoloHistorico=[...(c.protocoloHistorico||[]),{valor:c.protocolo,motoristaId:c.protocoloMotoristaId,substituidoEm:at}];
   Object.assign(c,{motoristaId:driver.id,motorista:driver.nome,motoristaSnapshot:driverSnapshot(driver),placas:plates,placa:plates[0],
    veiculoId:driver.veiculoId||'',vinculoFrotaId:driver.vinculoFrotaId||'',transportadoraNome:driver.transportadoraNome||'',
    protocolo:'',protocoloMotoristaId:'',protocoloDataReferencia:'',protocoloGeradoEm:''});
   if(c.modalidadeFrete==='FOB')for(const key of ['fretePorTon','freteValor','freteFonte','freteTarifaId','freteRegistradoEm','freteRegistradoPor','freteMotoristaId'])delete c[key];
  }else if(changedQty&&c.modalidadeFrete==='FOB'&&c.fretePorTon!=null)c.freteValor=cents(weight/1000*Number(c.fretePorTon));
  if(capacityDecision)c.confirmacaoCapacidade=capacityDecision;
  if(date)c.dataCarregamento=date;
  for(const job of arr(s,'comunicacoes').filter(j=>j.cargaId===c.id&&j.audience==='MOTORISTA'&&['QUEUED','BLOCKED','FAILED'].includes(j.state)))
   Object.assign(job,{state:'CANCELLED',reason:'CARREGAMENTO CORRIGIDO'});
  for(const doc of docs.filter(d=>d.categoria==='COMPROVANTE ENVIO MOTORISTA'||(changedDriver||changedQty)&&d.categoria==='COMPROVANTE FRETE')){
   doc.ordemAnterior=true;
   if(!doc.motoristaId&&before.motoristaId)doc.motoristaId=before.motoristaId;
  }
  for(const key of ['ordemMotoristaEnviada','ordemEnviadaEm','ordemDestinatario','ordemCanal','ordemDocumentoId','ordemMensagemId'])delete c[key];
  if(changedDriver&&c.numeroPedidoFornecedor)assignOrderProtocol(s,null,c,driver,at);
  const confirmed=Boolean((driver||c.modalidadeFrete==='CIF'&&before.ordemRevisadaEm)&&date&&c.numeroPedidoFornecedor&&!palletReleaseNeeded(c,s));
  c.ordemRevisadaEm=confirmed?at:null;
  c.ordemRevisadaPor=confirmed?p.nome:null;
  c.historicoOperacao=[...(c.historicoOperacao||[]),{id,at,actor:p.user_id,acao:'CORREÇÃO DO CARREGAMENTO DA OS',motivo:reason,antes:before,depois:snapshot()}];
  result={cargaId:c.id,revisao:loadingRevision(c),warning:'Correção de carregamento gravada na OS.'};
 }else if(b.action==='LOAD_SHIPMENT'){
  const c=load(),o=arr(s,'comprasFornecedor').find(o=>o.id===c.compraFornecedorId);
  if(c.finalizadaEm||c.ordemRevisadaEm||c.ordemMotoristaEnviada)fail('Revise a ordem já preparada ou enviada antes de alterar a expedição.');
  const reason=text(b.motivo,'motivo da expedição'),source=c.itensPedido||o?.itens||c.itens||[];
  if(!b.itens?.length||b.itens.length!==source.length)fail('Confira todos os produtos do pedido original.');
  const seen=new Set(),itens=b.itens.map(i=>{const old=source.find(x=>x.produtoId===i.produtoId);if(!old||seen.has(i.produtoId))fail('Produtos da expedição divergentes do pedido.');seen.add(i.produtoId);const qtd=integer(i.qtd,'Quantidade a expedir');if(qtd>Number(old.qtd))fail('A expedição não pode superar a quantidade pedida.');return {...old,qtd,pesoKg:qtd*num(old.pesoKg,'peso pedido')/Number(old.qtd),total:cents(qtd*Number(old.custoUnitario||0))};});
  const pesoKg=itens.reduce((a,i)=>a+i.pesoKg,0),m=operationDriver(b.motoristaId||c.motoristaId,pesoKg);confirmCapacity(m,pesoKg);
  for(const i of itens){if(arr(s,'vendas').filter(v=>(c.vendaIds||[]).includes(v.id)&&v.produtoId===i.produtoId).reduce((a,v)=>a+Number(v.qtd||0),0)>i.qtd)fail('Ajuste as vendas vinculadas para caber na expedição.');}
  const before=structuredClone(c.itens),pesoPedidoKg=c.pesoPedidoKg||source.reduce((a,i)=>a+Number(i.pesoKg),0),qtdPedida=c.qtdPedida||source.reduce((a,i)=>a+Number(i.qtd),0);
  Object.assign(c,{...pallets(s,{...c,itens,palletQuantidadeAjustada:'',justificativaPallets:''},p,at),itensPedido:structuredClone(source),pesoPedidoKg,qtdPedida,itens,pesoKg,qtd:itens.reduce((a,i)=>a+i.qtd,0),confirmacaoCapacidade:capacityDecision,qtdSemDestino:Math.max(0,itens.reduce((a,i)=>a+i.qtd,0)-arr(s,'vendas').filter(v=>(c.vendaIds||[]).includes(v.id)).reduce((a,v)=>a+Number(v.qtd||0),0))});
  c.historicoOperacao=[...(c.historicoOperacao||[]),{id,acao:'EXPEDICAO_SEPARADA_DO_PEDIDO',antes:before,depois:structuredClone(itens),motivo:reason,actor:p.user_id,at}];result={cargaId:c.id,pesoKg:c.pesoKg,qtd:c.qtd,pesoPedidoKg,qtdPedida};
 }else if(b.action==='LOAD_ADJUST'){
  const c=load(),o=arr(s,'comprasFornecedor').find(o=>o.id===c.compraFornecedorId);if(!o||c.finalizadaEm||c.ordemRevisadaEm||o.numeroPedidoFornecedor||o.envioComprovadoEm||arr(s,'comunicacoes').some(j=>j.compraFornecedorId===o.id&&['SENDING','SENT','DELIVERED','READ','UNCERTAIN'].includes(j.state))||arr(s,'documentos').some(d=>d.cargaId===c.id&&['XML NF','PDF NF'].includes(d.categoria)))fail('Compra enviada, confirmada ou faturada exige revisão com o fornecedor.');
  const reason=text(b.motivo,'motivo do ajuste');if(!b.itens?.length||b.itens.length!==o.itens.length||b.itens.some(i=>!o.itens.some(x=>x.produtoId===i.produtoId&&Number(i.qtd)<=x.qtd)))fail('Ajuste somente as quantidades dos produtos existentes.');const seen=new Set();const itens=b.itens.map(i=>{if(seen.has(i.produtoId))fail('Consolide os produtos.');seen.add(i.produtoId);const old=o.itens.find(x=>x.produtoId===i.produtoId),qtd=integer(i.qtd,'Quantidade ajustada'),price=num(old.custoUnitario,'custo original');return {...old,qtd,pesoKg:qtd*num(old.pesoKg,'peso original')/old.qtd,total:cents(qtd*price)};});for(const i of itens){const distributed=arr(s,'vendas').filter(v=>(c.vendaIds||[]).includes(v.id)&&v.produtoId===i.produtoId).reduce((a,v)=>a+Number(v.qtd),0);if(distributed>i.qtd)fail('Ajuste primeiro os pedidos dos clientes para caber na carga.');}const before=structuredClone(o.itens),pesoKg=itens.reduce((a,i)=>a+i.pesoKg,0);if(o.motoristaId)o.confirmacaoCapacidade=confirmCapacity(operationDriver(o.motoristaId,pesoKg),pesoKg);const updatedPallets=pallets(s,{...o,itens,palletQuantidadeAjustada:'',justificativaPallets:''},p,at),palletQuantidade=updatedPallets.palletQuantidade;Object.assign(o,{...updatedPallets,itens,pesoKg,qtd:itens.reduce((a,i)=>a+i.qtd,0),custoTotal:cents(itens.reduce((a,i)=>a+i.total,0)),palletQuantidade,pallets:palletQuantidade,status:'RASCUNHO — NÃO ENVIADO',espelhoConferido:null,revisao:(o.revisao||0)+1});Object.assign(c,{...updatedPallets,itens:structuredClone(itens),itensPedido:structuredClone(itens),pesoPedidoKg:pesoKg,qtdPedida:o.qtd,pesoKg,qtd:o.qtd,palletQuantidade,pallets:palletQuantidade});for(const j of arr(s,'comunicacoes').filter(j=>j.compraFornecedorId===o.id))j.state='CANCELLED';o.historico=[...(o.historico||[]),{id,acao:'AJUSTE DE QUANTIDADE',at,actor:p.user_id,motivo:reason}];c.ajustes=[...(c.ajustes||[]),{id,antes:before,depois:structuredClone(itens),motivo:reason,at,actor:p.user_id}];result={cargaId:c.id};
 }else if(b.action==='SUPPLIER_TERM'){
  if(!privileged(p)&&p.permissoes?.editarFornecedor!==true)fail('Seu perfil não pode alterar o prazo do fornecedor.');const f=byId(s,'fornecedores',b.fornecedorId,'Fornecedor');const term=text(b.pagamento,'prazo');if(!paymentDays(term).length)fail('Informe uma condição válida de pagamento.');f.prazosPagamento=paymentOptions([...(Array.isArray(f.prazosPagamento)?f.prazosPagamento:[f.prazosPagamento]),term]);s.pagamentos=registerSharedTerms(arr(s,'pagamentos'),[term]);result={id:f.id};
 }else if(b.action==='SUPPLIER_RECEIPT'){
  const o=purchase();if(o.modalidadeFrete!=='CIF'&&!isProvisionalCommercialOrder(s,o))o.confirmacaoCapacidade=confirmCapacity(operationDriver(o.motoristaId,o.pesoKg,true),o.pesoKg);if(o.envioComprovadoEm)fail('Envio já registrado para este pedido.');const recipient=text(b.destinatario,'destinatário');if(!['EMAIL','PORTAL'].includes(b.canal))fail('Selecione e-mail ou portal.');
  const d=arr(s,'documentos').find(d=>d.id===b.documentoId&&d.compraFornecedorId===o.id&&d.categoria==='COMPROVANTE ENVIO FORNECEDOR')||fail('Anexe o comprovante do envio ao pedido.');
  Object.assign(d,{validationStatus:'VALIDADO',conferente:p.nome,validadoEm:at});Object.assign(o,{status:'AGUARDANDO RETORNO DO FORNECEDOR',envioComprovadoEm:at,envioComprovadoPor:p.nome,canalEnvio:b.canal,destinatario:recipient,envioDocumentoId:d.id});const c=ensureLoad(s,o,id,at);d.cargaId=c.id;result={id:o.id,cargaId:c.id};
 }else if(b.action==='OFFICIAL_UNLINK'){
  if(!privileged(p))fail('Somente Master ou Administrador pode excluir o vínculo do número do fornecedor.');
  result=releaseOfficialNumber(s,{orderId:b.id,cargaId:b.cargaId,number:b.numeroPedidoFornecedor,reason:b.motivo,actor:p.user_id,at,id});
 }else if(b.action==='OFFICIAL_CONFIRM'){
  const o=purchase(),n=text(b.numeroPedidoFornecedor,'número oficial'),evidence=text(b.evidencia,'referência do documento ou retorno conferido');const prior=arr(s,'cargas').find(c=>c.id===o.cargaId||c.compraFornecedorId===o.id);if(prior?.finalizadaEm||prior?.status==='CANCELADA')fail('Carga encerrada ou cancelada.');if([o.numeroPedidoFornecedor,prior?.numeroPedidoFornecedor].some(v=>officialNumberKey(v)&&officialNumberKey(v)!==officialNumberKey(n)))fail('Exclua o vínculo anterior antes de alterar o número.');officialUnique(s,o.fornecedorId,n,prior?.id||o.cargaId,o.id);o.numeroPedidoFornecedor=n;o.evidenciaRetorno=evidence;o.confirmadoEm=at;o.confirmadoPor=p.nome;o.status='AGUARDANDO NOTAS FISCAIS';const c=ensureLoad(s,o,id,at);Object.assign(c,{numeroPedidoFornecedor:n,fase:'AGUARDANDO NOTAS FISCAIS',pedidoConfirmadoEm:at,pedidoConfirmadoPor:p.nome});result={id:o.id,cargaId:c.id};
 }else if(b.action==='SALE_CREATE'){
  if(b.vendaNaImplantacao===true){
   const carga=arr(s,'cargas').find(c=>c.id===b.osVendaId);
   if(external||!carga||pendingOSStage(carga)!=='implantacao'||carga.destinoTipo==='GALPÃO'){
    fail('Abra uma OS para venda na etapa de Implantação.');
   }
  }
  if(b.osVendaId&&!external)checkLoadSaleProducts(s,b.osVendaId,b.itens);
  const customer=byId(s,'clientes',b.clienteId,'Cliente'),seller=external?{id:external.vendedorId||'',nome:external.vendedorNome||external.vendedor||'VENDEDOR EXTERNO'}:byId(s,'usuarios',b.vendedorId,'Vendedor');if(!b.itens?.length)fail('Inclua produtos.');if(!['PIX','DINHEIRO','TRANSFERÊNCIA','CARTÃO','BOLETO','A PRAZO'].includes(b.formaPagamento))fail('Selecione o recebimento.');const prazo=text(b.condicaoPagamento,'condição de pagamento'),destino=text(b.destino,'endereço ou obra'),rate=num(b.fretePorTon||0,'frete por tonelada',true);const group=id,number=next(s,'nextVendaSeq',`VEN-${at.slice(0,4)}-`,'vendas','numeroVenda');
  const rows=b.itens.map((i,index)=>{const prod=byId(s,'produtos',i.produtoId,'Produto');if(norm(i.marca)!==norm(prod.marca)||!prod.marca)fail('Selecione a marca antes do produto.');if(!isResaleProduct(prod))fail('Produto não classificado para revenda.');const qtd=integer(i.qtd,'Quantidade'),price=num(i.precoUnitario,'preço unitário'),expected=salePrice(s,customer.id,prod.id,b.osVendaId);if((expected<=0||cents(price)!==cents(expected))&&!privileged(p)&&p.permissoes?.editarPreco!==true)fail('Preço diferente do cadastro exige autorização.');const pesoKg=qtd*num(prod.pesoKg,'peso cadastrado');return {id:`${id}-${index}`,grupoPedidoId:group,numeroVenda:number,...customerPurchaseOrder(b.ordemCompraCliente,i.itemOrdemCompraCliente),clienteId:customer.id,cliente:customer.nome,clienteEmail:customer.email||'',clienteWhatsapp:customer.whatsapp||customer.telefone||'',vendedorId:seller.id,vendedorNome:seller.nome,produtoId:prod.id,produto:prod.nome,marca:prod.marca,unidadeMedida:prod.unidadeMedida||prod.unidade||'sacos',qtd,pesoKg,precoUnitario:price,totalVenda:cents(qtd*price),fretePorTon:rate,freteValor:cents(pesoKg/1000*rate),freteIncluso:!!b.freteIncluso,totalGeral:cents(qtd*price+(b.freteIncluso?0:pesoKg/1000*rate)),formaPagamento:b.formaPagamento,condicaoPagamento:prazo,destino,status:'APROVADO',origemComercial:'VR',workflowInterno:true,destinoPainel:'AGUARDANDO ROTEAMENTO',criadoEm:at,dataOperacao:at.slice(0,10)};});
  if(['BOLETO','A PRAZO'].includes(b.formaPagamento)){const total=rows.reduce((a,v)=>a+v.totalGeral,0),used=arr(s,'contasReceber').filter(x=>x.clienteId===customer.id&&!/LIQUIDADO|PAGO|RECEBIDO/.test(norm(x.status))).reduce((a,x)=>a+Number(x.saldoAberto??x.valor??0),0)+arr(s,'vendas').filter(v=>v.clienteId===customer.id&&!['CANCELADA','ENTREGUE'].includes(v.status)&&['BOLETO','A PRAZO'].includes(v.formaPagamento)&&!arr(s,'contasReceber').some(t=>t.vendaId===v.id)).reduce((a,v)=>a+Number(v.totalGeral||v.totalVenda||Number(v.qtd)*Number(v.precoUnitario)),0);const minimum=cents(used+total);
  const currentLimit=Number(customer.limiteCredito||0);
  if(b.novoLimiteCredito!=null){
   if(p.perfil!=='MASTER'||external)fail('Somente o MASTER pode alterar o limite de crédito.');
   const limit=cents(num(b.novoLimiteCredito,'novo limite de crédito'));
   if(limit<minimum)fail('Limite insuficiente. Mínimo para esta venda: R$ '+minimum.toFixed(2)+'.');
   customer.limiteCredito=limit;
   customer.historicoLimiteCredito=[...(customer.historicoLimiteCredito||[]),{at,actor:p.user_id,anterior:currentLimit,novo:limit,vendaId:group}];
   if(creditRequest)Object.assign(creditRequest,{status:'APROVADA',aprovadaEm:at,aprovadaPor:p.user_id,vendaId:group});
  }else if(total>Math.max(0,currentLimit-used)){
   if(b.solicitarCredito!==true||external)fail('Pedido excede o crédito disponível do cliente.');
   if(salePaymentDocuments(b.documentosPagamento).length)fail('Anexe os pagamentos à venda após a aprovação do crédito, ou retire os arquivos selecionados para solicitar a aprovação agora.');
   const fields=['clienteId','vendedorId','destino','fretePorTon','freteIncluso','formaPagamento','condicaoPagamento','ordemCompraCliente','osVendaId','vendaNaImplantacao'];
   const venda=Object.fromEntries(fields.filter(field=>b[field]!==undefined).map(field=>[field,b[field]]));
   venda.itens=b.itens.map(({produtoId,marca,qtd,precoUnitario,itemOrdemCompraCliente})=>({produtoId,marca,qtd,precoUnitario,...(itemOrdemCompraCliente===undefined?{}:{itemOrdemCompraCliente})}));
   const existing=arr(s,'solicitacoesCredito').find(r=>r.status==='PENDENTE'&&r.solicitante===p.user_id&&JSON.stringify(r.venda)===JSON.stringify(venda));
   if(existing)return {state:original,result:{creditRequested:true,id:existing.id},replayed:true};
   return {state:{...original,solicitacoesCredito:[...arr(original,'solicitacoesCredito'),{id,status:'PENDENTE',cliente:customer.nome,solicitante:p.user_id,at,minimum,venda}]},result:{creditRequested:true,id},replayed:false};
  }
 }
  if(external){rows.forEach(v=>Object.assign(v,{origemComercial:'VX',vendaExternaId:external.id}));Object.assign(external,{status:'EM ATENDIMENTO',vendaInternaId:group,destinoPainel:'CARGA DIRETA',aprovadaEm:at,aprovadaPor:p.user_id});}s.vendas=[...arr(s,'vendas'),...rows];if(b.osVendaId&&!external){const c=arr(s,'cargas').find(c=>c.id===b.osVendaId);if(c&&(c.destinacaoExclusiva||b.vendaNaImplantacao===true))linkSales(s,c,[group]);}queueCustomer(s,rows,'PEDIDO',id,at);result={id:group,numero:number};
  const documents=salePaymentDocuments(b.documentosPagamento);
  for(const [index,doc] of documents.entries()){
   const docId=id+'-pagamento-'+index;
   const added=applyWorkflow(s,{action:'DOCUMENT_ADD',requestId:docId,cargaId:b.osVendaId,vendaId:group,
    categoria:doc.categoria,path:doc.path,hash:doc.hash,filename:doc.filename},p,{id:docId,at});
   s=added.state;
  }
 }else if(b.action==='CIF_DRIVER_UPDATE'){
  const c=load();
  if(c.modalidadeFrete!=='CIF'||c.finalizadaEm||c.fretePublicadaId)fail('Registro disponível para carga CIF em andamento.');
  const driver=byId(s,'motoristas',b.motoristaId,'Motorista');
  if(driver.ativo===false||driver.bloqueadoGestor||/INATIVO|BLOQUEAD|RECUSAD|REPROVAD/.test(norm(driver.statusCadastro)))fail('Motorista indisponível.');
  const linked=b.internalFleetVehicle?.motoristaId===driver.id?b.internalFleetVehicle:null;
  const m=linked?{...driver,...linkedTransport(linked)}:driver;
  const placas=[m.placa1,m.placa2,m.placa3,m.placa4].filter(Boolean);
  const changed=c.motoristaId!==m.id||c.motorista!==m.nome||String(c.veiculoId||'')!==String(m.veiculoId||'')||String(c.vinculoFrotaId||'')!==String(m.vinculoFrotaId||'')||
   JSON.stringify(c.placas||[])!==JSON.stringify(placas);
  const jobs=arr(s,'comunicacoes').filter(j=>j.cargaId===c.id&&j.kind==='ORDEM_MOTORISTA');
  if(changed&&jobs.some(j=>['SENDING','UNCERTAIN'].includes(j.state)))fail('Confira o envio em andamento antes de trocar o motorista.');
  if(b.conferir===true){
   if(changed)fail('Salve o motorista e as placas antes de enviar.');
   if(!c.numeroPedidoFornecedor)fail('Registre primeiro o número oficial do pedido do fornecedor.');
   if(palletReleaseNeeded(c,s))fail('Carregamento bloqueado: registre a liberação de pallets pelo fornecedor.');
   const date=text(b.dataCarregamento||c.dataCarregamento,'data do carregamento');
   const parsed=Date.parse(date+'T12:00:00Z');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed)||new Date(parsed).toISOString().slice(0,10)!==date)fail('Data inválida.');
   if(c.ordemRevisadaEm&&date===c.dataCarregamento){result={id:c.id,cargaId:c.id};}
   else{
    const approved=operationDriver(m.id,c.pesoKg);
    confirmCapacity(approved,c.pesoKg);
    assignOrderProtocol(s,null,c,m,at);
    Object.assign(c,{dataCarregamento:date,motoristaSnapshot:driverSnapshot(approved),confirmacaoCapacidade:capacityDecision,ordemRevisadaEm:at,ordemRevisadaPor:p.nome});
    result={id:c.id,cargaId:c.id};
   }
  }else{
   if(changed){
    const antes={motoristaId:c.motoristaId,motorista:c.motorista,veiculoId:c.veiculoId,placas:c.placas};
    if(c.protocolo)c.protocoloHistorico=[...(c.protocoloHistorico||[]),{valor:c.protocolo,motoristaId:c.protocoloMotoristaId,substituidoEm:at}];
    Object.assign(c,{motoristaId:m.id,motorista:m.nome,motoristaSnapshot:driverSnapshot(m),
     veiculoId:m.veiculoId||'',vinculoFrotaId:m.vinculoFrotaId||'',transportadoraNome:m.transportadoraNome||'',
     placas,placa:placas[0]||'',ordemRevisadaEm:null,ordemRevisadaPor:null,confirmacaoCapacidade:null,
     ordemEnviadaEm:null,ordemMotoristaEnviada:false,protocolo:'',protocoloMotoristaId:'',protocoloGeradoEm:'',protocoloDataReferencia:''});
    c.historicoOperacao=[...(c.historicoOperacao||[]),{id,at,actor:p.user_id,antes,depois:{motoristaId:m.id,motorista:m.nome,placas}}];
    for(const j of jobs.filter(j=>['QUEUED','BLOCKED','FAILED'].includes(j.state)))
     Object.assign(j,{state:'CANCELLED',reason:'MOTORISTA OU PLACAS ATUALIZADOS'});
   }
   result={id:c.id,cargaId:c.id,warning:'Motorista registrado na OS.'};
  }
 }else if(b.action==='LOAD_ASSIGN'){
  const c=load(),troca=b.revisarMotorista===true;
  if(c.finalizadaEm||c.fretePublicadaId||c.ordemEnviadaEm&&!troca)fail('Carga já enviada ou finalizada: revise a operação antes de alterar motorista e condições.');
  if(troca){
   if(arr(s,'comunicacoes').some(j=>(j.cargaId===c.id||j.compraFornecedorId===c.compraFornecedorId)&&['SENDING','UNCERTAIN'].includes(j.state)))fail('Confira o envio em andamento antes de trocar o motorista.');
   if(arr(s,'documentos').some(d=>d.cargaId===c.id&&d.categoria==='COMPROVANTE FRETE'&&d.validationStatus==='VALIDADO'))fail('O frete deste motorista já foi validado. Revise o pagamento antes de trocar o motorista.');
   b={...b,fornecedorId:c.fornecedorId,modalidadeFrete:c.modalidadeFrete,origem:c.localCarregamento||c.origem,destino:c.destino,regraPallets:c.regraPallets,palletQuantidadeAjustada:c.palletQuantidade,justificativaPallets:c.justificativaPallets||'',codigoClienteFornecedor:undefined};
  }
  const f=byId(s,'fornecedores',b.fornecedorId,'Fornecedor'),o=arr(s,'comprasFornecedor').find(o=>o.id===c.compraFornecedorId);
  if(c.fornecedorId&&c.fornecedorId!==f.id)fail('Fornecedor diferente do pedido: revise a compra antes de alterar.');
  if(!troca&&o&&supplierWasSent(s,o))fail('Pedido já enviado ao fornecedor: confirme a revisão antes de alterar motorista e condições.');
  if(b.prepararCadastro===true){
   const m=arr(s,'motoristas').find(x=>x.id===b.motoristaId);
   if(!m?.cadastroAdministrativoLiberado||m.documentosConferidos===true||m.bloqueadoGestor===true||/INATIVO|BLOQUEAD|RECUSAD|REPROVADO/.test(norm(m.statusCadastro)))fail('Motorista indisponível para preparação cadastral.');
   if(arr(s,'comunicacoes').some(j=>(j.cargaId===c.id||o&&j.compraFornecedorId===o.id)&&['SENDING','UNCERTAIN'].includes(j.state)))fail('Confira o envio em andamento antes de alterar motorista.');
   if(!troca&&arr(s,'documentos').some(d=>d.cargaId===c.id&&d.validationStatus==='VALIDADO'&&['XML NF','PDF NF','COMPROVANTE FRETE'].includes(d.categoria)))fail('Carga com documento fiscal ou frete validado: revise antes de trocar o motorista.');
   const before={motoristaId:c.motoristaId,motorista:c.motorista,placas:c.placas,veiculoId:c.veiculoId};
   const history=[...(c.protocoloHistorico||[])];if(c.protocolo)history.push({valor:c.protocolo,motoristaId:c.protocoloMotoristaId,substituidoEm:at});
   const fields={motoristaId:m.id,motorista:m.nome,motoristaSnapshot:driverSnapshot({id:m.id,nome:m.nome,cpf:m.cpf,telefone:m.telefone}),veiculoId:'',vinculoFrotaId:'',transportadoraNome:'',placas:[],placa:'',proprietario:'',confirmacaoCapacidade:null,protocolo:'',protocoloMotoristaId:'',protocoloDataReferencia:'',protocoloGeradoEm:'',protocoloHistorico:history};
   Object.assign(c,fields,{ordemRevisadaEm:null,ordemRevisadaPor:null,fase:'MOTORISTA PREVISTO — DOCUMENTOS A CONFERIR'});
   c.historicoOperacao=[...(c.historicoOperacao||[]),{id,at,actor:p.user_id,antes:before,depois:{motoristaId:m.id,preparacaoCadastral:true}}];
   if(o){Object.assign(o,structuredClone(fields),{espelhoConferido:null,revisao:(o.revisao||0)+1});o.historico=[...(o.historico||[]),{id,at,actor:p.user_id,acao:'MOTORISTA PREVISTO — DOCUMENTOS A CONFERIR'}];}
   for(const j of arr(s,'comunicacoes').filter(j=>(j.cargaId===c.id||o&&j.compraFornecedorId===o.id)&&['QUEUED','BLOCKED','FAILED'].includes(j.state)&&['FORNECEDOR','MOTORISTA'].includes(j.audience)))Object.assign(j,{state:'CANCELLED',reason:'MOTORISTA ATUALIZADO'});
   result={cargaId:c.id,warning:'Motorista previsto salvo. Confira os documentos e o veículo antes de emitir a ordem.'};
  }else{
  const cargoFreight=o?.modalidadeFrete||c.modalidadeFrete||requireSupplierFreightMode(f);
  assertFreightSnapshot(b.modalidadeFrete,cargoFreight);
  const origin=text(b.origem,'local de carregamento');if(norm(origin)!==norm(c.localCarregamento||c.origem))assertSupplierExpedition(s,f.id,origin);if(norm(origin)!==norm(c.localCarregamento||c.origem)&&(c.itens||[]).some(i=>supplierLocationPrices(s,f.id,i.produtoId).length))fail('A expedição altera o custo: revise o pedido ao fornecedor antes de alterar o local da carga.');const destination=text(b.destino||c.destino,'destino'),m=operationDriver(b.motoristaId,c.pesoKg);
  confirmCapacity(m,c.pesoKg);
  const nextPallets=pallets(s,{...b,itens:c.itens},p,at);
  const unchangedPallets=c.regraPallets===nextPallets.regraPallets&&Number(c.palletQuantidade)===nextPallets.palletQuantidade;
  if(unchangedPallets){nextPallets.liberacaoPalletsFornecedor=c.liberacaoPalletsFornecedor||null;nextPallets.aprovacaoPallets=c.aprovacaoPallets||null;}
  if(arr(s,'documentos').some(d=>d.cargaId===c.id&&d.validationStatus==='VALIDADO'&&['XML NF','PDF NF','COMPROVANTE FRETE'].includes(d.categoria))&&(cargoFreight!==c.modalidadeFrete||!unchangedPallets))fail('Nota fiscal ou pagamento validado: revise os documentos antes de alterar frete ou pallets.');
  const buyer=byId(s,'unidades',c.unidadeId,'Unidade');const code=requireSupplierBuyerCode(f,buyer);if(b.codigoClienteFornecedor!==undefined&&String(b.codigoClienteFornecedor).trim()!==code)fail('O código deve corresponder ao CNPJ comprador. Corrija no cadastro do fornecedor.');

  const before={motoristaId:c.motoristaId,modalidadeFrete:c.modalidadeFrete,origem:c.localCarregamento||c.origem,regraPallets:c.regraPallets,palletQuantidade:c.palletQuantidade};
  const fields={...nextPallets,codigoFornecedor:code,fornecedorId:f.id,fornecedor:f.nome,fornecedorSnapshot:supplierSnapshot(f,buyer),cnpjComprador:buyerCnpj(buyer),motoristaId:m.id,motorista:m.nome,veiculoId:m.veiculoId||'',vinculoFrotaId:m.vinculoFrotaId||'',transportadoraNome:m.transportadoraNome||'',motoristaSnapshot:driverSnapshot(m),confirmacaoCapacidade:capacityDecision,placas:[m.placa1,m.placa2,m.placa3,m.placa4].filter(Boolean),placa:m.placa1,modalidadeFrete:cargoFreight,origem:origin,localCarregamento:origin,destino:destination,nfPalletsAplica:nextPallets.regraPallets!==PALLETS[1]};
  Object.assign(c,fields);if(c.modalidadeFrete==='CIF')Object.assign(c,{fretePorTon:0,freteValor:0,freteFonte:'COMBINADO',freteTarifaId:null});else if(before.modalidadeFrete==='CIF'){delete c.fretePorTon;delete c.freteValor;delete c.freteFonte;delete c.freteTarifaId;}
  c.ordemRevisadaEm=null;c.ordemRevisadaPor=null;c.fase='MOTORISTA E CONDIÇÕES DEFINIDOS — CONFERIR ORDEM';c.historicoOperacao=[...(c.historicoOperacao||[]),{id,at,actor:p.user_id,antes:before,depois:{motoristaId:m.id,modalidadeFrete:c.modalidadeFrete,origem:origin,regraPallets:c.regraPallets,palletQuantidade:c.palletQuantidade}}];
  if(o){Object.assign(o,fields,{espelhoConferido:null,revisao:(o.revisao||0)+1});o.historico=[...(o.historico||[]),{id,at,actor:p.user_id,acao:'MOTORISTA E CONDIÇÕES DEFINIDOS'}];for(const j of arr(s,'comunicacoes').filter(j=>j.compraFornecedorId===o.id&&['QUEUED','BLOCKED','FAILED'].includes(j.state)))Object.assign(j,{state:'CANCELLED',reason:'MOTORISTA OU CONDIÇÕES ATUALIZADOS'});}
  assignOrderProtocol(s,o,c,m,at);result={cargaId:c.id,codigoFornecedor:code,protocolo:c.protocolo};
  }
 }else if(b.action==='LOADING_SAVE'){
  const f=byId(s,'fornecedores',b.fornecedorId,'Fornecedor'),n=text(b.numeroPedidoFornecedor,'número oficial');const existing=arr(s,'cargas').filter(c=>c.status!=='CANCELADA'&&c.fornecedorId===f.id&&(b.cargaId?c.id===b.cargaId&&(!c.numeroPedidoFornecedor||norm(c.numeroPedidoFornecedor)===norm(n)):norm(c.numeroPedidoFornecedor)===norm(n)));if(existing.length>1)fail('Há múltiplas cargas para este número. Solicite conferência.');let c=existing[0];if(b.cargaId&&c?.id!==b.cargaId)fail('Pedido não corresponde à carga selecionada.');if(c?.finalizadaEm)fail('Carga já finalizada.');if(c&&(c.fretePublicadaId||c.ordemEnviadaEm)&&b.motoristaId!==c.motoristaId)fail('Ordem já enviada: revise o vínculo antes de alterar o motorista.');
  assertFreightSnapshot(b.modalidadeFrete,c?.modalidadeFrete||requireSupplierFreightMode(f));
  text(b.evidencia,'documento ou retorno conferido');
  const date=text(b.dataCarregamento,'data');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)fail('Data inválida.');
  if(!c){officialUnique(s,f.id,n);const u=byId(s,'unidades',b.unidadeId,'Unidade');assertVotorantimBuyer(f.id,u);if(!supplierTerms(s,f.id).some(t=>paymentKey(t)===paymentKey(b.pagamento)))fail('Cadastre o prazo do fornecedor.');const itens=purchaseItems(s,b,p,at);const o={id:id+'-compra',fornecedorId:f.id,fornecedor:f.nome,itens,pesoKg:itens.reduce((a,i)=>a+i.pesoKg,0),unidadeId:u.id,unidade:u.nome,origem:text(b.origem,'origem'),destino:text(b.destino,'destino'),destinoTipo:b.destinoTipo,pagamento:paymentLabel(b.pagamento),...paymentSchedule(b.pagamento,at),modalidadeFrete:requireSupplierFreightMode(f),numeroPedidoFornecedor:n,...pallets(s,b,p,at),nfPalletsAplica:b.regraPallets!==PALLETS[1]};if(!['GALPÃO','VENDA DIRETA','A DEFINIR'].includes(o.destinoTipo)||!['FOB','CIF'].includes(o.modalidadeFrete))fail('Selecione destino e modalidade.');o.motoristaSnapshot=null;o.codigoFornecedor=requireSupplierBuyerCode(f,u);o.cnpjComprador=buyerCnpj(u);o.fornecedorSnapshot=supplierSnapshot(f,u);o.modalidadeCompra=b.modalidadeCompra||'PADRAO';c=ensureLoad(s,o,id,at);c.responsavelPedido=purchaseResponsible(p);c.pedidoExterno=true;}
  if(b.modalidadeFrete&&b.modalidadeFrete!==c.modalidadeFrete||b.origem&&b.origem!==(c.localCarregamento||c.origem))fail('Salve primeiro o motorista e as condições desta carga.');const linkedOrder=arr(s,'comprasFornecedor').find(o=>o.id===c.compraFornecedorId||o.cargaId===c.id);if(linkedOrder?.numeroPedidoFornecedor&&officialNumberKey(linkedOrder.numeroPedidoFornecedor)!==officialNumberKey(n))fail('Exclua o vínculo anterior antes de alterar o número.');officialUnique(s,f.id,n,c.id,linkedOrder?.id);c.numeroPedidoFornecedor=n;if(linkedOrder)linkedOrder.numeroPedidoFornecedor=n;c.codigoFornecedor=requireSupplierBuyerCode(f,byId(s,'unidades',c.unidadeId,'Unidade'));c.cnpjComprador=buyerCnpj(byId(s,'unidades',c.unidadeId,'Unidade'));c.fornecedorSnapshot=supplierSnapshot(f,byId(s,'unidades',c.unidadeId,'Unidade'));if(palletReleaseNeeded(c,s))fail('Carregamento bloqueado: registre a liberação de pallets pelo fornecedor.');const m=operationDriver(b.motoristaId,c.pesoKg);confirmCapacity(m,c.pesoKg);Object.assign(c,{confirmacaoCapacidade:capacityDecision,motoristaSnapshot:driverSnapshot(m),motoristaId:m.id,motorista:m.nome,veiculoId:m.veiculoId||'',vinculoFrotaId:m.vinculoFrotaId||'',transportadoraNome:m.transportadoraNome||'',placas:[m.placa1,m.placa2,m.placa3,m.placa4].filter(Boolean),placa:m.placa1,dataCarregamento:date,evidenciaPedido:b.evidencia,origemPreenchimento:b.origemPreenchimento||'MANUAL',ordemRevisadaEm:at,ordemRevisadaPor:p.nome,fase:'ORDEM PREPARADA — ENVIO PENDENTE'});if(c.modalidadeFrete==='CIF')Object.assign(c,{fretePorTon:0,freteValor:0});assignOrderProtocol(s,arr(s,'comprasFornecedor').find(o=>o.id===c.compraFornecedorId),c,m,at);queueLoading(s,c,id,at);result={id:c.id,cargaId:c.id,protocolo:c.protocolo};
 }else if(b.action==='CUSTOMER_FREIGHT_PROPOSAL'){
  if(!privileged(p)&&p.permissoes?.editarFrete!==true)fail('Sem autorização para registrar a proposta de frete.');
  const c=load();
  if(c.finalizadaEm||c.etapasConcluidas?.protocolo)fail('A OS está encerrada para novas propostas.');
  if(c.motoristaId!==b.motoristaId)fail('O motorista da OS mudou. Reabra a ficha.');
  const sales=arr(s,'vendas').filter(v=>(v.grupoPedidoId||v.id)===b.vendaId);
  if(!sales.length||sales.some(v=>!v.clienteId||v.clienteId!==sales[0].clienteId||v.excluidaEm||
   /CANCELAD|ANULAD|REPROVAD|EXCLUI/.test(norm(v.status))||
   (v.cargaId?v.cargaId!==c.id:!(c.vendaIds||[]).includes(v.id)&&!(c.vendaIds||[]).includes(b.vendaId)))){
   fail('Selecione uma venda ativa da própria OS.');
  }
  if(c.fretePropostasCliente?.[b.vendaId]?.taxa!==b.anterior)fail('A proposta foi atualizada. Reabra a OS antes de salvar.');
  const taxa=cents(num(b.taxa,'frete proposto por tonelada',true));
  if(taxa>1000000)fail('Confira o valor proposto por tonelada.');
  const pesoKg=sales.reduce((sum,v)=>sum+Number(v.pesoKg||0),0);
  if(!Number.isFinite(pesoKg)||pesoKg<=0)fail('Confira o peso dos produtos desta venda.');
  c.fretePropostasCliente={...c.fretePropostasCliente,[b.vendaId]:{
   taxa,pesoKg,total:cents(taxa*pesoKg/1000),clienteId:sales[0].clienteId,at,autor:p.user_id
  }};
  result={cargaId:c.id,vendaId:b.vendaId};
 }else if(b.action==='FREIGHT_AGREEMENT'){
  if(!privileged(p)&&p.permissoes?.editarFrete!==true)fail('Sem autorização para registrar o frete interno.');
  const c=load();
  if(b.motoristaEsperado&&b.motoristaEsperado!==c.motoristaId)fail('O motorista da OS mudou. Reabra a ficha.');
  if(c.finalizadaEm||c.etapasConcluidas?.protocolo||c.modalidadeFrete!=='FOB'||!c.motoristaId)fail('Selecione motorista para uma carga FOB em andamento.');
  if(arr(s,'documentos').some(d=>d.cargaId===c.id&&d.categoria==='COMPROVANTE FRETE'&&d.validationStatus==='VALIDADO'))fail('Frete com comprovante validado exige revisão financeira.');
  saveAgreedFreight(c,b.fretePorTon,{id,at,userId:p.user_id});result={cargaId:c.id};
 }else if(b.action==='FREIGHT_SAVE'){
  if(!privileged(p)&&p.permissoes?.editarFrete!==true)fail('Sem autorização para registrar o frete interno.');
  const c=load();if(!c.ordemRevisadaEm||!c.numeroPedidoFornecedor)fail('Prepare a ordem antes da etapa financeira.');if(c.finalizadaEm)fail('Carga já finalizada.');
  if(arr(s,'documentos').some(d=>d.cargaId===c.id&&d.categoria==='COMPROVANTE FRETE'&&d.validationStatus==='VALIDADO'))fail('Frete com comprovante validado exige revisão financeira.');
  if(b.fretePorTon==null||String(b.fretePorTon).trim()==='')fail('Informe o valor combinado ou uma sugestão válida.');
  const rate=c.modalidadeFrete==='CIF'?0:num(b.fretePorTon,'frete por tonelada',true),before={fretePorTon:c.fretePorTon,freteValor:c.freteValor};
  Object.assign(c,{fretePorTon:rate,freteValor:cents(c.pesoKg/1000*rate),freteFonte:b.freteFonte||'COMBINADO',freteTarifaId:b.freteTarifaId||null,freteRegistradoEm:at,freteRegistradoPor:p.user_id,freteMotoristaId:c.motoristaId});
  c.historicoFinanceiro=[...(c.historicoFinanceiro||[]),{id,at,actor:p.user_id,antes:before,fretePorTon:rate,freteValor:c.freteValor}];result={cargaId:c.id};
 }else if(b.action==='DRIVER_SEND'){
  const c=load(),j=queueDriverOrder(s,c,at,id);result={cargaId:c.id,jobIds:[j.id],state:j.state};
 }else if(b.action==='LOAD_DESTINATION'){
  const c=load(),o=arr(s,'comprasFornecedor').find(x=>x.id===c.compraFornecedorId||x.cargaId===c.id);
  if(c.finalizadaEm||c.estoqueConsolidado)fail('O destino está encerrado após o fechamento ou a entrada em estoque.');
  if(!['GALPÃO','VENDA DIRETA','A DEFINIR'].includes(b.destinoTipo))fail('Selecione um destino válido.');
  const linked=arr(s,'vendas').filter(v=>(v.cargaId===c.id||(c.vendaIds||[]).includes(v.id))&&!v.excluidaEm&&!/CANCELAD|REPROVAD/.test(norm(v.status)));
  if(b.destinoTipo!=='VENDA DIRETA'&&linked.length)fail('Desvincule as vendas antes de destinar a carga integralmente à unidade.');
  const buyer=arr(s,'unidades').find(u=>u.id===(c.unidadeId||o?.unidadeId)&&u.ativo!==false);
  if(!buyer)fail('Unidade compradora não localizada.');
  // Older clients still present the fixed Caldas Novas option and omit the address.
  const legacyWarehouse=b.destinoTipo==='GALPÃO'&&b.destino===undefined;
  const warehouse=legacyWarehouse?arr(s,'unidades').find(u=>buyerCnpj(u)==='49832961000232'&&u.ativo!==false):buyer;
  if(!warehouse)fail('Unidade de Caldas Novas não localizada.');
  const informed=String(b.destino??'').trim();
  const recommended=(b.destinoTipo==='VENDA DIRETA'&&clientDestinations(linked))||(legacyWarehouse?'GALPÃO DE CALDAS NOVAS':buyer.nome);
  const next={destinacaoExclusiva:true,destinoTipo:b.destinoTipo,destino:text(informed||recommended,'destino'),
   destinoEnderecoEditado:!!informed&&informed!==recommended,destinoEstoqueUnidadeId:b.destinoTipo==='GALPÃO'?warehouse.id:'',
   qtdSemDestino:b.destinoTipo==='GALPÃO'?0:Number(c.qtd||0)-linked.reduce((a,v)=>a+Number(v.qtd),0)};
  const before={destino:c.destino,destinoTipo:c.destinoTipo};
  const notices=arr(s,'comunicacoes').filter(j=>j.cargaId===c.id&&j.audience==='MOTORISTA');
  if(notices.some(j=>['SENDING','UNCERTAIN'].includes(j.state)))fail('Confira o envio da ordem em andamento antes de mudar o destino.');
  for(const j of notices.filter(j=>['QUEUED','BLOCKED','FAILED'].includes(j.state)))Object.assign(j,{state:'CANCELLED',reason:'DESTINO ALTERADO'});
  Object.assign(c,next,{ordemRevisadaEm:null,ordemRevisadaPor:null});
  if(c.destinoTipo!=='VENDA DIRETA')Object.assign(c,{clienteDestinoId:'',clientesDestinoIds:[]});
  if(o)Object.assign(o,{destinacaoExclusiva:true,destino:c.destino,destinoTipo:c.destinoTipo,
   clienteDestinoId:c.clienteDestinoId||'',clientesDestinoIds:[...(c.clientesDestinoIds??[c.clienteDestinoId].filter(Boolean))]});
  c.historicoOperacao=[...(c.historicoOperacao||[]),{id,at,actor:p.user_id,acao:'ALTERAÇÃO DE DESTINO',antes:before,depois:{destino:c.destino,destinoTipo:c.destinoTipo}}];
  result={cargaId:c.id,warning:c.ordemMotoristaEnviada||c.ordemEnviadaEm||c.fretePublicadaId?'Destino atualizado. Confira a ordem já enviada antes de prosseguir.':undefined};
 }else if(b.action==='WAREHOUSE_RECEIPT'){
  const c=load();if(!privileged(p)&&p.permissoes?.incorporarEstoque!==true&&p.permissoes?.estoque!==true&&p.permissoes?.['ESTOQUE']?.editar!==true)fail('Sem autorização para movimentar estoque.');
  if(!c.destinacaoExclusiva||c.destinoTipo!=='GALPÃO'||!c.destinoEstoqueUnidadeId)fail('Recebimento exclusivo na unidade de destino da carga.');
  if(arr(s,'vendas').some(v=>(v.cargaId===c.id||(c.vendaIds||[]).includes(v.id))&&!/CANCELAD/.test(norm(v.status))))fail('Carga com clientes vinculados.');
  if(c.estoqueConsolidado||arr(s,'estoqueMov').some(m=>m.cargaId===c.id||m.referencia===c.codigo&&String(m.tipo).startsWith('ENTRADA')))fail('Entrada já registrada; confira o estoque.');
  if(typeof b.importar!=='boolean')fail('Informe sim ou não.');
  c.recebimentoGalpao={importar:b.importar,at,actor:p.user_id};
  if(b.importar){if(b.recebimentoIntegral!==true)fail('Confirme o recebimento físico integral.');
   const o=arr(s,'comprasFornecedor').find(x=>x.id===c.compraFornecedorId),nf=c.nfPreenchimento||o?.nfPreenchimento;
   if(!supplierInvoiceReady(arr(s,'documentos'),c,nf))fail('Importe e valide o PDF e o XML desta OS antes de incorporar estoque.');
   const unit=byId(s,'unidades',c.destinoEstoqueUnidadeId,'Unidade do galpão');if(unit.ativo===false)fail('Unidade de destino inativa.');
   if(arr(s,'estoqueMov').some(m=>m.chaveNfe===nf.chave))fail('NF já incorporada ao estoque.');
   if(nf.itens.length!==c.itens.length||nf.itens.some(i=>!c.itens.some(x=>x.produtoId===i.produtoId&&Number(x.qtd)===Number(i.qtd))))fail('Concilie integralmente os produtos e quantidades antes da entrada.');
   s.estoqueMov=[...arr(s,'estoqueMov'),...nf.itens.map((i,index)=>({id:id+'-'+index,cargaId:c.id,chaveNfe:nf.chave,produtoId:i.produtoId,produto:i.produto,marca:i.marca,unidade:unit.nome,unidadeId:unit.id,tipo:'ENTRADA - COMPRA FORTE / CARGA',qtd:i.qtd,quantidade:i.qtd,custoUnitario:i.totalFiscalCentavos/100/i.qtd,data:at.slice(0,10),dataHora:at,criadoEm:at,usuario:p.nome,origem:'RECEBIMENTO INTEGRAL GALPÃO',referencia:c.codigo}))];c.estoqueConsolidado=true;c.estoqueImportadoEm=at;
  }result={cargaId:c.id,importado:b.importar};
 }else if(b.action==='SALE_LINK'){
  const c=load(),rows=linkSales(s,c,[b.vendaId]);if(c.ordemRevisadaEm)queueCustomer(s,rows,'CARREGAMENTO',c.ordemRevisadaEm,at);result={cargaId:c.id};
 }else if(b.action==='SALE_UNLINK'){
  result=unlinkSale(s,load(),b.vendaId,p,{id,at,motivo:b.motivo});
 }else if(b.action==='DOCUMENT_ADD'){
  const c=b.cargaId?load():null,o=b.compraFornecedorId?arr(s,'comprasFornecedor').find(x=>x.id===b.compraFornecedorId):null;const sales=b.vendaId?arr(s,'vendas').filter(v=>v.id===b.vendaId||v.grupoPedidoId===b.vendaId):[];if(!c&&!o&&!sales.length)fail('Selecione a venda, pedido ou carga.');
  const destinationOnly=!b.vendaId&&!!b.clienteId&&CLIENT_PAYMENT_DOCUMENTS.includes(b.categoria);
  if(destinationOnly){
   if(!c||b.compraFornecedorId||b.recebimentoDinheiro||c.destinoTipo==='GALPÃO'||
      ![c.clienteDestinoId,...(c.clientesDestinoIds||[])].includes(b.clienteId)||
      !arr(s,'clientes').some(x=>x.id===b.clienteId&&x.ativo!==false)||
      arr(s,'vendas').some(v=>v.clienteId===b.clienteId&&!/CANCELAD/i.test(v.status||'')&&!v.excluidaEm&&(v.cargaId===c.id||!v.cargaId&&(c.vendaIds||[]).includes(v.id))))
    fail('Escolha o cliente de destino desta OS ou selecione a venda já lançada.');
  }
  if(b.categoria==='BOLETO FORNECEDOR'&&(b.clienteId||b.vendaId))fail('Selecione o tipo de documento do cliente.');
  if(CLIENT_BILLING_DOCUMENTS.includes(b.categoria)){if(!c||(c.finalizadaEm&&(b.complementoOS!==true||b.recebimentoDinheiro))||/CANCELAD/i.test(c.status||'')||(!sales.length&&!destinationOnly)||sales.some(v=>/CANCELAD/i.test(v.status||'')||!(v.cargaId===c.id||!v.cargaId&&(c.vendaIds||[]).includes(v.id))||!v.clienteId||v.clienteId!==sales[0].clienteId))fail('Documento de faturamento deve pertencer a uma venda ativa do mesmo cliente e da mesma carga.');if(!privileged(p)&&p.permissoes?.faturamento!==true)fail('Sem autorização para anexar documentos de faturamento.');}if(b.categoria==='COMPROVANTE FRETE'&&(!c?.motoristaId||c.modalidadeFrete==='CIF'||(c.finalizadaEm&&b.complementoOS!==true)||c.status==='CANCELADA'))fail('Selecione uma carga FOB em andamento com motorista antes de anexar o comprovante.');if(!DOCUMENTS.includes(b.categoria))fail('Categoria inválida.');const path=text(b.path,'arquivo'),hash=text(b.hash,'hash do arquivo');if(!path.startsWith(p.empresa_id+'/')||!/^[a-f0-9]{64}$/.test(hash))fail('Arquivo inválido ou de outra empresa.');const existing=arr(s,'documentos').find(d=>d.cargaId===(c?.id||'')&&d.compraFornecedorId===(o?.id||'')&&d.vendaId===(b.vendaId||'')&&d.categoria===b.categoria&&d.hash===hash);if(CLIENT_PAYMENT_DOCUMENTS.includes(b.categoria)&&arr(s,'documentos').some(doc=>doc.hash===hash&&doc.id!==existing?.id&&doc.validationStatus!=='REJEITADO'))fail('Arquivo já anexado. Confira a OS, a categoria e o cliente.');
  if(destinationOnly&&existing&&existing.clienteId!==b.clienteId)fail('Arquivo vinculado a outro cliente.');
  if(existing?.ordemAnterior)fail('Este comprovante pertence a uma revisão anterior da ordem. Anexe o comprovante do novo envio.');
  let recebimentoDinheiro;
  if(b.recebimentoDinheiro){
   if(b.categoria!=='COMPROVANTE PAGAMENTO CLIENTE')fail('Tipo de comprovante inválido para recebimento em dinheiro.');
   recebimentoDinheiro=registerCashReceipt(s,c,sales,b.recebimentoDinheiro,hash,{id,at,actor:p,vendaId:b.vendaId,allowProtocolCorrection:b.complementoOS===true&&pendingOSStage(c)==='protocolo'});
   if(existing?.recebimentoDinheiro){
    if(existing.recebimentoDinheiro.valorCentavos!==recebimentoDinheiro.valorCentavos||
       existing.recebimentoDinheiro.data!==recebimentoDinheiro.data)fail('O comprovante já possui um registro em dinheiro nesta OS.');
    recebimentoDinheiro=existing.recebimentoDinheiro;
   }
  }
  if(existing){
   if(recebimentoDinheiro)existing.recebimentoDinheiro=recebimentoDinheiro;
   result={id:existing.id};
  }else{const d={id,...(recebimentoDinheiro?{recebimentoDinheiro}:{}),vendaId:b.vendaId||'',...(CLIENT_BILLING_DOCUMENTS.includes(b.categoria)?{clienteId:destinationOnly?b.clienteId:sales[0].clienteId,...(b.complementoOS===true?{complementoOS:true}:{})}:{}),...(['COMPROVANTE FRETE','COMPROVANTE ENVIO MOTORISTA'].includes(b.categoria)&&c?.motoristaId?{motoristaId:c.motoristaId}:{}),cargaId:c?.id||sales[0]?.cargaId||'',compraFornecedorId:o?.id||'',categoria:b.categoria,tipo:b.categoria,filename:text(b.filename,'nome do arquivo'),storageBucket:'forte-vendas-dossies',storagePath:path,hash,validationStatus:'RECEBIDO',identificacaoConfirmada:false,origem:'ANEXO MANUAL',receivedAt:at,usuario:p.nome};s.documentos=[...arr(s,'documentos'),d];result={id};}
 }else if(b.action==='PAYMENT_SYNC_RESULT'){
  result=receiptSyncResult(s,b,{at});
 }else if(b.action==='DOCUMENT_VALIDATE'){
  const c=load(),d=arr(s,'documentos').find(x=>x.id===b.documentoId&&x.cargaId===c.id)||fail('Documento não localizado nesta carga.');if(d.categoria==='COMPROVANTE FRETE'){if(p.perfil!=='MASTER')fail('Somente Master pode autorizar comprovante de frete no Financeiro.');if(d.ordemAnterior)fail('O comprovante pertence a um carregamento anterior.');if(d.motoristaId&&d.motoristaId!==c.motoristaId)fail('Comprovante vinculado ao motorista anterior. Anexe o comprovante do motorista atual.');d.validadoFinanceiroPor=p.user_id;}text(b.evidencia,'referência conferida');Object.assign(d,{validationStatus:'VALIDADO',identificacaoConfirmada:true,validadoEm:at,conferente:p.nome,evidencia:b.evidencia});if(d.categoria==='COMPROVANTE FRETE'){if(c.modalidadeFrete==='CIF')fail('CIF não possui comprovante de frete separado.');linkFreightReceipt(s,c,d,at);}result={id:d.id};
 }else if(b.action==='DRIVER_RECEIPT'){
  const c=load();if(palletReleaseNeeded(c,s))fail('Liberação de pallets pendente.');if(!c.ordemRevisadaEm||!c.numeroPedidoFornecedor)fail('Revise e grave a ordem primeiro.');const d=arr(s,'documentos').find(x=>x.id===b.documentoId&&x.cargaId===c.id&&x.categoria==='COMPROVANTE ENVIO MOTORISTA'&&!x.ordemAnterior&&(!x.motoristaId||x.motoristaId===c.motoristaId))||fail('Anexe comprovante de envio ao motorista.');Object.assign(d,{validationStatus:'VALIDADO',validadoEm:at,conferente:p.nome});Object.assign(c,{ordemMotoristaEnviada:true,ordemEnviadaEm:at,ordemDestinatario:text(b.destinatario,'destinatário'),ordemCanal:text(b.canal,'canal'),ordemDocumentoId:d.id,fase:'AGUARDANDO NOTAS FISCAIS'});result={cargaId:c.id};
 }else if(b.action==='LOAD_FINALIZE'||b.action==='PEDRO_CLOSE'){
  const manual=b.action==='PEDRO_CLOSE';
  if(manual&&(p.perfil!=='MASTER'||b.conferidoImpresso!==true))fail('Fechamento exige MASTER e confirmação expressa de conferência e impressão.');
  const c=load();if(palletReleaseNeeded(c,s))fail('Liberação de pallets pendente.');if(c.finalizadaEm)fail('Carga já finalizada.');if(!c.numeroPedidoFornecedor||!c.ordemMotoristaEnviada||!c.itens?.length)fail('Pedido, produtos e envio da ordem precisam estar confirmados.');const required=['XML NF','PDF NF','BOLETO FORNECEDOR','COMPROVANTE FRETE','NF PALLETS'];const pending=required.filter(t=>!['VALIDADO','NÃO SE APLICA'].includes(documentStatus(s,c,t)));if(pending.length)fail('Documentos pendentes de validação: '+pending.join(', '));if(c.destinoTipo==='A DEFINIR')fail('Defina a destinação da carga.');if(c.destinacaoExclusiva&&c.destinoTipo==='GALPÃO'&&arr(s,'vendas').some(v=>(v.cargaId===c.id||(c.vendaIds||[]).includes(v.id))&&!/CANCELAD/.test(norm(v.status))))fail('Galpão não pode coexistir com clientes.');if(c.destinoTipo==='VENDA DIRETA'){for(const i of c.itens){if(arr(s,'vendas').filter(v=>(c.vendaIds||[]).includes(v.id)&&v.produtoId===i.produtoId).reduce((a,v)=>a+Number(v.qtd),0)!==i.qtd)fail('Distribua toda a quantidade por produto antes de finalizar.');}}
  if(c.destinoTipo==='VENDA DIRETA'&&documentStatus(s,c,'COMPROVANTE ENTREGA')!=='VALIDADO'){if(manual)fail('Comprovante de entrega pendente de validação. A carga continua em andamento.');const groups=new Map();for(const v of arr(s,'vendas').filter(v=>(c.vendaIds||[]).includes(v.id))){const key=v.grupoPedidoId||v.id;groups.set(key,[...(groups.get(key)||[]),v]);}for(const rows of groups.values())queueCustomer(s,rows,'ENTREGA',c.id+':ENTREGA',at);c.fase='AGUARDANDO CONFIRMAÇÃO DE ENTREGA';result={cargaId:c.id,warning:'Envio ao cliente desativado. Anexe e valide o comprovante de entrega internamente para finalizar a carga.'};}else{
  // Nenhum fechamento de carga movimenta estoque; somente WAREHOUSE_RECEIPT autorizado.
  Object.assign(c,{status:'AZUL',fase:'FINALIZADA',finalizadaEm:at,finalizadaPor:p.nome,finalizadaPorId:p.user_id,...(manual?{fechamentoPedro:{confirmadoEm:at,confirmadoPor:p.user_id,conferidoImpresso:true,observacao:String(b.observacao||'').trim().slice(0,500)}}:{})});const groups=new Map();for(const v of arr(s,'vendas').filter(v=>(c.vendaIds||[]).includes(v.id))){const key=v.grupoPedidoId||v.id;groups.set(key,[...(groups.get(key)||[]),v]);}result={cargaId:c.id};}
 }else fail('Ação inválida.');
 if(['SUPPLIER_EDIT','LOAD_ASSIGN','LOAD_SHIPMENT','LOAD_ADJUST'].includes(b.action)&&result.cargaId){
  const c=arr(s,'cargas').find(x=>x.id===result.cargaId);
  const prior=arr(original,'cargas').find(x=>x.id===result.cargaId);
  if(c&&prior&&c.modalidadeFrete==='FOB'&&Number(prior.fretePorTon)>0){
   if(prior.motoristaId!==c.motoristaId){
    for(const key of ['fretePorTon','freteValor','freteFonte','freteTarifaId','freteRegistradoEm','freteRegistradoPor','freteMotoristaId'])delete c[key];
   }else if(c.pesoKg!==prior.pesoKg)c.freteValor=cents(Number(c.pesoKg)/1000*Number(prior.fretePorTon));
  }
 }
 const driverReassignment=b.action==='LOAD_ASSIGN'&&b.revisarMotorista===true;
 if((b.action==='SUPPLIER_EDIT'||driverReassignment)&&result.cargaId){
  const c=arr(s,'cargas').find(x=>x.id===result.cargaId),prior=arr(original,'cargas').find(x=>x.id===c.id);
  const driverChanged=prior&&(prior.motoristaId!==c.motoristaId||JSON.stringify(c.placas)!==JSON.stringify(prior.placas));
  if(prior&&(b.action==='SUPPLIER_EDIT'||driverChanged)){
   const previous=Object.fromEntries(['ordemMotoristaEnviada','ordemEnviadaEm','ordemDestinatario','ordemCanal','ordemDocumentoId','ordemMensagemId'].map(key=>[key,prior[key]]));
   for(const key of Object.keys(previous))delete c[key];
   c.historicoOperacao=[...(c.historicoOperacao||[]),{id:id+'-ordem',at,actor:p.user_id,acao:'NOVA CONFERÊNCIA DA ORDEM DO MOTORISTA',antes:{motoristaId:prior.motoristaId,placas:prior.placas,...previous}}];
   for(const job of arr(s,'comunicacoes').filter(j=>j.cargaId===c.id&&j.audience==='MOTORISTA'&&['QUEUED','BLOCKED','FAILED'].includes(j.state)))Object.assign(job,{state:'CANCELLED',reason:driverChanged?'MOTORISTA OU CONJUNTO ALTERADO':'PEDIDO EDITADO'});
   for(const doc of arr(s,'documentos').filter(d=>d.cargaId===c.id&&['COMPROVANTE FRETE','COMPROVANTE ENVIO MOTORISTA'].includes(d.categoria))){
    if(driverChanged&&!doc.motoristaId)doc.motoristaId=prior.motoristaId;
    if(doc.categoria==='COMPROVANTE ENVIO MOTORISTA')doc.ordemAnterior=true;
   }
  }
 }
 if(capacityDecision)result.capacidade=capacityDecision;
 // Delivery is recomputed only from a real finalization, delivery receipt and actual billing receipts.
 s.vendas=arr(s,'vendas').map(v=>{const c=arr(s,'cargas').find(c=>c.id===v.cargaId);if(v.status==='CANCELADA'||c?.status==='CANCELADA'||!c?.finalizadaEm||documentStatus(s,c,'COMPROVANTE ENTREGA')!=='VALIDADO')return v;const group=arr(s,'vendas').filter(x=>(x.grupoPedidoId||x.id)===(v.grupoPedidoId||v.id));const ids=group.map(x=>x.id);const total=group.reduce((a,x)=>a+Number(x.totalGeral||x.totalVenda||Number(x.qtd)*Number(x.precoUnitario)),0);const issued=arr(s,'boletosClientes').filter(t=>(ids.includes(t.vendaId)||t.vendaId===v.grupoPedidoId)&&(t.nossoNumero||t.idCobranca)&&['EMITIDO','REGISTRADO','LIQUIDADO','PAGO'].includes(norm(t.status)));const billing=v.formaPagamento!=='BOLETO'||(issued.length>0&&cents(issued.reduce((a,t)=>a+Number(t.valor||0),0))>=cents(total));return billing?{...v,status:'ENTREGUE',entregueEm:v.entregueEm||at}:v;});
 return record();
}

export function matchingSupplierInvoices(state,cargaId,xmlSources){
 const digits=v=>String(v||'').replace(/\D/g,'');
 const ref=v=>String(v||'').trim().toUpperCase();
 const osRef=v=>{const m=ref(v).match(/^OS[-\s]?(\d{3,12})$/);return m?'OS-'+m[1].padStart(6,'0'):'';};
 const productKey=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
 const distinct=xs=>[...new Set(xs.filter(Boolean))];
 const purchases=arr(state,'comprasFornecedor');
 const all=arr(state,'cargas').map(c=>{
  const o=purchases.find(o=>o.id===c.compraFornecedorId||o.cargaId===c.id);
  const supplier=arr(state,'fornecedores').find(f=>f.id===(c.fornecedorId||o?.fornecedorId));
  const os=distinct([o?.numero,c.numeroOS].map(osRef));
  const official=distinct([o?.numeroPedidoFornecedor,c.numeroPedidoFornecedor].map(officialNumberKey));
  return {id:c.id,order:o,load:c,issuer:digits(o?.fornecedorSnapshot?.cnpj||c.fornecedorSnapshot?.cnpj||supplier?.cnpj),buyer:digits(o?.cnpjComprador||c.cnpjComprador||arr(state,'unidades').find(u=>u.id===c.unidadeId)?.cnpj),os,official};
 });
 function itemsMatch(c,m){
  const expected=c.order?.itens?.length?c.order.itens:c.load.itensPedido?.length?c.load.itensPedido:c.load.itens;
  if(!Array.isArray(expected)||!expected.length||!Array.isArray(m.items)||!m.items.length)return false;
  const wanted=new Map();
  for(const line of expected){
   const p=arr(state,'produtos').find(x=>x.id===line.produtoId),q=Number(line.qtd);
   if(!p||!Number.isFinite(q)||q<=0)return false;
   if(!wanted.has(p.id))wanted.set(p.id,{q:0,names:distinct([line.produto,p.nome,p.nomeExatoContador].map(productKey)),unit:productKey(line.unidadeMedida||p.unidadeMedida||p.unidade)});
   wanted.get(p.id).q+=q;
  }
  const actual=new Map();
  const unit=v=>['SC','SACO','SACOS'].includes(v)?'SC':v;
  for(const line of m.items){
   const matches=[...wanted].filter(([,p])=>p.names.includes(productKey(line.description))&&unit(p.unit)===unit(productKey(line.unit)));
   if(matches.length!==1||!Number.isFinite(Number(line.quantity))||Number(line.quantity)<=0)return false;
   const id=matches[0][0];actual.set(id,(actual.get(id)||0)+Number(line.quantity));
  }
  return [...wanted].every(([id,p])=>actual.get(id)===p.q);
 }
 return xmlSources.filter(src=>{
  const m=src.metadata||{},raw=distinct((m.order_references||[]).map(ref));
  const os=distinct([...(m.customer_order_references||[]),...raw].map(osRef));
  const official=distinct([...(m.supplier_order_references||[]),...raw].filter(v=>!osRef(v)).map(officialNumberKey));
  if(src.kind!=='XML_NFE'||src.allowed!==true||!src.dossier_id||!/^[0-9]{44}$/.test(m.key||'')||m.protocol?.status!=='100'||os.length>1||official.length>1||(!os.length&&!official.length))return false;
  if((m.issues||[]).some(x=>/^(CHAVE_INVALIDA|CNPJ_INVALIDO|CNPJ_DESTINATARIO_NAO_CADASTRADO|IDENTIDADE_XML_DIVERGENTE|PROTOCOLO_AUTORIZACAO_DIVERGENTE|PRODUTOS_QUANTIDADES_OU_CODIGOS_INVALIDOS|VALORES_PRODUTOS_DIVERGENTES|DUPLICATAS_DIVERGENTES)$/.test(x)))return false;
  const matches=all.filter(c=>c.issuer.length===14&&c.buyer.length===14&&c.issuer===digits(m.issuer_cnpj)&&c.buyer===digits(m.recipient_cnpj)&&(os.length?c.os.includes(os[0])&&(!official.length||!c.official.length||c.official.every(n=>n===official[0])):c.official.includes(official[0])));
  if(matches.length!==1||matches[0].id!==cargaId||matches[0].load.status==='CANCELADA'||matches[0].load.finalizadaEm)return false;
  const c=matches[0];
  if(official.length&&all.some(other=>other.id!==c.id&&other.official.includes(official[0])))return false;
  // Current parser supplies items. Legacy references with no items remain compatible only if no new typed metadata is present.
  if(Array.isArray(m.items)||Array.isArray(m.customer_order_references)||Array.isArray(m.supplier_order_references)){if(!itemsMatch(c,m))return false;}
  const total=c.order?.itens?.reduce((sum,l)=>sum+Number(l.total),0);
  if(Number.isFinite(total)&&total>0&&Number.isSafeInteger(m.total_cents)&&Math.round(total*100)!==m.total_cents){const fiscal=c.order?.nfPreenchimento||c.load.nfPreenchimento;if(fiscal?.chave!==m.key||fiscal?.totalCentavos!==m.total_cents||fiscal?.sourceId!==src.id)return false;}
  return true;
 });
}


export function isCsnPalletInvoice(metadata){
 return metadata?.issuer_cnpj===CSN_FISCAL_BRANCH&&metadata.items?.length>0&&metadata.items.every(item=>
  /^(?:5920|6920)$/.test(String(item.cfop))&&/\b(?:ESTRADOS?|PALLE?TS?|PALETES?)\b/i.test(item.description||''));
}

export function matchingPalletInvoices(state,cargaId,sources){
 const load=arr(state,'cargas').find(c=>c.id===cargaId);
 if(!load)return [];
 const order=arr(state,'comprasFornecedor').find(o=>o.id===load.compraFornecedorId||o.cargaId===load.id);
 const supplier=arr(state,'fornecedores').find(f=>f.id===load.fornecedorId);
 const unit=arr(state,'unidades').find(u=>u.id===load.unidadeId);
 const digits=v=>String(v||'').replace(/\D/g,'');
 const issuer=digits(order?.fornecedorSnapshot?.cnpj||supplier?.cnpj),buyer=digits(order?.cnpjComprador||unit?.cnpj);
 const os=order?.numero||load.numeroOS,official=officialNumberKey(order?.numeroPedidoFornecedor||load.numeroPedidoFornecedor);
 if(issuer.length!==14||buyer.length!==14||!os)return [];
 return sources.filter(src=>{
  const m=src.metadata||{},refs=[...new Set((m.order_references||[]).map(v=>String(v).trim().toUpperCase()))];
  const osRefs=refs.filter(v=>/^OS-\d+$/.test(v)),officialRefs=refs.filter(v=>!/^OS-\d+$/.test(v)).map(officialNumberKey);
  const referenceOK=osRefs.length===1&&osRefs[0]===os&&officialRefs.every(n=>!official||n===official)||!osRefs.length&&!!official&&officialRefs.length===1&&officialRefs[0]===official;
  const csnPallet=load.fornecedorId==='f-csn'&&isCsnPalletInvoice(m);
  if(load.nfPalletsAplica===false&&!csnPallet)return false;
  if(csnPallet&&arr(state,'cargas').some(other=>other.id!==load.id&&other.status!=='CANCELADA'&&
   officialNumberKey(other.numeroPedidoFornecedor)===official))return false;
  return src.kind==='XML_NFE'&&src.allowed===true&&src.dossier_id&&referenceOK&&m.protocol?.status==='100'&&/^\d{44}$/.test(m.key||'')&&
   (digits(m.issuer_cnpj)===issuer||csnPallet)&&digits(m.recipient_cnpj)===buyer&&
   !(m.issues||[]).some(issue=>/INVALID|DIVERGENT|NAO_CADASTRADO/.test(issue))&&
   (csnPallet||m.items?.length&&m.items.every(i=>/\b(?:PALLE?TS?|PALETES?)\b/i.test(i.description||'')));
 });
}
