import {PDFDocument} from 'pdf-lib';
import {buildPedidosFTDossier} from './pedidos-ft-model.mjs';
import {osPrintCover} from './os-print-cover.mjs';
import {purchaseReport,reportPDF} from './orders-reports.js';

const fmt=n=>n===null||n===undefined||n===''||!Number.isFinite(Number(n))?'Pendente':Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4});
const supplierCategories=new Set(['PDF NF','XML NF','BOLETO FORNECEDOR','NF PALLETS']);
const clientCategories=new Set(['BOLETO CLIENTE','COMPROVANTE PAGAMENTO CLIENTE','RECIBO A RECEBER','NF VENDA PDF','ANEXO DA VENDA']);
const activeClient=(d,doc)=>d.clients.some(c=>(!doc.clienteId||String(doc.clienteId)===String(c.id))&&(!doc.vendaId||c.items.some(i=>i.id===doc.vendaId)||c.salesGroups.some(g=>g.id===doc.vendaId))&&(doc.clienteId||doc.vendaId));
export function internalPackageSelection(d,role){
 if(!d||!['JULIANA','PEDRO'].includes(role))throw Error('Dossiê interno indisponível.');
 return d.documents.filter(doc=>{
  if(doc.cargaId&&doc.cargaId!==d.carga.id)return false;
  if(doc.clienteId||doc.vendaId)return activeClient(d,doc)&&(role==='PEDRO'||clientCategories.has(doc.categoria)||['PDF NF','XML NF'].includes(doc.categoria));
  if(clientCategories.has(doc.categoria))return false;
  return role==='PEDRO'||supplierCategories.has(doc.categoria);
 });
}
export function internalCover(d,role,docs=internalPackageSelection(d,role),title='DOSSIÊ INTERNO '+role){
 const os=d.order?.numero||d.carga.numeroOS||'OS não vinculada';
 const groups=d.clients.flatMap(c=>c.salesGroups.map(g=>({title:c.nome+' • '+g.numero,rows:d.sales.filter(v=>(v.grupoPedidoId||v.id)===g.id&&String(v.clienteId||v.cliente||v.id)===String(c.id)).map(v=>v.produto+' • '+v.qtd+' un. • Venda unitária: '+fmt(v.precoUnitario)+' • Total: '+fmt(v.totalVenda??(v.precoUnitario!=null&&v.precoUnitario!==''&&v.qtd!=null?Math.round(Number(v.precoUnitario)*Number(v.qtd)*100)/100:null))+' • Pagamento: '+(v.condicaoPagamento||v.formaPagamento||'Pendente')+(v.ordemCompraCliente?' • OC: '+v.ordemCompraCliente:''))})));
 const sections=[{title:'Identificação — uso interno',rows:['OS: '+os,'Fornecedor: '+(d.carga.fornecedor||'Pendente'),'Pedido oficial: '+(d.carga.numeroPedidoFornecedor||'Pendente'),'Motorista: '+(d.carga.motorista||'Pendente'),'Destino: '+(d.carga.destino||'Pendente'),'Distribuição: '+d.reconciliation.status]},...groups];
 if(role==='PEDRO')sections.push({title:'Compra e resultado — uso interno',rows:[...d.items.map(i=>i.produto+' • '+i.qtd+' un. • Custo unitário: '+fmt(i.custoUnitario)+' • Total: '+fmt(i.total??(i.custoUnitario!=null&&i.qtd!=null?Math.round(Number(i.custoUnitario)*Number(i.qtd)*100)/100:null))),'Total compra: '+fmt(d.finance.custoFornecedor),'Total vendas: '+fmt(d.finance.receitaVendas),'Frete descontado: '+fmt(d.finance.freteDescontado),'Resultado comercial após frete: '+fmt(d.finance.resultadoAposFrete)]});
 sections.push({title:'Índice dos documentos vinculados',rows:docs.length?docs.map(x=>x.categoria+' • '+(x.filename||'Sem nome')+' • '+(x.validationStatus||'Pendente')+(/\.xml$/i.test(x.filename||'')?' • XML original disponível separadamente para download':'')).concat(['Prévia de conferência: a impressão não valida documentos nem encerra a OS.']):['Nenhum documento vinculado.']});
 return reportPDF(title+' • '+os,sections);
}

