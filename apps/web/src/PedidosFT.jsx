import {compareOperationalOS} from './implantation-intake.mjs';
import OSGmailDocuments from './OSGmailDocuments.jsx';
import {BILLING_WHATSAPP,INTERNAL_OS_CANCELLED} from '../../../supabase/functions/orders-workflow/internal-os-cancellation.mjs';
import {canEditPurchase} from '../../../supabase/functions/orders-workflow/complements.mjs';
import {ordersForUnit} from './orders-unit-scope.mjs';
import {GESTAO_ICON,PURCHASES_TITLE} from './gestao-brand.js';
import FtActionIcon from './FtActionIcon.jsx';
import PedidosFTAgentEntry from './PedidosFTAgentEntry.jsx';
import {lastDriverFreightRate} from '../../../supabase/functions/orders-workflow/freight-rates.mjs';
import {documentStatus,supplierInvoiceReady} from '../../../supabase/functions/orders-workflow/domain.mjs';
import {paymentScheduleText} from '../../../supabase/functions/orders-workflow/supplier-payment-terms.mjs';
import {useEffect,useMemo,useRef,useState} from 'react';
import {buildPedidosFTDossier,pendingTypes,dossierPending} from './pedidos-ft-model.mjs';
import {loadReport} from './orders-reports';
import {assembleInternalPDF,downloadInternalPDF,internalCover} from './pedidos-ft-internal-package.mjs';
import './pedidos-ft.css';
import PedidosFTLoadPanel,{LoadCloseConfirmation,OperationIcon} from './PedidosFTLoadPanel.jsx';
import {plateKey} from './frota-vinculos.mjs';
import DriverIntake from './DriverIntake.jsx';
import {useForteLayer} from './use-forte-navigation.js';

const number=n=>Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const when=v=>v?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'';
const text=v=>v===null||v===undefined||v===''?'Não informado':String(v);
const validMaster=user=>user?.master===true||String(user?.perfil||'').toUpperCase()==='MASTER';

