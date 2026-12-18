import {jsPDF} from 'jspdf';

const navy=[21,46,64],muted=[72,88,102],pale=[237,245,247],red=[173,19,55];
const fmt=value=>value==null||value===''||!Number.isFinite(Number(value))?'Pendente':
 Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const qty=value=>Number(value).toLocaleString('pt-BR');
const clean=value=>String(value??'').trim()||'—';
const day=value=>/^\d{4}-\d{2}-\d{2}/.test(value||'')?value.slice(0,10).split('-').reverse().join('/'):'—';

export function osPrintCover(d,index,offset=0){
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
  font(19,true,[255,255,255]);pdf.text('Documentação da OS',left,25);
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
 fields([['Destino da carga',d.carga.destino]]);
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
  y+=6;section('Vendas da OS');
  for(const client of d.clients){
   for(const group of client.salesGroups){
    const lines=d.sales.filter(sale=>(sale.grupoPedidoId||sale.id)===group.id&&String(sale.clienteId||sale.cliente||sale.id)===String(client.id));
    if(!lines.length)continue;
    room(13);row(client.nome+' · '+group.numero,{bold:true});
    for(const sale of lines){
     const total=sale.totalVenda??(sale.qtd!=null&&sale.precoUnitario!=null?Number(sale.qtd)*Number(sale.precoUnitario):null);
     row(clean(sale.produto)+' · '+qty(sale.qtd)+' un. × '+fmt(sale.precoUnitario)+' = '+fmt(total),{color:muted});
     if(sale.ordemCompraCliente)row('OC do cliente '+sale.ordemCompraCliente,{color:muted});
    }
    const conditions=[...new Set(lines.map(sale=>[sale.formaPagamento,sale.condicaoPagamento].filter(Boolean).join(' · ')).filter(Boolean))];
    if(conditions.length)row('Pagamento '+conditions.join(' / '),{color:muted});
    y+=3;
   }
  }
 }
 for(let i=1;i<=pdf.getNumberOfPages();i++){
  pdf.setPage(i);font(8,false,muted);
  pdf.text('FORTE ATACAREJO  •  '+os,left,287);
  pdf.text('Resumo da OS  •  '+i,right,287,{align:'right'});
 }
 return pdf;
}