export function cashReceiptPDF(doc,numeroOS){
 const r=doc.recebimentoDinheiro;
 return reportPDF('REGISTRO DE RECEBIMENTO EM DINHEIRO',[{title:r.numero,rows:[
  'OS: '+numeroOS,'Venda: '+r.venda,'Cliente: '+r.cliente,'Valor recebido: '+fmt(r.valorCentavos/100),
  'Data do recebimento: '+r.data.split('-').reverse().join('/'),'Registrado por: '+r.registradoPor,
  'Comprovante anexado: '+doc.filename
 ]}],{generatedAt:r.registradoEm});
}

async function appendPDF(destination,bytes){
 const original=await PDFDocument.load(bytes);
 for(const page of await destination.copyPages(original,original.getPageIndices()))destination.addPage(page);
}

const isXML=doc=>/\.xml$/i.test(doc.filename||'')||/^(application|text)\/(?:[\w.+-]+\+)?xml$/i.test(doc.mimeType||doc.contentType||'')||doc.categoria==='XML NF';

const printSections=[
 ['Fornecedor',{'PDF NF':'Nota fiscal do fornecedor','NF FORNECEDOR':'Nota fiscal do fornecedor','BOLETO FORNECEDOR':'Boleto do fornecedor','NF PALLETS':'Nota fiscal de paletes','COMPROVANTE ENVIO FORNECEDOR':'Comprovante de envio ao fornecedor'}],
 ['Clientes',{'NF VENDA PDF':'Nota fiscal do cliente','BOLETO CLIENTE':'Boleto do cliente','COMPROVANTE PAGAMENTO CLIENTE':'Comprovante de pagamento','RECIBO A RECEBER':'Recibo a receber','ANEXO DA VENDA':'Anexo da venda'}],
 ['Motorista e entrega',{'COMPROVANTE FRETE':'Comprovante de pagamento do frete','COMPROVANTE ENVIO MOTORISTA':'Comprovante de envio ao motorista','COMPROVANTE ENTREGA':'Comprovante de entrega'}]
];

function orderedPrintAttachments(d,docs){
 const sales=new Map(d.sales.flatMap(sale=>[[sale.id,sale],[sale.grupoPedidoId||sale.id,sale]]));
 const clients=new Map(d.clients.map((client,index)=>[String(client.id),{client,index}]));
 return docs.map(doc=>{
  const category=String(doc.categoria||'').trim().toUpperCase();
  const section=printSections.findIndex(([,labels])=>Object.hasOwn(labels,category));
  const labels=printSections[section]?.[1]||{};
  const sale=sales.get(doc.vendaId);
  const buyer=section===1?clients.get(String(doc.clienteId||sale?.clienteId||sale?.cliente||sale?.id||'')):null;
  const group=buyer?'Cliente · '+buyer.client.nome:printSections[section]?.[0]||'Outros documentos';
  const title=category==='ANEXO DA VENDA'||section===-1?doc.filename||labels[category]||'Anexo':labels[category];
  return {doc,group,title:sale?.numeroVenda&&section===1?title+' · '+sale.numeroVenda:title,section:section===-1?3:section,
   buyer:buyer?.index??clients.size,categoryOrder:Object.keys(labels).indexOf(category)};
 }).sort((a,b)=>a.section-b.section||a.buyer-b.buyer||a.categoryOrder-b.categoryOrder);
}