function FtTitle({subtitle,heading}) {
 return <div className="ft-title">
  <img src={GESTAO_ICON} width="58" height="58" alt=""/>
  <div><h2 ref={heading} tabIndex={heading?-1:undefined}>{PURCHASES_TITLE}</h2><p>{subtitle}</p></div>
 </div>;
}
function FtOptions({onSelect,extraActions,canConfigure,onRegistry,onUsers}){
 const options=useRef(null);
 function select(action){
  options.current.open=false;
  action();
 }
 return <details className={`ft-options${extraActions?" ft-admin-tools":""}`} ref={options} onKeyDown={event=>{
  if(event.key==='Escape'&&options.current.open){
   options.current.open=false;
   options.current.querySelector('summary').focus();
  }
 }}>
  <summary aria-label="Mais opções" className="ft-outline"><span aria-hidden="true">⋮</span></summary>
  <div className="ft-options-list">
   <button type="button" onClick={()=>select(()=>onSelect('cargas'))}>Todas as cargas</button>
   <button type="button" onClick={()=>select(()=>onSelect('relatorios'))}>Relatórios</button>
   {canConfigure&&<button type="button" onClick={()=>select(()=>onSelect('destinatarios'))}>Destinatários internos</button>}
   {onRegistry&&<details className="ft-registry-options"><summary>Cadastros</summary>
    <button type="button" onClick={()=>select(()=>onRegistry('produtos'))}>Produtos</button>
    <button type="button" onClick={()=>select(()=>onRegistry('fornecedores'))}>Fornecedores</button>
    <button type="button" onClick={()=>select(()=>onRegistry('clientes'))}>Clientes</button>
    <button type="button" onClick={()=>select(()=>onRegistry('motoristas'))}>Motoristas e veículos</button>
    {onUsers&&<button type="button" onClick={()=>select(onUsers)}>Usuários</button>}
   </details>}
   {extraActions}
  </div>
 </details>;
}
function InternalRecipientsSettings({invoke,onBack}){
 const [config,setConfig]=useState(null),[faturamento,setFaturamento]=useState(''),[fechamento,setFechamento]=useState('');
 const [faturamentoEmail,setFaturamentoEmail]=useState(''),[fechamentoEmail,setFechamentoEmail]=useState('');
 const [busy,setBusy]=useState(true),[status,setStatus]=useState('');
 const lock=useRef(false);
 const fill=c=>{
  setConfig(c||{revision:0});
  setFaturamento(c?.faturamento_whatsapp||BILLING_WHATSAPP);
  setFechamento(c?.fechamento_whatsapp||'');
  setFaturamentoEmail(c?.faturamento_email||'');
  setFechamentoEmail(c?.fechamento_email||'');
 };
 useEffect(()=>{let active=true;invoke({action:'INTERNAL_RECIPIENTS_GET'}).then(c=>{if(active)fill(c);}).catch(e=>{if(active)setStatus(e.message);}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;};},[]);
 async function save(e){
  e.preventDefault();if(lock.current||!config)return;
  lock.current=true;setBusy(true);setStatus('');
  try{
   const c=await invoke({action:'INTERNAL_RECIPIENTS_SAVE',revision:config.revision,faturamento,fechamento,faturamentoEmail,fechamentoEmail});
   fill(c);setStatus('Destinatários gravados com sucesso.');
  }catch(error){setStatus(error.message);}finally{lock.current=false;setBusy(false);}
 }
 return <section className="ft-app"><header className="ft-top"><FtTitle subtitle="Configuração exclusiva MASTER"/></header><Panel title="Destinatários internos">
  <form onSubmit={save}>
   <label>WhatsApp do faturamento<input type="tel" value={faturamento} onChange={e=>setFaturamento(e.target.value)} required disabled={busy||!config}/></label>
   <label>E-mail do faturamento<input type="email" value={faturamentoEmail} onChange={e=>setFaturamentoEmail(e.target.value)} disabled={busy||!config}/></label>
   <label>WhatsApp da conferência<input type="tel" value={fechamento} onChange={e=>setFechamento(e.target.value)} disabled={busy||!config}/></label>
   <label>E-mail da conferência<input type="email" value={fechamentoEmail} onChange={e=>setFechamentoEmail(e.target.value)} disabled={busy||!config}/></label>
   <p className="ft-hint">Os avisos de OS anulada usam estes contatos internos. Se as equipes usam a mesma caixa, informe o mesmo e-mail nos dois campos.</p>
   <button type="submit" className="ft-primary ft-action ft-action-save" disabled={busy||!config}><FtActionIcon kind="save"/>{busy?'Processando…':'Salvar destinatários'}</button>
   {status&&<p role="status">{status}</p>}
  </form>
  <button type="button" className="ft-outline ft-action ft-action-back" onClick={onBack} disabled={busy}><FtActionIcon kind="back"/>Voltar</button>
 </Panel></section>;
}
function CancellationNotices({load,jobs,onRetry,busy}){
 const [working,setWorking]=useState(false),[message,setMessage]=useState('');
 const labels={QUEUED:'Na fila',BLOCKED:'Pendente de configuração',SENDING:'Enviando',SENT:'Aceito pelo provedor',
  DELIVERED:'Entregue',READ:'Lido',UNCERTAIN:'Resultado incerto',FAILED:'Falha',CANCELLED:'Dispensado'};
 const needsRetry=jobs.some(job=>['QUEUED','BLOCKED','FAILED'].includes(job.state));
 async function retry(){
  setWorking(true);setMessage('');
  try{await onRetry(load.cancelamento.id);setMessage('Situação dos avisos atualizada.');}
  catch(error){setMessage(error.message);}
  finally{setWorking(false);}
 }
 return <div className="ft-subsection">
  <h4>Avisos internos da anulação</h4>
  <ul>{jobs.map(job=><li key={job.id}>{job.recipientRole==='FATURAMENTO'?'Faturamento':'Conferência'} · {job.canal==='EMAIL'?'E-mail':'WhatsApp'} · {labels[job.state]||job.state}{job.reason&&' — '+job.reason}</li>)}</ul>
  {onRetry&&needsRetry&&<button type="button" className="ft-outline" disabled={busy||working} onClick={retry}>Processar avisos pendentes</button>}
  {message&&<p role="status">{message}</p>}
 </div>;
}
function Panel({title,children,aside,part=false,id,showTitle=true}){return <section id={id||(/^\d\./.test(title)?'ft-campo-'+title.split('.')[0]:undefined)} className={part?'ft-subsection':'ft-card'}>{(showTitle||aside)&&<div className="ft-card-heading">{showTitle&&<h3>{title}</h3>}{aside}</div>}{children}</section>;}
function SupplierOrderNumber({value,canConfirm,busy,onConfirm,onSearch,onSearchWhatsapp,onLink,onUnlink,supplier,order,onRefreshConfirmation}){
 const [number,setNumber]=useState('');
 const [whatsappMatches,setWhatsappMatches]=useState(null);
 const [evidence,setEvidence]=useState('');
 const channel='EMAIL',channelLabel=order?.confirmadoPor?.includes('WHATSAPP')?'WhatsApp':'E-mail';
 const contact=String(supplier?.emailPedidos||supplier?.email||'').trim();
 const [searching,setSearching]=useState(false),[matches,setMatches]=useState(null),[searchError,setSearchError]=useState(''),[linked,setLinked]=useState(false);
 const automaticAttempt=useRef(false),confirmationLock=useRef(false);
 async function search(){if(confirmationLock.current)return;confirmationLock.current=true;setSearching(true);setMatches(null);setSearchError('');setLinked(false);try{const result=await onSearch();const candidates=result.candidates||[];if(candidates.length===1&&!candidates[0].requiresReview){await onLink(candidates[0].messageId);setLinked(true);}else setMatches(candidates);}catch(e){setSearchError(e.message||'Não foi possível pesquisar no Gmail.');}finally{confirmationLock.current=false;setSearching(false);}}
 async function link(match){setSearching(true);setSearchError('');try{await onLink(match.messageId);setLinked(true);setMatches(null);}catch(e){setSearchError(e.message||'Não foi possível vincular. Pesquise novamente.');}finally{setSearching(false);}}
 const [removeOpen,setRemoveOpen]=useState(false),[reason,setReason]=useState('');
 useEffect(()=>{if(automaticAttempt.current||value||!canConfirm||busy||searching||channel!=='EMAIL'||order?.fornecedorId!=='f-ciplan'||!onSearch||!onLink||order?.historico?.some(h=>h.acao==='EXCLUSÃO DO VÍNCULO DO PEDIDO DO FORNECEDOR'))return;automaticAttempt.current=true;void search();},[value,canConfirm,busy,searching,channel,order?.id,onSearch,onLink]);
 if(value||!canConfirm)return <div><Field label="Número do pedido do fornecedor" value={value||'Aguardando retorno do fornecedor'}/><Field label="Canal de confirmação" value={channelLabel}/>{value&&order?.evidenciaRetorno&&<Field label="Referência da confirmação" value={order.evidenciaRetorno}/>}
 {value&&onUnlink&&<><button type="button" className="ft-outline ft-action ft-action-delete" disabled={busy||searching} onClick={()=>{setRemoveOpen(v=>!v);setReason('');setSearchError('');}}><FtActionIcon kind="delete"/>Excluir vínculo do número</button>
 {removeOpen&&<section className="ft-card" aria-label="Excluir vínculo do pedido do fornecedor"><p>O número será liberado para outra carga. A OS e seu histórico serão preservados.</p><label>Motivo da exclusão<textarea value={reason} onChange={e=>setReason(e.target.value)} disabled={busy||searching}/></label>
 <button type="button" className="ft-outline ft-action ft-action-delete" disabled={busy||searching||reason.trim().length<5} onClick={async()=>{setSearching(true);setSearchError('');try{await onUnlink(value,reason.trim());setRemoveOpen(false);setReason('');setLinked(false);setMatches(null);setNumber('');setEvidence('');}catch(e){setSearchError(e.message||'Não foi possível excluir o vínculo.');}finally{setSearching(false);}}}><FtActionIcon kind="delete"/>Confirmar exclusão do vínculo</button>
 <button type="button" className="ft-outline ft-action ft-action-back" disabled={busy||searching} onClick={()=>setRemoveOpen(false)}><FtActionIcon kind="back"/>Voltar</button></section>}{searchError&&<p role="alert">{searchError}</p>}</>}
 </div>;
 return <form aria-label="Registrar pedido do fornecedor" onSubmit={async event=>{
  event.preventDefault();
  if(busy||!number.trim()||!evidence.trim())return;
  try{await onConfirm(number.trim(),evidence.trim());}catch{ /* OrdersWorkspace apresenta o erro e mantém a entrada. */ }
 }}>
  <Field label="Canal de confirmação" value={channelLabel}/>
  <Field label="Contato cadastrado" value={contact||'Não cadastrado'}/>
  {channel!=='EMAIL'&&searchError&&<p role="alert">{searchError}</p>}
  {channel==='EMAIL'&&onSearch&&onLink&&<div className="ow-actions">
   <p className="ft-hint">{order?.fornecedorId==='f-ciplan'?'A busca CIPLAN compara produtos, quantidades e condições com o pedido.':'A busca usa o e-mail cadastrado do fornecedor e o número da OS.'}</p>
   <button type="button" className="ft-primary" disabled={busy||searching||linked} onClick={search}>{searching?'Consultando Gmail…':'Pesquisar confirmação no e-mail'}</button>
   {searchError&&<p role="alert" className="ft-hint">{searchError}</p>}
   {linked&&<p role="status">Número vinculado. Atualize a OS para conferir.</p>}
   {matches?.length===0&&<p role="status">Nenhuma confirmação com vínculo seguro. Confira o fornecedor, os produtos e as quantidades ou registre manualmente.</p>}
   {matches?.length>1&&<p role="alert">Mais de uma confirmação compatível. Nenhum vínculo automático será realizado; confira o retorno original.</p>}
   {matches?.map(m=><section key={m.messageId} className="ft-card" aria-label={'Confirmação '+m.numero}>
    <b>Pedido do fornecedor: {m.numero}</b>
    {m.requiresReview?<><p>{when(m.receivedAt)} · {m.excerpt}</p><button className="ft-outline" type="button" disabled={busy||searching} onClick={()=>{setNumber(m.numero);setEvidence('GMAIL | mensagem '+m.messageId+' | '+m.receivedAt);}}>Usar número {m.numero}</button></>:<>
    <p>{when(m.receivedAt)} · {m.frete} · {m.prazo} dias</p>
    <ul>{m.itens.map(i=><li key={i.codigo}>{i.produto} — {Number(i.qtd).toLocaleString('pt-BR')} sacos</li>)}</ul>
    <p className="ft-hint">Produtos, quantidades, frete e prazo compatíveis. Valores, expedição e destino não informados no e-mail.</p>
    <button type="button" className="ft-outline" disabled={busy||searching||matches.length!==1} onClick={()=>link(m)}>Vincular número {m.numero} à OS</button></>}
   </section>)}
  </div>}
  {onSearchWhatsapp&&<div className="ft-subsection">
   <button type="button" className="ft-outline" disabled={busy||searching} onClick={async()=>{
    if(confirmationLock.current)return;
    confirmationLock.current=true;setSearching(true);setSearchError('');setWhatsappMatches(null);
    try{setWhatsappMatches(await onSearchWhatsapp());}catch(error){setSearchError(error.message);}
    finally{setSearching(false);confirmationLock.current=false;}
   }}>Pesquisar retorno no WhatsApp Business</button>
   {whatsappMatches?.length===0&&<p role="status">Nenhum retorno com a OS e o número do pedido foi localizado nas mensagens recebidas.</p>}
   {whatsappMatches?.map(match=><section className="ft-card" key={match.messageId}>
    <p>{when(match.receivedAt)} · Pedido {match.numero}</p><p>{match.excerpt}</p>
    <button className="ft-outline" type="button" disabled={busy||searching} onClick={()=>{setNumber(match.numero);setEvidence('WHATSAPP BUSINESS | mensagem '+match.messageId+' | '+match.receivedAt);}}>Usar número {match.numero}</button>
   </section>)}
  </div>}
  <label>Número do pedido do fornecedor<input type="text" value={number} onChange={event=>setNumber(event.target.value)} required disabled={busy}/></label>
  <label>Referência da confirmação<input type="text" value={evidence} onChange={event=>setEvidence(event.target.value)} placeholder={channel==='EMAIL'?'Identificação do e-mail recebido':channel==='WHATSAPP'?'Identificação da mensagem recebida':'Referência da confirmação'} required disabled={busy}/></label>
  <button type="submit" className="ft-outline" disabled={busy||!number.trim()||!evidence.trim()}>Salvar número do fornecedor</button>
 </form>;
}
function Field({label,value}){return <div className="ft-field"><span>{label}</span><b>{text(value)}</b></div>;}
function Pill({children,tone='neutral'}){return <span className={'ft-pill ft-'+tone}>{children}</span>;}
function DocList({docs,sales,onOpenDocument,onValidate}){return docs.length?<ul className="ft-doc-list">{docs.map((d,i)=>{const sale=sales.get(d.vendaId)||sales.get("dest:"+d.clienteId);const validated=d.validationStatus==='VALIDADO'&&(d.categoria!=='COMPROVANTE FRETE'||d.validadoFinanceiroPor);const status=d.validationStatus==='VALIDADO'&&!validated?'Validação financeira pendente':d.validationStatus||'Pendente de validação';return <li key={d.id||i}><div><b>{d.categoria||'Documento'}</b>{sale&&<small>{sale}</small>}<small>{d.filename||'Arquivo sem nome'} • <Pill tone={validated?'good':status==='NÃO SE APLICA'?'neutral':'warn'}>{status}</Pill></small></div>{onOpenDocument&&(d.gmailSourceId||d.fileId||(d.storagePath&&d.storageBucket))&&<button type="button" className="ft-outline" onClick={()=>onOpenDocument(d)}>Abrir</button>}{onValidate&&(d.categoria==='COMPROVANTE FRETE'?!d.validadoFinanceiroPor:d.validationStatus!=='VALIDADO')&&<button type="button" className="ft-outline ft-warning-action" onClick={()=>onValidate(d)}>Validar</button>}</li>;})}</ul>:<p className="ft-hint">Nenhum documento vinculado com segurança a esta carga.</p>;}

