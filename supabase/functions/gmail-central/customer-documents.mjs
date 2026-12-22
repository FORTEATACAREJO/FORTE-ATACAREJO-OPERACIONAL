import {digits,parsePdfText} from './intake.mjs';
import {terminalSale} from '../orders-workflow/operation-sheet.mjs';

const normal=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const taxId=v=>[11,14].includes(digits(v).length)?digits(v):'';
const osKey=value=>String(value||'').replace(/^0+(?=\d)/,'');

function documentOSReferences(text){
 return [...new Set([...text.matchAll(/\bOS\s*(?:[-–—:]\s*)?(\d{1,12})\b/g)].map(match=>osKey(match[1])))];
}

export function customerDocumentScope(state,cargaId,vendaId,{allowFinalized=false}={}){
 const load=(state.cargas||[]).find(c=>c.id===cargaId&&(allowFinalized||!c.finalizadaEm)&&c.status!=='CANCELADA');
 const rows=(state.vendas||[]).filter(v=>(v.grupoPedidoId||v.id)===vendaId);
 const sale=rows[0];
 if(!load||!sale?.clienteId||rows.some(v=>(allowFinalized?Boolean(v.excluidaEm)||/^(CANCELAD[AO]|REPROVAD[AO])$/.test(normal(v.status)):terminalSale(v))||v.clienteId!==sale.clienteId||
   (v.cargaId?v.cargaId!==load.id:!(load.vendaIds||[]).includes(v.id))))throw Error('Selecione uma venda ativa desta OS.');
 const customer=(state.clientes||[]).find(c=>c.id===sale.clienteId);
 const payer=[customer?.documento,customer?.cnpj,customer?.cpf].map(taxId).find(Boolean);
 const unit=(state.unidades||[]).find(u=>u.id===(sale.unidadeId||load.unidadeId));
 const issuer=taxId(unit?.cnpj);
 const created=Date.parse(sale.criadoEm||sale.dataOperacao||load.criadaEm);
 if(!payer||issuer?.length!==14||!Number.isFinite(created))throw Error('Confira o CPF/CNPJ do cliente, o CNPJ da unidade e a data da venda.');
 const numeroOS=load.numeroOS||load.codigo;
 return {payer,issuer,created,os:documentOSReferences(normal(numeroOS))[0],names:[customer?.razaoSocial,customer?.nome,customer?.nomeFantasia,customer?.fantasia,sale.cliente],
  boleto:rows.every(v=>/^BOLETO(?: BANCARIO)?$/.test(normal(v.formaPagamento).trim()))};
}
export function customerDocumentQueries(scope){
 const payer=scope.payer;
 const formatted=payer.length===14?payer.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):
  payer.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
 const names=(scope.names||[]).map(v=>String(v||'').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim())
  .filter(name=>name.length>=4&&name.length<=120);
 const aliases=[...new Set(names.flatMap(name=>[name,name.normalize('NFD').replace(/[\u0300-\u036f]/g,'')]))];
 const scopeQuery='after:'+Math.floor(scope.created/1000)+' has:attachment -in:spam -in:trash -in:drafts';
 const query=terms=>scopeQuery+' {'+terms.map(s=>'"'+s+'"').join(' ')+'}';
 return [...(aliases.length?[query(aliases)]:[]),query([payer,formatted])];
}
function taxIds(text){
 const ids=text.match(/\b(?:\d{2}\s*\.\s*\d{3}\s*\.\s*\d{3}\s*\/\s*\d{4}\s*-\s*\d{2}|\d{3}\s*\.\s*\d{3}\s*\.\s*\d{3}\s*-\s*\d{2}|\d{14}|\d{11})\b/g)||[];
 return new Set(ids.map(digits));
}
export function classifyCustomerPdf(raw,scope){
 const text=normal(raw);
 const doc=parsePdfText(raw);
 if(doc.kind==='DANFE'&&doc.key?.slice(6,20)===scope.issuer){
  const recipient=text.split(/DESTINATARIO\s*(?:\/\s*)?REMETENTE|DESTINATARIO\b/)[1]?.split(/FATURA|CALCULO DO IMPOSTO|TRANSPORTADOR|DADOS DOS PRODUTOS/)[0]?.slice(0,1200)||'';
  if(taxIds(recipient).has(scope.payer))return {categoria:'NF VENDA PDF',numero:doc.key.slice(25,34).replace(/^0+(?=\d)/,''),identity:doc.key};
 }
 if(doc.kind!=='BOLETO'||!doc.valid||!scope.boleto)return null;
 const references=documentOSReferences(text);
 if(references.length&&(references.length!==1||references[0]!==scope.os))return null;
 const payers=[...text.matchAll(/\b(?:(?:NOME DO )?PAGADOR(?:\s*\/\s*SACADO)?|SACADO)\s*[:\-]?(?=([\s\S]{0,500}))/g)]
  .map(m=>m[1].split(/SACADOR|BENEFICIARIO|AUTENTICACAO|FICHA DE COMPENSACAO/)[0]);
 const beneficiaries=[...text.matchAll(/\bBENEFICIARIO\s*[:\-]?(?=([\s\S]{0,350}))/g)]
  .map(m=>m[1].split(/PAGADOR|SACADOR|AUTENTICACAO/)[0]);
 if(payers.some(s=>taxIds(s).has(scope.payer))&&beneficiaries.some(s=>taxIds(s).has(scope.issuer))){
  return {categoria:'BOLETO CLIENTE',numero:doc.invoice_number,valorCentavos:doc.amount_cents,vencimento:doc.due,identity:doc.line,
   ...(references.length?{referenciaOS:references[0]}:{})};
 }
 return null;
}

export function classifyCustomerPayment(raw,message,scope){
 const text=normal(raw);
 if(!/\bCOMPROVANTE\b/.test(text)||!/\b(?:PIX|TED|TRANSFERENCIA|PAGAMENTO|DEPOSITO)\b/.test(text)||
  /\b(?:AGENDAD[OA]|AGENDAMENTO|PENDENTE|CANCELAD[OA]|ESTORNAD[OA])\b/.test(text))return null;
 const references=documentOSReferences(text+' '+normal(message));
 if(references.length!==1||references[0]!==scope.os)return null;
 const payer=text.match(/\b(?:PAGADOR|ORIGEM|REMETENTE)\b([\s\S]{0,450}?)(?=\b(?:RECEBEDOR|DESTINATARIO|BENEFICIARIO|DESTINO)\b)/)?.[1];
 const receiver=text.match(/\b(?:RECEBEDOR|DESTINATARIO|BENEFICIARIO|DESTINO)\b([\s\S]{0,450})/)?.[1];
 if(!taxIds(payer||'').has(scope.payer)||!taxIds(receiver||'').has(scope.issuer))return null;
 const reference=text.match(/\b(E\d{8}\d{8}[A-Z0-9]{9,25})\b/)?.[1];
 const authentication=text.match(/\bAUTENTICACAO(?: BANCARIA| ELETRONICA)?\s*[:\-]?\s*([A-Z0-9.\-]{12,60})\b/)?.[1];
 if(!reference&&!authentication)return null;
 return {categoria:'COMPROVANTE PAGAMENTO CLIENTE',identity:reference?'PIX:'+reference:'BANCO:'+authentication};
}
