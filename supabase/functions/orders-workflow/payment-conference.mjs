import {boletoCode as validateBoletoLine} from '../gmail-central/intake.mjs';

const kinds={'BOLETO CLIENTE':'boleto','COMPROVANTE PAGAMENTO CLIENTE':'pagamento'};
const array=(state,key)=>state[key]||[];
const active=sale=>!sale.excluidaEm&&!/CANCELAD|ANULAD|REPROVAD|EXCLUID/i.test(sale.status||'');
const money=value=>value==null||value===''?null:Math.round(Number(value)*100);
const canUseBoleto=method=>/BOLETO|A PRAZO/.test(String(method||'').toUpperCase());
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
 });
 const signature=JSON.stringify([
  [...groups.values()].map(({id,total,boleto})=>[id,total,boleto]).sort(),
  docs.map(({doc,vendaId,tipo})=>[doc.id,doc.hash,doc.storagePath,doc.gmailSourceId,vendaId,tipo]).sort()
 ]);
 return {groups,docs,signature};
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
  const row={documentoId:doc.id,arquivo:doc.filename||'Documento',hash:doc.hash,tipo,vendaId,...(readings[doc.id]||{})};
  const warnings=[];
  if(!vendaId)warnings.push('Vincule o documento à venda correta.');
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
  const recebido=paid.reduce((sum,row)=>sum+(row.valorCentavos||0),0);
  const emitido=boletos.reduce((sum,row)=>sum+(row.valorCentavos||0),0);
  const aberto=boletos.reduce((sum,row)=>sum+(row.barcode&&paid.some(pay=>pay.barcode===row.barcode)?0:row.valorCentavos||0),0);
  if(paid.some(pay=>pay.barcode&&boletos.some(row=>row.barcode===pay.barcode&&row.valorCentavos!==pay.valorCentavos))){
   issues.push(group.numero+' · O comprovante diverge do valor do boleto vinculado.');
  }
  if(group.total===null||recebido+(group.boleto?aberto:0)!==group.total||(!group.boleto&&aberto)){
   issues.push(group.numero+' · Os documentos não cobrem o valor da venda conforme a forma de pagamento.');
  }
  return {...group,recebido,emitido,aberto};
 });
 return {signature,documentos:rows,vendas,pendencias:[...new Set(issues)]};
}

export function confirmPaymentSummary(state,load,at,actor){
 const inputs=paymentInputs(state,load);
 if(!inputs.docs.length&&!inputs.groups.size)return;
 const review=load.conferenciaPagamento;
 if(!review||review.signature!==inputs.signature)throw Error('Faça a conferência dos pagamentos da OS antes de avançar.');
 const current=paymentSummary(state,load,Object.fromEntries(review.documentos.map(row=>[row.documentoId,{
  reference:row.reference,barcode:row.barcode,beneficiario:row.beneficiario,valorCentavos:row.valorCentavos,efetivado:row.efetivado,erro:row.erro
 }])));
 if(current.pendencias.length)throw Error(current.pendencias[0]);
 load.conferenciaPagamento={...current,analisadoEm:review.analisadoEm,confirmadoEm:at,confirmadoPor:actor};
}
