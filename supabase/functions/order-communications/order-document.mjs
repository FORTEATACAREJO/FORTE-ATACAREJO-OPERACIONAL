import {financialSummary} from '../../../apps/web/src/pedidos-ft-finance.mjs';
import {paymentScheduleText} from '../orders-workflow/supplier-payment-terms.mjs';
import {supplierOrderDocument} from './supplier-order-template.mjs';
import {driverLoadingOrderDocument} from './driver-order-template.mjs';
const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const date=n=>n?new Date(n).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'—';
function renderPDF(jsPDF,title,sections,{generatedAt=new Date().toISOString(),primaryReference='',primaryLabel='PEDIDO OFICIAL DO FORNECEDOR'}={}){
 const d=new jsPDF();let y=0;
 function page(){if(y)d.addPage();d.setFillColor(22,42,58);d.rect(0,0,210,34,'F');d.setTextColor(255);d.setFontSize(16);d.text('FORTE ATACAREJO LTDA',14,14);d.setFontSize(10);d.text(title,14,23);d.setFillColor(228,111,30);d.rect(0,34,210,2,'F');d.setTextColor(22,42,58);y=45;if(primaryReference){d.setFont('helvetica','bold');d.setFontSize(10);d.text(primaryLabel,14,y);y+=9;d.setFontSize(22);for(const ref of d.splitTextToSize(primaryReference,180)){d.text(ref,14,y);y+=9;}y+=6;}}
 function line(value,bold=false){d.setFontSize(bold?11:9);d.setFont('helvetica',bold?'bold':'normal');const lines=d.splitTextToSize(String(value??'—'),180);for(const t of lines){if(y>273)page();d.text(t,14,y);y+=5;}y+=2;}
 page();line('Gerado em '+date(generatedAt));
 for(const section of sections){if(y>251)page();d.setFillColor(237,242,246);d.rect(12,y-4,186,8,'F');line(section.title,true);for(const row of section.rows)line(row,/^(Placas:|Pallets:)/.test(row));y+=4;}
 const total=d.getNumberOfPages();for(let n=1;n<=total;n++){d.setPage(n);d.setFontSize(8);d.setTextColor(85);d.text('Forte Atacarejo • (34) 99920-9335',14,288);d.text(n+' / '+total,190,288,{align:'right'});}
 return d;
}
export function internalPurchaseSnapshot(order,load,driver,vehicle){
 const transport=load||order;
 const plateKey=value=>String(value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
 const placas=[...new Set([...(transport.placas||[]),vehicle?.placa,...(vehicle?.placas_carretas||[]),driver?.placa1,driver?.placa2,driver?.placa3,driver?.placa4].map(plateKey).filter(Boolean))];
 return {...order,motorista:transport.motorista||driver?.nome,placas,motoristaSnapshot:{...transport.motoristaSnapshot,cpf:transport.motoristaSnapshot?.cpf||driver?.cpf}};
}
export function purchaseDocument(jsPDF,order,driver=false,options){
 if(!driver)return supplierOrderDocument(jsPDF,order,options);
 if(driver)return driverLoadingOrderDocument(jsPDF,order,options);
 const identity=['Nossa OS: '+(order.numero||order.codigo||order.id),'Protocolo PEDIDOS FT: '+(order.protocolo||'Aguardando motorista'),'Fornecedor: '+order.fornecedor,'Unidade compradora: '+order.unidade,'RETIRAR EM: '+(order.localCarregamento||order.origem),'Destino: '+order.destino,'Data de carregamento: '+(order.dataCarregamento||'A definir')];
 const transport=['Motorista: '+(order.motorista||'A definir'),'Placas: '+(order.placas||[]).join(' / '),'Pallets: '+order.regraPallets+' • '+order.palletQuantidade,...['cpf','cnhNumero','rntrc'].filter(k=>order.motoristaSnapshot?.[k]).map(k=>({cpf:'CPF',cnhNumero:'CNH',rntrc:'RNTRC'})[k]+': '+order.motoristaSnapshot[k]),...(order.justificativaPallets?['Observação de pallets: '+order.justificativaPallets]:[]),...(order.liberacaoPalletsFornecedor?.evidencia?['Autorização de pallets do fornecedor: '+order.liberacaoPalletsFornecedor.evidencia]:[])];
 return renderPDF(jsPDF,driver?'ORDEM DE CARREGAMENTO':'ESPELHO DO PEDIDO AO FORNECEDOR',[
 {title:'Identificação',rows:driver?identity:[...identity,'CNPJ comprador: '+(order.cnpjComprador||order.fornecedorSnapshot?.cnpjComprador||'Não informado'),'Pedido fornecedor: '+(official||'Aguardando retorno'),'Código cliente Forte no fornecedor: '+(order.codigoFornecedor||order.fornecedorSnapshot?.codigoCliente||order.fornecedorSnapshot?.codigoForte||'Não informado')]},
 {title:'Transporte e pallets',rows:driver?transport:[...transport,'Pagamento: '+(order.pagamento||order.condicaoFornecedor||'—'),'Modalidade: '+order.modalidadeFrete,'Tipo de compra: '+(order.modalidadeCompra||'PADRAO')]},
 {title:'Itens do pedido',rows:(order.itens||[]).map(i=>i.produto+' • '+i.qtd+' unidades • '+Number(i.pesoKg/1000).toLocaleString('pt-BR')+' t'+(driver?'':' • Unitário '+money(i.custoUnitario)+' • Total '+money(i.total)))},
 {title:'Totais',rows:['Quantidade: '+(order.itens||[]).reduce((a,i)=>a+Number(i.qtd),0),'Peso: '+Number(order.pesoKg/1000).toLocaleString('pt-BR')+' t',...(driver?[]:['Total da compra: '+money((order.itens||[]).reduce((a,i)=>a+Number(i.total),0))])]}
 ],{primaryReference:driver?official:String(order.numero||order.id||'Aguardando OS'),primaryLabel:driver?'PEDIDO OFICIAL DO FORNECEDOR':'NOSSA OS · PEDIDO INTERNO'});
}

export function internalLoadPreviewData({c,order,sales,docs=[],os},fleet={}){
 const present=value=>value!=null&&value!==''&&Number.isFinite(Number(value));
 const value=n=>present(n)?money(n):'Pendente';
 const number=n=>present(n)?Number(n).toLocaleString('pt-BR'):'Pendente';
 const day=n=>n&&!Number.isNaN(Date.parse(n))?new Date(String(n).length===10?n+'T12:00:00-03:00':n).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'}):'Pendente';
 const items=order?.itens?.length?order.itens:c.itensPedido?.length?c.itensPedido:c.itens||[];
 const finance=financialSummary({carga:c,order,sales});
 const driver=c.motoristaSnapshot||order?.motoristaSnapshot||{};
 const group=new Map();
 for(const row of sales){
  const key=JSON.stringify([row.clienteId||row.cliente,row.grupoPedidoId||row.id]);
  if(!group.has(key))group.set(key,[]);
  group.get(key).push(row);
 }
 const billing=[...group.values()].flatMap(rows=>{
  const v=rows[0];
  const products=rows.map(row=>[row.produto,number(row.qtd)+' un.',value(row.precoUnitario)+' / un.',value(row.totalVenda)].join(' • '));
  const sum=key=>rows.every(row=>present(row[key]))?value(rows.reduce((sum,row)=>sum+Number(row[key]),0)):'Pendente';
  return [v.cliente+' • '+(v.numeroVenda||'Venda sem número'),
   ['Pagamento: '+([v.formaPagamento,v.condicaoPagamento].filter(Boolean).join(' / ')||'Pendente'),v.ordemCompraCliente&&'OC do cliente: '+v.ordemCompraCliente].filter(Boolean).join(' • '),
   'Entrega: '+(v.destino||'Pendente')+' • Situação: '+(v.status||'Pendente'),
   ...products,'Total dos produtos: '+sum('totalVenda')+' • Total a faturar: '+sum('totalGeral')];
 });
 const nf=c.nfPreenchimento||order?.nfPreenchimento;
 const phase=c.fase||c.status||'Pendente';
 const fiscalTypes=['PDF NF','XML NF'];
 const hasDocument=(type,status)=>docs.some(d=>d.categoria===type&&(!status||d.validationStatus===status));
 const fiscalStatus=fiscalTypes.every(type=>hasDocument(type,'VALIDADO'))?'PDF e XML da NF-e validados'
  :fiscalTypes.every(type=>hasDocument(type))?'PDF e XML da NF-e anexados • validação pendente'
  :fiscalTypes.some(type=>hasDocument(type))?'NF-e parcialmente anexada • falta '+fiscalTypes.filter(type=>!hasDocument(type)).join(' e ')
  :phase;
 const status=/AGUARDANDO NOTAS FISCAIS/i.test(phase)?fiscalStatus:phase;
 return [
  {title:'Identificação da carga',rows:[os+' • Pedido oficial: '+(c.numeroPedidoFornecedor||order?.numeroPedidoFornecedor||'Pendente'),'Fornecedor: '+(order?.fornecedor||c.fornecedor||'Pendente')+' • Unidade: '+(c.unidade||order?.unidade||'Pendente'),'Data do pedido: '+day(order?.criadaEm||c.criadaEm)+' • '+status]},
  {title:'Compra e custos unitários',rows:[...items.map(row=>[row.produto,number(row.qtd)+' un.',number(row.pesoKg)+' kg','Custo unitário '+(present(row.custoFiscalUnitario??row.custoUnitario)?Number(row.custoFiscalUnitario??row.custoUnitario).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:4}):'Pendente'),value(present(row.totalFiscalCentavos)?row.totalFiscalCentavos/100:row.total)].join(' • ')),'Total da compra: '+value(finance.custoFornecedor)+' • Peso da carga: '+number(c.pesoKg??order?.pesoKg)+' kg','Pagamento: '+(order?.pagamento||c.condicaoFornecedor||'Pendente')+' • Vencimentos: '+(paymentScheduleText(order||c)||'Pendentes'),...(nf?.numero?['NF-e '+nf.numero+' • '+day(nf.emitidaEm)+(nf.conferenciaPendente?' • Conferência dos custos pendente':'')]:[])]},
  {title:'Transporte, destino e Pix',rows:['Motorista: '+(c.motorista||driver.nome||'Pendente')+' • CPF: '+(driver.cpf||fleet.cpf||'Pendente'),'WhatsApp: '+(driver.whatsapp||driver.telefone||fleet.whatsapp||'Pendente')+' • Capacidade máxima: '+number(driver.capacidadeMaximaKg??fleet.capacidade_kg)+' kg','Placas da ordem: '+((c.placas?.length?c.placas:order?.placas||[]).join(' / ')||'Pendente'),'Placas do cadastro atual: '+(fleet.plates?.join(' / ')||'Pendente'),'Chave Pix cadastrada no veículo: '+(fleet.pix||'Pendente'),'Carregamento: '+(c.localCarregamento||c.origem||'Pendente')+' • Data: '+day(c.dataCarregamento),'Destino: '+(c.destino||'Pendente')+' • Paletes: '+(c.palletQuantidade??'Pendente')]},
  {title:'Clientes e faturamento',rows:billing.length?billing:['Nenhuma venda vinculada à carga.']},
  {title:'Resumo comercial interno',rows:['Vendas de mercadorias: '+value(finance.receitaVendas)+' • Compra: '+value(finance.custoFornecedor),'Frete '+finance.modalidadeFrete+': '+(finance.statusFrete==='INCLUSO_NO_PRECO'?'Incluído na compra':value(finance.freteDescontado)),'Resultado após frete: '+value(finance.resultadoAposFrete)+' • Antes de impostos e despesas']},
  {title:'Documentos vinculados',rows:docs.length?docs.map(doc=>(doc.categoria||'Documento')+' • '+(doc.filename||'Arquivo sem nome')+' • '+(doc.validationStatus||'Situação pendente')):['Nenhum documento vinculado.']}
 ];
}
export function internalLoadPreviewDocument(jsPDF,sections,generatedAt,recipient="Pedro e Juliana"){
 const pdf=new jsPDF({format:'a4',unit:'mm'});
 const navy=[20,45,60],muted=[66,83,93],pale=[239,245,246],line=[218,227,230];
 let y=0;
 function print(text,x,at,{size=9.3,bold=false,color=navy}={}){
  pdf.setFont('helvetica',bold?'bold':'normal');
  pdf.setFontSize(size);
  pdf.setTextColor(...color);
  pdf.text(text,x,at);
 }
 function fill(x,at,w,h,color){pdf.setFillColor(...color);pdf.rect(x,at,w,h,'F');}
 function page(){
  if(y)pdf.addPage();
  fill(0,0,210,26,navy);
  fill(12,5,1.2,16,[174,18,54]);
  print('FORTE ATACAREJO',17,8,{size:8.6,bold:true,color:[223,234,236]});
  print('Prévia interna da carga',17,16,{size:18,bold:true,color:[255,255,255]});
  print(recipient+'  •  '+date(generatedAt),17,22,{size:8.6,color:[223,234,236]});
  y=32;
 }
 function room(height){if(y+height>280)page();}
 function columns(cells,widths,{shade=false,bold=false,color=navy,size=9.3}={}){
  pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);
  const blocks=cells.map((cell,i)=>pdf.splitTextToSize(String(cell),widths[i]-4));
  const height=Math.max(...blocks.map(block=>block.length))*4.4+2.8;
  room(height);
  if(shade)fill(12,y,186,height,pale);
  let x=14;
  for(let i=0;i<blocks.length;i++){
   print(blocks[i],x,y+4.7,{size,bold,color});
   x+=widths[i];
  }
  y+=height;
 }
 page();
 for(const {title,rows} of sections){
  room(16);
  print(title,12,y+4.4,{size:11,bold:true});
  pdf.setDrawColor(...line);pdf.line(12,y+6.2,198,y+6.2);
  y+=7.5;
  if(title==='Compra e custos unitários'){
   const products=rows.filter(row=>/ • Custo unitário /.test(row));
   const widths=[78,22,25,32,29];
   if(products.length)columns(['Produto','Qtd.','Peso','Custo unitário','Total'],widths,{bold:true,color:muted,size:8.5});
   products.forEach((row,i)=>{
    const cells=row.split(' • ');
    if(cells.length===5){
     cells[3]=cells[3].replace('Custo unitário ','');
     columns(cells,widths,{shade:i%2===0});
    }else columns([row],[186]);
   });
   for(const row of rows.filter(row=>!products.includes(row))){
    const fields=row.split(' • ');
    const paired=fields.length===2;
    columns(paired?fields:[row],paired?[102,84]:[186],{bold:row.startsWith('Total da compra')});
   }
  }else if(title==='Documentos vinculados'){
   for(const row of rows){
    const fields=row.split(' • ');
    if(fields.length===3)columns(fields,[37,114,35],{size:8.8});
    else columns([row],[186]);
   }
  }else{
   for(const row of rows){
    const fields=row.split(' • ');
    const paired=title!=='Clientes e faturamento'&&fields.length===2;
    if(paired)columns(fields,[106,80],{shade:row.startsWith('Resultado após frete')});
    else columns([row],[186],{shade:row.startsWith('Chave Pix')});
   }
  }
  y+=3.5;
 }
 const pages=pdf.getNumberOfPages();
 for(let n=1;n<=pages;n++){
  pdf.setPage(n);
  pdf.setDrawColor(...line);pdf.line(12,283,198,283);
  print('FORTE ATACAREJO  •  USO INTERNO',12,289,{size:8,bold:true,color:muted});
  print(n+' / '+pages,187,289,{size:8,color:muted});
 }
 // jsPDF otherwise uses the creation clock and a random file identifier.
 pdf.setCreationDate(new Date(generatedAt).toISOString().replace(/[-:T]/g,'').slice(0,14).replace(/^/,'D:')+"+00'00'");
 pdf.setFileId('46727465507265766961496E7465726E');
 return pdf;
}
