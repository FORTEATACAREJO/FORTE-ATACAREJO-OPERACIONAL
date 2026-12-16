import test from 'node:test';import assert from 'node:assert/strict';import {partsOf,describeDocument,historyMessages} from '../supabase/functions/gmail-central/domain.mjs';
test('XML identity takes priority over payment subject and preserves destination CNPJ zeros',()=>{const r=describeDocument('nota.xml','pagamento boleto',{nfeProc:{NFe:{infNFe:{'@_Id':'NFe'+'1'.repeat(44),dest:{CNPJ:'00123456000190'},det:[{prod:{xPed:'FORTE-123'}}]}}}});assert.equal(r.kind,'XML_NFE');assert.equal(r.cnpj,'00123456000190');assert.equal(r.nfe_key,'1'.repeat(44));assert.deepEqual(r.destinations,['vendas','fiscal']);});
test('Conflicting order references never produce an automatic link',()=>assert.equal(describeDocument('nf.xml','',{NFe:{infNFe:{det:[{prod:{xPed:'A'}},{prod:{xPed:'B'}}]}}}).order_reference,null));
test('Nested and root attachments are preserved',()=>assert.equal(partsOf({filename:'raiz.xml',parts:[{parts:[{filename:'boleto.pdf'}]}]}).length,2));
test('Repeated history notifications only enqueue each message once',()=>assert.deepEqual(historyMessages({history:[{messagesAdded:[{message:{id:'1'}},{message:{id:'1'}},{message:{id:'2'}}]}]}),['1','2']));
test('Freight document is visible only to its intended modules',()=>assert.deepEqual(describeDocument('comprovante_frete.pdf').destinations,['vendas','frete']));
import {orderMime} from '../supabase/functions/gmail-central/mime.mjs';
test('Order e-mail rejects header injection',()=>assert.throws(()=>orderMime({to:'fornecedor@example.com\r\nBcc: fraud@example.com'},'QQ==')));
test('Order e-mail uses the central sender and a PDF attachment',()=>{const raw=orderMime({to:'fornecedor@example.com',reference:'FORTE-001',message:'Confirmação do pedido'},'JVBERg==');const mime=atob(raw.replace(/-/g,'+').replace(/_/g,'/'));assert.ok(mime.includes('From: fiscalforteatacarejo@gmail.com'));assert.ok(mime.includes('Content-Type: application/pdf'));assert.ok(mime.includes('Reply-To: fiscalforteatacarejo@gmail.com'));});