export async function assembleOSPrintPDF(d,documents,read){
 if(!d?.carga?.id)throw Error('OS indisponível para impressão.');
 const docs=documents.filter(doc=>!isXML(doc)&&(doc.fileId||doc.storagePath||doc.gmailSourceId)&&
  (!doc.cargaId||doc.cargaId===d.carga.id)&&(!doc.compraFornecedorId||doc.compraFornecedorId===d.order?.id));
 const body=await PDFDocument.create();
 const index=[];
 const addEntry=(group,title,first)=>index.push({group,title,first,last:body.getPageCount()});
 if(d.order?.itens?.length){
  const first=body.getPageCount()+1;
  await appendPDF(body,purchaseReport(d.order,false,{internal:true}).output('arraybuffer'));
  addEntry('Operação','Pedido de compra',first);
 }
 if(d.carga.ordemRevisadaEm&&d.carga.numeroPedidoFornecedor){
  const first=body.getPageCount()+1;
  await appendPDF(body,purchaseReport(d.carga,true).output('arraybuffer'));
  addEntry('Operação','Ordem de carregamento',first);
 }
 let size=0;
 for(const {doc,group,title} of orderedPrintAttachments(d,docs)){
  try{
   const file=await read(doc);
   if(!file?.size)throw Error('Arquivo original indisponível.');
   size+=file.size;
   if(size>80*1024*1024)throw Error('O pacote ultrapassa 80 MB.');
   const bytes=new Uint8Array(await file.arrayBuffer());
   const prefix=new TextDecoder().decode(bytes.subarray(0,512)).trimStart();
   if(isXML({...doc,mimeType:file.type})||/^<(?:\?xml|(?:[\w-]+:)?(?:nfeProc|NFe|procEventoNFe|evento))\b/i.test(prefix))continue;
   if(doc.recebimentoDinheiro){
    const first=body.getPageCount()+1;
    await appendPDF(body,cashReceiptPDF(doc,d.carga.numeroOS||d.carga.codigo).output('arraybuffer'));
    addEntry(group,'Registro de recebimento em dinheiro',first);
   }
   const first=body.getPageCount()+1;
   if(prefix.startsWith('%PDF-'))await appendPDF(body,bytes);
   else if(bytes[0]===255&&bytes[1]===216)await appendPDF(body,await billingImagePDF(bytes,'image/jpeg'));
   else if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)await appendPDF(body,await billingImagePDF(bytes,'image/png'));
   else if(/^image\//i.test(file.type||'')||/\.(webp|avif|heic|heif|gif|bmp)$/i.test(doc.filename||'')){
    const converted=await galleryBillingFile(new File([file],doc.filename||'imagem',{type:file.type}));
    await appendPDF(body,await converted.arrayBuffer());
   }else throw Error('Formato não suportado. Anexe o arquivo em PDF ou imagem.');
   addEntry(group,title,first);
  }catch(error){
   throw Error('Não foi possível imprimir '+(doc.filename||doc.categoria||'um anexo')+': '+error.message);
  }
 }
 const coverPages=osPrintCover(d,index).getNumberOfPages();
 const cover=osPrintCover(d,index,coverPages);
 const pdf=await PDFDocument.load(cover.output('arraybuffer'));
 for(const page of await pdf.copyPages(body,body.getPageIndices()))pdf.addPage(page);
 pdf.setTitle('Documentação da '+(d.carga.numeroOS||d.order?.numero||'OS'));
 return pdf.save();
}

