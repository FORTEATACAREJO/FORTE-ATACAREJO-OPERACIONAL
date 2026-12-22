import {boletoCode as validateBoletoLine} from '../gmail-central/intake.mjs';

const kinds={'BOLETO CLIENTE':'boleto','COMPROVANTE PAGAMENTO CLIENTE':'pagamento'};
const array=(state,key)=>state[key]||[];
const active=sale=>!sale.excluidaEm&&!/CANCELAD|ANULAD|REPROVAD|EXCLUID/i.test(sale.status||'');
const money=value=>value==null||value===''?null:Math.round(Number(value)*100);
const canUseBoleto=method=>/BOLETO|A PRAZO/.test(String(method||'').toUpperCase());
const label=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
const counterSale=sale=>[sale.atendimento,sale.canal,sale.origem].some(value=>['BALCAO','VENDA BALCAO'].includes(label(value)));
export const requiresCashReceipt=sale=>label(sale.formaPagamento)==='DINHEIRO'&&!counterSale(sale);
const numeric=value=>String(value||'').replace(/\D/g,'');
const token=value=>String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,100);

export function paymentInputs(state,load){
 const sales=array(state,'vendas').filter(v=>active(v)&&(v.cargaId?v.cargaId===load.id:
  (load.vendaIds||[]).includes(v.id)&&!array(state,'cargas').some(c=>c.id!==load.id&&(c.vendaIds||[]).includes(v.id))));
 const groups=new Map();
 for(const sale of sales){
  const id=sale.grupoPedidoId||sale.id;
  const group=groups.get(id)||{id,cliente:sale.cliente,numero:sale.numeroVenda,total:0,boleto:true};
  const amount=money(sale.totalGeral??sale.totalVenda);
  group.total=Number.isSafeInteger(amount)&&amount>0&&group.total!==null?group.total+amount:null;
  group.boleto&&=canUseBoleto(sale.formaPagamento);
  group.dinheiro=(group.dinheiro??true)&&requiresCashReceipt(sale);
  groups.set(id,group);
 }
 const itemRefs=new Map(sales.map(v=>[v.id,v.grupoPedidoId||v.id]));
 const shared=new Set(array(state,'vendas').filter(v=>active(v)&&!itemRefs.has(v.id)).map(v=>v.grupoPedidoId));
 for(const id of groups.keys())if(!shared.has(id))itemRefs.set(id,id);
 const docs=array(state,'documentos').filter(d=>kinds[d.categoria]&&
  (!d.cargaId||d.cargaId===load.id)&&(!d.compraFornecedorId||d.compraFornecedorId===load.compraFornecedorId)&&
  (d.cargaId||d.compraFornecedorId||itemRefs.has(d.vendaId))).map(doc=>{
  const refs=[doc.vendaId,...(doc.vendaIds||[])].filter(Boolean);
  const found=[...new Set(refs.map(ref=>itemRefs.get(ref)))];
  return {doc,tipo:kinds[doc.categoria],vendaId:found.length===1&&found[0]?found[0]:null};
 }).filter(({doc,vendaId,tipo})=>!groups.get(vendaId)?.dinheiro||tipo!=='pagamento'||Boolean(doc.recebimentoDinheiro));
 const signature=JSON.stringify([
  [...groups.values()].map(({id,total,boleto,dinheiro})=>[id,total,boleto,...(dinheiro?[true]:[])]).sort(),
  docs.map(({doc,vendaId,tipo})=>[doc.id,doc.hash,doc.storagePath,doc.gmailSourceId,vendaId,tipo,...(doc.recebimentoDinheiro?[doc.recebimentoDinheiro]:[])]).sort()
 ]);
 return {groups,docs,signature};
}