test('CIPLAN SAP confirmation is staged once and preserves its OS when the filial order is saved',async()=>{
 const {readCiplanPortalMail,pendingCiplanOrder,ciplanPortalItems,ciplanPortalBuyer,existingCiplanOrders}=await import('../supabase/functions/gmail-central/ciplan-portal.mjs');
 const {signCiplanPortalOrder,verifyCiplanPortalOrder}=await import('../supabase/functions/gmail-central/ciplan-portal-evidence.mjs');
 const {applyWorkflow,nextOS,supplierProducts}=await import('../supabase/functions/orders-workflow/domain.mjs');
 const address='BR_Svc_RelaySAP@ciplan.com.br',number='41570000';
 const html=`Enviamos a confirmação do seu pedido no. ${number}. <table><tr><th>Código do Produto</th><th>Descrição</th><th>Quantidade</th></tr><tr><td>900000190</td><td>CIMENTO CIPLAN USO GERAL 50KG</td><td>440,000 SC</td></tr></table>Frete: CIF<br>Condição de Pagamento: D014 - Pagamento 14 dias`;
 const message={id:'abc123',internalDate:String(Date.parse('2026-12-16T19:00Z')),labelIds:['INBOX'],
  payload:{mimeType:'text/html',body:{data:Buffer.from(html).toString('base64url')},headers:[
   {name:'From',value:'Ciplan Cimento Planalto SA <'+address+'>'},
   {name:'Subject',value:'Ciplan - Pedido de Venda '+number},
   {name:'Authentication-Results',value:'mx.google.com; dkim=pass header.i=@ciplan.com.br header.s=selector1; dmarc=pass (p=REJECT) header.from=ciplan.com.br'},
  ]}};
 const confirmation=readCiplanPortalMail(message);
 assert.equal(confirmation?.itens[0].qtd,440);
 assert.equal(readCiplanPortalMail({...message,labelIds:['SPAM']}),null);
 assert.equal(readCiplanPortalMail({...message,payload:{...message.payload,headers:message.payload.headers.slice(0,2)}}),null);
 const state={settings:{nextOsSeq:7},unidades:[{id:'u2',nome:'FILIAL - CALDAS NOVAS/GO',cidade:'CALDAS NOVAS',uf:'GO'}],
  fornecedores:[{id:'f-ciplan',nome:'CIPLAN',modalidadeFrete:'CIF'}],locais:[{id:'l5',nome:'Sobradinho'}],
  produtos:[{id:'cp2',fornecedorId:'f-ciplan',nome:'CP II',nomeExatoContador:'CIMENTO CIPLAN USO GERAL 50KG',marca:'CIPLAN',pesoKg:50,precoNegociado:22,palletQtd:40}]};
 assert.equal(pendingCiplanOrder(state,confirmation,nextOS),true);
 assert.equal(pendingCiplanOrder(state,{...confirmation,messageId:'abc124'},nextOS),false);
 assert.equal(state.ciplanPortalOrders[0].os,'OS-000007');
 assert.equal(nextOS(state),'OS-000008');
 const staged=state.ciplanPortalOrders[0];
 staged.signature=await signCiplanPortalOrder('fixture','empresa',staged);
 assert.equal(await verifyCiplanPortalOrder('fixture','empresa',staged),true);
 assert.equal(await verifyCiplanPortalOrder('fixture','outra empresa',staged),false);
 assert.equal(await verifyCiplanPortalOrder('fixture','empresa',{...staged,os:'OS-000099'}),false);
 const actor={user_id:'actor',nome:'Admin',perfil:'MASTER',ativo:true,status_aprovacao:'APROVADO'};
 const input={action:'SUPPLIER_CREATE',requestId:'email-ciplan',ciplanPortalNumber:number,numeroPedidoFornecedor:number,
  fornecedorId:'f-ciplan',unidadeId:ciplanPortalBuyer(state).id,modalidadeFrete:'CIF',pagamento:'21 dias',
  origem:'Sobradinho',destino:'Obra',destinoTipo:'VENDA DIRETA',regraPallets:'Sem pallets',
  itens:ciplanPortalItems(confirmation,supplierProducts(state,'f-ciplan'))};
 const meta={id:'order',at:'2026-12-16T20:00:00Z'};
 const existing=applyWorkflow(state,{...input,requestId:'existing',pagamento:'14 dias',ciplanPortalNumber:undefined,
  numeroPedidoFornecedor:undefined},actor,{id:'existing',at:'2026-12-16T18:00:00Z'});
 assert.equal(existingCiplanOrders(existing.state,confirmation).length,1);
 assert.throws(()=>applyWorkflow(existing.state,input,actor,meta),/OS CIPLAN existente/);
 assert.throws(()=>applyWorkflow(state,{...input,unidadeId:'u1'},actor,meta),/Caldas Novas/);
 const out=applyWorkflow(state,input,actor,meta);
 assert.equal(out.result.numero,'OS-000007');
 assert.equal(out.state.comprasFornecedor[0].pagamento,'21 dias');
 assert.equal(out.state.comprasFornecedor[0].itens[0].custoUnitario,22);
 assert.equal(out.state.comprasFornecedor[0].pedidoRegistradoExternamente,true);
 assert.equal(out.state.cargas[0].numeroPedidoFornecedor,number);
 assert.deepEqual(out.state.ciplanPortalOrders,[]);
 assert.equal(pendingCiplanOrder(out.state,confirmation,nextOS),false);
 assert.equal(applyWorkflow(out.state,input,actor,meta).replayed,true);
});
