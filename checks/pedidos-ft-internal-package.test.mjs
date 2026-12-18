import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {osPrintCover,osSupplierInvoiceNumbers} from '../apps/web/src/os-print-cover.mjs';
import {internalCover,internalPackageSelection,assembleInternalPDF,assembleOSPrintPDF,billingImagePDF,CLIENT_GALLERY_ACCEPT,CLIENT_BILLING_ACCEPT,prepareBillingFile,isBillingPDF} from '../apps/web/src/pedidos-ft-internal-package.mjs';
const doc=(id,categoria,extra={})=>({id,categoria,filename:id+'.pdf',storagePath:'tenant/'+id,storageBucket:'private',cargaId:'c',validationStatus:'RECEBIDO',...extra});
const fixture=()=>({carga:{id:'c',numeroOS:'OS-TESTE',fornecedor:'FORNECEDOR-TESTE'},reconciliation:{status:'CONCILIADA'},clients:[{id:'a',nome:'CLIENTE-TESTE',items:[{id:'s'}],salesGroups:[{id:'g',numero:'VEN-1'}]}],sales:[{id:'s',grupoPedidoId:'g',clienteId:'a',produto:'ITEM-VENDA',qtd:2,precoUnitario:28.75,totalVenda:57.5}],items:[{produto:'ITEM-CUSTO',qtd:2,custoUnitario:13.4567,total:26.91}],finance:{custoFornecedor:26.91,receitaVendas:57.5,freteDescontado:0,resultadoAposFrete:30.59},documents:[doc('nf','PDF NF'),doc('xml','XML NF',{filename:'nf.xml'}),doc('boleto','BOLETO CLIENTE',{clienteId:'a',vendaId:'g'}),doc('outro','BOLETO CLIENTE',{clienteId:'b',vendaId:'g'}),doc('solto','BOLETO CLIENTE'),doc('outra-os','PDF NF',{cargaId:'x'}),doc('frete','COMPROVANTE FRETE')]});
test('capas são internas e Juliana recebe preços de venda sem resumo de custo',()=>{
 const d=fixture(),juliana=internalCover(d,'JULIANA').output(),pedro=internalCover(d,'PEDRO').output();
 for(const v of ['CLIENTE-TESTE','28,75','57,50'])assert(juliana.includes(v),v);
 assert(!juliana.includes('ITEM-CUSTO'));assert(!juliana.includes('13,4567'));assert(pedro.includes('13,4567'));
 assert.deepEqual(internalPackageSelection(d,'JULIANA').map(x=>x.id),['nf','xml','boleto']);
 assert.deepEqual(internalPackageSelection(d,'PEDRO').map(x=>x.id),['nf','xml','boleto','frete']);
 assert.throws(()=>internalPackageSelection(d,'CLIENTE'),/interno/);
});
test('incorpora páginas originais e falha sem produzir pacote quando falta um PDF',async()=>{
 const d=fixture(),original=await PDFDocument.create();original.addPage();const bytes=await original.save(),read=[];
 const result=await assembleInternalPDF(d,'JULIANA',async x=>{read.push(x.id);return bytes;});
 const combined=await PDFDocument.load(result);assert.equal(combined.getPageCount(),internalCover(d,'JULIANA').getNumberOfPages()+2);assert.deepEqual(read,['nf','boleto']);
 await assert.rejects(assembleInternalPDF(d,'JULIANA',async x=>{if(x.id==='boleto')throw Error('indisponível');return bytes;}),/boleto.pdf/);
});

test('impressão da OS reúne PDF e foto, exclui XML e arquivo de outra carga',async()=>{
 const d=fixture(),original=await PDFDocument.create();
 original.addPage([420,600]);original.addPage([420,600]);
 const pdf=new Blob([await original.save()],{type:'application/pdf'});
 const png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG1sAAAAASUVORK5CYII=','base64')],{type:'image/png'});
 const billing=[doc('boleto','BOLETO CLIENTE'),doc('pix','COMPROVANTE PAGAMENTO CLIENTE',{filename:'pix.png',fileId:'foto'}),
  doc('xml','XML NF'),doc('xml-2','ANEXO DA VENDA',{filename:'nota.XML'}),
  doc('outra-os','PDF NF',{cargaId:'x'})];
 const read=[];
 const combined=await PDFDocument.load(await assembleOSPrintPDF(d,billing,async a=>{
  read.push(a.id);
  return a.id==='pix'?png:pdf;
 }));
 assert.deepEqual(read,['boleto','pix']);
 assert.deepEqual(combined.getPages().slice(-3).map(page=>Math.round(page.getWidth())),[420,420,595]);
 await assert.rejects(assembleOSPrintPDF(d,[billing[1]],async()=>undefined),/pix\.png.*indisponível/);
});

