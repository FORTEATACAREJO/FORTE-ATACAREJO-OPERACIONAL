import {jsPDF} from 'jspdf';
import {validKey} from '../../../supabase/functions/gmail-central/intake.mjs';

const navy=[21,46,64],muted=[72,88,102],pale=[237,245,247],red=[173,19,55];
const fmt=value=>value==null||value===''||!Number.isFinite(Number(value))?'Pendente':
 Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const qty=value=>Number(value).toLocaleString('pt-BR');
const clean=value=>String(value??'').trim()||'—';
const day=value=>/^\d{4}-\d{2}-\d{2}/.test(value||'')?value.slice(0,10).split('-').reverse().join('/'):'—';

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
   total:0,pagamentos:new Set()};
  const quantity=sale.qtd, unit=sale.precoUnitario;
  const amount=sale.totalGeral??sale.totalVenda??(quantity!=null&&unit!=null?Number(quantity)*Number(unit):null);
  venda.total=amount!=null&&amount!==''&&Number.isFinite(Number(amount))&&venda.total!=null?venda.total+Math.round(Number(amount)*100):null;
  const payment=[...new Map([sale.formaPagamento,sale.condicaoPagamento].filter(Boolean).map(value=>[keyOf(value),value])).values()].join(' · ');
  if(payment)venda.pagamentos.add(payment);
  vendas.set(groupKey,venda);
 }
 return groups;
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
  fill(navy,0,0,210,36);fill(red,0,0,2,36);
  font(9,true,[218,233,238]);pdf.text('FORTE ATACAREJO  •  USO INTERNO',left,11);
  font(19,true,[255,255,255]);pdf.text('Ordem de serviço',left,25);
  font(13,true,[255,255,255]);pdf.text(os,right,25,{align:'right'});
  y=44;
 }
 function room(height){if(y+height>277)page();}
 function section(title){
  room(20);fill(pale,left,y,width,8);font(11,true);pdf.text(title,left+3,y+5.5);y+=12;
 }
 function fields(entries){
  const col=width/entries.length;
  font(11,true);
  const values=entries.map(([,value])=>pdf.splitTextToSize(clean(value),col-7));
  const h=Math.max(...values.map(lines=>lines.length))*4.7+8;
  room(h);
  entries.forEach(([label],i)=>{
   const x=left+i*col;
   font(9,false,muted);pdf.text(label,x,y+2);
   font(11,true);pdf.text(values[i],x,y+7,{lineHeightFactor:1.2});
  });
  y+=h;
 }
 function row(value,{bold=false,color=navy}={}){
  font(10,bold,color);
  const lines=pdf.splitTextToSize(value,width);
  for(const line of lines){room(5);font(10,bold,color);pdf.text(line,left,y+3.4);y+=4.7;}
 }
 function indexRow(entry){
  font(10);
  const lines=pdf.splitTextToSize(entry.title,width-18);
  const lineCount=lines.length;
  room(lineCount*4.7+2);
  font(10);pdf.text(lines,left+3,y+3.5,{lineHeightFactor:1.2});
  font(10,true);
  const first=entry.first+offset,last=entry.last+offset;
  pdf.text(first===last?String(first):first+'–'+last,right-3,y+3.5,{align:'right'});
  y+=lineCount*4.7+1;
 }

 page();
 fields([['Fornecedor',d.carga.fornecedor||d.order?.fornecedor],['Pedido do fornecedor',d.carga.numeroPedidoFornecedor||d.order?.numeroPedidoFornecedor]]);
 fields([['Motorista',d.carga.motorista||d.driver?.nome],['Data de carregamento',day(d.carga.dataCarregamento)]]);
 const notas=osSupplierInvoiceNumbers(d,documents);
 fields([['Nota fiscal do fornecedor',notas.join(' / ')],['Placas do conjunto',(d.carga.placas||[]).join(' / ')]]);
 const shipping=[d.carga.localCarregamento||d.carga.origem,d.carga.modalidadeFrete,d.pallets?.label].filter(Boolean);
 if(shipping.length)row(shipping.join(' · '),{color:muted});
 if(!d.sales.length&&d.carga.destino)fields([['Destino da carga',d.carga.destino]]);
 const products=new Map();
 for(const item of d.carga.itens||d.items||[]){
  if(!item.produto||!Number.isFinite(Number(item.qtd)))continue;
  products.set(item.produto,(products.get(item.produto)||0)+Number(item.qtd));
 }
 if(products.size)row([...products].map(([name,amount])=>name+' × '+qty(amount)).join(' · '),{color:muted});
 y+=2;
 section('Resumo financeiro');
 fields([['Compra',fmt(d.finance.custoFornecedor)],['Vendas',fmt(d.finance.receitaVendas)],['Resultado após frete',fmt(d.finance.resultadoAposFrete)]]);
 row('Frete descontado '+fmt(d.finance.freteDescontado)+'   •   Distribuição '+clean(d.reconciliation.status),{color:muted});
 y+=5;
 section('Índice da documentação');
 if(!index.length)row('Nenhum documento vinculado.');
 let lastGroup='';
 for(const entry of index){
  if(entry.group!==lastGroup){
   room(13);font(10,true,muted);pdf.text(entry.group,left+3,y+3.5);
   pdf.text('Pág.',right-3,y+3.5,{align:'right'});
   y+=5.5;lastGroup=entry.group;
  }
  indexRow(entry);
 }
 if(d.sales.length){
  y+=4;section('Clientes, entregas e valores de venda');
  for(const {destino,vendas} of salesByDestination(d).values()){
   room(15);row(destino?'Entrega · '+destino:'Endereço da entrega a conferir',{bold:true});
   for(const venda of vendas.values()){
    const total=venda.total===null?null:venda.total/100;
    const identity=[venda.nome,venda.numero].filter(Boolean).join(' · ');
    const terms=[...venda.pagamentos].join(' / ');
    row(identity+'  |  '+fmt(total)+(terms?'  |  '+terms:''));
   }
   y+=2;
  }
 }
 for(let i=1;i<=pdf.getNumberOfPages();i++){
  pdf.setPage(i);font(8,false,muted);
  pdf.text('FORTE ATACAREJO  •  '+os,left,287);
  pdf.text('Ordem de serviço  •  '+i,right,287,{align:'right'});
 }
 return pdf;
}
