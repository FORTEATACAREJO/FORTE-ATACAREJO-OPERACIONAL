import {jsPDF} from 'jspdf';
import {paymentInputs} from '../../../supabase/functions/orders-workflow/payment-conference.mjs';
import {validKey} from '../../../supabase/functions/gmail-central/intake.mjs';

const navy=[21,46,64],muted=[72,88,102],pale=[237,245,247],red=[173,19,55];
const fmt=value=>value==null||value===''||!Number.isFinite(Number(value))?'Pendente':
 Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const qty=value=>value==null||value===''?'—':Number(value).toLocaleString('pt-BR');
const unit=value=>value==null||value===''||!Number.isFinite(Number(value))?'Pendente':
 Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4});
const lineTotal=(item,price,total)=>total??(item.qtd!=null&&item.qtd!==''&&price!=null&&price!==''?Number(item.qtd)*Number(price):null);
const clean=value=>String(value??'').trim()||'—';
const day=value=>/^\d{4}-\d{2}-\d{2}/.test(value||'')?value.slice(0,10).split('-').reverse().join('/'):'—';

const fiscalDate=value=>{
 const iso=String(value||'').slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
 const parsed=new Date(iso+'T12:00:00Z');
 return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===iso?iso:'';
};
const dateList=values=>[...new Set(values.map(fiscalDate).filter(Boolean))].sort().map(day).join(' / ')||'A conferir';

export function osSupplierDates(d,documents=[]){
 const c=d.carga,order=d.order;
 const created=[order?.dataPedido,order?.criadaEm,c.criadaEm].find(fiscalDate);
 const purchase=created?.includes('T')?new Date(created).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):created?day(created):'A conferir';
 const details=d.printDetails?.supplierDates||{};
 const scoped=documents.filter(doc=>!doc.vendaId&&(!doc.cargaId||doc.cargaId===c.id)&&
  (!doc.compraFornecedorId||doc.compraFornecedorId===order?.id));
 const notes=scoped.filter(doc=>['PDF NF','XML NF','NF FORNECEDOR'].includes(doc.categoria));
 const slips=scoped.filter(doc=>doc.categoria==='BOLETO FORNECEDOR');
 return {
  purchase,
  issued:dateList([c.nfPreenchimento?.emitidaEm,order?.nfPreenchimento?.emitidaEm,...notes.map(doc=>doc.emitidaEm||doc.dataEmissao),...(details.invoiceDates||[])]),
  due:dateList([...slips.map(doc=>doc.vencimento||doc.dataVencimento),...(details.boletoDueDates||[])])
 };
}

const keyOf=value=>String(value||'').trim().replace(/\s+/g,' ').toUpperCase();

export function osSupplierInvoiceNumbers(d,documents){
 const fiscal=(d.carga.nfPreenchimento||d.order?.nfPreenchimento)||{};
 const numbers=[fiscal.numero,d.carga.numeroNotaFiscal,d.order?.numeroNotaFiscal];
 const sources=documents.filter(doc=>['PDF NF','XML NF','NF FORNECEDOR'].includes(doc.categoria)&&
  !doc.vendaId&&(!doc.cargaId||doc.cargaId===d.carga.id)&&(!doc.compraFornecedorId||doc.compraFornecedorId===d.order?.id));
 const keys=[fiscal.chave,d.carga.chaveNfe,...sources.flatMap(doc=>[
  doc.chaveNfe,doc.chave, String(doc.filename||'').match(/(?:^|\D)(\d{44})(?!\d)/)?.[1]
 ])];
 for(const key of keys){
  const digits=String(key||'').replace(/\D/g,'');
  if(validKey(digits)&&digits.slice(20,22)==='55')numbers.push(digits.slice(25,34));
 }
 return [...new Set(numbers.map(n=>String(n||'').trim().replace(/^0+(?=\d)/,'')).filter(n=>/^\d{1,9}$/.test(n)))];
}

