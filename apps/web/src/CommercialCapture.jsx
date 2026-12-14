import {useEffect,useRef,useState} from 'react';
import {prepararSolicitacao,MARCAS_ATIVAS,CANAIS} from '../../../services/prospeccao/captacao.mjs';
import CommercialCampaign from './CommercialCampaign.jsx';
import './commercial-capture.css';

const LABELS={POTENCIAL_A_VALIDAR:'Potenciais a validar',REVISAO_SEGMENTO:'Segmentos em revisão',REVISAO_CONCORRENTE:'Possíveis concorrentes',NAO_PROSPECTAR:'Não prospectar',FORA_REGIAO:'Fora da região',FORA_PERFIL:'Fora do perfil',INATIVO:'Inativos'};
const EVIDENCE_FIELDS={
 SITE:'Site', WHATSAPP_COMERCIAL:'WhatsApp comercial', WHATSAPP_COMPRAS:'WhatsApp de compras',
 EMAIL_COMERCIAL:'E-mail comercial', EMAIL_COMPRAS:'E-mail de compras', RESPONSAVEL_COMPRAS:'Responsável pelas compras',
 SITUACAO_CADASTRAL:'Situação cadastral', CNAE:'CNAE',
};
const STAGES={RECEBIDA_A_VALIDAR:'Recebida · a validar',QUALIFICADA:'Qualificada',COTACAO_EM_PREPARACAO:'Cotação em preparação',PROPOSTA_ENVIADA:'Proposta enviada',NEGOCIACAO:'Negociação',CONQUISTADA:'Conquistada',PERDIDA:'Perdida'};
const initialItem=()=>({categoria:'CIMENTO',marca:'SEM PREFERENCIA',quantidade:'',unidade:'SACOS'});
const initialForm=()=>({documento:'',empresa:'',cidade:'',uf:'GO',canal:'EQUIPE_COMERCIAL',comprador:'',email:'',whatsapp:'',autorizacaoWhatsApp:false,observacao:'',itens:[initialItem()]});
const format=n=>Number.isFinite(n)?n.toLocaleString('pt-BR'):'—';
const check=r=>{if(r.error)throw Error(r.error.message||'Falha de acesso.');return r.data;};
const digits=v=>String(v||'').replace(/\D/g,'');
export default function CommercialCapture({client,empresaId}){
 const [view,setView]=useState('triagem'),[indicators,setIndicators]=useState(null),[filter,setFilter]=useState('POTENCIAL_A_VALIDAR'),[rows,setRows]=useState([]),[quotes,setQuotes]=useState([]),[exclusions,setExclusions]=useState([]),[page,setPage]=useState(0),[hasMore,setHasMore]=useState(false),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failure,setFailure]=useState(''),[form,setForm]=useState(initialForm),[block,setBlock]=useState({escopo:'CNPJ',chave:'',motivo:''});
 const lock=useRef(false);
 useEffect(()=>{
  if(!client||!empresaId)return;
  const controller=new AbortController();
  const read=async()=>{
   setFailure('');setRows([]);setQuotes([]);setExclusions([]);setHasMore(false);
   try{
    const summary=check(await client.rpc('fc_prospeccao_indicadores',{p_empresa:empresaId}).abortSignal(controller.signal));
    if(controller.signal.aborted)return;
    setIndicators(summary);
    if(view==='triagem'){
     const records=check(await client.from('fc_prospeccao_triagem').select('cliente_id,classificacao,motivo,prioridade,site_informado,whatsapp_informado,email_informado,regiao_polo,distancia_km').eq('empresa_id',empresaId).eq('classificacao',filter).order('cliente_id').range(page*15,page*15+15).abortSignal(controller.signal))||[];
     const visible=records.slice(0,15);
     const ids=visible.map(r=>r.cliente_id);
     const [customers,evidence]=ids.length?await Promise.all([
      client.from('fc_clientes').select('id,documento,razao_social,nome_fantasia,cidade,uf').eq('empresa_id',empresaId).in('id',ids).abortSignal(controller.signal).then(check),
      client.from('fc_prospeccao_evidencias').select('cliente_id,campo,valor,fonte,confianca,verificado_em').eq('empresa_id',empresaId).in('cliente_id',ids).abortSignal(controller.signal).then(check),
     ]):[[],[]];
     const byId=new Map((customers||[]).map(x=>[x.id,x]));
     const evidenceById=new Map();
     for(const item of evidence||[]){
      const list=evidenceById.get(item.cliente_id)||[];
      list.push(item);
      evidenceById.set(item.cliente_id,list);
     }
     if(!controller.signal.aborted){
      setRows(visible.map(x=>({...x,customer:byId.get(x.cliente_id),evidence:evidenceById.get(x.cliente_id)||[]})));
      setHasMore(records.length>15);
     }
    }else if(view==='cotacoes'){
     const list=check(await client.from('fc_prospeccao_cotacoes').select('id,documento,canal,dados,status,criado_em').eq('empresa_id',empresaId).order('criado_em',{ascending:false}).range(page*15,page*15+15).abortSignal(controller.signal))||[];
     if(!controller.signal.aborted){setQuotes(list.slice(0,15));setHasMore(list.length>15);}
    }else if(view==='exclusoes'){
     const list=check(await client.from('fc_prospeccao_exclusoes').select('escopo,chave,motivo,ativo').eq('empresa_id',empresaId).eq('ativo',true).order('chave').range(page*15,page*15+15).abortSignal(controller.signal))||[];
     if(!controller.signal.aborted){setExclusions(list.slice(0,15));setHasMore(list.length>15);}
    }
   }catch(e){if(!controller.signal.aborted)setFailure(e.message||'Não foi possível consultar a base.');}
  };read();return()=>controller.abort();
 },[client,empresaId,view,filter,page,revision]);
 const action=async(fn)=>{
  if(lock.current)return;lock.current=true;setBusy(true);setNotice('');setFailure('');
  try{await fn();setRevision(n=>n+1);}catch(e){setFailure(e.message||'Operação não confirmada.');}
  finally{lock.current=false;setBusy(false);}
 };
 const run=()=>action(async()=>{
  const r=check(await client.rpc('fc_prospeccao_processar_lote',{p_empresa:empresaId}));
  if(!r||!Number.isInteger(r.revisados))throw Error('O servidor não confirmou o lote.');
  setNotice('Lote confirmado: '+format(r.lote)+' registros. Total revisado: '+format(r.revisados)+'.');
 });
 const changeView=v=>{setView(v);setPage(0);setNotice('');};
 const saveBlock=e=>{e.preventDefault();const chave=digits(block.chave);if(!new RegExp('^\\d{'+(block.escopo==='CNPJ'?14:8)+'}$').test(chave)||!block.motivo.trim()){setFailure('Informe CNPJ ou raiz válida e motivo.');return;}if(!window.confirm('Excluir esta empresa da prospecção, sem apagar o cadastro?'))return;action(async()=>{
  const auth=await client.auth.getUser();if(auth.error||!auth.data?.user?.id)throw Error('Sessão inválida.');
  const r=check(await client.from('fc_prospeccao_exclusoes').upsert({empresa_id:empresaId,escopo:block.escopo,chave,motivo:block.motivo.trim(),ativo:true,atualizado_em:new Date().toISOString(),atualizado_por:auth.data.user.id},{onConflict:'empresa_id,escopo,chave'}).select('chave').single());
  if(r?.chave!==chave)throw Error('Exclusão não confirmada.');setBlock({escopo:'CNPJ',chave:'',motivo:''});setNotice('Exclusão comercial registrada. Nenhum cadastro foi apagado.');
 });};
 const saveQuote=e=>{e.preventDefault();action(async()=>{
  const prepared=prepararSolicitacao(form);
  const r=check(await client.from('fc_prospeccao_cotacoes').insert({empresa_id:empresaId,documento:prepared.documento,canal:prepared.canal,dados:prepared}).select('id').single());
  if(!r?.id)throw Error('Gravação não confirmada.');setForm(initialForm());setPage(0);setNotice('Solicitação registrada para validação. Nenhum envio realizado.');
 });};
 const field=(k,value)=>setForm(f=>({...f,[k]:value}));
 const itemField=(i,k,value)=>setForm(f=>({...f,itens:f.itens.map((x,j)=>i===j?{...x,[k]:value}:x)}));
 if(!client||!empresaId)return <section className="card"><h2>Inteligência comercial</h2><p>Entre com uma sessão autorizada para acessar a Central.</p></section>;
 return <section className="card commercial-capture">
  <header className="commercial-title"><div><small>FORTE GESTÃO · VENDAS</small><h2>Inteligência comercial</h2><p>Captação, qualificação e cotações na base única.</p></div><button type="button" disabled={busy} onClick={()=>setRevision(n=>n+1)}>Atualizar</button></header>
  <div className="commercial-kpis">
   <div><small>Revisados</small><strong>{format(indicators?.revisados)}</strong></div>
   <div><small>Pendentes de triagem</small><strong>{format(indicators?.pendentes)}</strong></div>
   <div><small>Potenciais a validar</small><strong>{format(indicators?.potenciais)}</strong></div>
   <div><small>Exclusões confirmadas</small><strong>{format(indicators?.excluidos)}</strong></div>
   <div><small>Cadastros enriquecidos</small><strong>{format(indicators?.enriquecidos)}</strong></div>
   <div><small>Sites confirmados</small><strong>{format(indicators?.sites_confirmados)}</strong></div>
   <div><small>WhatsApps confirmados</small><strong>{format(indicators?.whatsapps_confirmados)}</strong></div>
   <div><small>E-mails atualizados</small><strong>{format(indicators?.emails_atualizados)}</strong></div>
  </div>
  <nav className="commercial-tabs" aria-label="Inteligência comercial">{[['triagem','Triagem'],['cotacoes','Cotações'],['exclusoes','Não prospectar'],['campanha','Campanha semanal']].map(([id,label])=><button type="button" key={id} aria-current={view===id?'page':undefined} disabled={busy} onClick={()=>changeView(id)}>{label}</button>)}</nav>
  {notice&&<p role="status" className="commercial-notice">{notice}</p>}{failure&&<p role="alert" className="commercial-error">{failure}</p>}
  {view==='triagem'&&<><div className="commercial-toolbar"><label>Classificação<select value={filter} disabled={busy} onChange={e=>{setFilter(e.target.value);setPage(0);}}>{Object.entries(LABELS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><button type="button" disabled={busy||indicators?.pendentes===0} onClick={run}>{busy?'Processando…':'Processar próximo lote (200)'}</button></div>
  <p className="note">Classificação inicial, não é autorização de contato. A distância é aproximada e usa a sede do município. A atividade e os contatos exigem confirmação.</p>
  {rows.length?rows.map(r=><article key={r.cliente_id} className="commercial-row"><div><b>{r.customer?.nome_fantasia||r.customer?.razao_social||'Ficha indisponível'}</b><small>{r.customer?.documento} · {r.customer?.cidade}/{r.customer?.uf}</small>{r.regiao_polo&&<small>Polo {r.regiao_polo} · {format(Number(r.distancia_km))} km</small>}<small>{LABELS[r.classificacao]} {r.prioridade&&' · prioridade '+r.prioridade}</small><small>Site {r.site_informado?'informado':'não informado'} · WhatsApp {r.whatsapp_informado?'informado (não validado)':'não informado'}</small>{r.evidence.length>0&&<details className="commercial-evidence"><summary>Dados conferidos</summary><ul>{r.evidence.map(item=><li key={item.campo+item.valor}><b>{EVIDENCE_FIELDS[item.campo]}</b> {item.valor}<small>Confiança {item.confianca.toLocaleLowerCase('pt-BR')} · {new Date(item.verificado_em).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})} · <a href={item.fonte} target="_blank" rel="noreferrer">Fonte</a></small></li>)}</ul></details>}</div>{r.customer&&<button type="button" disabled={busy} onClick={()=>{setBlock({escopo:'CNPJ',chave:r.customer.documento,motivo:''});changeView('exclusoes');}}>Não prospectar</button>}</article>):<p>Nenhum registro exibido nesta consulta.</p>}</>}
  {view==='cotacoes'&&<><form className="commercial-form" onSubmit={saveQuote}><h3>Registrar solicitação recebida</h3><div className="commercial-fields">{[['empresa','Empresa'],['documento','CNPJ'],['comprador','Responsável pelas compras'],['cidade','Cidade de entrega'],['uf','UF'],['email','E-mail de retorno'],['whatsapp','WhatsApp de retorno']].map(([k,label])=><label key={k}>{label}<input value={form[k]} required={['empresa','documento','cidade','uf'].includes(k)} maxLength={k==='uf'?2:254} onChange={e=>field(k,e.target.value)}/></label>)}<label>Origem<select value={form.canal} onChange={e=>field('canal',e.target.value)}>{CANAIS.map(c=><option key={c}>{c}</option>)}</select></label></div>
  {form.itens.map((i,j)=><div className="commercial-fields commercial-item" key={j}><label>Produto<select value={i.categoria} onChange={e=>itemField(j,'categoria',e.target.value)}>{['CIMENTO','ARGAMASSA AC I','ARGAMASSA AC II','ARGAMASSA AC III'].map(c=><option key={c}>{c}</option>)}</select></label><label>Marca<select value={i.marca} onChange={e=>itemField(j,'marca',e.target.value)}>{['SEM PREFERENCIA',...MARCAS_ATIVAS].map(c=><option key={c}>{c}</option>)}</select></label><label>Quantidade<input type="number" min="0.01" step="any" required value={i.quantidade} onChange={e=>itemField(j,'quantidade',e.target.value)}/></label><label>Unidade<select value={i.unidade} onChange={e=>itemField(j,'unidade',e.target.value)}>{['SACOS','TONELADAS','PALLETS'].map(c=><option key={c}>{c}</option>)}</select></label>{j>0&&<button type="button" onClick={()=>setForm(f=>({...f,itens:f.itens.filter((_,n)=>n!==j)}))}>Retirar item</button>}</div>)}
  <button type="button" disabled={busy||form.itens.length>=30} onClick={()=>setForm(f=>({...f,itens:[...f.itens,initialItem()]}))}>Adicionar produto</button><label>Observações<textarea value={form.observacao} maxLength={1500} onChange={e=>field('observacao',e.target.value)}/></label><p className="note">Entrega CIF. O registro não confirma identidade, autorização de contato, preço ou venda.</p><button disabled={busy} type="submit">Gravar solicitação</button></form>
  <h3>Solicitações registradas</h3>{quotes.map(q=><article key={q.id} className="commercial-row"><div><b>{q.dados?.empresa||q.documento}</b><small>{q.documento} · {q.dados?.cidade}/{q.dados?.uf} · {q.canal}</small><small>{STAGES[q.status]||q.status}</small>{Array.isArray(q.dados?.itens)&&q.dados.itens.map((i,j)=><small key={j}>{i.categoria} · {i.marca} · {i.quantidade} {i.unidade}</small>)}</div></article>)}</>}
  {view==='exclusoes'&&<><form className="commercial-form" onSubmit={saveBlock}><h3>Excluir da prospecção</h3><div className="commercial-fields"><label>Escopo<select value={block.escopo} onChange={e=>setBlock(b=>({...b,escopo:e.target.value}))}><option value="CNPJ">CNPJ completo</option><option value="RAIZ">Raiz do CNPJ (filiais)</option></select></label><label>CNPJ / raiz confirmada<input required value={block.chave} onChange={e=>setBlock(b=>({...b,chave:e.target.value}))}/></label></div><label>Motivo<input required maxLength={500} value={block.motivo} onChange={e=>setBlock(b=>({...b,motivo:e.target.value}))}/></label><button type="submit" disabled={busy}>Registrar exclusão</button><p className="note">Preserva as fichas e os documentos fiscais. Use a raiz somente após confirmar o grupo.</p></form>{exclusions.map(x=><article className="commercial-row" key={x.escopo+x.chave}><div><b>{x.chave}</b><small>{x.escopo} · {x.motivo}</small></div></article>)}</>}
  {view==='campanha'&&<CommercialCampaign/>}
  {view!=='campanha'&&<nav className="commercial-pagination"><button type="button" disabled={page===0||busy} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page+1}</span><button type="button" disabled={!hasMore||busy} onClick={()=>setPage(p=>p+1)}>Próxima</button></nav>}
 </section>;
}
