import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmSupplierNumber,makeConfirmationToken,makeSupplierWhatsappToken,matchSupplierMail,pollSupplierMailbox,prepareSupplierWhatsapp,readConfirmationToken,supplierWhatsappConfirmationJob} from '../supabase/functions/order-communications/supplier-email.mjs';
import {purchaseSnapshot} from '../supabase/functions/orders-workflow/communications.mjs';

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

test('WhatsApp prepara cinco links individuais sem entrar na fila de envio automático',async()=>{
 const state=fixture();
 state.comprasFornecedor=[];
 state.cargas=[];
 state.comunicacoes=[];
 state.unidades=[{id:'GO',cnpj:'49832961000232'}];
 Object.assign(state.fornecedores[0],{whatsapp:'62996875143',codigosPorCnpj:{'49832961000232':'242489'}});
 for(let i=1;i<=5;i++){
  const order={id:'pedido'+i,numero:'OS-00000'+i,fornecedorId:'fornecedor',cargaId:'carga'+i,
   unidadeId:'GO',cnpjComprador:'49832961000232',codigoFornecedor:'242489',revisao:1};
  order.espelhoConferido={actor:'operador',snapshot:purchaseSnapshot(order),semMotorista:true};
  state.comprasFornecedor.push(order);
  state.cargas.push({id:order.cargaId});
  assert.throws(()=>prepareSupplierWhatsapp(state,order.id,'outro-operador',at),/pedido mudou/);
  const prepared=prepareSupplierWhatsapp(state,order.id,'operador',at);
  assert.equal(prepared.to,'5562996875143');
  assert.equal(prepared.state,'PREPARADO');
  state.comunicacoes.push(prepared);
 }
 const tokens=await Promise.all(state.comunicacoes.map(job=>makeConfirmationToken(job,'teste')));
 assert.equal(new Set(tokens).size,5);
 for(const i of [5,2,3,1,4]){
  const id=await readConfirmationToken(tokens[i-1],'teste');
  assert(confirmSupplierNumber(state,id,String(800000+i),at));
  assert.equal(state.cargas[i-1].numeroPedidoFornecedor,String(800000+i));
  assert.equal(confirmSupplierNumber(state,id,String(800000+i),at),false);
  assert.throws(()=>confirmSupplierNumber(state,id,String(900000+i),at),/divergente/);
 }
 assert.equal(state.retornosFornecedor.length,5);
 assert(state.retornosFornecedor.every(row=>row.channel==='WHATSAPP'));
 state.comprasFornecedor[0].numeroPedidoFornecedor='';
 state.cargas[0].numeroPedidoFornecedor='';
 const used=await readConfirmationToken(tokens[0],'teste');
 assert.throws(()=>confirmSupplierNumber(state,used,'800001',at),/divergente/);
 state.comunicacoes.push({...state.comunicacoes[0],id:'reenvio-email',canal:'EMAIL',supplierPurpose:'',state:'SENT'});
 assert.throws(()=>confirmSupplierNumber(state,'reenvio-email','800001',at),/divergente/);
 state.comprasFornecedor[0].destino='Endereço alterado';
 assert.throws(()=>confirmSupplierNumber(state,used,'800001',at),/indisponível/);
});

test('preparar WhatsApp emite um link assinado sem escrever na base da OS',async()=>{
 const state=fixture();
 state.comunicacoes=[];
 state.unidades=[{id:'MG',cnpj:'49832961000151'}];
 Object.assign(state.fornecedores[0],{whatsapp:'62996875143',codigosPorCnpj:{'49832961000151':'242489'}});
 const order=state.comprasFornecedor[0];
 Object.assign(order,{cnpjComprador:'49832961000151',codigoFornecedor:'242489'});
 const original=structuredClone(state);
 const selection={snapshot:purchaseSnapshot(order),semMotorista:true};
 assert.throws(()=>prepareSupplierWhatsapp(state,order.id,'operador',at,{...selection,snapshot:'desatualizado'}),/pedido mudou/);
 const job=prepareSupplierWhatsapp(state,order.id,'operador',at,selection);
 const secret='teste';
 const token=await makeSupplierWhatsappToken(job,secret,0);
 const reference=await readConfirmationToken(token,secret,1000);
 assert.deepEqual(state,original);
 await assert.rejects(()=>readConfirmationToken(token,'outro',1000),/inválido/);
 await assert.rejects(()=>supplierWhatsappConfirmationJob({...state,comprasFornecedor:[{...order,destino:'Alterado'}]},reference),/indisponível/);
 const authorized=await supplierWhatsappConfirmationJob(state,reference);
 assert(confirmSupplierNumber(state,reference,'800001',at,authorized));
 assert.equal(state.comunicacoes.length,0);
 assert.equal(state.cargas[0].numeroPedidoFornecedor,'800001');
 assert.equal(confirmSupplierNumber(state,reference,'800001',at,authorized),false);
 assert.throws(()=>confirmSupplierNumber(state,reference,'800002',at,authorized),/divergente/);
});

test('o PDF enviado contém o mesmo link clicável da confirmação do fornecedor',async()=>{
 const {jsPDF}=await import('jspdf');
 const {supplierOrderDocument}=await import('../supabase/functions/order-communications/supplier-order-template.mjs');
 const token=await makeConfirmationToken({id:'envio:1'},'segredo de teste',0);
 const confirmationUrl='https://forte-vendas.onrender.com/confirmar-pedido.html#t='+token;
 const order={...fixture().comprasFornecedor[0],itens:[{produto:'Cimento',qtd:40,pesoKg:2000,custoUnitario:25}]};
 const pdf=supplierOrderDocument(jsPDF,order,{confirmationUrl}).output();
 assert.match(pdf,/FORNECEDOR: CONFIRME O N/);
 assert.match(pdf,/1\. TOQUE AQUI PARA ABRIR/);
 assert.match(pdf,/2\. Digite o n.* na ind/);
 assert.match(pdf,/3\. Toque em Enviar/);
 assert.match(pdf,/\/Subtype \/Link/);
 assert.ok(pdf.includes('/URI ('+confirmationUrl+')'));
 for(const [input,options] of [
  [order,{}],
  [order,{confirmationUrl,internal:true}],
  [{...order,previaInterna:true},{confirmationUrl}],
  [order,{confirmationUrl:'https://outro.example/confirmar-pedido.html#t='+token}]
 ]){
  assert.doesNotMatch(supplierOrderDocument(jsPDF,input,options).output(),/\/Subtype \/Link/);
 }
});


test('a primeira resposta com o número já registrado entra no histórico sem alterar a OS',()=>{
 const state=fixture();
 const previous='2026-12-09T14:00:00Z';
 Object.assign(state.comprasFornecedor[0],{numeroPedidoFornecedor:'000123',confirmadoEm:previous,confirmadoPor:'Cadastro interno'});
 Object.assign(state.cargas[0],{numeroPedidoFornecedor:'000123',fase:'EM ENTREGA'});
 const before=structuredClone(state.cargas[0]);
 assert.equal(confirmSupplierNumber(state,'envio:1','000123',at),true);
 assert.equal(state.retornosFornecedor[0].receivedAt,at);
 assert.equal(state.comprasFornecedor[0].confirmadoEm,previous);
 assert.deepEqual(state.cargas[0],before);
 assert.equal(confirmSupplierNumber(state,'envio:1','000123',at),false);
 assert.equal(state.retornosFornecedor.length,1);
 assert.throws(()=>confirmSupplierNumber(state,'envio:1','000124',at),/divergente/);
});
