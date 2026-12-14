import {paymentScheduleText} from '../../../supabase/functions/orders-workflow/supplier-payment-terms.mjs';
import {internalLoadPreviewDocument,purchaseDocument} from '../../../supabase/functions/order-communications/order-document.mjs';
import {buildPedidosFTDossier} from './pedidos-ft-model.mjs';
import {jsPDF} from 'jspdf';
const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const date=n=>n?new Date(n).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'—';
export function reportPDF(title,sections,{generatedAt=new Date().toISOString(),primaryReference=''}={}){
 const d=new jsPDF();let y=0;
 function page(){if(y)d.addPage();d.setFillColor(22,42,58);d.rect(0,0,210,34,'F');d.setTextColor(255);d.setFontSize(16);d.text('FORTE ATACAREJO',14,14);d.setFontSize(10);d.text(title,14,23);d.setFillColor(228,111,30);d.rect(0,34,210,2,'F');d.setTextColor(22,42,58);y=45;if(primaryReference){d.setFont('helvetica','bold');d.setFontSize(10);d.text('PEDIDO OFICIAL DO FORNECEDOR',14,y);y+=9;d.setFontSize(22);for(const ref of d.splitTextToSize(primaryReference,180)){d.text(ref,14,y);y+=9;}y+=6;}}
 function line(value,bold=false){d.setFontSize(bold?11:9);d.setFont('helvetica',bold?'bold':'normal');const lines=d.splitTextToSize(String(value??'—'),180);for(const t of lines){if(y>273)page();d.text(t,14,y);y+=5;}y+=2;}
 page();line('Gerado em '+date(generatedAt));
 for(const section of sections){if(y>251)page();d.setFillColor(237,242,246);d.rect(12,y-4,186,8,'F');line(section.title,true);for(const row of section.rows)line(row);y+=4;}
 const total=d.getNumberOfPages();for(let n=1;n<=total;n++){d.setPage(n);d.setFontSize(8);d.setTextColor(85);d.text('Forte Atacarejo • (34) 99920-9335',14,288);d.text(n+' / '+total,190,288,{align:'right'});}
 return d;
}
export function purchaseReport(order,driver=false,options){return purchaseDocument(jsPDF,order,driver,options);}
export function loadReport(data,c){
 const d=buildPedidosFTDossier(data,c.id);
 const f=d?.finance;
 const official=c.numeroPedidoFornecedor||d?.order?.numeroPedidoFornecedor||'';
 const validAmount=n=>n!==null&&n!==undefined&&n!==''&&Number.isFinite(Number(n))&&Number(n)>=0;
 const amount=n=>validAmount(n)?money(n):'Pendente';
 const unit=n=>validAmount(n)?Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:4}):'Pendente';
 const itemTotal=(item,price,total)=>validAmount(item[total])?Number(item[total]):validAmount(item.qtd)&&validAmount(item[price])?Math.round((Number(item.qtd)*Number(item[price])+Number.EPSILON)*100)/100:null;
 const os=(data.comprasFornecedor||[]).find(o=>o.id===c.compraFornecedorId||o.cargaId===c.id)?.numero||c.numeroOS||'OS não vinculada';
 return reportPDF('DOSSIÊ DA CARGA • '+os,[
 {title:'Carga e pedido',rows:['Nossa OS: '+os+' • '+c.fase,'Fornecedor: '+c.fornecedor,'Pedido: '+(c.numeroPedidoFornecedor||'Aguardando'),'Pagamento: '+(c.condicaoFornecedor||'Não registrado'),'Vencimentos previstos: '+(paymentScheduleText(c)||'Não registrados'),'Motorista: '+(c.motorista||'A definir'),'Placas: '+(c.placas||[]).join(' / '),'Destino: '+c.destino]},
 {title:'Compra do fornecedor — valores por produto',rows:d?.items?.length?d.items.map(i=>(i.produto||i.produtoId||'Produto não identificado')+' • Qtd: '+(i.qtd??'Pendente')+' • Custo unitário: '+unit(i.custoUnitario)+' • Total: '+amount(itemTotal(i,'custoUnitario','total'))):['Nenhum item de compra registrado.']},
 {title:'Distribuição aos clientes — valores de venda',rows:d?.sales?.length?d.sales.map(v=>(v.numeroVenda||'Venda')+' • '+(v.cliente||'Cliente não identificado')+' • '+(v.produto||v.produtoId||'Produto não identificado')+' • Qtd: '+(v.qtd??'Pendente')+' • Venda unitária: '+unit(v.precoUnitario)+' • Total: '+amount(itemTotal(v,'precoUnitario','totalVenda'))+' • Pagamento: '+(v.condicaoPagamento||v.formaPagamento||'Pendente')+(v.ordemCompraCliente?' • OC: '+v.ordemCompraCliente+(v.itemOrdemCompraCliente!=null?' item '+v.itemOrdemCompraCliente:''):'')):['Nenhuma venda ativa vinculada.']},
 {title:'Resumo financeiro da carga',rows:f?[
  'Modalidade de frete: '+f.modalidadeFrete,
  'Vendas de mercadorias: '+amount(f.receitaVendas),
  'Compra do fornecedor: '+amount(f.custoFornecedor),
  'Diferenca antes do frete: '+amount(f.diferencaAntesFrete),
  f.modalidadeFrete==='FOB'?'(-) Frete FOB da carga: '+amount(f.freteDescontado):f.modalidadeFrete==='CIF'?'Frete CIF: incluido na compra; desconto adicional R$ 0,00':'Modalidade de frete pendente',
  'RESULTADO COMERCIAL APOS FRETE: '+amount(f.resultadoAposFrete),
  'Antes de impostos e demais despesas; nao representa lucro liquido.'
 ]:['Resumo financeiro indisponivel: conferir dossie da carga.']},
 {title:'Documentos vinculados',rows:(d?.documents||[]).map(d=>d.categoria+' • '+d.filename+' • '+d.validationStatus)},
 {title:'Histórico de ajustes',rows:[...(c.ajustes||[]).map(a=>date(a.at)+' • '+a.motivo),...(data.vendas||[]).filter(v=>v.cargaId===c.id).flatMap(v=>(v.ajustes||[]).map(a=>v.numeroVenda+' • '+a.antes+' para '+a.depois+' • '+date(a.at)+' • '+a.motivo))]}
 ],{primaryReference:official});}