export async function assembleInternalPDF(d,role,readDocument){
 const docs=internalPackageSelection(d,role);
 const pdf=await PDFDocument.load(internalCover(d,role,docs).output('arraybuffer'));
 let size=0;
 for(const doc of docs){
  if(/\.xml$/i.test(doc.filename||''))continue;
  if(!/\.pdf$/i.test(doc.filename||''))throw Error('Formato não imprimível no pacote: '+(doc.filename||'sem nome')+'. Confira o original.');
  if(!doc.storagePath||!doc.storageBucket)throw Error('Documento sem arquivo disponível: '+doc.filename);
  try{
   const bytes=await readDocument(doc);size+=bytes.byteLength;
   if(size>80*1024*1024)throw Error('Limite do pacote excedido.');
   await appendPDF(pdf,bytes);
  }catch(e){throw Error('Não foi possível incorporar '+doc.filename+': '+e.message);}
 }
 return pdf.save();
}
export function downloadInternalPDF(bytes,filename){
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export const CLIENT_GALLERY_ACCEPT='image/*,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.heic,.heif,.avif';
export const CLIENT_BILLING_ACCEPT='application/pdf,.pdf,'+CLIENT_GALLERY_ACCEPT;
export function isBillingPDF(file){return !!file&&(file.type==='application/pdf'||/\.pdf$/i.test(file.name||''));}
export async function prepareBillingFile(file){if(isBillingPDF(file)){if(file.size>10*1024*1024)throw Error('PDF excede 10 MB.');if(file.type==='application/pdf')return file;return new File([file],file.name||'documento.pdf',{type:'application/pdf'});}return galleryBillingFile(file);}
// Some Android WebViews and Safari versions lack createImageBitmap or reject its options.
async function decodeBillingImage(file){
 if(typeof createImageBitmap==='function'){
  try{return await createImageBitmap(file,{imageOrientation:'from-image'});}catch{}
 }
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('Formato não reconhecido pelo aparelho. Escolha JPG, PNG ou WebP.'));image.src=url;});
  return image;
 }finally{URL.revokeObjectURL(url);}
}
// The billing pipeline stores PDF only; photos become a single A4 page per file.
export async function billingImagePDF(bytes,kind){
 const pdf=await PDFDocument.create({updateMetadata:false});
 const image=kind==='image/png'?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);
 const page=pdf.addPage(image.width>image.height?[841.89,595.28]:[595.28,841.89]);
 const {width,height}=page.getSize(),scale=Math.min((width-36)/image.width,(height-36)/image.height);
 const w=image.width*scale,h=image.height*scale;
 page.drawImage(image,{x:(width-w)/2,y:(height-h)/2,width:w,height:h});
 return pdf.save();
}
export async function galleryBillingFile(file){
 if(!file||!(/^image\//i.test(file.type||'')||/\.(jpe?g|png|webp|heic|heif|avif|gif|bmp)$/i.test(file.name||'')))throw Error('Escolha uma imagem ou PDF válido.');
 if(file.size>20*1024*1024)throw Error('Escolha uma imagem de até 20 MB.');
 let bitmap;
 try{
  try{bitmap=await decodeBillingImage(file);}catch(decodeError){
   // JPEG/PNG podem ser incorporados diretamente se o decodificador móvel falhar.
   const bytes=new Uint8Array(await file.arrayBuffer());
   const kind=bytes[0]===255&&bytes[1]===216?'image/jpeg':bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?'image/png':null;
   if(!kind)throw decodeError;
   const pdf=await billingImagePDF(bytes,kind);
   if(pdf.byteLength>10*1024*1024)throw Error('PDF convertido excede 10 MB.');
   return new File([pdf],(file.name||'imagem').replace(/\.[^.]+$/,'')+'-foto.pdf',{type:'application/pdf'});
  }
  const width=bitmap.naturalWidth||bitmap.width,height=bitmap.naturalHeight||bitmap.height;
  if(!width||!height)throw Error('Imagem vazia ou inválida.');
  const scale=Math.min(1,2600/Math.max(width,height));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Conversão indisponível neste aparelho.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Não foi possível preparar a imagem.')),'image/jpeg',0.94));
  const pdf=await billingImagePDF(await blob.arrayBuffer(),'image/jpeg');
  if(pdf.byteLength>10*1024*1024)throw Error('PDF convertido excede 10 MB.');
  return new File([pdf],(file.name||'imagem').replace(/\.[^.]+$/,'')+'-foto.pdf',{type:'application/pdf'});
 }catch(e){throw Error('Não foi possível converter '+file.name+': '+(e.message||'imagem inválida'));}
 finally{bitmap?.close?.();}
}