export function LoadFinancialSummary({finance,reconciled}){
 return <div className="ft-subsection"><div className="ft-subsection-heading"><h4>Resumo financeiro da carga</h4><Pill tone={finance.completo&&reconciled?'good':'warn'}>{finance.modalidadeFrete}</Pill></div>
   <Field label="Vendas de mercadorias" value={finance.receitaVendas===null?'Pendente':money(finance.receitaVendas)}/>
   <Field label="Compra do fornecedor" value={finance.custoFornecedor===null?'Pendente':money(finance.custoFornecedor)}/>
   <Field label="Diferença antes do frete" value={finance.diferencaAntesFrete===null?'Pendente':money(finance.diferencaAntesFrete)}/>
   <Field label={finance.modalidadeFrete==='FOB'?'(-) Frete FOB da carga':finance.modalidadeFrete==='CIF'?'Frete CIF incluído na compra':'Modalidade do frete'} value={finance.statusFrete==='MODALIDADE_PENDENTE'?'Pendente':finance.freteDescontado===null?'Frete pendente de registro':money(finance.freteDescontado)}/>
   <div className={'ft-financial-result ft-'+(finance.resultadoAposFrete===null?'warn':finance.resultadoAposFrete<0?'bad':'good')}><span>RESULTADO COMERCIAL APÓS FRETE</span><strong>{finance.resultadoAposFrete===null?'PENDENTE':money(finance.resultadoAposFrete)}</strong></div>
   {finance.statusFrete==='FRETE_PENDENTE'&&<p className="ft-warning" role="status">Carga FOB: registre e confira o valor do frete da carga para calcular o resultado. Não considerar frete ausente como zero.</p>}
   {finance.statusFrete==='MODALIDADE_PENDENTE'&&<p className="ft-warning">Modalidade do frete ainda não definida; resultado pendente.</p>}
   <p className="ft-hint">Estimativa comercial antes de impostos, despesas e conciliação de pagamentos. Não equivale a lucro líquido.</p>
   </div>;
}

function InternalPackage({d,role,readDocument}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const os=d.order?.numero||d.carga.numeroOS||'OS-NAO-VINCULADA';
 const name=os+'-'+role;
 async function prepare(){setBusy(true);setStatus('');try{const bytes=await assembleInternalPDF(d,role,readDocument);downloadInternalPDF(bytes,name+'-PACOTE.pdf');setStatus('Pacote gerado com os PDFs originais vinculados. XMLs permanecem disponíveis separadamente. Nenhum envio realizado.');}catch(e){setStatus('Pacote não gerado: '+e.message);}finally{setBusy(false);}}
 return <div className="ow-actions"><button type="button" className="ft-outline" disabled={busy} onClick={()=>internalCover(d,role).save(name+'-CAPA.pdf')}>Baixar capa — {role==='JULIANA'?'Juliana':'Pedro'}</button><button type="button" className="ft-primary" disabled={busy||!readDocument} onClick={prepare}>{busy?'Montando pacote…':role==='JULIANA'?'Preparar dossiê de faturamento — Juliana':'Baixar dossiê imprimível completo — Pedro'}</button>{status&&<p role="status">{status}</p>}</div>;
}