export function registerCashReceipt(state,load,sales,input,hash,{id,at,actor,vendaId,allowProtocolCorrection=false}){
 if(!load||(load.etapasConcluidas?.conferencia&&!allowProtocolCorrection)||!sales.length||!sales.every(sale=>active(sale)&&requiresCashReceipt(sale))){
  throw Error('Registre dinheiro somente em uma venda da OS em aberto, fora do balcão.');
 }
 const value=String(input?.valor||'').trim();
 const valorCentavos=/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value)?money(value.replace(',','.')):null;
 const data=String(input?.data||'');
 const parsed=new Date(data+'T12:00:00Z');
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(at));
 if(!valorCentavos||!/^\d{4}-\d{2}-\d{2}$/.test(data)||Number.isNaN(+parsed)||parsed.toISOString().slice(0,10)!==data||data>today){
  throw Error('Informe um valor positivo e uma data válida para o recebimento.');
 }
 const previous=array(state,'documentos').find(doc=>doc.hash===hash&&kinds[doc.categoria]&&
  (doc.cargaId!==load.id&&(doc.recebimentoDinheiro||array(state,'cargas').some(c=>c.id===doc.cargaId&&c.etapasConcluidas?.conferencia))||
   doc.cargaId===load.id&&doc.vendaId!==vendaId&&doc.recebimentoDinheiro));
 if(previous)throw Error('Este comprovante já está registrado em outra venda ou OS.');
 return {numero:'DIN-'+id.toUpperCase(),valorCentavos,data,registradoEm:at,registradoPor:actor.nome||actor.user_id,
  usuarioId:actor.user_id,venda:sales[0].numeroVenda||sales[0].id,cliente:sales[0].cliente||''};
}

export function boletoCode(value){
 const code=numeric(value);
 if(code.length===47){
  const parsed=validateBoletoLine(code);
  return parsed.valid&&parsed.currency==='9'?parsed.barcode:'';
 }
 if(code.length!==44||!/^\d{3}9/.test(code))return '';
 let sum=0,weight=2;
 for(let i=43;i>=0;i--){
  if(i===4)continue;
  sum+=Number(code[i])*weight;
  weight=weight===9?2:weight+1;
 }
 const digit=11-sum%11;
 return Number(code[4])===(digit>=10?1:digit)?code:'';
}

export function paymentReading(result,tipo){
 const barcode=boletoCode(result.codigoBarras)||boletoCode(result.linhaDigitavel);
 const pix=token(result.endToEnd);
 const institution=token(result.instituicao);
 const auth=token(result.autenticacao);
 const reference=tipo==='boleto'?barcode:/^E\d{20}[A-Z0-9]{11}$/.test(pix)?pix:
  institution&&auth.length>=8?institution+':'+auth:'';
 const beneficiary=numeric(result.cnpjBeneficiario);
 return {reference,barcode,beneficiario:beneficiary.length===14?beneficiary:'',valorCentavos:Number.isSafeInteger(result.valorCentavos)&&result.valorCentavos>0?result.valorCentavos:null,
  efetivado:tipo==='pagamento'&&result.efetivado===true};
}

function registeredKeys(row){
 return [row.hash&&'ARQUIVO:'+row.hash,row.reference&&row.tipo+':'+row.reference,
  row.tipo==='pagamento'&&row.barcode&&'BAIXA_BOLETO:'+row.barcode].filter(Boolean);
}

