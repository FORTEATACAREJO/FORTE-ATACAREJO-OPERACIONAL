import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmSupplierNumber,makeConfirmationToken,matchSupplierMail,pollSupplierMailbox,readConfirmationToken} from '../supabase/functions/order-communications/supplier-email.mjs';

const address='pedidos@fornecedor.test';
const at='2026-12-10T15:00:00Z';
const fixture=()=>({
 fornecedores:[{id:'fornecedor',emailPedidos:address}],
 comprasFornecedor:[{id:'pedido',numero:'OS-000001',fornecedorId:'fornecedor',cargaId:'carga',unidadeId:'MG',unidade:'Matriz',revisao:1}],
 cargas:[{id:'carga',unidadeId:'MG'}],
 comunicacoes:[{id:'envio:1',audience:'FORNECEDOR',canal:'EMAIL',state:'SENT',to:address,compraFornecedorId:'pedido',order:{revisao:1}}]
});
test('link vincula o número à versão aprovada e bloqueia alterações posteriores',async()=>{
 const token=await makeConfirmationToken({id:'envio:1'},'segredo de teste',0);
 assert.equal(await readConfirmationToken(token,'segredo de teste',1000),'envio:1');
 await assert.rejects(()=>readConfirmationToken(token,'segredo diferente',1000),/inválido/);
 await assert.rejects(()=>readConfirmationToken(token,'segredo de teste',31*86400000),/expirado/);
 const state=fixture();
 assert(confirmSupplierNumber(state,'envio:1','000123',at));
 assert.equal(state.cargas[0].numeroPedidoFornecedor,'000123');
 assert.equal(state.retornosFornecedor[0].unidadeId,'MG');
 assert.equal(confirmSupplierNumber(state,'envio:1','000123',at),false);
 assert.throws(()=>confirmSupplierNumber(state,'envio:1','000124',at),/divergente/);
 state.comprasFornecedor[0].revisao++;
 assert.throws(()=>confirmSupplierNumber(state,'envio:1','000123',at),/indisponível/);
});
test('e-mail de fornecedor não vincula OS múltiplas, remetente estranho nem unidade errada',()=>{
 const state=fixture();
 assert.equal(matchSupplierMail(state,address,'Pedido OS-1','Confirmado'),null);
 assert.equal(matchSupplierMail(state,address,'Pedido OS-000001','Confirmado')?.unidadeId,'MG');
 assert.equal(matchSupplierMail(state,address,'Pedido OS-000001','Vide OS-000002'),null);
 assert.equal(matchSupplierMail(state,'outro@example.test','OS-000001','Confirmado'),null);
});
test('consulta a caixa corporativa, arquiva PDF na OS e mantém número sugerido para conferência',async()=>{
 let state=fixture(),uploads=0;
 const mail={uid:7,subject:'NF-e OS-000001',from:{address},attachments:[{id:'anexo',filename:'DANFE.pdf',sizeBytes:7}],date:at};
 const json=x=>Response.json({data:x});
 const fetcher=async url=>{
  if(url.endsWith('/me'))return json({mailboxes:[{address:'pedidos@forteatacarejo.com.br',resourceId:'caixa'}]});
  if(url.includes('/search?'))return json([mail]);
  if(url.endsWith('/text'))return json({text:'Confirmamos o pedido 000123.'});
  return new Response('%PDF-1');
 };
 const opts={db:{storage:{from:()=>({upload:async()=>{uploads++;return {};}})}},token:'teste',company:'empresa',rowFor:async()=>({estado:structuredClone(state),versao:1}),persist:async(_,__,row)=>{state=row.estado;},fetcher};
 await pollSupplierMailbox(opts);
 await pollSupplierMailbox(opts);
 assert.equal(uploads,1);
 assert.equal(state.documentos[0].categoria,'PDF NF');
 assert.equal(state.documentos[0].validationStatus,'RECEBIDO');
 assert.equal(state.retornosFornecedor[0].analysis.number,'000123');
 assert.equal(state.cargas[0].numeroPedidoFornecedor,undefined);
});