function salesByDestination(d){
 const groups=new Map();
 const clients=new Map(d.clients.map(client=>[String(client.id),client]));
 const addresses=new Set(d.sales.map(sale=>keyOf(sale.destino)).filter(address=>address&&!['PENDENTE','A DEFINIR','NÃO INFORMADO','NAO INFORMADO'].includes(address)));
 const fallback=addresses.size===0?d.carga.destino:'';
 for(const sale of d.sales){
  const clientId=String(sale.clienteId||sale.cliente||sale.id);
  const client=clients.get(clientId);
  const id=sale.grupoPedidoId||sale.id;
  const destino=addresses.has(keyOf(sale.destino))?sale.destino:fallback;
  const destination=keyOf(destino);
  if(!groups.has(destination))groups.set(destination,{destino,vendas:new Map()});
  const vendas=groups.get(destination).vendas;
  const groupKey=JSON.stringify([clientId,id]);
  const venda=vendas.get(groupKey)||{nome:client?.nome||sale.cliente||'Cliente',numero:sale.numeroVenda||client?.salesGroups.find(group=>group.id===id)?.numero,
   id,items:[],total:0,pagamentos:new Set()};
  venda.items.push(sale);
  const quantity=sale.qtd, unit=sale.precoUnitario;
  const amount=sale.totalGeral??sale.totalVenda??(quantity!=null&&unit!=null?Number(quantity)*Number(unit):null);
  venda.total=amount!=null&&amount!==''&&Number.isFinite(Number(amount))&&venda.total!=null?venda.total+Math.round(Number(amount)*100):null;
  const payment=[...new Map([sale.formaPagamento,sale.condicaoPagamento].filter(Boolean).map(value=>[keyOf(value),value])).values()].join(' · ');
  if(payment)venda.pagamentos.add(payment);
  vendas.set(groupKey,venda);
 }
 return groups;
}

function paymentDocumentText(entries,review,readings){
 if(!entries.length)return ['Controle da OS: nenhum documento anexado'];
 return entries.map(({doc,tipo})=>{
  if(doc.recebimentoDinheiro)return 'Registro em dinheiro · '+fmt(doc.recebimentoDinheiro.valorCentavos/100);
  const registered=review.find(r=>r.documentoId===doc.id&&r.hash===doc.hash);
  const reading=Number.isSafeInteger(registered?.valorCentavos)?registered:readings[doc.id];
  const amount=Number.isSafeInteger(reading?.valorCentavos)?fmt(reading.valorCentavos/100):'valor a conferir';
  if(tipo==='boleto')return 'Boleto do cliente anexado · '+amount+' · documento de faturamento';
  const status=reading?.efetivado!==true?' · efetivação a conferir':registered?'':' · lido no anexo';
  return 'Comprovante de pagamento · '+amount+status;
 });
}

