import FtActionIcon from './FtActionIcon.jsx';
import {supplierConfirmationChannel} from '../../../supabase/functions/orders-workflow/communications.mjs';
import {paymentScheduleText} from '../../../supabase/functions/orders-workflow/supplier-payment-terms.mjs';
import {useEffect,useRef,useState} from 'react';
import {purchaseReport,loadReport,salesReport,receiptReport,customerQuoteReport} from './orders-reports';
const save=(d,name)=>d.save(name+'.pdf');
export function OrderMirror({order,run,showSend=true}){
 const [open,setOpen]=useState(false),[confirmed,setConfirmed]=useState(false);
 return <><button type="button" className="secondary ft-action ft-action-preview" onClick={()=>{setOpen(!open);setConfirmed(false);}}><FtActionIcon kind="preview"/>Ver espelho do pedido</button>{open&&<div className="ow-mirror"><h4>Nossa OS: {order.numero} • {order.fornecedor}</h4><p>Código cliente Forte no fornecedor: {order.codigoFornecedor||order.fornecedorSnapshot?.codigoCliente||order.fornecedorSnapshot?.codigoForte||'Não informado'}</p><p>Unidade: {order.unidade} • Expedição: {order.origem} • Destino: {order.destino}</p><p>Motorista: {order.motorista||'A definir'} • Placas: {(order.placas||[]).join(' / ')||'A definir'}</p><p>Tipo de compra: {order.modalidadeCompra||'PADRAO'} • CPF: {order.motoristaSnapshot?.cpf||'—'} • CNH: {order.motoristaSnapshot?.cnhNumero||'—'} • RNTRC: {order.motoristaSnapshot?.rntrc||'—'} • Proprietário: {order.motoristaSnapshot?.proprietario||'—'}</p><p>Pagamento: {order.pagamento} • {order.modalidadeFrete} • {order.regraPallets} • {order.palletQuantidade} pallets</p><p>Vencimentos previstos: {paymentScheduleText(order)||'Não registrados'}</p>{order.itens.map(i=><p key={i.produtoId}>{i.qtd} • {i.produto} • unitário {Number(i.custoUnitario).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} • total {Number(i.total).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</p>)}{showSend&&<div className="ow-actions"><button type="button" className="secondary" onClick={()=>save(purchaseReport(order),order.numero+'-ESPELHO')}>Gerar PDF do pedido ao fornecedor</button><button className="ft-action ft-action-preview" type="button" onClick={()=>run({action:'SUPPLIER_PREVIEW',id:order.id}).then(()=>setConfirmed(true)).catch(()=>{})}><FtActionIcon kind="preview"/>Conferi este pedido</button></div>}{showSend&&confirmed&&<div className="ow-actions">{(showSend?[['WHATSAPP','Enviar pelo WhatsApp'],['EMAIL','Enviar pelo e-mail'],['AMBOS','Enviar pelos dois']]:[['EMAIL','Enviar pelo e-mail']]).map(([canal,label])=><button className="ft-action ft-action-send" type="button" key={canal} onClick={()=>run({action:'SUPPLIER_SEND',id:order.id,canal}).catch(()=>{})}><FtActionIcon kind="send"/>{label}</button>)}</div>}</div>}</>;
}
export function SalesOperations({data,groups,run,busy}){
 const [editing,setEditing]=useState(null),[qty,setQty]=useState(''),[reason,setReason]=useState('');
 return <><h3>Painel de pedidos de venda</h3><button type="button" className="secondary" onClick={()=>save(salesReport(groups),'FORTE-PEDIDOS-VENDA')}>Relatório de pedidos • PDF</button>{groups.map(g=><article className="ow-record" key={g.id}><h4>{g.numero} • {g.cliente}</h4>{g.rows.map(v=><div key={v.id}><p>{v.qtd} • {v.produto} • {v.status} • {v.cargaId||'Carga a definir'}</p><button type="button" disabled={busy||v.status==='ENTREGUE'} className="secondary ft-action ft-action-edit" onClick={()=>{setEditing(v);setQty(v.qtd);setReason('Adequação à capacidade do carregamento');}}><FtActionIcon kind="edit"/>Ajustar quantidade</button>{(v.ajustes||[]).map(a=><small key={a.id}>{a.antes} → {a.depois} • {a.motivo} • sem saldo pendente</small>)}</div>)}</article>)}{editing&&<div className="ow-preview" role="region" aria-label="Ajustar pedido"><h4>{editing.numeroVenda} • {editing.produto}</h4><label>Quantidade final<input type="number" min="1" max={Number(editing.qtd)-1} value={qty} onChange={e=>setQty(e.target.value)}/></label><label>Motivo<input value={reason} onChange={e=>setReason(e.target.value)}/></label><p>A quantidade anterior fica no histórico. O ajuste encerra a diferença sem saldo pendente sem enviar mensagens ao cliente.</p><button className="ft-action ft-action-save" type="button" onClick={()=>run({action:'SALE_ADJUST',vendaId:editing.id,qtd:qty,motivo:reason}).then(()=>setEditing(null)).catch(()=>{})}><FtActionIcon kind="save"/>Salvar ajuste</button><button type="button" className="secondary ft-action ft-action-back" onClick={()=>setEditing(null)}><FtActionIcon kind="back"/>Cancelar</button></div>}</>;
}
export function CommunicationsPanel({data,onDispatch}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const labels={QUEUED:'Envio pendente',BLOCKED:'Bloqueado',SENDING:'Em processamento',UNCERTAIN:'Resultado incerto — conferir',SENT:'Aceito pelo provedor',DELIVERED:'Entregue',READ:'Lido',FAILED:'Falha',CANCELLED:'Substituído'};
 return <section className="ow-record"><h3>WhatsApp e e-mail • acompanhamento</h3><button className="ft-action ft-action-send" type="button" disabled={busy} onClick={async()=>{setBusy(true);try{setStatus(await onDispatch());}catch(e){setStatus(e.message);}finally{setBusy(false);}}}><FtActionIcon kind="send"/>Processar envios pendentes</button>{status&&<p role="status">{status}</p>}<p>Envios automáticos aos clientes desativados. Fornecedores, motoristas e equipe interna permanecem ativos.</p>{(data.comunicacoes||[]).filter(j=>j.audience!=='CLIENTE').slice().reverse().map(j=><article key={j.id} className="ow-record"><b>{j.reference} • {j.canal} • {labels[j.state]||j.state}</b><p>{j.message}</p>{j.reason&&<small>{j.reason}</small>}{j.reply&&<><p>Resposta: {j.reply.answer} • {new Date(j.reply.receivedAt).toLocaleString('pt-BR')}</p><button type="button" className="secondary" onClick={()=>save(receiptReport(j),j.reference+'-CONFIRMACAO-ENTREGA')}>Imprimir confirmação • PDF</button></>}</article>)}{(data.retornosFornecedor||[]).filter(r=>r.state==='CONFERIR').map(r=><p key={r.providerId}>Retorno para conferência: {r.text} • {r.reason}</p>)}</section>;
}
export function LoadReportButton({data,load}){return <button type="button" className="secondary" onClick={()=>save(loadReport(data,load),load.codigo+'-DOSSIE')}>Relatório da carga • PDF</button>;}

// Prévia interna: não chama SUPPLIER_SEND nem registra envio ao fornecedor.
export function internalPreviewLink(order,recipient){
 const phone=String(recipient?.whatsapp||'').replace(/\D/g,'');
 if(!/^55\d{11}$/.test(phone))return '';
 const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const lines=['FORTE ATACAREJO — PRÉVIA INTERNA','Olá, '+(recipient.nome||'')+'! Confira este pedido antes do envio ao fornecedor.', 'Nossa OS: '+order.numero, 'Fornecedor: '+order.fornecedor,'Expedição: '+(order.localCarregamento||order.origem||'A definir'),'Destino: '+(order.destino||'A definir'),...(order.itens||[]).map(i=>i.qtd+' × '+i.produto+' • '+money(i.custoUnitario)+' • Total '+money(i.total)), 'Total: '+money((order.itens||[]).reduce((s,i)=>s+Number(i.total||0),0)), 'Pagamento: '+(order.pagamento||'A definir'),'Frete: '+(order.modalidadeFrete||'A definir'),'Pallets: '+(order.regraPallets||'A definir'),'Motorista previsto: '+(order.motorista||'A definir'),'Placas: '+((order.placas||[]).join(' / ')||'A definir'),'PRÉVIA PARA CONFERÊNCIA — não é pedido oficial nem autorização de carregamento.'];
 return 'https://wa.me/'+phone+'?text='+encodeURIComponent(lines.join('\n'));
}
function InternalOrderPreview({order,recipient,busy,onSendPurchase,onDownload}){
 const [open,setOpen]=useState(false);
 const [sending,setSending]=useState(false),[status,setStatus]=useState('');
 const lock=useRef(false);
 async function sendPurchase(){
  if(lock.current)return;
  lock.current=true;setSending(true);setStatus('Anexando PDF e enviando…');
  try{const result=await onSendPurchase(order);setStatus(result.message||'Confira o histórico do envio.');}
  catch(error){setStatus(error.message||'Não foi possível enviar o PDF.');}
  finally{lock.current=false;setSending(false);}
 }
 if(onSendPurchase)return <>
  <button type="button" className="secondary" disabled={busy||sending} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><span className="ft-send-icon" aria-hidden="true" data-symbol="👦"/>Prévia para Pedro</button>
  {open&&<div className="ow-preview" role="region" aria-label="Prévia interna">
   <h4>PDF do pedido para Pedro</h4>
   <p>{order.numero} · {order.fornecedor}</p>
   <button className="ft-action ft-action-send" type="button" disabled={busy||sending} onClick={sendPurchase}><FtActionIcon kind="send"/>Enviar PDF ao Pedro pelo WhatsApp</button>
   {onDownload&&<button type="button" className="secondary" onClick={onDownload}>Baixar PDF da cópia interna</button>}
   <button type="button" className="secondary ft-action ft-action-back" disabled={sending} onClick={()=>setOpen(false)}><FtActionIcon kind="back"/>Fechar prévia</button>
   {status&&<p role="status">{status}</p>}
  </div>}
 </>;
 const url=internalPreviewLink(order,recipient);
 if(!url)return null;
 return <><button type="button" className="secondary" disabled={busy} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><span className="ft-send-icon" aria-hidden="true" data-symbol={/^Pedro\b/i.test(recipient.nome.trim())?'👦':'👤'} />Prévia para {recipient.nome}</button>{open&&<div className="ow-preview" role="region" aria-label="Prévia interna"><h4>Prévia interna — {recipient.nome}</h4><p>Não registra envio ao fornecedor nem libera carregamento. O WhatsApp abrirá com o resumo pronto para confirmação.</p><div className="ow-actions"><button type="button" onClick={()=>save(purchaseReport({...order,previaInterna:true,motoristaSnapshot:{}}),order.numero+'-PREVIA-INTERNA')}>Baixar PDF da prévia</button><button type="button" onClick={()=>window.open(url,'_blank','noopener,noreferrer')}>Abrir WhatsApp de {recipient.nome}</button><button type="button" className="secondary ft-action ft-action-back" onClick={()=>setOpen(false)}><FtActionIcon kind="back"/>Fechar prévia</button></div><small>Para enviar também o PDF, anexe o arquivo manualmente na conversa.</small></div>}</>;
}

export function BusinessDocumentSend({order,driver=false,data,onSend,busy=false,explicitRecipient=false,onSendPurchaseToPedro,onDownloadInternal}){
 const [open,setOpen]=useState(false),[sending,setSending]=useState(false),[status,setStatus]=useState('');
 const recipient=driver?(data.motoristas||[]).find(m=>m.id===order.motoristaId):(data.fornecedores||[]).find(f=>f.id===order.fornecedorId);
 const phone=driver?recipient?.whatsapp||recipient?.telefone:recipient?.whatsapp||recipient?.telefone;
 const email=driver?'':recipient?.emailPedidos||recipient?.email||'';
 const label=driver?'Enviar ordem ao motorista':explicitRecipient?'Enviar ao fornecedor':'Enviar pedido';
 const channel=driver?'WHATSAPP':supplierConfirmationChannel(recipient);
 async function send(channel){
  if(sending)return;
  setSending(true);setStatus('Gerando PDF e enviando pelo '+(channel==='EMAIL'?'e-mail':'WhatsApp Business')+'…');
  try{setStatus(await onSend(order,driver,channel));}
  catch(e){setStatus(e.message||'Não foi possível confirmar o envio. Confira o histórico.');}
  finally{setSending(false);}
 }
 return <><button type="button" disabled={busy||sending||(driver&&(!order.numeroPedidoFornecedor||!order.ordemRevisadaEm))} aria-expanded={open} onClick={()=>{setOpen(v=>!v);setStatus('');}}><span className={'ft-send-icon'+(driver?' ft-send-icon-truck':'')} aria-hidden="true" data-symbol={driver?'🚚':'📤'} />{label}</button>{!driver&&<InternalOrderPreview order={order} recipient={data.settings?.pedidoPreviaInterna} busy={busy||sending} onSendPurchase={onSendPurchaseToPedro} onDownload={onDownloadInternal}/>}{open&&<div className="ow-preview" role="region" aria-label={label+' por e-mail ou WhatsApp Business'}><h4>{label} por e-mail ou WhatsApp Business</h4><p><b>Destinatário:</b> {recipient?.nome||order.motorista||order.fornecedor} • {phone||'WhatsApp não cadastrado'}</p>{!driver&&<p><b>E-mail de pedidos:</b> {email||'E-mail não cadastrado no fornecedor'}</p>}<p><b>{driver?'Pedido oficial da indústria':'Nossa OS'}:</b> {driver?order.numeroPedidoFornecedor:order.numero}</p>{driver&&<p><b>Nossa OS:</b> {order.numeroOS||'Não informada'} · <b>Carga:</b> {order.codigo||'A conferir'}</p>}{!driver&&<p>Código cliente Forte no fornecedor: {order.codigoFornecedor||order.fornecedorSnapshot?.codigoCliente||order.fornecedorSnapshot?.codigoForte||'Não informado'}</p>}<p>Fornecedor: {order.fornecedor} • Retirada: {order.localCarregamento||order.origem} • Destino: {order.destino}</p>{!driver&&!(order.placas||[]).length&&<p className="ow-hint">Confira o cadastro do motorista e do conjunto antes de enviar.</p>}<p>Pallets: {order.regraPallets} • {order.palletQuantidade}</p>{(order.itens||[]).map((i,n)=><p key={n}>{i.qtd} • {i.produto}</p>)}<p>O PDF preenchido será anexado automaticamente. {driver?'A ordem contém apenas os dados de carregamento, sem preços de compra, frete, Pix ou pagamento.':''}</p>{!driver&&/CIPLAN|VOTORANTIM/i.test(order.fornecedor)&&<p>Pedido contratado no portal do fornecedor. Aqui você encaminha o PDF pelo canal selecionado.</p>}{status&&<p role="status" aria-live="polite">{status}</p>}<div className="ow-actions">{channel&&<p>Canal cadastrado: {channel==='EMAIL'?'E-mail':'WhatsApp'}</p>}{channel!=='EMAIL'&&<button className="ft-action ft-action-send" type="button" disabled={!phone||sending||busy} onClick={()=>send('WHATSAPP')}><FtActionIcon kind="send"/>{sending?'Enviando…':'Conferi — enviar pelo Business'}</button>}{!driver&&channel!=='WHATSAPP'&&<button className="ft-action ft-action-send" type="button" disabled={!email||sending||busy} onClick={()=>send('EMAIL')}><FtActionIcon kind="send"/>{sending?'Enviando…':'Conferi — enviar PDF pelo e-mail corporativo'}</button>}<button type="button" className="secondary ft-action ft-action-back" disabled={sending} onClick={()=>setOpen(false)}><FtActionIcon kind="back"/>Fechar</button></div></div>}</>;
}


export function CustomerQuote({sales,reference,initiallyOpen=false}){
 const [open,setOpen]=useState(initiallyOpen),[selected,setSelected]=useState(''),[error,setError]=useState('');
 const groups=new Map();
 for(const sale of sales){
  if(!sale.clienteId||!sale.cliente)continue;
  const id=JSON.stringify([sale.clienteId,sale.grupoPedidoId||sale.id]);
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(sale);
 }
 const rows=groups.get(selected);
 function download(){
  setError('');
  try{save(customerQuoteReport(rows),'Orçamento do Cliente '+reference);}
  catch(e){setError(e.message);}
 }
 return <>
  {!initiallyOpen&&<button type="button" className="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}><span className="ft-send-icon" aria-hidden="true" data-symbol="📋"/>Orçamento do cliente</button>}
  {open&&<div className="ow-preview" role="region" aria-label="Orçamento do cliente">
   {groups.size?<><label>Cliente e venda<select value={selected} onChange={event=>{setSelected(event.target.value);setError('');}}>
    <option value="">Selecione a venda</option>
    {[...groups].map(([id,[sale]])=><option key={id} value={id}>{sale.cliente} • {sale.numeroVenda||sale.grupoPedidoId||sale.id}</option>)}
   </select></label><button type="button" disabled={!rows} onClick={download}>Baixar orçamento em PDF</button></>:
   <p>Vincule uma venda à carga para gerar o orçamento com os preços do cliente.</p>}
   {error&&<p role="alert">{error}</p>}
  </div>}
 </>;
}

export function ReviewedPDFSend({previewLabel,sendLabel,makePDF,onConfirm,onSend,busy,autoPreview=false,externalReview=false,blocked='',edit}){
 const [url,setURL]=useState(''),[reviewed,setReviewed]=useState(false),[working,setWorking]=useState(false),[status,setStatus]=useState('');
 const [opened,setOpened]=useState(false);
 const lock=useRef(false), previewAt=useRef(null),reviewToken=useRef(null),started=useRef(false);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 async function perform(fn){
  if(lock.current)return;
  lock.current=true;setWorking(true);setStatus('');
  try{await fn();}catch(error){setStatus(error.message||'Não foi possível concluir a operação.');}
  finally{lock.current=false;setWorking(false);}
 }
 function preview(){
  setReviewed(false);
  setOpened(false);
  setURL('');
  perform(async()=>{
   previewAt.current=new Date().toISOString();
   const result=await makePDF(previewAt.current);
   reviewToken.current=result.reviewToken;
   setURL(URL.createObjectURL((result.pdf||result).output('blob')));
  });
 }
 useEffect(()=>{
  if(!autoPreview||started.current||busy)return;
  started.current=true;
  preview();
 },[autoPreview,busy]);
 return <div className="ow-review-send">
  {(!autoPreview||(!url&&status)||/a prévia mudou/i.test(status))&&<button type="button" className="secondary ft-action ft-action-preview" disabled={busy||working} onClick={preview}><FtActionIcon kind="preview"/>{autoPreview?'Tentar abrir o PDF novamente':previewLabel}</button>}
  {autoPreview&&!url&&working&&<p role="status">Preparando PDF…</p>}
  {url&&<div className="ow-preview" role="region" aria-label={previewLabel}>
   {!externalReview&&<object className="ow-pdf-embed" title={previewLabel} data={url} type="application/pdf" width="100%" height="480"><p>Abra o PDF para conferir o documento.</p></object>}
   <a href={url} target="_blank" rel="noopener noreferrer" onClick={()=>setOpened(true)}>{externalReview?'Abrir prévia em outra aba':'Abrir a prévia do PDF em tela cheia'}</a>
   {!externalReview&&<button type="button" className="secondary" disabled={busy||working||reviewed||!!blocked} onClick={()=>perform(async()=>{await onConfirm?.();setReviewed(true);})}>{reviewed?'PDF conferido':'Marcar como conferido'}</button>}
  </div>}
  {externalReview&&url&&<button type="button" disabled={!opened||busy||working||reviewed} onClick={()=>perform(async()=>{await onConfirm();setReviewed(true);})}>{reviewed?'Conferência salva':'Salvar conferência'}</button>}
  {edit}
  {blocked&&<p className="ow-hint">{blocked}</p>}
  {(!autoPreview||url)&&<button className="ft-action ft-action-send" type="button" disabled={!reviewed||busy||working||!!blocked} onClick={()=>perform(async()=>setStatus(await onSend(previewAt.current,reviewToken.current)))}><FtActionIcon kind="send"/>{sendLabel}</button>}
  {status&&<p role="status">{status}</p>}
 </div>;
}