const supplierAttachmentTypes=[
 ['NF FORNECEDOR','Nota fiscal do fornecedor (PDF ou XML)'],
 ['BOLETO FORNECEDOR','Boleto do fornecedor'],
 ['NF PALLETS','Nota fiscal de paletes do fornecedor'],
];
const billingCategories=[
 ['NF VENDA PDF','Nota fiscal emitida pela Forte Atacarejo'],
 ['BOLETO CLIENTE','Boleto do cliente'],
 ['COMPROVANTE PAGAMENTO CLIENTE','Comprovante de pagamento do cliente'],
];
const billingSales=clients=>clients.flatMap(client=>client.salesGroups.map(group=>({
 ...group,label:client.nome+' · '+group.numero,
})));
const usesBoleto=sale=>/^BOLETO(?: BANC[AÁ]RIO)?$/i.test(String(sale.formaPagamento||'').trim());
export function BillingSaleDocuments({sale,documents,load,disabled,renderInput,onOpenDocument,excludePaymentProof=false,showAttachments=false,paymentOnly=false}){
 const types=billingCategories.filter(([id])=>(paymentOnly?id!=='NF VENDA PDF':id!=='BOLETO CLIENTE'||showAttachments||usesBoleto(sale))&&
  (id!=='COMPROVANTE PAGAMENTO CLIENTE'||!excludePaymentProof));
 return <>
  {documents.map(doc=><div className="ow-docrow" key={doc.id}>
   <span>{billingCategories.find(([id])=>id===doc.categoria)?.[1]||doc.categoria}<br/>{doc.filename} · {doc.validationStatus}</span>
   <button type="button" className="secondary" onClick={()=>onOpenDocument(doc)}>Abrir arquivo</button>
  </div>)}
  <details className="ft-subsection" open={showAttachments||undefined}>
   <summary>{paymentOnly?'Anexos de pagamento':'Anexar documentos desta venda'}</summary>
   {types.map(([categoria,label])=><div key={categoria}>{renderInput('Anexar '+label,{cargaId:load.id,vendaId:sale.id,categoria},disabled,categoria!=='NF VENDA PDF')}</div>)}
  </details>
 </>;
}
function SalePicker({sales,value,disabled,onSelect}){
 return <label>{sales.some(s=>s.destinationId)?'Cliente ou venda':'Venda'}<select value={value} disabled={disabled} onChange={e=>onSelect(e.target.value)}>
  <option value="">{sales.some(s=>s.destinationId)?'Selecione o cliente':'Selecione a venda'}</option>
  {sales.map(sale=><option value={sale.id} key={sale.id}>{sale.label}</option>)}
 </select></label>;
}
export function LoadAttachment({data,load,clients=[],disabled,renderInput,allowSaleAttachment=false,label='Anexar documentos da carga'}){
 const [category,setCategory]=useState(''),[saleId,setSaleId]=useState('');
 const sales=billingSales(clients);
 const destinations=[...new Set([load.clienteDestinoId,...(load.clientesDestinoIds||[])].filter(Boolean))]
  .filter(id=>load.destinoTipo!=='GALPÃO'&&!clients.some(client=>client.id===id&&client.salesGroups.length))
  .map(id=>(data.clientes||[]).find(x=>x.id===id&&x.ativo!==false)).filter(Boolean)
  .map(client=>({id:'dest:'+client.id,destinationId:client.id,label:(client.nomeFantasia||client.nome||client.razaoSocial)+' · Destino da OS'}));
 const clientTypes=billingCategories.filter(([id])=>id==='NF VENDA PDF'?sales.length:
  destinations.length||(id==='BOLETO CLIENTE'?sales.some(usesBoleto):sales.length));
 if(sales.length&&allowSaleAttachment)clientTypes.push(['ANEXO DA VENDA','Outro anexo da venda']);
 const supplierTypes=supplierAttachmentTypes.filter(([id])=>id!=='NF PALLETS'||documentStatus(data,load,id)!=='NÃO SE APLICA');
 const driverTypes=load.motoristaId&&load.modalidadeFrete==='FOB'?[['COMPROVANTE FRETE','Comprovante de pagamento do frete']]:[];
 const isClient=clientTypes.some(([id])=>id===category);
 const options=[...(category==='BOLETO CLIENTE'?sales.filter(usesBoleto):sales),
  ...(['BOLETO CLIENTE','COMPROVANTE PAGAMENTO CLIENTE'].includes(category)?destinations:[])];
 const sale=options.find(candidate=>candidate.id===(saleId||(options.length===1?options[0].id:'')));
 const selected=[...supplierTypes,...clientTypes,...driverTypes].find(([id])=>id===category);
 return <details className="ft-subsection">
  <summary>{label}</summary>
  <div className="ow-actions">
   <label>Tipo de documento da carga<select value={selected?.[0]||''} disabled={disabled} onInput={e=>{setCategory(e.currentTarget.value);setSaleId('');}}>
    <option value="">Selecione o tipo</option>
    {[['Fornecedor',supplierTypes],['Clientes',clientTypes],['Motorista',driverTypes]].map(([group,types])=>types.length>0&&
     <optgroup key={group} label={group}>{types.map(([type,name])=><option key={type} value={type}>{name}</option>)}</optgroup>)}
   </select></label>
   {category==='BOLETO FORNECEDOR'&&<p role="note">Somente cobranças a pagar ao fornecedor. Para recebimentos, selecione Boleto do cliente ou Comprovante de pagamento do cliente.</p>}
   {isClient&&<SalePicker sales={options} value={sale?.id||''} disabled={disabled} onSelect={setSaleId}/>}
   {selected&&renderInput('Anexar '+selected[1],{cargaId:load.id,categoria:category,...(sale&&isClient?(sale.destinationId?{clienteId:sale.destinationId}:{vendaId:sale.id}):{})},disabled||(isClient&&!sale))}
  </div>
 </details>;
}

function BillingActions({load,renderActions}){
 const [open,setOpen]=useState(false);
 return <details className="ft-subsection" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Faturamento</summary>
  {open&&renderActions(load)}
 </details>;
}
function CustomerGmailDocuments({clients,disabled,onSearch,onLink}){
 const [saleId,setSaleId]=useState('');
 const sales=billingSales(clients);
 const selected=sales.find(sale=>sale.id===(saleId||(sales.length===1?sales[0].id:'')));
 const [gmail,setGmail]=useState(null);
 const searchLock=useRef(false);
 async function gmailAction(candidate){
  if(searchLock.current||!selected)return;
  searchLock.current=true;
  setGmail(old=>({matches:candidate?old?.matches||[]:[],incomplete:candidate&&old?.incomplete,busy:true}));
  try{
   if(candidate){
    await onLink(selected.id,candidate);
    setGmail(old=>({...old,matches:old.matches.filter(doc=>doc!==candidate),busy:false,confirmed:true}));
   }else{
    const {matches,incomplete}=await onSearch(selected.id);
    setGmail({matches,incomplete,busy:false});
   }
  }catch(e){setGmail(old=>({...old,busy:false,error:e.message||'Não foi possível consultar o Gmail.'}));}
  finally{searchLock.current=false;}
 }
 return <details className="ft-subsection">
  <summary>Documentos do cliente</summary>
  {sales.length?<div className="ow-actions">
   <SalePicker sales={sales} value={selected?.id||''} disabled={disabled||gmail?.busy} onSelect={id=>{setSaleId(id);setGmail(null);}}/>
   {onSearch&&onLink&&<div className="ft-subsection">
    <button type="button" className="ft-outline" disabled={disabled||gmail?.busy||!selected} onClick={()=>gmailAction()}>Buscar no Gmail</button>
    {gmail?.busy&&<p role="status">Consultando o Gmail fiscal…</p>}
    {gmail?.error&&<p role="alert">{gmail.error}</p>}
    {gmail?.incomplete&&<p role="status">A busca foi parcial. Confira o Gmail fiscal se faltar algum documento.</p>}
    {gmail?.confirmed&&<p role="status">Documento anexado à venda para conferência.</p>}
    {gmail&&!gmail.busy&&!gmail.error&&!gmail.confirmed&&!gmail.matches.length&&<p role="status">Nenhuma nota ou boleto correspondente foi localizado.</p>}
    {gmail?.matches.map(doc=><div className="ft-doc" key={doc.messageId+':'+doc.partId}>
     <p>{billingCategories.find(([category])=>category===doc.categoria)?.[1]} · {doc.filename}
      {doc.numero&&' · NF '+doc.numero}{doc.valorCentavos!=null&&' · '+money(doc.valorCentavos/100)}
      {doc.vencimento&&' · Vencimento '+doc.vencimento.split('-').reverse().join('/')}</p>
     <button type="button" className="ft-outline" disabled={disabled||gmail.busy} onClick={()=>gmailAction(doc)}>Anexar à venda</button>
    </div>)}
   </div>}
  </div>:<p>Nenhuma venda vinculada a esta OS.</p>}
 </details>;
}

