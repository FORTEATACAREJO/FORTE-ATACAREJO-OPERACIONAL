import FtActionIcon from './FtActionIcon.jsx';
import {paymentScheduleText} from '../../../supabase/functions/orders-workflow/supplier-payment-terms.mjs';
import {useEffect,useId,useRef,useState} from 'react';
import {purchaseReport,loadReport,salesReport,receiptReport,customerQuoteReport} from './orders-reports';
const save=(d,name)=>d.save(name+'.pdf');
export function OrderMirror({order,run,showSend=true}){
 const [open,setOpen]=useState(false),[confirmed,setConfirmed]=useState(false);
 return <><button type="button" className="secondary ft-action ft-action-preview" onClick={()=>{setOpen(!open);setConfirmed(false);}}><FtActionIcon kind="preview"/>Ver espelho do pedido</button>{open&&<div className="ow-mirror"><h4>Nossa OS: {order.numero} • {order.fornecedor}</h4><p>Código cliente Forte no fornecedor: {order.codigoFornecedor||order.fornecedorSnapshot?.codigoCliente||order.fornecedorSnapshot?.codigoForte||'Não informado'}</p><p>Unidade: {order.unidade} • Expedição: {order.origem} • Destino: {order.destino}</p><p>Motorista: {order.motorista||'A definir'} • Placas: {(order.placas||[]).join(' / ')||'A definir'}</p><p>Tipo de compra: {order.modalidadeCompra||'PADRAO'} • CPF: {order.motoristaSnapshot?.cpf||'—'} • CNH: {order.motoristaSnapshot?.cnhNumero||'—'} • RNTRC: {order.motoristaSnapshot?.rntrc||'—'} • Proprietário: {order.motoristaSnapshot?.proprietario||'—'}</p><p>Pagamento: {order.pagamento} • {order.modalidadeFrete} • {order.regraPallets} • {order.palletQuantidade} pallets</p><p>Vencimentos previstos: {paymentScheduleText(order)||'Não registrados'}</p>{order.itens.map(i=><p key={i.produtoId}>{i.qtd} • {i.produto} • unitário {Number(i.custoUnitario).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} • total {Number(i.total).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</p>)}{showSend&&<div className="ow-actions"><button type="button" className="secondary" onClick={()=>save(purchaseReport(order),order.numero+'-ESPELHO')}>Gerar PDF do pedido ao fornecedor</button><button className="ft-action ft-action-preview" type="button" onClick={()=>run({action:'SUPPLIER_PREVIEW',id:order.id}).then(()=>setConfirmed(true)).catch(()=>{})}><FtActionIcon kind="preview"/>Conferi este pedido</button></div>}{showSend&&confirmed&&<div className="ow-actions"><button className="ft-action ft-action-send" type="button" onClick={()=>run({action:'SUPPLIER_SEND',id:order.id,canal:'EMAIL'}).catch(()=>{})}><FtActionIcon kind="send"/>Enviar pelo e-mail</button></div>}</div>}</>;
}
export function SalesOperations({data,groups,run,busy}){
 const [editing,setEditing]=useState(null),[qty,setQty]=useState(''),[reason,setReason]=useState('');
 return <><h3>Painel de pedidos de venda</h3><button type="button" className="secondary" onClick={()=>save(salesReport(groups),'FORTE-PEDIDOS-VENDA')}>Relatório de pedidos • PDF</button>{groups.map(g=><article className="ow-record" key={g.id}><h4>{g.numero} • {g.cliente}</h4>{g.rows.map(v=><div key={v.id}><p>{v.qtd} • {v.produto} • {v.status} • {v.cargaId||'Carga a definir'}</p><button type="button" disabled={busy||v.status==='ENTREGUE'} className="secondary ft-action ft-action-edit" onClick={()=>{setEditing(v);setQty(v.qtd);setReason('Adequação à capacidade do carregamento');}}><FtActionIcon kind="edit"/>Ajustar quantidade</button>{(v.ajustes||[]).map(a=><small key={a.id}>{a.antes} → {a.depois} • {a.motivo} • sem saldo pendente</small>)}</div>)}</article>)}{editing&&<div className="ow-preview" role="region" aria-label="Ajustar pedido"><h4>{editing.numeroVenda} • {editing.produto}</h4><label>Quantidade final<input type="number" min="1" max={Number(editing.qtd)-1} value={qty} onChange={e=>setQty(e.target.value)}/></label><label>Motivo<input value={reason} onChange={e=>setReason(e.target.value)}/></label><p>A quantidade anterior fica no histórico. O ajuste encerra a diferença sem saldo pendente sem enviar mensagens ao cliente.</p><button className="ft-action ft-action-save" type="button" onClick={()=>run({action:'SALE_ADJUST',vendaId:editing.id,qtd:qty,motivo:reason}).then(()=>setEditing(null)).catch(()=>{})}><FtActionIcon kind="save"/>Salvar ajuste</button><button type="button" className="secondary ft-action ft-action-back" onClick={()=>setEditing(null)}><FtActionIcon kind="back"/>Cancelar</button></div>}</>;
}
export function CommunicationsPanel({data,onDispatch,onOpenSupplierFile,onReview,unitFilter}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const labels={PREPARADO:'PDF preparado para compartilhamento',QUEUED:'Envio pendente',BLOCKED:'Bloqueado',SENDING:'Em processamento',UNCERTAIN:'Resultado incerto — conferir',SENT:'Aceito pelo provedor',DELIVERED:'Entregue',READ:'Lido',FAILED:'Falha',CANCELLED:'Substituído'};
 const orders=data.comprasFornecedor||[];
 const visible=j=>!unitFilter||(j.unidadeId||orders.find(o=>o.id===j.compraFornecedorId)?.unidadeId)===unitFilter;
 const outgoing=(data.comunicacoes||[]).filter(j=>j.audience!=='CLIENTE'&&visible(j)).slice().reverse();
 const incoming=(data.retornosFornecedor||[]).filter(r=>['EMAIL','WHATSAPP'].includes(r.channel)&&visible(r)).slice().reverse();
 const review=async (record,orderId)=>{
  setBusy(true);
  try{await onReview(record.providerId,orderId);setStatus('Retorno vinculado à OS.');}
  catch(e){setStatus(e.message);}
  finally{setBusy(false);}
 };
 return <section className="ow-record"><h3>Histórico de comunicação</h3>
 {onDispatch&&<button type="button" disabled={busy} onClick={async()=>{setBusy(true);try{setStatus(await onDispatch());}catch(e){setStatus(e.message);}finally{setBusy(false);}}}>Processar envios pendentes</button>}
 {status&&<p role="status">{status}</p>}
 {outgoing.map(j=><details key={j.id} className="ow-record"><summary>{j.reference} • {j.unidade||orders.find(o=>o.id===j.compraFornecedorId)?.unidade} • {j.canal} • {labels[j.state]||j.state}</summary><p>{j.message}</p>{j.reason&&<small>{j.reason}</small>}{j.pdfPath&&onOpenSupplierFile&&<button type="button" onClick={()=>onOpenSupplierFile({storageBucket:'forte-vendas-dossies',storagePath:j.pdfPath})}>Abrir PDF enviado</button>}</details>)}
 {incoming.map(r=><details key={r.providerId} className="ow-record"><summary>{r.subject||'Confirmação de pedido'} • {r.unidade||'Unidade a conferir'} • {r.state}</summary><p>{r.from}</p><p>{r.analysis?.summary}</p><p style={{whiteSpace:'pre-wrap'}}>{r.text}</p>{r.analysis?.number&&<p>Número sugerido para conferência: {r.analysis.number}</p>}<p>{r.reason}</p>
 {(r.attachments||[]).map((a,i)=>a.path&&onOpenSupplierFile?<button type="button" key={i} onClick={()=>onOpenSupplierFile({storageBucket:'forte-vendas-dossies',storagePath:a.path})}>Abrir {a.filename}</button>:<p key={i}>{a.filename} • {a.reason}</p>)}
 {onReview&&r.state==='CONFERIR'&&<label>Vincular após conferência<select disabled={busy} value="" onChange={e=>{const id=e.target.value;if(id&&confirm('Vincular este e-mail e os anexos reconhecidos à OS selecionada?'))review(r,id);}}><option value="">Selecione a OS</option>{orders.filter(o=>r.compraFornecedorId?o.id===r.compraFornecedorId:(!unitFilter||o.unidadeId===unitFilter)).map(o=><option key={o.id} value={o.id}>{o.numero} • {o.fornecedor} • {o.unidade}</option>)}</select></label>}
 </details>)}
 </section>;
}
export function LoadReportButton({data,load}){return <button type="button" className="secondary" onClick={()=>save(loadReport(data,load),load.codigo+'-DOSSIE')}>Relatório da carga • PDF</button>;}

function InternalOrderPreview({order,recipient,busy,onDownload}){
 const [open,setOpen]=useState(false);
 if(!recipient?.nome&&!onDownload)return null;
 return <><button type="button" className="secondary" disabled={busy} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Prévia para {recipient?.nome||'conferência interna'}</button>
 {open&&<div className="ow-preview" role="region" aria-label="Prévia interna">
 <button type="button" onClick={onDownload||(()=>save(purchaseReport({...order,previaInterna:true,motoristaSnapshot:{}}),order.numero+'-PREVIA-INTERNA'))}>Baixar PDF da prévia</button>
 <button type="button" className="secondary" onClick={()=>setOpen(false)}>Fechar prévia</button>
 </div>}</>;
}
export function BusinessDocumentSend({order,driver=false,data,onSend,busy=false,explicitRecipient=false,onDownloadInternal}){
 const [open,setOpen]=useState(false),[sending,setSending]=useState(false),[status,setStatus]=useState('');
 const recipient=driver?(data.motoristas||[]).find(m=>m.id===order.motoristaId):(data.fornecedores||[]).find(f=>f.id===order.fornecedorId);
 const phone=driver?(recipient?.whatsapp||recipient?.telefone):'';
 const email=driver?'':recipient?.emailPedidos||recipient?.email||'';
 const label=driver?'Enviar ordem ao motorista':explicitRecipient?'Enviar ao fornecedor':'Enviar pedido';
 const channel=driver?'WHATSAPP':'EMAIL';
 const title=driver?label+' pelo WhatsApp Business':label+' por e-mail';
 async function send(channel){
  if(sending)return;
  setSending(true);setStatus('Gerando PDF e enviando pelo '+(channel==='EMAIL'?'e-mail':'WhatsApp Business')+'…');
  try{setStatus(await onSend(order,driver,channel));}
  catch(e){setStatus(e.message||'Não foi possível confirmar o envio. Confira o histórico.');}
  finally{setSending(false);}
 }
 return <><button type="button" disabled={busy||sending||(driver&&(!order.numeroPedidoFornecedor||!order.ordemRevisadaEm))} aria-expanded={open} onClick={()=>{setOpen(v=>!v);setStatus('');}}><span className={'ft-send-icon'+(driver?' ft-send-icon-truck':'')} aria-hidden="true" data-symbol={driver?'🚚':'📤'} />{label}</button>{!driver&&<InternalOrderPreview order={order} recipient={data.settings?.pedidoPreviaInterna} busy={busy||sending} onDownload={onDownloadInternal}/>}{open&&<div className="ow-preview" role="region" aria-label={title}><h4>{title}</h4><p><b>Destinatário:</b> {recipient?.nome||order.motorista||order.fornecedor} • {driver&&(phone||'WhatsApp não cadastrado')}</p>{!driver&&<p><b>Remetente:</b> pedidos@forteatacarejo.com.br · <b>Para:</b> {email||'E-mail não cadastrado no fornecedor'}</p>}<p><b>{driver?'Pedido oficial da indústria':'Nossa OS'}:</b> {driver?order.numeroPedidoFornecedor:order.numero}</p>{driver&&<p><b>Nossa OS:</b> {order.numeroOS||'Não informada'} · <b>Carga:</b> {order.codigo||'A conferir'}</p>}{!driver&&<p>Código cliente Forte no fornecedor: {order.codigoFornecedor||order.fornecedorSnapshot?.codigoCliente||order.fornecedorSnapshot?.codigoForte||'Não informado'}</p>}<p>Fornecedor: {order.fornecedor} • Retirada: {order.localCarregamento||order.origem} • Destino: {order.destino}</p>{!driver&&!(order.placas||[]).length&&<p className="ow-hint">Confira o cadastro do motorista e do conjunto antes de enviar.</p>}<p>Pallets: {order.regraPallets} • {order.palletQuantidade}</p>{(order.itens||[]).map((i,n)=><p key={n}>{i.qtd} • {i.produto}</p>)}<p>O PDF preenchido será anexado automaticamente. {driver?'A ordem contém apenas os dados de carregamento, sem preços de compra, frete, Pix ou pagamento.':''}</p>{!driver&&/CIPLAN|VOTORANTIM/i.test(order.fornecedor)&&<p>Pedido contratado no portal do fornecedor. Aqui você encaminha o PDF por e-mail.</p>}{status&&<p role="status" aria-live="polite">{status}</p>}<div className="ow-actions">{channel&&<p>Canal cadastrado: {channel==='EMAIL'?'E-mail':'WhatsApp'}</p>}{channel!=='EMAIL'&&<button className="ft-action ft-action-send" type="button" disabled={!phone||sending||busy} onClick={()=>send('WHATSAPP')}><FtActionIcon kind="send"/>{sending?'Enviando…':'Conferi — enviar pelo Business'}</button>}{!driver&&channel!=='WHATSAPP'&&<button className="ft-action ft-action-send" type="button" disabled={!email||sending||busy} onClick={()=>send('EMAIL')}><FtActionIcon kind="send"/>{sending?'Enviando…':'Conferi — enviar PDF pelo e-mail corporativo'}</button>}<button type="button" className="secondary ft-action ft-action-back" disabled={sending} onClick={()=>setOpen(false)}><FtActionIcon kind="back"/>Fechar</button></div></div>}</>;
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

export function SupplierSendPicker({order,email,phone,busy,blocked,onEmail,onPrepareWhatsapp,onPreview,emailOnly=false}){
 const name=useId();
 const [channel,setChannel]=useState(email||emailOnly?'EMAIL':'WHATSAPP');
 const [working,setWorking]=useState(false);
 const [status,setStatus]=useState('');
 const [draft,setDraft]=useState(null);
 const lock=useRef(false);
 useEffect(()=>()=>{if(draft)URL.revokeObjectURL(draft.url);},[draft]);
 async function send(){
  if(lock.current)return;
  lock.current=true;setWorking(true);setStatus('');
  try{
   if(channel==='EMAIL'){setStatus(await onEmail());return;}
   const prepared=await onPrepareWhatsapp();
   const file=new File([Uint8Array.from(prepared.pdf)],order.numero+'-PEDIDO.pdf',{type:'application/pdf'});
   setDraft({file,url:URL.createObjectURL(file),phone:prepared.phone,message:prepared.message,confirmationUrl:prepared.confirmationUrl});
  }catch(error){setStatus(error.message||'Não foi possível preparar o pedido.');}
  finally{lock.current=false;setWorking(false);}
 }
 const shareData=draft?{files:[draft.file],text:draft.message}:null;
 const canShare=shareData&&navigator.share&&navigator.canShare?.(shareData);
 return <div className="ow-supplier-send">
  {!emailOnly&&<fieldset disabled={busy||working}><legend>Como deseja enviar?</legend>
   <label><input type="radio" name={name} checked={channel==='EMAIL'} disabled={!email}
    onChange={()=>{setChannel('EMAIL');setDraft(null);setStatus('');}}/>E-mail</label>
   <label><input type="radio" name={name} checked={channel==='WHATSAPP'} disabled={!phone}
    onChange={()=>{setChannel('WHATSAPP');setStatus('');}}/>WhatsApp</label>
  </fieldset>}
  <p className="ow-hint">{order.numero} · {order.fornecedor} · {(channel==='EMAIL'?email:phone)||'Contato não cadastrado'}</p>
  <details><summary>Prévia do pedido ao fornecedor</summary>
   <p>{order.unidade} · {order.origem} · {order.modalidadeFrete} · {order.pagamento}</p>
   <ul>{(order.itens||[]).map(item=><li key={item.produtoId}>{item.qtd} · {item.produto} · {Number(item.custoUnitario).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}/un.</li>)}</ul>
   <button type="button" className="secondary" onClick={onPreview}>Baixar prévia em PDF</button>
  </details>
  {blocked&&<p role="status">{blocked}</p>}
  {!draft&&<button type="button" disabled={busy||working||!!blocked||!(channel==='EMAIL'?email:phone)} onClick={send}>
   {working?'Preparando…':channel==='EMAIL'?'Confirmar e enviar por e-mail':'Preparar PDF para WhatsApp'}
  </button>}
  {draft&&<div className="ow-actions ow-whatsapp-draft">
   {canShare&&<button type="button" onClick={async()=>{
    try{await navigator.share(shareData);setStatus('O PDF traz o botão de confirmação. Confira a conversa no WhatsApp para enviar.');}
    catch(error){if(error.name!=='AbortError')setStatus('Use Baixar PDF e Abrir conversa para enviar.');}
   }}>Compartilhar PDF e link</button>}
   <a className="ow-portal-link" href={draft.url} download={draft.file.name}>Baixar PDF</a>
   <a className="ow-portal-link" href={'https://wa.me/'+draft.phone+'?text='+encodeURIComponent(draft.message)} target="_blank" rel="noopener noreferrer">Abrir conversa com o link</a>
   {draft.confirmationUrl&&<details>
    <summary>Link de confirmação</summary>
    <label>Link do fornecedor<input readOnly value={draft.confirmationUrl} onFocus={e=>e.currentTarget.select()}/></label>
    <button type="button" className="secondary" onClick={async()=>{
     try{await navigator.clipboard.writeText(draft.confirmationUrl);setStatus('Link copiado.');}
     catch{setStatus('Selecione o endereço acima para copiar o link.');}
    }}>Copiar link</button>
   </details>}
   <p className="ow-hint">O link também está no PDF. Se abrir a conversa diretamente, anexe o arquivo antes de enviar.</p>
  </div>}
  {status&&<p role="status">{status}</p>}
 </div>;
}

export function ReviewedPDFSend({previewLabel,sendLabel,makePDF,onConfirm,onSend,busy,autoPreview=false,externalReview=false,blocked='',edit,shareFilename,shareUrl}){
 const [opened,setOpened]=useState(false),[reviewed,setReviewed]=useState(false);
 const [url,setURL]=useState(''),[working,setWorking]=useState(false),[status,setStatus]=useState('');
 const lock=useRef(false), previewAt=useRef(null),reviewToken=useRef(null),started=useRef(false),pdfBlob=useRef(null);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 async function perform(fn){
  if(lock.current)return;
  lock.current=true;setWorking(true);setStatus('');
  try{await fn();}catch(error){setStatus(error.message||'Não foi possível concluir a operação.');}
  finally{lock.current=false;setWorking(false);}
 }
 function preview(){
  setOpened(false);setReviewed(false);setURL('');
  perform(async()=>{
   previewAt.current=new Date().toISOString();
   const result=await makePDF(previewAt.current);
   reviewToken.current=result.reviewToken;
   pdfBlob.current=(result.pdf||result).output('blob');
   setURL(URL.createObjectURL(pdfBlob.current));
  });
 }
 async function sharePDF(){
  const file=new File([pdfBlob.current],shareFilename,{type:'application/pdf'});
  if(navigator.share&&navigator.canShare?.({files:[file]})){
   try{
    await navigator.share({files:[file]});
    setStatus('PDF compartilhado pelo dispositivo.');
   }catch(error){
    if(error.name!=='AbortError')throw Error('Não foi possível compartilhar. Use a opção Baixar PDF.');
   }
   return;
  }
  downloadPDF();
  setStatus('PDF baixado. Anexe o arquivo à mensagem para o destinatário.');
 }
 function downloadPDF(){
  const link=document.createElement('a');
  link.href=url;link.download=shareFilename;link.click();
 }
 useEffect(()=>{
  if(!autoPreview||started.current||busy)return;
  started.current=true;
  preview();
 },[autoPreview,busy]);
 return <div className="ow-review-send">
  {(!autoPreview||(!url&&status)||/a prévia mudou/i.test(status))&&<button type="button" className="secondary ft-action ft-action-preview ow-large-preview" disabled={busy||working} onClick={preview}><FtActionIcon kind="preview"/>{autoPreview?'Tentar abrir o PDF novamente':previewLabel}</button>}
  {shareUrl&&url&&!busy&&!working&&!blocked&&<div className="ow-actions">
   <a className="ft-action ft-action-send" href={shareUrl} target="_blank" rel="noopener noreferrer">{sendLabel}</a>
   <p className="ow-hint">Baixe o PDF e anexe-o à conversa com o faturamento.</p>
  </div>}
  {!shareUrl&&(!autoPreview||url)&&<button className="ft-action ft-action-send ow-large-send" type="button" disabled={!url||busy||working||!!blocked||(externalReview&&!reviewed)} onClick={()=>perform(async()=>{if(shareFilename){await sharePDF();return;}if(!externalReview)await onConfirm?.();setStatus(await onSend(previewAt.current,reviewToken.current));})}><FtActionIcon kind="send"/>{sendLabel}</button>}
  {autoPreview&&!url&&working&&<p role="status">Preparando PDF…</p>}
  {url&&<div className="ow-preview" role="region" aria-label={previewLabel}>
   {!externalReview&&<object className="ow-pdf-embed" title={previewLabel} data={url} type="application/pdf" width="100%" height="480"><p>Abra o PDF para conferir o documento.</p></object>}
   {externalReview?<a href={url} target="_blank" rel="noopener noreferrer" onClick={()=>setOpened(true)}>Abrir prévia em outra aba</a>:<a href={url} target="_blank" rel="noopener noreferrer">Abrir a prévia do PDF em tela cheia</a>}
   {shareFilename&&<button type="button" className="secondary" disabled={busy||working||!!blocked} onClick={downloadPDF}>Baixar PDF</button>}
   {externalReview&&<button type="button" disabled={!opened||busy||working||reviewed} onClick={()=>perform(async()=>{await onConfirm?.();setReviewed(true);})}>{reviewed?'Conferência salva':'Salvar conferência'}</button>}
  </div>}
  {edit}
  {blocked&&<p className="ow-hint">{blocked}</p>}

  {status&&<p role="status">{status}</p>}
 </div>;
}
