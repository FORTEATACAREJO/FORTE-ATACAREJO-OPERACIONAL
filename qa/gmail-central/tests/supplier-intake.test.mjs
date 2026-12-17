import assert from 'node:assert/strict';
import {test} from 'node:test';
import {matchIntakeDriver,readBuyerTransport,readSupplierIntakeMail,resolveSupplierIntake,supplierContacts,supplierIntakeQueries,supplierWhatsappIntake} from '../../../supabase/functions/gmail-central/supplier-intake.mjs';

const from='vendas.cimentocsn@csn.com.br';
const state={fornecedores:[
 {id:'csn',nome:'CSN',emailPedidos:from,whatsapp:'61999990001'},
 {id:'outro',nome:'Outro fornecedor',emailPedidos:'pedidos@example.com'}
]};
const contacts=supplierContacts(state);
function mail(body,{sender=from,authentication='mx.google.com; dmarc=pass header.from=csn.com.br',labels=['INBOX']}={}){
 return {id:'abcd1234',internalDate:'1797527820000',labelIds:labels,payload:{
  mimeType:'text/plain',headers:[{name:'From',value:sender},{name:'Authentication-Results',value:authentication},{name:'Subject',value:'PEDIDOS - FORTE ATACAREJO'}],
  body:{data:Buffer.from(body).toString('base64url')}
 }};
}
test('Gmail lê todos os contatos cadastrados e mantém dois pedidos no mesmo e-mail separados',()=>{
 assert.match(supplierIntakeQueries(contacts)[0],/from:pedidos@example.com/);
 const body='Segue número dos pedidos:\n49.832.961/0002-32\n0009230171 - 760 sacos\n0009230178 - 800 sacos';
 const rows=readSupplierIntakeMail(mail(body),contacts);
 assert.deepEqual(rows.map(r=>[r.numero,r.qtd,r.cnpjComprador]),[
  ['0009230171',760,'49832961000232'],['0009230178',800,'49832961000232']
 ]);
 assert.notEqual(rows[0].id,rows[1].id);
 assert.deepEqual(readSupplierIntakeMail(mail(body,{sender:'impostor@csn.com.br'}),contacts),[]);
 assert.deepEqual(readSupplierIntakeMail(mail(body,{authentication:'mx.google.com; dmarc=fail header.from=csn.com.br'}),contacts),[]);
 assert.deepEqual(readSupplierIntakeMail(mail(body,{labels:['SENT']}),contacts),[]);
});

test('WhatsApp limita o painel a contatos cadastrados e OS do mesmo fornecedor',()=>{
 const inbound={id:'m1',threadId:'t',direction:'IN',text:'Pedido 9230171 referente à OS-000007',at:'2026-12-17T19:00:00Z'};
 const [row]=supplierWhatsappIntake({whatsappInboxThreads:[{id:'t',phone:'5561999990001'}],
  whatsappInboxMessages:[inbound,{...inbound,id:'out',direction:'OUT'},{...inbound,id:'unknown',threadId:'x'}]},contacts);
 assert.equal(row.channel,'WhatsApp');
 assert.equal(row.numero,'9230171');
 const purchase={id:'o',fornecedorId:'csn',numero:'OS-000007',cargaId:'c'};
 assert.equal(resolveSupplierIntake({...state,comprasFornecedor:[{...purchase,fornecedorId:'outro'}]},row),null);
 assert.equal(resolveSupplierIntake({...state,comprasFornecedor:[purchase]},row),purchase);
 assert.equal(resolveSupplierIntake({...state,comprasFornecedor:[{...purchase,numeroPedidoFornecedor:'9230178'}]},row),null);
});

test('resposta da própria Forte associa duas placas às quantidades únicas na conversa',()=>{
 const rows=readSupplierIntakeMail(mail('0009230171 - 760 sacos\n0009230178 - 800 sacos'),contacts);
 const reply=mail('760 placa Qwk3c38 Edson\n800 placa RMQ1H76 Marcos',{sender:'fiscal@example.com',labels:['SENT']});
 const enriched=readBuyerTransport(rows,[reply],'fiscal@example.com');
 assert.deepEqual(enriched.map(row=>[row.numero,row.placa,row.motoristaInformado]),[
  ['0009230171','QWK3C38','Edson'],['0009230178','RMQ1H76','Marcos']
 ]);
 const matched=matchIntakeDriver(enriched[0],[{placa:'QWK3C38',motoristaId:'edson',veiculoId:'v1'}],[{id:'edson',nome:'Edson Henrique de Freitas'}]);
 assert.equal(matched.motoristaRecebidoId,'edson');
 assert.deepEqual(matchIntakeDriver(enriched[0],[{placa:'QWK3C38',motoristaId:'marcos'}],[{id:'marcos',nome:'Marcos'}]),{});
 assert.deepEqual(readBuyerTransport([rows[0],{...rows[1],qtd:760}],[reply],'fiscal@example.com').map(row=>row.placa),[undefined,undefined]);
});