test('foto PNG torna-se PDF A4 e entra no dossiê sem mudar o vínculo',async()=>{
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG1sAAAAASUVORK5CYII=','base64');
 const bytes=await billingImagePDF(png,'image/png');
 const pdf=await PDFDocument.load(bytes);
 assert.equal(pdf.getPageCount(),1);
 assert.equal(pdf.getPage(0).getWidth(),595.28);
 const d=fixture();d.documents=[doc('foto-faturamento','COMPROVANTE PAGAMENTO CLIENTE',{clienteId:'a',vendaId:'g'})];
 const result=await assembleInternalPDF(d,'JULIANA',async()=>bytes);
 assert.equal((await PDFDocument.load(result)).getPageCount(),internalCover(d,'JULIANA').getNumberOfPages()+1);
 assert.match(CLIENT_GALLERY_ACCEPT,/image\/jpeg/);assert.match(CLIENT_GALLERY_ACCEPT,/image\/png/);assert.match(CLIENT_GALLERY_ACCEPT,/image\/webp/);
 await assert.rejects(billingImagePDF(new Uint8Array([1,2,3]),'image/png'));
});

test('campo de faturamento permite PDF e fotos; PDF permanece original',async()=>{
 assert.match(CLIENT_BILLING_ACCEPT,/application\/pdf/);
 assert.match(CLIENT_GALLERY_ACCEPT,/image\/\*/);
 const pdf=new File(['%PDF-'], 'boleto.pdf',{type:'application/pdf'});
 assert.equal(isBillingPDF(pdf),true);
 assert.equal(await prepareBillingFile(pdf),pdf);
 const noMime=new File(['%PDF-'],'boleto.pdf');assert.equal((await prepareBillingFile(noMime)).type,'application/pdf');
 assert.equal(isBillingPDF({name:'comprovante.jpg',type:'image/jpeg'}),false);
 await assert.rejects(prepareBillingFile({name:'arquivo.txt',type:'text/plain'}),/imagem ou PDF/);
});
test('falha do createImageBitmap usa decodificador alternativo e apresenta erro legível',async()=>{
 const oldBitmap=globalThis.createImageBitmap,oldImage=globalThis.Image;
 let fallback=false;
 try{
  globalThis.createImageBitmap=async()=>{throw Error('unsupported');};
  globalThis.Image=class {set src(value){fallback=true;this.onerror();}};
  const file=new Blob(['not an image'],{type:'image/jpeg'});
  Object.defineProperty(file,'name',{value:'foto.jpg'});
  await assert.rejects(prepareBillingFile(file),/Formato não reconhecido/);
  assert.equal(fallback,true);
 }finally{
  if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;
  if(oldImage===undefined)delete globalThis.Image;else globalThis.Image=oldImage;
 }
});

test('foto PNG válida ainda vira PDF quando os decodificadores do celular falham',async()=>{
 const oldBitmap=globalThis.createImageBitmap,oldImage=globalThis.Image;
 try{globalThis.createImageBitmap=async()=>{throw Error('unsupported');};globalThis.Image=class{set src(v){this.onerror();}};
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG1sAAAAASUVORK5CYII=','base64');
 const out=await prepareBillingFile(new File([bytes],'comprovante.png',{type:'image/png'}));assert.equal(out.type,'application/pdf');assert.equal((await PDFDocument.load(await out.arrayBuffer())).getPageCount(),1);
 }finally{if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;if(oldImage===undefined)delete globalThis.Image;else globalThis.Image=oldImage;}
});

test('dossiê ordena anexos por assunto e preserva as páginas originais',async()=>{
 const d=fixture();
 const cash={numero:'DIN-TESTE',venda:'VEN-1',cliente:'CLIENTE-TESTE',valorCentavos:5750,data:'2026-12-18',registradoEm:'2026-12-18T14:00:00Z',registradoPor:'OPERADOR'};
 const attachments=[doc('frete','COMPROVANTE FRETE'),doc('boleto','BOLETO CLIENTE',{vendaId:'g'}),
  doc('interna','NF VENDA PDF',{vendaId:'s'}),doc('fabrica','PDF NF'),
  doc('dinheiro','COMPROVANTE PAGAMENTO CLIENTE',{vendaId:'g',recebimentoDinheiro:cash})];
 const sizes={fabrica:401,interna:402,boleto:403,dinheiro:404,frete:405};
 const seen=[];
 const bytes=await assembleOSPrintPDF(d,attachments,async doc=>{
  seen.push(doc.id);
  const original=await PDFDocument.create();
  original.addPage([sizes[doc.id],650]);
  return new Blob([await original.save()],{type:'application/pdf'});
 });
 const pdf=await PDFDocument.load(bytes);
 assert.equal(pdf.getTitle(),'Documentação da OS-TESTE');
 assert.deepEqual(seen,['fabrica','interna','boleto','dinheiro','frete']);
 assert.deepEqual(pdf.getPages().slice(-6).map(page=>Math.round(page.getWidth())),[401,402,403,595,404,405]);
});

