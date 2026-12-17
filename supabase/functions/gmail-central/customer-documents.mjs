import {digits,parsePdfText} from './intake.mjs';
import {terminalSale} from '../orders-workflow/operation-sheet.mjs';

const normal=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const taxId=v=>[11,14].includes(digits(v).length)?digits(v):'';

export function customerDocumentScope(state,cargaId,vendaId){
 const load=(state.cargas||[]).find(c=>c.id===cargaId&&!c.finalizadaEm&&c.status!=='CANCELADA');
 const rows=(state.vendas||[]).filter(v=>(v.grupoPedidoId||v.id)===vendaId);
 const sale=rows[0];
 if(!load||!sale?.clienteId||rows.some(v=>terminalSale(v)||v.clienteId!==sale.clienteId||
   (v.cargaId?v.cargaId!==load.id:!(load.vendaIds||[]).includes(v.id))))throw Error('Selecione uma venda ativa desta OS.');
 const customer=(state.clientes||[]).find(c=>c.id===sale.clienteId);
 const payer=[customer?.documento,customer?.cnpj,customer?.cpf].map(taxId).find(Boolean);
 const unit=(state.unidades||[]).find(u=>u.id===(sale.unidadeId||load.unidadeId));
 const issuer=taxId(unit?.cnpj);
 const created=Date.parse(sale.criadoEm||sale.dataOperacao||load.criadaEm);
 if(!payer||issuer?.length!==14||!Number.isFinite(created))throw Error('Confira o CPF/CNPJ do cliente, o CNPJ da unidade e a data da venda.');
 return {payer,issuer,created,name:customer?.nome||sale.cliente,number:sale.numeroVenda,
  boleto:rows.every(v=>/^BOLETO(?: BANCARIO)?$/.test(normal(v.formaPagamento).trim()))};
}
export function customerDocumentQuery(scope){
 const payer=scope.payer;
 const formatted=payer.length===14?payer.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):
  payer.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
 const name=String(scope.name||'').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim().slice(0,85);
 const number=/^VEN-[\d-]+$/i.test(scope.number||'')?scope.number:'';
 const terms=[...new Set([payer,formatted,number,name].filter(Boolean))];
 return 'after:'+Math.floor(scope.created/1000)+' has:attachment -in:spam -in:trash {'+terms.map(s=>'"'+s+'"').join(' ')+'}';
}
function taxIds(text){
 return new Set((text.match(/\b(?:\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2}|\d{14}|\d{11})\b/g)||[]).map(digits));
}
export function classifyCustomerPdf(raw,scope){
 const text=normal(raw);
 const doc=parsePdfText(raw);
 if(doc.kind==='DANFE'&&doc.key?.slice(6,20)===scope.issuer){
  const recipient=text.split(/DESTINATARIO\s*\/\s*REMETENTE|DESTINATARIO\b/)[1]?.split(/FATURA|CALCULO DO IMPOSTO|TRANSPORTADOR|DADOS DOS PRODUTOS/)[0]?.slice(0,1200)||'';
  if(taxIds(recipient).has(scope.payer))return {categoria:'NF VENDA PDF',numero:doc.key.slice(25,34).replace(/^0+(?=\d)/,''),identity:doc.key};
 }
 if(doc.kind!=='BOLETO'||!doc.valid||!scope.boleto)return null;
 const payers=[...text.matchAll(/\b(?:NOME DO )?PAGADOR\s*[:\-]?([\s\S]{0,500})/g)]
  .map(m=>m[1].split(/SACADOR|BENEFICIARIO|AUTENTICACAO|FICHA DE COMPENSACAO/)[0]);
 const beneficiaries=[...text.matchAll(/\bBENEFICIARIO\s*[:\-]?([\s\S]{0,350})/g)]
  .map(m=>m[1].split(/PAGADOR|SACADOR|AUTENTICACAO/)[0]);
 if(payers.some(s=>taxIds(s).has(scope.payer))&&beneficiaries.some(s=>taxIds(s).has(scope.issuer))){
  return {categoria:'BOLETO CLIENTE',numero:doc.invoice_number,valorCentavos:doc.amount_cents,vencimento:doc.due,identity:doc.line};
 }
 return null;
}
