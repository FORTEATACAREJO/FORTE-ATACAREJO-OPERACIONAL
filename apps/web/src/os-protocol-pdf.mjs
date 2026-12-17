import {jsPDF} from 'jspdf';

export function protocolDate(value){
 if(!value)return '—';
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value.split('-').reverse().join('/');
 const date=new Date(value);
 return Number.isNaN(date.getTime())?'—':date.toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
}

export function protocolLoadDate(carga){
 if(carga.dataEntrega)return protocolDate(carga.dataEntrega)+' (entrega)';
 return carga.dataCarga?protocolDate(carga.dataCarga)+' (carga)':'—';
}

export function protocolPDF(protocol){
 const doc=new jsPDF({format:'a4',unit:'mm'});
 doc.setFillColor(25,48,67);
 doc.rect(0,0,210,33,'F');
 doc.setFont('helvetica','bold');
 doc.setTextColor(255);
 doc.setFontSize(15);
 doc.text('FORTE ATACAREJO',12,13);
 doc.setFontSize(13);
 doc.text('PROTOCOLO DE CARGAS',12,24);
 doc.text(protocol.numero,198,24,{align:'right'});

 doc.setTextColor(25,48,67);
 doc.setFontSize(10);
 doc.text('Gerado em '+protocolDate(protocol.em)+'  •  '+protocol.cargas.length+' OS',12,41);
 doc.setFillColor(232,239,246);
 doc.rect(12,46,186,8,'F');
 for(const [label,x] of [['OS',15],['MOTORISTA',44],['CLIENTE / DESTINO',97],['DATA',168]]){
  doc.text(label,x,51.5);
 }
 doc.setFontSize(9);
 doc.setFont('helvetica','normal');

 function writeCell(value,x,y,width){
  const lines=doc.splitTextToSize(String(value||'—'),width);
  if(lines.length>2){
   let last=lines[1];
   while(doc.getTextWidth(last+'…')>width)last=last.slice(0,-1);
   lines[1]=last+'…';
  }
  doc.text(lines.slice(0,2),x,y);
 }

 let y=54;
 for(const [index,carga] of protocol.cargas.entries()){
  if(index%2===0){doc.setFillColor(247,249,252);doc.rect(12,y,186,13,'F');}
  writeCell(carga.os,15,y+5,27);
  writeCell(carga.motorista,44,y+5,49);
  writeCell(carga.clientes.join(' / ')||carga.destino,97,y+5,68);
  writeCell(protocolLoadDate(carga),168,y+5,28);
  y+=13;
 }
 doc.setDrawColor(218,225,232);
 doc.line(12,y+2,198,y+2);
 doc.setFont('helvetica','bold');
 doc.text('Observação',12,y+9);
 doc.setFont('helvetica','normal');
 doc.text(doc.splitTextToSize(protocol.observacao?.replace(/\s+/g,' ')||'—',186),12,y+15);
 return doc;
}
