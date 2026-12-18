import assert from 'node:assert/strict';
import {test} from 'node:test';
import {implantationIntake} from '../../../apps/web/src/implantation-intake.mjs';
import {matchIntakeDriver,readBuyerTransport,readSupplierIntakeMail,resolveSupplierIntake,supplierContacts,supplierIntakeQueries,supplierWhatsappIntake,votorantimIntakeContact,VOTORANTIM_INTAKE_START} from '../../../supabase/functions/gmail-central/supplier-intake.mjs';

const from='vendas.cimentocsn@csn.com.br';
const state={fornecedores:[
 {id:'csn',nome:'CSN',emailPedidos:from,whatsapp:'61999990001'},
 {id:'outro',nome:'Outro fornecedor',emailPedidos:'pedidos@example.com'}
]};
const contacts=supplierContacts(state);

test('Implantação reúne CIPLAN, Gmail, e-mail corporativo e WhatsApp sem repetir pedidos já gravados',()=>{
 const app={
  comprasFornecedor:[{fornecedorId:'f-ciplan',numeroPedidoFornecedor:'41574506',numero:'OS-000007'}],
  ciplanPortalOrders:[
   {os:'OS-000007',numero:'41574506',receivedAt:'2026-12-16T10:00:00Z'},
   {os:'OS-000008',numero:'41574509',receivedAt:'2026-12-16T11:00:00Z'}
  ],
  supplierIntake:[
   {id:'csn',fornecedorId:'f-csn',numero:'0009230171',os:'OS-000012',channel:'Gmail',recebidoEm:'2026-12-17T19:16:56Z'},
   {id:'duplicate',fornecedorId:'f-csn',numero:'0009230171',channel:'E-mail'},
   {id:'email',fornecedorId:'f-nacional',numero:'123456',channel:'E-mail',recebidoEm:'2026-12-17T20:00:00Z'},
   {id:'wa',fornecedorId:'f-votorantim',numero:'353535',channel:'WhatsApp',recebidoEm:'2026-12-17T23:10:00Z'},
   {id:'comment',fornecedorId:'f-csn',channel:'Gmail',excerpt:'Placas incluídas'}
  ]
 };
 assert.deepEqual(implantationIntake(app).map(row=>[row.id,row.channel]),[
  ['wa','WhatsApp'],['email','E-mail'],['csn','Gmail'],['ciplan:41574509','Gmail']
 ]);
});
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

test('confirmação corporativa Votorantim só é associada quando a marca está identificada',()=>{
 const sender='vc-crc-votorantimcimentos@vcimentos.com';
 const contacts=[{id:'f-voto-t',nome:'Votorantim / Tocantins',emails:[]},{id:'f-voto-i',nome:'Votorantim / Itaú',emails:[]}];
 const message={id:'abc123',internalDate:String(VOTORANTIM_INTAKE_START),snippet:'Seu pedido de compra n° 2053748609 foi gerado. Produto: Cimento Tocantins.',
  payload:{headers:[{name:'From',value:sender},{name:'Subject',value:'Confirmação de Pedido'},
   {name:'Authentication-Results',value:'mx.google.com; dmarc=pass header.from=vcimentos.com'}]}};
 assert.equal(new Date(VOTORANTIM_INTAKE_START).toISOString(),'2027-12-18T15:10:00.000Z');
 const parsed=readSupplierIntakeMail(message,votorantimIntakeContact(message,contacts,sender));
 assert.equal(parsed[0].numero,'2053748609');
 assert.equal(parsed[0].fornecedorId,'f-voto-t');
 assert.deepEqual(votorantimIntakeContact({...message,snippet:'Pedido gerado. Produto: Argamassa ACI.'},contacts,sender),[]);
});