test('OS consolidada reúne pedidos, entregas e nota fiscal em uma folha antes dos anexos',async()=>{
 const d=fixture();
 d.order={id:'buy',numero:'OS-TESTE',numeroPedidoFornecedor:'1234',itens:d.items};
 Object.assign(d.carga,{numeroPedidoFornecedor:'1234',ordemRevisadaEm:'2026-12-18',destino:'Endereço antigo da carga'});
 d.sales[0].destino='Rua da Entrega, 5';
 d.sales.push({...d.sales[0],id:'s2',totalVenda:10});
 const keyBase='3526121234567800019955001000203580123456789';
 let sum=0,weight=2;
 for(const digit of [...keyBase].reverse()){sum+=Number(digit)*weight;weight=weight===9?2:weight+1;}
 const check=11-sum%11;
 const note=doc('supplier-nf','PDF NF',{filename:keyBase+(check>=10?0:check)+'.pdf'});
 assert.deepEqual(osSupplierInvoiceNumbers(d,[note]),['203580']);
 const foreign=doc('foreign','XML NF',{cargaId:'other',filename:note.filename});
 assert.deepEqual(osSupplierInvoiceNumbers(d,[foreign]),[]);
 const cover=osPrintCover(d,[{group:'Fornecedor',title:'Nota fiscal do fornecedor',first:1,last:1}],1,[note]);
 const content=cover.output();
 for(const value of ['Ordem de servi','Rua da Entrega, 5','67,50','203580','1234'])assert(content.includes(value),value);
 assert.equal(content.split('Rua da Entrega, 5').length,2);
 assert(!content.includes('Endere\xe7o antigo da carga'));
 const original=await PDFDocument.create();original.addPage([420,650]);
 const bytes=await original.save();
 const pdf=await PDFDocument.load(await assembleOSPrintPDF(d,[note],()=>new Blob([bytes],{type:'application/pdf'})));
 assert.equal(pdf.getPageCount(),2);
 assert.equal(pdf.getPage(1).getWidth(),420);
});

test('folha A4 detalha compra, vendas e comprovantes pelos respectivos clientes',()=>{
 const d=fixture();
 Object.assign(d.carga,{modalidadeFrete:'FOB',freteValor:880,fretePorTon:22,motorista:'Motorista Teste',freteRegistradoEm:'2026-12-18'});
 d.finance.freteDescontado=880;
 d.printDetails={pix:'frete@example.test',proofs:{pixA:{valorCentavos:1750,efetivado:true},boletoB:{valorCentavos:26000,efetivado:false}}};
 Object.assign(d.sales[0],{cargaId:'c',destino:'Rua A',numeroVenda:'VEN-1'});
 d.sales.push({id:'outro',cargaId:'c',cliente:'Cliente B',destino:'Rua B',numeroVenda:'VEN-2',produto:'ITEM-B',qtd:8,precoUnitario:32.5,totalVenda:260});
 const attachments=[doc('pixA','COMPROVANTE PAGAMENTO CLIENTE',{vendaId:'g'}),
  doc('boletoB','BOLETO CLIENTE',{vendaId:'outro'}),
  doc('cashB','COMPROVANTE PAGAMENTO CLIENTE',{vendaId:'outro',recebimentoDinheiro:{valorCentavos:26000}})];
 const index=attachments.map((entry,i)=>({group:i?'Cliente B':'Cliente A',title:entry.categoria,first:i+1,last:i+1}));
 const pdf=osPrintCover(d,index,1,attachments),content=pdf.output();
 for(const value of ['ITEM-CUSTO','13,4567','26,91','ITEM-VENDA','28,75','57,50','ITEM-B','32,50','260,00','17,50','880,00','frete@example.test','Rua A','Rua B','Motorista Teste','Boleto do cliente anexado','documento de faturamento','Registro em dinheiro'])assert(content.includes(value),value);
 assert.equal(pdf.getNumberOfPages(),1);
 const cif=osPrintCover({...d,carga:{...d.carga,modalidadeFrete:'CIF'}},[],1,attachments).output();
 assert(cif.includes('Frete CIF'));assert(!cif.includes('frete@example.test'));
});

test('OS imprime a data da compra, a emissão fiscal e os vencimentos dos boletos vinculados',()=>{
 const d=fixture();
 d.order={id:'buy',criadaEm:'2026-12-17T01:10:00Z'};
 d.printDetails={supplierDates:{invoiceDates:['2026-12-16T16:15:26-03:00'],boletoDueDates:['2026-12-30','2027-01-06']}};
 const customerBoleto=doc('customer','BOLETO CLIENTE',{vendaId:'g',vencimento:'2026-12-22'});
 const otherOS=doc('another','BOLETO FORNECEDOR',{cargaId:'outra-os',vencimento:'2026-12-19'});
 const original=doc('supplier','BOLETO FORNECEDOR',{vencimento:'2026-12-30'});
 const pdf=osPrintCover(d,[],1,[customerBoleto,otherOS,original]),content=pdf.output();
 for(const date of ['16/12/2026','30/12/2026','06/01/2027'])assert(content.includes(date),date);
 assert.equal(content.split('16/12/2026').length,3);
 assert(!content.includes('22/12/2026'));assert(!content.includes('19/12/2026'));
 assert.equal(pdf.getNumberOfPages(),1);
});