export function paymentSummary(state,load,readings){
 const {groups,docs,signature}=paymentInputs(state,load);
 const issues=[],seen=new Set();
 const buyers=new Set(array(state,'unidades').map(unit=>numeric(unit.cnpj)).filter(cnpj=>cnpj.length===14));
 const completedById=new Map();
 const used=new Map();
 const completedLoads=array(state,'cargas').filter(c=>c.id!==load.id&&(c.conferenciaPagamento?.confirmadoEm||c.etapasConcluidas?.conferencia));
 for(const c of completedLoads){
  completedById.set(c.id,c);
  for(const row of c.conferenciaPagamento?.documentos||[])for(const key of registeredKeys(row))used.set(key,c.numeroOS);
 }
 for(const doc of array(state,'documentos')){
  const c=completedById.get(doc.cargaId);
  if(c&&kinds[doc.categoria]&&doc.hash)used.set('ARQUIVO:'+doc.hash,c.numeroOS);
 }
 const rows=docs.map(({doc,vendaId,tipo})=>{
  const receipt=doc.recebimentoDinheiro;
  const reading=receipt?{reference:receipt.numero,valorCentavos:receipt.valorCentavos,efetivado:true}:readings[doc.id]||{};
  const row={documentoId:doc.id,arquivo:doc.filename||'Documento',hash:doc.hash,tipo,vendaId,...reading};
  const warnings=[];
  if(!vendaId)warnings.push('Vincule o documento à venda correta.');
  if(receipt&&!groups.get(vendaId)?.dinheiro)warnings.push('O registro em dinheiro diverge da forma de pagamento da venda.');
  if(!row.reference||!row.valorCentavos)warnings.push('Confira o número e o valor no original.');
  if(tipo==='boleto'&&row.barcode&&Number(row.barcode.slice(9,19))>0&&Number(row.barcode.slice(9,19))!==row.valorCentavos){
   warnings.push('O valor informado diverge do código do boleto.');
  }
  if(tipo==='pagamento'&&!row.efetivado)warnings.push('Pagamento efetivado não identificado.');
  for(const key of registeredKeys(row)){
   if(used.has(key))warnings.push('Já usado na '+used.get(key)+'.');
   if(seen.has(key))warnings.push('Documento ou número repetido nesta OS.');
   seen.add(key);
  }
  if(row.beneficiario&&buyers.size&&!buyers.has(row.beneficiario))warnings.push('O CNPJ do beneficiário não corresponde às unidades cadastradas.');
  if(row.erro)warnings.push(row.erro);
  issues.push(...new Set(warnings.map(warning=>row.arquivo+' · '+warning)));
  return row;
 });
 const vendas=[...groups.values()].map(group=>{
  const linked=rows.filter(r=>r.vendaId===group.id);
  const paid=linked.filter(r=>r.tipo==='pagamento'&&r.efetivado);
  const boletos=linked.filter(r=>r.tipo==='boleto');
  if(group.dinheiro&&!paid.length)issues.push(group.numero+' · Registre o recebimento em dinheiro e anexe o comprovante.');
  const recebido=paid.reduce((sum,row)=>sum+(row.valorCentavos||0),0);
  const emitido=boletos.reduce((sum,row)=>sum+(row.valorCentavos||0),0);
  const aberto=boletos.reduce((sum,row)=>sum+(row.barcode&&paid.some(pay=>pay.barcode===row.barcode)?0:row.valorCentavos||0),0);
  if(paid.some(pay=>pay.barcode&&boletos.some(row=>row.barcode===pay.barcode&&row.valorCentavos!==pay.valorCentavos))){
   issues.push(group.numero+' · O comprovante diverge do valor do boleto vinculado.');
  }
  const documentado=recebido+(group.boleto?aberto:0);
  if(group.total===null||documentado!==group.total||(!group.boleto&&aberto)){
   issues.push(group.numero+' · Os documentos não cobrem o valor da venda conforme a forma de pagamento.');
  }
  return {...group,recebido,emitido,aberto,documentado};
 });
 return {signature,documentos:rows,vendas,pendencias:[...new Set(issues)]};
}

export function reviewedPaymentSummary(state,load,inputs=paymentInputs(state,load)){
 const review=load.conferenciaPagamento;
 if(!review||review.signature!==inputs.signature)return null;
 return paymentSummary(state,load,Object.fromEntries((review.documentos||[]).map(row=>[row.documentoId,{
  reference:row.reference,barcode:row.barcode,beneficiario:row.beneficiario,valorCentavos:row.valorCentavos,efetivado:row.efetivado,erro:row.erro
 }])));
}

export function confirmPaymentSummary(state,load,at,actor){
 const inputs=paymentInputs(state,load);
 if(!inputs.docs.length&&!inputs.groups.size)return;
 const current=reviewedPaymentSummary(state,load,inputs);
 if(!current)throw Error('Faça a conferência dos pagamentos da OS antes de avançar.');
 if(current.pendencias.length)throw Error(current.pendencias[0]);
 load.conferenciaPagamento={...current,analisadoEm:load.conferenciaPagamento.analisadoEm,confirmadoEm:at,confirmadoPor:actor};
}