export function osPrintCover(d,index,offset=0,documents=[]){
 const pdf=new jsPDF({format:'a4',unit:'mm'});
 const os=clean(d.carga.numeroOS||d.order?.numero||d.carga.codigo);
 const left=13,right=197,width=right-left;
 let y=0;
 function font(size,bold=false,color=navy){
  pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(...color);
 }
 function fill(color,x,top,w,h){pdf.setFillColor(...color);pdf.rect(x,top,w,h,'F');}
 function page(){
  if(y)pdf.addPage();
  fill(navy,0,0,210,29);fill(red,0,0,2,29);
  font(9,true,[218,233,238]);pdf.text('FORTE ATACAREJO  •  USO INTERNO',left,9);
  font(19,true,[255,255,255]);pdf.text('Ordem de serviço',left,21);
  font(13,true,[255,255,255]);pdf.text(os,right,21,{align:'right'});
  y=34;
 }
 function room(height){if(y+height>277)page();}
 function section(title){
  room(13);fill(pale,left,y,width,6);font(10,true);pdf.text(title,left+3,y+4.2);y+=9;
 }
 function fields(entries){
  const col=width/entries.length;
  font(11,true);
  const values=entries.map(([,value])=>pdf.splitTextToSize(clean(value),col-7));
  const h=Math.max(...values.map(lines=>lines.length))*4.4+6;
  room(h);
  entries.forEach(([label],i)=>{
   const x=left+i*col;
   font(9,false,muted);pdf.text(label,x,y+2);
   font(11,true);pdf.text(values[i],x,y+7,{lineHeightFactor:1.2});
  });
  y+=h;
 }
 function row(value,{bold=false,color=navy}={}){
  font(9.4,bold,color);
  const lines=pdf.splitTextToSize(value,width);
  for(const line of lines){room(5);font(9.4,bold,color);pdf.text(line,left,y+3.4);y+=4.15;}
 }
 function itemLine(name,amount,price,total,heading=false){
  const columns=[left+106,left+144,right];
  const labels=heading?['Qtd.','Unitário','Total']:[qty(amount),unit(price),fmt(total)];
  font(9,heading);
  const lines=pdf.splitTextToSize(name,columns[0]-left-11);
  const height=lines.length*4+1;
  room(height);font(9,heading);
  pdf.text(lines,left,y+3,{lineHeightFactor:1.18});
  labels.forEach((label,i)=>pdf.text(label,columns[i],y+3,{align:'right'}));
  y+=height;
 }
 function indexRow(entry){
  font(9.4);
  const lines=pdf.splitTextToSize(entry.title,width-18);
  const lineCount=lines.length;
  room(lineCount*4+2);
  font(9.4);pdf.text(lines,left+3,y+3.5,{lineHeightFactor:1.2});
  font(10,true);
  const first=entry.first+offset,last=entry.last+offset;
  pdf.text(first===last?String(first):first+'–'+last,right-3,y+3.5,{align:'right'});
  y+=lineCount*4+1;
 }

 page();
 fields([['Fornecedor',d.carga.fornecedor||d.order?.fornecedor],['Pedido do fornecedor',d.carga.numeroPedidoFornecedor||d.order?.numeroPedidoFornecedor]]);
 fields([['Motorista',d.carga.motorista||d.driver?.nome],['Data de carregamento',day(d.carga.dataCarregamento)]]);
 const notas=osSupplierInvoiceNumbers(d,documents);
 fields([['Nota fiscal do fornecedor',notas.join(' / ')],['Placas do conjunto',(d.carga.placas||[]).join(' / ')]]);
 const mode=keyOf(d.carga.modalidadeFrete||d.order?.modalidadeFrete||d.finance?.modalidadeFrete);
 const dates=osSupplierDates(d,documents);
 fields([['Data da compra',dates.purchase],['Emissão da nota fiscal',dates.issued],['Vencimento do boleto fornecedor',dates.due]]);
 const shipping=[d.carga.localCarregamento||d.carga.origem,d.pallets?.label].filter(Boolean);
 if(shipping.length)row(shipping.join(' · '),{color:muted});
 const freight=d.finance.freteDescontado??d.carga.freteValor;
 const payment=mode==='FOB'?'Frete FOB combinado '+fmt(freight)
  +(Number(d.carga.fretePorTon)>0?' · '+fmt(d.carga.fretePorTon)+'/t':''):'Frete '+(mode||'a conferir');
 row(payment,{bold:true});
 if(mode==='FOB')row('Chave Pix do frete · '+(d.printDetails?.pix||'A conferir'),{color:muted});
 if(!d.sales.length&&d.carga.destino)row('Destino · '+d.carga.destino);
 y+=3;
 section('Compra do fornecedor');
 const purchased=d.order?.itens?.length?d.order.itens:d.carga.itensPedido?.length?d.carga.itensPedido:d.items||[];
 if(purchased.length)itemLine('Produto',0,0,0,true);
 for(const item of purchased)itemLine(clean(item.produto),item.qtd,item.custoUnitario,lineTotal(item,item.custoUnitario,item.total));
 row('Total da compra '+fmt(d.finance.custoFornecedor)+'   |   Total das vendas '+fmt(d.finance.receitaVendas)+
  '   |   Resultado após frete '+fmt(d.finance.resultadoAposFrete),{bold:true});
 const proofState={cargas:[d.carga],vendas:d.sales,documentos:documents};
 const {docs}=paymentInputs(proofState,d.carga);
 const review=d.carga.conferenciaPagamento?.documentos||[];
 const readings=d.printDetails?.proofs||{};
 const shown=new Set();
 if(d.sales.length){
  y+=3;section('Clientes, entregas e valores de venda');
  for(const {destino,vendas} of salesByDestination(d).values()){
   room(17);row(destino?'Entrega · '+destino:'Endereço da entrega a conferir',{bold:true,color:muted});
   for(const venda of vendas.values()){
    room(17);
    const total=venda.total===null?null:venda.total/100;
    const identity=[venda.nome,venda.numero].filter(Boolean).join(' · ');
    const terms=[...venda.pagamentos].join(' / ');
    row(identity+'  |  Total '+fmt(total)+(terms?'  |  '+terms:''),{bold:true});
    itemLine('Produto',0,0,0,true);
    for(const item of venda.items)itemLine(clean(item.produto),item.qtd,item.precoUnitario,lineTotal(item,item.precoUnitario,item.totalVenda));
    if(!shown.has(venda.id)){
     for(const detail of paymentDocumentText(docs.filter(entry=>entry.vendaId===venda.id),review,readings))row(detail,{color:muted});
    }
    shown.add(venda.id);y+=2;
   }
  }
 }
 y+=3;
 section('Índice da documentação');
 if(!index.length)row('Nenhum documento vinculado.');
 let lastGroup='';
 for(const entry of index){
  if(entry.group!==lastGroup){
   room(13);font(10,true,muted);pdf.text(entry.group,left+3,y+3.5);
   pdf.text('Pág.',right-3,y+3.5,{align:'right'});
   y+=4.6;lastGroup=entry.group;
  }
  indexRow(entry);
 }
 for(let i=1;i<=pdf.getNumberOfPages();i++){
  pdf.setPage(i);font(8,false,muted);
  pdf.text('FORTE ATACAREJO  •  '+os,left,287);
  pdf.text('Ordem de serviço  •  '+i,right,287,{align:'right'});
 }
 return pdf;
}