export function salesReport(groups){return reportPDF('PAINEL DE PEDIDOS DE VENDA',groups.map(g=>({title:g.numero+' • '+g.cliente,rows:g.rows.map(v=>v.produto+' • '+v.qtd+' unidades • '+money(v.totalGeral)+' • '+v.status+' • '+(v.cargaId||'Carga a definir'))})));}
export function receiptReport(j){if(!j.reply)throw new Error('Não existe resposta do cliente.');return reportPDF('REGISTRO DE CONFIRMAÇÃO DE ENTREGA',[{title:'Identificação',rows:['Pedido: '+j.reference,'Carga: '+j.cargaId,'Cliente: '+(j.cliente||j.clienteId),'Telefone respondente: '+j.reply.from,'Mensagem original: '+j.providerId,'Resposta: '+j.reply.providerId,'Recebido em: '+date(j.reply.receivedAt)]},{title:'Resposta registrada: '+j.reply.answer,rows:j.reply.items.map(i=>i.qtd+' de '+i.produto)},{title:'Registro comercial',rows:['Resposta vinculada à mensagem original e à quantidade apresentada ao cliente. Este registro preserva a resposta recebida; não substitui automaticamente o canhoto fiscal.']}]);}

export function customerQuoteReport(rows, now=new Date()){
 const sale=rows?.[0],customer=sale?.cliente;
 if(!sale?.clienteId||!customer||!sale.formaPagamento||!sale.condicaoPagamento)
  throw Error('Confira o cliente, a forma e o prazo de pagamento da venda.');
 if(rows.some(row=>row.clienteId!==sale.clienteId||row.formaPagamento!==sale.formaPagamento||row.condicaoPagamento!==sale.condicaoPagamento))
  throw Error('Selecione uma venda com um único cliente e uma condição de pagamento.');
 const lines=rows.map(({produto,qtd,precoUnitario,totalVenda})=>{
  const quantity=Number(qtd),unit=Number(precoUnitario),amount=totalVenda==null?Math.round(quantity*unit*100)/100:Number(totalVenda);
  if(!produto||![quantity,unit,amount].every(value=>Number.isFinite(value)&&value>0))throw Error('Confira os preços e as quantidades da venda.');
  return {text:produto+' • '+quantity.toLocaleString('pt-BR')+' un. × '+money(unit)+' • '+money(amount),amount};
 });
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(now);
 const expires=new Date(day+'T12:00:00Z');
 expires.setUTCDate(expires.getUTCDate()+3);
 return reportPDF('ORÇAMENTO DO CLIENTE',[
  {title:'Cliente',rows:[customer]},
  {title:'Produtos e preços de venda',rows:[...lines.map(line=>line.text),'Total dos produtos: '+money(lines.reduce((sum,line)=>sum+line.amount,0))]},
  {title:'Pagamento e validade',rows:['Forma de pagamento: '+sale.formaPagamento,'Prazo: '+sale.condicaoPagamento,'Proposta válida até '+expires.toLocaleDateString('pt-BR',{timeZone:'UTC'})]}
 ],{generatedAt:now.toISOString()});
}

export const sharedLoadPreviewReport=(sections,generatedAt,recipient)=>internalLoadPreviewDocument(jsPDF,sections,generatedAt,recipient);
