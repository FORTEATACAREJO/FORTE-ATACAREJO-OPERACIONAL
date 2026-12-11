import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purchaseReport} from '../apps/web/src/orders-reports.js';

const purchase=()=>({
 id:'pedido-1',numero:'OS-000001',status:'RASCUNHO — NÃO ENVIADO',
 criadaEm:'2026-11-23T20:00:00-03:00',fornecedor:'CIPLAN CIMENTO PLANALTO S.A.',
 unidade:'Filial Caldas Novas / GO',cnpjComprador:'49.832.961/0002-32',
 codigoFornecedor:'242489',fornecedorSnapshot:{
  razaoSocial:'CIPLAN CIMENTO PLANALTO S.A.',cnpj:'00.057.240/0001-22',
  inscricaoEstadual:'0732872500112',telefone:'6134879002'
 },
 itens:[
  {produto:'CIMENTO CIPLAN CP II-Z-32 50 KG',qtd:760,pesoKg:38000,custoUnitario:30,total:22800},
  {produto:'CIMENTO CIPLAN EXTRA FORTE 40 KG',qtd:50,pesoKg:2000,custoUnitario:28,total:1400}
 ],pesoKg:40000,pagamento:'14 dias',modalidadeFrete:'CIF',regraPallets:'Sem pallets',
 destino:'Caldas Novas / GO',origem:'Sobradinho / DF',placas:[],motorista:'',
 numeroPedidoFornecedor:'',dataCarregamento:'2026-11-28'
});

test('modelo aprovado: PDF A4 de uma página com OS, comprador, fornecedor, itens, valores e confirmação',()=>{
 const pdf=purchaseReport(purchase(),false);
 const raw=pdf.output();
 assert.equal(pdf.getNumberOfPages(),1);
 assert.match(raw,/PEDIDO DE COMPRA AO FORNECEDOR/);
 assert.match(raw,/OS-000001/);
 assert.match(raw,/informe a nossa OS OS-000001 no campo Informa/);
 assert.match(raw,/CIPLAN CIMENTO PLANALTO/);
 assert.match(raw,/49\.832\.961\/0002-32/);
 assert.match(raw,/00\.057\.240\/0001-22/);
 assert.match(raw,/242489/);
 assert.match(raw,/760/);
 assert.match(raw,/50 KG/);
 assert.match(raw,/TOTAL DOS PRODUTOS/);
 assert.match(raw,/CONFIRMA.C.O DO FORNECEDOR|CONFIRMA/);
 assert.match(raw,/14 dias/);
 assert.match(raw,/CIF/);
 assert.doesNotMatch(raw,/Data de carregamento|Data prevista para carregamento|28\/11\/2026/);
});
test('preços ausentes não são inventados e não geram zero financeiro',()=>{
 const order=purchase();
 delete order.itens[0].custoUnitario;delete order.itens[0].total;
 const raw=purchaseReport(order,false).output();
 assert.match(raw,/CONFERIR PRE.OS ANTES DE ENVIAR/);
 assert.match(raw,/R\$ a confirmar/);
});
test('número do pedido da indústria permanece separado da OS interna',()=>{
 const order=purchase();order.numeroPedidoFornecedor='INDUSTRIA-7788';
 const raw=purchaseReport(order,false).output();
 assert.match(raw,/OS-000001/);
 assert.match(raw,/INDUSTRIA-7788/);
});
test('pedidos maiores são paginados sem descartar produtos',()=>{
 const order=purchase();
 order.itens=Array.from({length:14},(_,i)=>({
  produto:'CIMENTO CIPLAN LOTE '+String(i+1).padStart(2,'0')+' 50 KG',
  qtd:40,pesoKg:2000,custoUnitario:27,total:1080
 }));
 order.pesoKg=28000;
 const pdf=purchaseReport(order,false);
 assert(pdf.getNumberOfPages()>1);
 const raw=pdf.output();
 for(let n=1;n<=14;n++)assert(raw.includes('LOTE '+String(n).padStart(2,'0')));
});
test('ordem de carregamento permanece documento separado, exigindo pedido oficial',()=>{
 const order=purchase();
 assert.throws(()=>purchaseReport(order,true),/número oficial/);
 order.numeroPedidoFornecedor='INDUSTRIA-7788';
 const raw=purchaseReport(order,true).output();
 assert.match(raw,/ORDEM DE CARREGAMENTO/);
 assert.match(raw,/INDUSTRIA-7788/);
 assert.doesNotMatch(raw,/PEDIDO DE COMPRA AO FORNECEDOR/);
});

test('pedido ao fornecedor e cópia interna incluem os dados do motorista sem valor de frete',()=>{
 const order={...purchase(),motorista:'MOTORISTA TESTE',placas:['ABC1D23','DEF2E34','GHI3J45'],motoristaSnapshot:{cpf:'12345678909',rntrc:'RNTRC-TESTE',whatsapp:'5534990000001',capacidadeMaximaKg:42000},freteValor:7654.32};
 const copy=purchaseReport(order,false,{internal:true}).output();
 assert.match(copy,/N.O ENVIAR AO FORNECEDOR/);
 for(const value of ['CPF do motorista','12345678909','ABC1D23','DEF2E34','GHI3J45'])assert(copy.includes(value));
 const external=purchaseReport(order,false).output();
 for(const value of ['MOTORISTA TESTE','12345678909','ABC1D23','DEF2E34','GHI3J45','5534990000001','42.000 kg'])assert(external.includes(value));
 assert.doesNotMatch(external,/RNTRC-TESTE|7\.654,32|7654\.32/);
});

test('pedido de três produtos com motorista e confirmação cabe em uma folha A4',()=>{
 const order=purchase();
 order.itens.push({produto:'ARGAMASSA AC2 CIPLAN 20 KG',qtd:100,pesoKg:2000,custoUnitario:15.143,total:1514.3});
 Object.assign(order,{motorista:'Motorista de Teste',placas:['ABC1D23'],numeroPedidoFornecedor:'0006020972',motoristaSnapshot:{cpf:'00000000001',whatsapp:'5534990000001',capacidadeMaximaKg:40000}});
 const pdf=purchaseReport(order);
 assert.equal(pdf.getNumberOfPages(),1);
 for(const text of ['0006020972','ABC1D23','40.000 kg','ARGAMASSA AC2','5534990000001'])assert(pdf.output().includes(text));
});

test('ordem do motorista com três produtos e acerto autorizado cabe em uma folha',()=>{
 const order=purchase();
 order.itens.push({produto:'ARGAMASSA AC2',qtd:100,pesoKg:2000,custoUnitario:15,total:1500});
 Object.assign(order,{numeroPedidoFornecedor:'0006020972',motorista:'Motorista Teste',placas:['ABC1D23'],motoristaSnapshot:{cpf:'00000000001',cnhNumero:'TESTECNH',whatsapp:'5534990000001',capacidadeMaximaKg:42000}});
 const d=purchaseReport(order,true,{freightPayment:{mode:'FOB',amount:1800,pix:'CHAVE-TESTE-DO-VEICULO'}});
 assert.equal(d.getNumberOfPages(),1);
 for(const value of ['CHAVE-TESTE-DO-VEICULO','1.800,00','ABC1D23','TESTECNH','5534990000001','TOTAL DA CARGA'])assert(d.output().includes(value));
 assert(!d.output().includes('TOTAL DA COMPRA'));
});
