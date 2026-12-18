import {decodeBytes} from './domain.mjs';
import {matchesOrder, parseCiplan} from './supplier-confirmation.mjs';
import {officialNumberConflict,officialNumberKey} from '../orders-workflow/official-number.mjs';

export const ciplanPortalFreight = 'CIF';
export const ciplanPortalPayment = '14 dias';

export function ciplanPortalBuyer(state) {
 const matches = (state.unidades || []).filter(unit => unit.ativo !== false && unit.uf === 'GO' &&
  /CALDAS NOVAS/i.test(unit.cidade || unit.nome || ''));
 return matches.length === 1 ? matches[0] : null;
}

export const ciplanMailQuery = 'from:BR_Svc_RelaySAP@ciplan.com.br subject:"Ciplan - Pedido de Venda" -in:spam -in:trash -in:sent';

export function readCiplanPortalMail(message) {
 const labels = message.labelIds || [];
 if (!/^[a-f0-9]+$/i.test(message.id || '') || !Number(message.internalDate) ||
     labels.some(label => ['SENT', 'SPAM', 'TRASH', 'DRAFT'].includes(label))) return null;
 const date = new Date(Number(message.internalDate));
 if (!Number.isFinite(date.getTime())) return null;
 const headers = message.payload?.headers || [];
 const header = name => headers.find(h => h.name.toLowerCase() === name)?.value || '';
 // Gmail prepends its own result. Require aligned sender authentication for automatic intake.
 const authentication = header('authentication-results');
 if (!/^mx\.google\.com\s*;/i.test(authentication) ||
     !/\bdkim=pass\s+header\.i=@ciplan\.com\.br(?:[;\s]|$)/i.test(authentication) ||
     !/\bdmarc=pass\b[^;]*\bheader\.from=ciplan\.com\.br(?:[;\s]|$)/i.test(authentication)) return null;
 function parsePart(part) {
  if (!part) return null;
  if (!part.filename && ['text/html', 'text/plain'].includes(part.mimeType) &&
      part.body?.data && part.body.data.length <= 500000) {
   const confirmation = parseCiplan({subject:header('subject'), from:header('from'),
    receivedAt:date.toISOString(), messageId:message.id, body:new TextDecoder().decode(decodeBytes(part.body.data))});
   if (confirmation) return confirmation;
  }
  for (const child of part.parts || []) {
   const confirmation = parsePart(child);
   if (confirmation) return confirmation;
  }
  return null;
 }
 return parsePart(message.payload);
}

export function existingCiplanOrders(state, confirmation) {
 return (state.comprasFornecedor || []).filter(order => !order.numeroPedidoFornecedor &&
  !/CANCELAD|EXCLUID|FINALIZAD/i.test(order.status || '') &&
  !(state.cargas || []).some(load => (load.id === order.cargaId || load.compraFornecedorId === order.id) &&
   (load.finalizadaEm || load.status === 'CANCELADA' || load.numeroPedidoFornecedor)) &&
  matchesOrder(order, state.produtos || [], confirmation));
}

export function pendingCiplanOrder(state, confirmation, reserveOS) {
 const pending = state.ciplanPortalOrders || [];
 const key=officialNumberKey(confirmation?.numero);
 if (!key || officialNumberConflict(state, confirmation.numero) ||
     pending.some(row => officialNumberKey(row.numero) === key || row.messageId === confirmation.messageId)) return false;
 const earlier=(state.supplierIntake||[]).find(row=>row.os&&officialNumberKey(row.numero)===key);
 if(earlier&&earlier.fornecedorId!=='f-ciplan')return false;
 state.ciplanPortalOrders = [...pending, {...confirmation, os:earlier?.os||reserveOS(state)}];
 return true;
}

function productName(value) {
 return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/(\d)\s*KG\b/g, '$1 KG').match(/[A-Z0-9]+/g)?.sort().join(' ') || '';
}

export function ciplanPortalItems(confirmation, catalog) {
 return confirmation.itens.map(line => {
  const name = productName(line.produto);
  const matches = catalog.filter(product => [product.nome, product.nomeExatoContador]
   .some(alias => productName(alias) === name));
  const match = matches.length === 1 ? matches[0] : null;
  return {produtoId:match?.id || '', marca:match?.marca || '', qtd:String(line.qtd)};
 });
}