function AgreedFreight({load,loads,busy,onSave}){
 const saved=load.fretePorTon??'';
 const [rate,setRate]=useState(()=>saved||lastDriverFreightRate(loads,load.motoristaId));
 return <div className="ft-subsection">
  <label>Frete combinado (R$ por tonelada)<input type="number" inputMode="decimal" min="0.01" step="0.01" value={rate} onChange={event=>setRate(event.target.value)}/></label>
  {Number(rate)>0&&<small>Total pelo peso da carga: {money(Number(rate)*Number(load.pesoKg||0)/1000)}</small>}
  <button type="button" className="ft-outline" disabled={busy||!(Number(rate)>0)||Number(rate)===Number(saved)} onClick={()=>onSave(load.id,rate).catch(()=>{})}>Salvar frete combinado</button>
 </div>;
}
function DriverChange({carga,options=[],onSave,onAdjustPallets,busy}){
 const [open,setOpen]=useState(false),[id,setId]=useState(''),[query,setQuery]=useState(''),[error,setError]=useState('');
 const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const locked=carga.finalizadaEm||carga.fretePublicadaId||carga.status==='CANCELADA';
 return <div className="ft-subsection"><div className="ft-compact-actions">
 <button type="button" className="ft-outline" aria-label="Ajustar quantidade de paletes" onClick={onAdjustPallets}>Ajustar paletes</button>
 {onSave&&<button type="button" className="ft-outline" disabled={busy||!!locked} aria-expanded={open} onClick={()=>{setId('');setQuery('');setError('');setOpen(v=>!v);}}>Alterar motorista</button>}</div>
 {onSave&&locked&&<small className="ft-hint">Carga vinculada a frete externo ou encerrada.</small>}
 {open&&!locked&&<div className="ow-preview" role="region" aria-label="Alterar motorista da carga">
 <label>Buscar motorista<input aria-label="Buscar motorista para esta carga" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <label>Novo motorista<select aria-label="Novo motorista da carga" value={id} onChange={e=>setId(e.target.value)}><option value="">Selecione...</option>{options.filter(o=>o.value!==carga.motoristaId&&(o.value===id||normalize(o.search||o.label).includes(normalize(query)))).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
 <p className="ft-hint">Mantém a mesma OS. Motoristas com pendências liberadas podem ser previstos na carga; para expedição, confira documentos, veículo e capacidade. A ordem deverá ser conferida novamente.</p>
 {error&&<p role="alert">{error}</p>}
 <button type="button" className="ft-primary" disabled={busy||!id} onClick={async()=>{setError('');try{await onSave(carga,id);setOpen(false);}catch(e){setError(e.message||'Não foi possível alterar o motorista.');}}}>Salvar novo motorista</button>
 <button type="button" className="ft-outline" disabled={busy} onClick={()=>setOpen(false)}>Cancelar alteração</button>
 </div>}</div>;
}

function WarehouseStockImport({load,unitName,busy,onImport}){
 const [desktop,setDesktop]=useState(()=>window.matchMedia('(min-width: 981px)').matches);
 const [confirmed,setConfirmed]=useState(false);
 useEffect(()=>{
  const viewport=window.matchMedia('(min-width: 981px)');
  const update=()=>{
   setDesktop(viewport.matches);
   if(!viewport.matches)setConfirmed(false);
  };
  viewport.addEventListener?.('change',update);
  update();
  return ()=>viewport.removeEventListener?.('change',update);
 },[]);
 if(!desktop)return <p className="ft-hint">Importação de estoque disponível no desktop.</p>;
 return <>
  <Field label="Unidade do estoque" value={unitName}/>
  <label className="ft-stock-confirm">
   <input type="checkbox" checked={confirmed} disabled={busy} onChange={event=>setConfirmed(event.target.checked)}/>
   Confirmo o recebimento físico integral desta carga
  </label>
  <button type="button" className="ft-primary" disabled={!confirmed||busy}
   onClick={()=>onImport(load.id,true).catch(()=>setConfirmed(false))}>Importar para o estoque de vendas</button>
 </>;
}

function LoadDestination({load,buyerName,clients,disabled,onSave,onAddCustomer}){
 const type=load.destinoTipo==='VENDA DIRETA'||clients.length?'VENDA DIRETA':
  load.destinoTipo==='GALPÃO'&&load.destinacaoExclusiva?'GALPÃO':'A DEFINIR';
 const address=load.destino&&load.destino!=='A DEFINIR'?load.destino:buyerName||'';
 const [draft,setDraft]=useState(null);
 const selected=draft?.type||type;
 const direct=selected==='VENDA DIRETA';
 async function saveDestination(){
  await onSave(selected,draft.address.trim());
  setDraft(null);
 }
 async function addCustomer(){
  try{
   if(load.destinoTipo!=='VENDA DIRETA'||!load.destinacaoExclusiva){
    const currentAddress=load.destinoTipo==='VENDA DIRETA'&&load.destino!==buyerName&&load.destino!=='A DEFINIR'?load.destino||'':'';
    await onSave('VENDA DIRETA',currentAddress);
    setDraft(null);
   }
   onAddCustomer();
  }catch{/* O formulário já apresenta a falha da gravação. */}
 }
 return <div className="ft-client">
  <Field label="Unidade compradora" value={buyerName||'A definir'}/>
  <label>Destino da carga
   <select value={selected} disabled={disabled} onChange={event=>setDraft({type:event.target.value,address:''})}>
    <option value="A DEFINIR" disabled={clients.length>0}>Unidade compradora — destino inicial</option>
    <option value="GALPÃO" disabled={clients.length>0}>{buyerName||'Unidade compradora'} — carga integral</option>
    <option value="VENDA DIRETA">Clientes vinculados</option>
   </select>
  </label>
  {direct?onAddCustomer&&<button type="button" className="ft-text-button"
   disabled={disabled} onClick={addCustomer}>Adicionar cliente</button>:<>
   <label>Endereço de destino<input value={draft?.address??address} placeholder={buyerName||''} disabled={disabled}
    onChange={event=>setDraft({type:selected,address:event.target.value})}/></label>
   {draft&&<button type="button" className="ft-outline" disabled={disabled}
    onClick={()=>saveDestination().catch(()=>{})}>Salvar destino</button>}
  </>}
 </div>;
}

export default function PedidosFT({data={},unitFilter='',fleetLinks=[],fleetVehicles=[],currentUser,onGo,onOpenDocument,onReadInternalDocument,onInternalRecipients,onRegistry,onUsers,onStartEmailPurchase,onContinueAgentPurchase,initialCargaId='',driverOptions=[],onChangeDriver,onSelectCarga,onLinkVehicle,renderLoadAttachment,renderFreightReceiptStatus,onSearchClientDocs,onLinkClientDoc,onSyncSupplierDocs,onSetDestination,onWarehouseReceipt,onSaveAgreedFreight,onValidateDocument,onReleasePallets,onFinalize,onNotifySupplierCancellation,onRetryCancellationNotices,onPurchaseToolbar,onBillingActions,returnField=0,busy=false,extraActions,onConfirmSupplierOrder,onSearchSupplierOrder,onSearchWhatsappSupplierOrder,onLinkSupplierOrder,onUnlinkSupplierOrder,onRefreshConfirmation,onRefreshDocuments,onOpenDriverProfile}) {
 const cargas=useMemo(()=>ordersForUnit(data.cargas,unitFilter).filter(x=>x?.id).sort(compareOperationalOS),[data.cargas,unitFilter]);
 const openLoads=cargas.filter(load=>!load.finalizadaEm&&load.status!=='CANCELADA'&&!load.etapasConcluidas?.protocolo);
 const [selection,setSelection]=useState(initialCargaId);
 const [actionPanel,setActionPanel]=useState(null);
 const [loadView,setLoadView]=useState(null);
 useForteLayer('pedidos-ft-lista-cargas',loadView,setLoadView);
 const [pendingFilter,setPendingFilter]=useState('');
 const pendingLoads=useMemo(()=>cargas.map(c=>({id:c.id,keys:dossierPending(buildPedidosFTDossier(data,c.id))})),[data,cargas]);
 const [scrollField,setScrollField]=useState(returnField||null);
 const [syncStatus,setSyncStatus]=useState('');
 const [syncBusy,setSyncBusy]=useState(false);
 const syncLock=useRef(false);
 const activeCarga=useRef('');
 useEffect(()=>{if(!loadView&&scrollField){document.getElementById('ft-campo-'+scrollField)?.scrollIntoView?.({block:'start'});setScrollField(null);}},[loadView,scrollField,selection]);
 const loadHeading=useRef(null);
 useEffect(()=>{
  if(!loadView)return;
  loadHeading.current?.focus();
  loadHeading.current?.scrollIntoView?.({block:'start'});
 },[loadView]);
 const requestedCargaId=selection||initialCargaId;
 const cargaId=cargas.some(c=>c.id===requestedCargaId)?requestedCargaId:'';
 function selectCarga(id){
  setSelection(id);
  onSelectCarga?.(id);
 }
 const d=useMemo(()=>buildPedidosFTDossier(data,cargaId),[data,cargaId]);
 activeCarga.current=cargaId;
 useEffect(()=>{if(cargaId&&cargaId!==initialCargaId)onSelectCarga?.(cargaId);setActionPanel(null);setSyncStatus('');},[cargaId]);
 async function syncDocs(id){if(!onSyncSupplierDocs||syncLock.current)return;syncLock.current=true;setSyncBusy(true);setSyncStatus('Pesquisando no Gmail e conferindo anexos…');try{const result=await onSyncSupplierDocs(id);const count=typeof result==='number'?result:result.count;if(activeCarga.current===id)setSyncStatus((count?count+' documento(s) vinculado(s). Aguardam conferência.':result.found?'E-mails encontrados; nenhum novo anexo com vínculo seguro.':'Nenhum e-mail correspondente localizado.')+(result.incomplete?' Pesquisa parcial: há mensagens ainda não processadas. Confira na central Gmail.':''));}catch(e){if(activeCarga.current===id)setSyncStatus(e.message||'Consulta indisponível.');}finally{syncLock.current=false;setSyncBusy(false);}}
 if(!validMaster(currentUser))return <section className="ft-app"><div className="ft-guard" role="alert"><h2>PEDIDOS FT — acesso restrito</h2><p>Esta primeira etapa está disponível somente para MASTER. Os acessos de Juliana e Pedro serão liberados após criar e validar as permissões por carga no servidor.</p></div></section>;
 if(loadView==='destinatarios'&&onInternalRecipients)return <InternalRecipientsSettings invoke={onInternalRecipients} onBack={()=>setLoadView(null)}/>;
 const go=(target,field=0)=>onGo?.(target,d?.carga?.id||'',field);
 const agentButton=<button type="button" className="ft-outline" onClick={()=>setLoadView('agente-master')}>Pedido com Agente Master</button>;
 const startManual=()=>go('novo-fornecedor');
 if(loadView==='agente-master'){
  const title='Pedido com Agente Master';
  return <section className="ft-app" aria-label={title}>
   <header className="ft-top">
    <FtTitle subtitle={title}/>
    <button type="button" className="ft-outline ft-action ft-action-back" onClick={()=>setLoadView(null)}><FtActionIcon kind="back"/>Voltar</button>
   </header>
   <PedidosFTAgentEntry draftKey={currentUser?.user_id?'forte-agente-rascunho:'+(currentUser.empresa_id||'')+':'+currentUser.user_id:undefined}
    onContinuePurchase={onContinueAgentPurchase} data={data} fleetLinks={fleetLinks} fleetVehicles={fleetVehicles} busy={busy}/>
  </section>;
 }
 if(loadView)return <section className="ft-app" aria-label={PURCHASES_TITLE}>
  <header className="ft-top">
   <FtTitle heading={loadHeading} subtitle={loadView==='relatorios'?'Relatórios':'Todas as cargas'}/>
   <div className="ft-top-actions">
    <button type="button" className="ft-outline ft-action ft-action-back" onClick={()=>setLoadView(null)}><FtActionIcon kind="back"/>Voltar</button>
    <FtOptions onRegistry={onRegistry} onUsers={onUsers} canConfigure={!!onInternalRecipients} extraActions={extraActions} onSelect={v=>{setPendingFilter('');setLoadView(v);}}/>
   </div>
  </header>
  <PedidosFTLoadPanel data={data} cargas={cargas} onClose={onFinalize} busy={busy} showReports={loadView==='relatorios'} pendingFilter={pendingFilter} onOpen={id=>{
   setSelection(id);onSelectCarga?.(id);setScrollField(pendingTypes.find(t=>t[0]===pendingFilter)?.[2]||null);
   setLoadView(null);
  }}/>
 </section>;
 const cargasPendentes=pendingLoads.filter(load=>load.keys.some(key=>!['finalizada','cancelada'].includes(key))).length;
 const overviewHeader=(
  <header className="ft-top">
   <FtTitle subtitle="Criação e acompanhamento de pedidos"/>
   <div className="ft-top-actions"><button type="button" className="ft-primary ft-create-btn ft-approve-action" onClick={startManual}>Novo pedido</button>{onStartEmailPurchase&&<button type="button" className="ft-outline" onClick={onStartEmailPurchase}>Fazer pedido pelo e-mail</button>}<FtOptions onRegistry={onRegistry} onUsers={onUsers} canConfigure={!!onInternalRecipients} extraActions={extraActions} onSelect={v=>{setPendingFilter('');setLoadView(v);}}/></div>
   {agentButton}
  </header>
 );
 const pendingCenter=(
  <details className="ft-card ft-pending-collapsed" aria-label="Central de pendências"><summary>Central de pendências · <Pill tone={cargasPendentes?'warn':'good'}>{cargasPendentes?`${cargasPendentes} carga(s) a conferir`:'Sem pendências'}</Pill></summary><div className="ft-pending-grid">{pendingTypes.map(([key,label])=><button type="button" className="ft-outline" key={key} onClick={()=>{setPendingFilter(key);setLoadView('cargas');}}><strong>{pendingLoads.filter(l=>l.keys.includes(key)).length}</strong><span>{label}</span></button>)}</div></details>
 );
 if(!d)return <section className="ft-app ft-overview" aria-label={PURCHASES_TITLE}>
  <Panel title="OS em aberto">
   {openLoads.length?
    <div className="ft-compact-actions">
     {openLoads.map(load=><button key={load.id} type="button" className="ft-outline" disabled={busy}
       onClick={()=>selectCarga(load.id)}>{load.numeroOS||load.codigo}</button>)}
    </div>:<p>Nenhuma OS em aberto.</p>}
  </Panel>
  <Panel title={cargas.length?'Selecionar OS':'Nenhuma carga localizada'}>
   {cargas.length?<label>Nossa OS
    <select aria-label="Selecionar carga do Forte Gestão" value="" disabled={busy} onChange={event=>selectCarga(event.target.value)}>
     <option value="">Selecione uma OS</option>
     {cargas.map(load=><option key={load.id} value={load.id}>{load.numeroOS||load.codigo}</option>)}
    </select></label>:unitFilter?<p>Nenhuma carga vinculada à unidade selecionada.</p>:<p>Grave um pedido ao fornecedor para abrir o dossiê da OS.</p>}
  </Panel>
  {overviewHeader}
  {pendingCenter}
 </section>;
 const {carga:c,order,supplier,driver,clients,reconciliation:r,finance,pallets,documents,items,timeline}=d;
 const invoice=c.nfPreenchimento||order?.nfPreenchimento;
 const invoiceReady=supplierInvoiceReady(data.documentos||[],c,invoice);
 const invoiceMatchesLoad=invoiceReady&&invoice.itens.length===c.itens?.length&&invoice.itens.every(i=>c.itens.some(row=>row.produtoId===i.produtoId&&Number(row.qtd)===Number(i.qtd)));
 const savedPlates=(c?.placas||[]).filter(Boolean);
 const currentLink=fleetLinks.find(link=>link.fim_em==null&&link.motorista_operacional_id===(c?.motoristaId||driver?.id));
 const linkedVehicle=fleetVehicles.find(vehicle=>vehicle.id===currentLink?.veiculo_id);
 const driverPlates=[driver?.placa1,driver?.placa2,driver?.placa3,driver?.placa4].filter(Boolean);
 const registeredPlates=[...new Set([linkedVehicle?.placa,...(linkedVehicle?.placas_carretas||[]),...driverPlates].map(plateKey).filter(Boolean))];
 const assignedDriverName=[driver?.nome,c.motorista,c.motoristaSnapshot?.nome].find(name=>typeof name==='string'&&name.trim())?.trim();
 const vehicleOwner=c.motoristaSnapshot?.proprietario||driver?.proprietario;
 const showRegisteredPlates=registeredPlates.length>0&&registeredPlates.join(' / ')!==savedPlates.map(plateKey).join(' / ');
 const saleLabels=new Map(clients.flatMap(client=>[
  ...client.salesGroups.map(sale=>[sale.id,client.nome+' · '+sale.numero]),
  ...client.items.map(item=>[item.id,[client.nome,item.numeroVenda].filter(Boolean).join(' · ')]),
 ]));
 for(const id of [c.clienteDestinoId,...(c.clientesDestinoIds||[])].filter(Boolean)){
  const client=(data.clientes||[]).find(x=>x.id===id);if(client)saleLabels.set("dest:"+id,client.nomeFantasia||client.nome||client.razaoSocial);
 }
 const buyerUnit=(data.unidades||[]).find(unit=>unit.id===c.unidadeId);
 const buyerName=buyerUnit?.nome||c.unidade;
 const stockUnit=(data.unidades||[]).find(unit=>unit.id===c.destinoEstoqueUnidadeId&&unit.ativo!==false);
 const destinationLocked=!!(c.finalizadaEm||c.estoqueConsolidado||c.status==='CANCELADA');
 const documentActionsLocked=busy||!!c.finalizadaEm||c.status==='CANCELADA';
 const customerDocs=documents.filter(doc=>doc.clienteId||doc.vendaId);
 const conciliada=r.status==='CONCILIADA';
 const needsPalletAttention=pallets.status!=='REGRA CADASTRADA';
 return <section className="ft-app ft-overview" aria-label={PURCHASES_TITLE}>
  {overviewHeader}
  {pendingCenter}
  <div className="ft-picker"><label htmlFor="ft-carga">Nossa OS</label><select id="ft-carga" aria-label="Selecionar carga do Forte Gestão" value={cargaId} disabled={busy} onChange={event=>selectCarga(event.target.value)}>{cargas.map(x=>{const linked=(data.comprasFornecedor||[]).find(o=>o.id===x.compraFornecedorId||o.cargaId===x.id);return <option key={x.id} value={x.id}>{linked?.numero||x.numeroOS||'OS não vinculada'}</option>;})}</select>
   <div className="ft-load-actions" role="group" aria-label="Ações da carga">
    {!onPurchaseToolbar&&<button type="button" className="ft-outline ft-action-edit" disabled={busy||!order?.id||!onGo||!canEditPurchase(data,order)} onClick={()=>go('fornecedor',1)}>✎ Editar compra</button>}
    <button type="button" className="ft-outline ft-action-edit" disabled={busy||!onGo||!!c.finalizadaEm||c.status==='CANCELADA'} onClick={()=>go('ordem',2)}>✎ Editar carregamento</button>
    {c.cancelamento&&<p>OS anulada · {c.cancelamento.motivo}</p>}{order?.status==='CANCELADO'&&onNotifySupplierCancellation&&<button type="button" disabled={busy} onClick={()=>onNotifySupplierCancellation(order)}>Avisar cancelamento por e-mail</button>}
   </div>
   {c.cancelamento&&(data.comunicacoes||[]).some(j=>j.kind===INTERNAL_OS_CANCELLED&&j.cargaId===c.id&&j.cancellationId===c.cancelamento.id)&&
    <CancellationNotices key={c.cancelamento.id} load={c} busy={busy} onRetry={onRetryCancellationNotices}
     jobs={(data.comunicacoes||[]).filter(j=>j.kind===INTERNAL_OS_CANCELLED&&j.cargaId===c.id&&j.cancellationId===c.cancelamento.id)}/>}
   <OSGmailDocuments key={c.id} load={c} currentUser={currentUser} onRefresh={onRefreshDocuments} busy={busy}/>
   {order&&onPurchaseToolbar?.(order,c)}
   {order&&<details><summary>{(c.numeroPedidoFornecedor||order.numeroPedidoFornecedor)?'Pedido confirmado · '+(c.numeroPedidoFornecedor||order.numeroPedidoFornecedor):'Consultar confirmação do fornecedor'}</summary>
   <SupplierOrderNumber key={c.id} supplier={supplier} order={order} onRefreshConfirmation={onRefreshConfirmation} value={c.numeroPedidoFornecedor||order?.numeroPedidoFornecedor} canConfirm={!!order?.id&&!!onConfirmSupplierOrder&&!c.finalizadaEm&&c.status!=='CANCELADA'&&order.status!=='CANCELADO'} busy={busy} onConfirm={(numero,evidencia)=>onConfirmSupplierOrder(order.id,numero,evidencia)} onSearch={onSearchSupplierOrder&&(validMaster(currentUser)||String(currentUser?.perfil||'').toUpperCase()==='ADMINISTRADOR')?()=>onSearchSupplierOrder(order.id):undefined} onSearchWhatsapp={order?.id&&onSearchWhatsappSupplierOrder&&(validMaster(currentUser)||String(currentUser?.perfil||'').toUpperCase()==='ADMINISTRADOR')?()=>onSearchWhatsappSupplierOrder(order.id):undefined} onLink={onLinkSupplierOrder?messageId=>onLinkSupplierOrder(order.id,messageId):undefined} onUnlink={onUnlinkSupplierOrder&&(validMaster(currentUser)||String(currentUser?.perfil||'').toUpperCase()==='ADMINISTRADOR')&&!c.finalizadaEm&&!c.fretePublicadaId&&!c.ordemEnviadaEm?(numero,motivo)=>onUnlinkSupplierOrder(order?.id,c.id,numero,motivo):undefined}/>
   </details>}
  </div>

  <Panel title="Operação da carga" id="ft-operacao-da-carga">
  <Panel part title="1. Compra, fornecedor e paletes" aside={<button type="button" className="ft-text-button" onClick={()=>go('fornecedor',0)}>Abrir compra</button>}>
   <Field label="Fornecedor" value={supplier?.nome||c.fornecedor}/>
   {(order?.responsavelPedido||c.responsavelPedido)&&<>
    <Field label="Responsável pelo pedido" value={(order?.responsavelPedido||c.responsavelPedido).nome}/>
    <Field label="CPF do responsável" value={(order?.responsavelPedido||c.responsavelPedido).cpf}/>
    <Field label="WhatsApp do responsável" value={(order?.responsavelPedido||c.responsavelPedido).whatsapp}/>
   </>}
   {assignedDriverName&&<Field label="Motorista" value={assignedDriverName}/>}
   <Field label="Pagamento do fornecedor" value={order?.pagamento||c.condicaoFornecedor||'Não registrado'}/>
   <Field label="Vencimentos previstos" value={paymentScheduleText(order||c)||'Não registrados'}/>
   <Field label="Expedição (origem da carga)" value={c.localCarregamento||c.origem}/>
   <Field label="Comprador" value="FORTE ATACAREJO LTDA"/>
   <h4>Produtos comprados</h4>
   {items.map((item,i)=><div className="ft-line" key={item.produtoId||i}><span>{text(item.produto)}</span><b>{number(item.qtd)} sacos</b></div>)}
   {!items.length&&<p className="ft-hint">Nenhum produto na carga.</p>}
   <div className="ft-subsection"><div className="ft-subsection-heading"><h4>Paletes da carga</h4><Pill tone={needsPalletAttention?'warn':'good'}>{pallets.label}</Pill></div>
   <Field label="Regra de paletes definida em" value={(c.regraPallets||order?.regraPallets)?'Condição registrada no pedido ou na carga':supplier?.condicaoPaletes?'Cadastro do fornecedor':'Condição do pedido — conferir fornecedor'}/>
   <Field label="Quantidade registrada" value={pallets.quantity===null?'Pendente':number(pallets.quantity)+' paletes'}/>
   <Field label="Situação" value={pallets.status}/>
   {String(pallets.rule).startsWith('Solicitar')&&<Pill tone={pallets.evidence?'good':pallets.needsRelease?'warn':'neutral'}>{pallets.evidence?'LIBERADO PELO FORNECEDOR':pallets.returnRecord?.status==='RECUSADO'?'RETORNO RECUSADO':pallets.returnRecord?.status==='PARCIAL'?'LIBERAÇÃO PARCIAL':pallets.needsRelease?'AGUARDANDO LIBERAÇÃO':'LIBERAÇÃO MANUAL DISPENSADA'}</Pill>}
   {pallets.needsRelease&&onReleasePallets&&<button type="button" className="ft-outline" disabled={busy||!!c.finalizadaEm||c.status==='CANCELADA'} onClick={()=>onReleasePallets(c.id)}>Registrar liberação do fornecedor</button>}
   {pallets.returnRecord&&<small>Retorno: {pallets.returnRecord.channel} · {pallets.returnRecord.quantity} paletes · {new Date(pallets.returnRecord.at).toLocaleString('pt-BR')}</small>}
   {d.returns.filter(r=>r.channel==='EMAIL').length>0&&<details><summary>Retornos por e-mail desta OS</summary>{d.returns.filter(r=>r.channel==='EMAIL').map(r=><article key={r.providerId}><b>{r.subject||'Confirmação'} · {r.state}</b><p>{r.analysis?.summary||r.text}</p>{r.analysis?.number&&<small>Número identificado para conferência: {r.analysis.number}</small>}</article>)}</details>}
   {needsPalletAttention&&!pallets.needsRelease&&<p className="ft-warning" role="status">Revise a preferência de paletes no cadastro do fornecedor e confira esta carga.</p>}
   </div>
  </Panel>

  <Panel part title="2. Motorista e carregamento" showTitle={false}>
   {!assignedDriverName&&<Field label="Motorista" value="A definir"/>}
   {c.motoristaId&&onOpenDriverProfile&&<button type="button" className="ft-outline" disabled={busy}
    onClick={()=>onOpenDriverProfile(c.motoristaId,c.id)}>Abrir ficha completa do motorista</button>}
   {onSaveAgreedFreight&&c.modalidadeFrete==='FOB'&&c.motoristaId&&!c.finalizadaEm&&c.status!=='CANCELADA'&&!documents.some(doc=>doc.categoria==='COMPROVANTE FRETE'&&doc.validationStatus==='VALIDADO')&&<AgreedFreight key={JSON.stringify([c.id,c.motoristaId,c.fretePorTon])} load={c} loads={cargas} busy={busy} onSave={onSaveAgreedFreight}/>}
   <DriverChange key={c.id} carga={c} options={driverOptions} onSave={onChangeDriver} onAdjustPallets={()=>go('ordem',1)} busy={busy}/>
   {driver&&<details className="ft-subsection" key={driver.id}><summary>Cadastro do motorista</summary>
   {driver&&onLinkVehicle&&<button type="button" className="ft-primary" disabled={busy} onClick={()=>onLinkVehicle(driver.id)}><OperationIcon symbol="👤"/>Vincular motorista e veículo</button>}
   {driver&&<DriverIntake key={driver.id} driver={driver}/>}
   </details>}
   {!!savedPlates.length&&<Field label="Placas da ordem" value={savedPlates.join(' / ')}/>}
   {showRegisteredPlates&&<Field label="Placas do cadastro" value={registeredPlates.join(' / ')}/>}
   {vehicleOwner&&<Field label="Proprietário" value={vehicleOwner}/>}
   {renderFreightReceiptStatus?.(c)}
  </Panel>

  <Panel part title={'3. Distribuição · '+(order?.numero||c.numeroOS||c.codigo)}>
   <LoadDestination key={c.id} load={c} buyerName={buyerName} clients={clients} disabled={busy||destinationLocked||!onSetDestination}
    onSave={(type,address)=>onSetDestination(c.id,type,address)} onAddCustomer={onGo?()=>go('venda',3):undefined}/>
   {c.destinacaoExclusiva&&c.destinoTipo==='GALPÃO'&&<Field label="Destino interno" value="Forte Atacarejo Ltda. — sem faturamento ao cliente"/>}
   {c.destinacaoExclusiva&&c.destinoTipo==='GALPÃO'&&!c.estoqueConsolidado&&c.status!=='CANCELADA'&&<div className="ft-client">
    <Pill tone="warn">Entrada no estoque pendente</Pill>
    {!invoiceMatchesLoad&&<p className="ft-hint">{invoiceReady?'Concilie a quantidade integral da carga com a NF-e.':'Aguardando PDF e XML da NF-e validados.'}</p>}
    {invoiceMatchesLoad&&onWarehouseReceipt&&stockUnit&&<WarehouseStockImport
     key={JSON.stringify([c.id,stockUnit.id,c.destino,order?.revisao,invoice.chave,invoice.itens])}
     load={c} unitName={stockUnit.nome} busy={busy} onImport={onWarehouseReceipt}/>}
   </div>}
   {clients.length?clients.map(client=><div className="ft-client" key={client.id}>
    <div className="ft-client-name"><b>{client.nome}</b></div>
    {client.delivery.addresses.map(address=><Field key={address} label="Destino de entrega" value={address}/>)}
    {client.delivery.missing&&<Field label="Destino de entrega" value="A definir na venda"/>}
    {client.items.map((item,i)=><div className="ft-client-item" key={item.id||i}><div><span>{text(item.produto)}</span><small>{text(item.condicaoPagamento)}</small>{item.ordemCompraCliente&&<small>OC do cliente: {item.ordemCompraCliente}{item.itemOrdemCompraCliente!=null?' · item '+item.itemOrdemCompraCliente:''}</small>}</div><div className="ft-right"><b>{number(item.qtd)} sacos</b><small>{item.precoUnitario==null?'Preço não informado':money(item.precoUnitario)+' / un.'}</small></div></div>)}
   </div>):!(c.destinacaoExclusiva&&c.destinoTipo==='GALPÃO')&&<p className="ft-hint">Ainda não há clientes atribuídos a esta carga.</p>}
   {onBillingActions&&<BillingActions key={c.id} load={c} renderActions={onBillingActions}/>}

  </Panel>

  <Panel part title="4. Conciliação da carga" aside={<Pill tone={conciliada?'good':'bad'}>Conciliação comercial: {conciliada?'Sim':'Não'}</Pill>}>
   <Pill tone={invoiceMatchesLoad?'good':'warn'}>{invoiceMatchesLoad?'NF-e conferida com a carga':'Conciliação documental pendente'}</Pill>
   <LoadFinancialSummary finance={finance} reconciled={r.status==='CONCILIADA'}/>
  </Panel>

  </Panel>

  <Panel title="5. Documentos da carga">
   {onSyncSupplierDocs&&<button type="button" className="ft-outline ft-warning-action" disabled={syncBusy||documentActionsLocked} onClick={()=>syncDocs(c.id)}>Importar documentos do Gmail</button>}
   {syncStatus&&<p role="status">{syncStatus}</p>}
   <DocList docs={documents} sales={saleLabels} onOpenDocument={onOpenDocument} onValidate={onValidateDocument&&!c.finalizadaEm&&c.status!=='CANCELADA'?doc=>onValidateDocument(c.id,doc):undefined}/>
   {customerDocs.some(doc=>!doc.vendaId)&&<p className="ft-alert ft-bad" role="alert">Há documentos sem vínculo individual de venda. Confira antes de enviar ou fechar a OS.</p>}
   {renderLoadAttachment&&<LoadAttachment key={c.id+":LOAD-ATTACHMENT"} data={data} load={c} clients={clients} disabled={documentActionsLocked} renderInput={renderLoadAttachment}/>}
   {clients.length>0&&onSearchClientDocs&&onLinkClientDoc&&<CustomerGmailDocuments
    key={c.id+":CUSTOMER-GMAIL"} clients={clients} disabled={documentActionsLocked}
    onSearch={vendaId=>onSearchClientDocs(c.id,vendaId)}
    onLink={(vendaId,candidate)=>onLinkClientDoc(c.id,vendaId,candidate)}/>}
   <details className="ft-subsection" key={c.id+":PEDRO"}><summary>Dossiê de fechamento — Pedro</summary>
    <InternalPackage d={d} role="PEDRO" readDocument={onReadInternalDocument}/>
    {renderLoadAttachment&&renderLoadAttachment('Anexar comprovante de entrega',{cargaId:c.id,categoria:'COMPROVANTE ENTREGA'},documentActionsLocked)}
    <button type="button" className="ft-outline" onClick={()=>loadReport(data,c).save((order?.numero||c.numeroOS||'OS-NAO-VINCULADA')+'-DOSSIE.pdf')}>Baixar relatório PDF da carga</button>
   </details>
   <LoadCloseConfirmation key={c.id} load={c} onClose={onFinalize} busy={busy}/>
   <button type="button" className="ft-text-button" onClick={()=>go('cargas',5)}>Ajustes da carga</button>
  </Panel>

  <Panel title="6. Histórico desta carga">
   {timeline.length?<ol className="ft-timeline">{timeline.map((event,i)=><li key={i}><time>{when(event.when)}</time><span>{event.label}</span></li>)}</ol>:<p className="ft-hint">Nenhum evento com data registrada para esta carga.</p>}
  </Panel>
 </section>;
}
