import {useEffect, useState} from 'react';
import {customerMatchPriority} from './customer-search.mjs';
import './central-customers.css';

const pageSize = 15;
const columns = 'id,documento,razao_social,nome_fantasia,apelido,telefone,whatsapp,email,cep,logradouro,numero,complemento,bairro,cidade,uf,site,inscricao_estadual,situacao_cadastral,regime_tributario,desconto_padrao_pct';

export async function searchCentralCustomers(client, empresaId, term, page, signal, uf = '', prioritizeFantasy = false) {
  const search = term.trim();
  const number = search.replace(/[.\s/-]/g, '');
  const start = page * pageSize;
  function baseQuery(){
    const query=client.from('fc_clientes').select(columns).eq('empresa_id', empresaId).eq('ativo', true);
    return /^[A-Z]{2}$/.test(uf)?query.eq('uf',uf):query;
  }
  let query=baseQuery();
  if (/^(?:\d{11}|\d{14})$/.test(number)) {
    query = query.eq('documento', number);
  } else if (search) {
    const name = search.replace(/[^\p{L}\p{N} '’-]/gu, ' ').trim();
    if (name.length < 3) return {data: [], hasMore: false};
    const fields=`razao_social.ilike.%${name}%,nome_fantasia.ilike.%${name}%,apelido.ilike.%${name}%`;
    if(prioritizeFantasy&&page===0){
      const [fantasy,all]=await Promise.all([
        baseQuery().ilike('nome_fantasia',name+'%').order('nome_fantasia').order('documento').range(0,pageSize).abortSignal(signal),
        query.or(fields).order('documento').range(0,pageSize).abortSignal(signal),
      ]);
      if(fantasy.error||all.error)return fantasy.error?fantasy:all;
      const combined=[...(fantasy.data||[]),...(all.data||[])];
      const ranked=[...new Map(combined.map(row=>[row.id,row])).values()]
        .sort((a,b)=>customerMatchPriority(a,name)-customerMatchPriority(b,name));
      return {...all,data:ranked.slice(0,pageSize),hasMore:ranked.length>pageSize};
    }
    query = query.or(prioritizeFantasy?fields:fields+`,cidade.ilike.%${name}%`);
  }
  const response = await query.order('documento').range(start, start + pageSize).abortSignal(signal);
  if (response.error) return response;
  return {...response, data: (response.data || []).slice(0, pageSize), hasMore: (response.data || []).length > pageSize};
}

const formatNumber = (value) => value.toLocaleString('pt-BR');

export async function excludeCentralCustomer(client, documento) {
  const doc=String(documento||'').replace(/\D/g,'');
  if(!/^(?:\d{11}|\d{14})$/.test(doc))throw Error('Documento da ficha inválido.');
  const {data,error}=await client.rpc('fc_excluir_cliente_central',{p_documento:doc});
  if(error)throw Error(error.message||'Falha ao excluir o cadastro.');
  if(data?.documento!==doc||!['EXCLUIDO','DESATIVADO'].includes(data?.acao))throw Error('Servidor não confirmou a exclusão.');
  return data;
}

export default function CentralCustomers({client, empresaId, onSelect, canDelete=false, onRemoved, initialSearch=''}) {
  const [term, setTerm] = useState(initialSearch);
  const [uf, setUf] = useState('');
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  const [revision, setRevision] = useState(0);
  const [siteEdit, setSiteEdit] = useState(null);
  const [siteBusy, setSiteBusy] = useState(false);
  const [siteError, setSiteError] = useState('');
  const [removing,setRemoving]=useState(false);
  const [removeMessage,setRemoveMessage]=useState('');
  const removeCustomer=async(row)=>{
    if(!canDelete||removing||siteBusy)return;
    if(!window.confirm('Excluir '+(row.nome_fantasia||row.razao_social)+' ('+row.documento+') da Central? Se houver histórico, a ficha será desativada para preservar os documentos.'))return;
    setRemoving(true);setRemoveMessage('');
    try{
      const receipt=await excludeCentralCustomer(client,row.documento);
      setRemoveMessage(receipt.acao==='EXCLUIDO'?'Cadastro excluído.':'Cadastro desativado; histórico preservado.');
      setResult(null);setPage(0);setRevision(n=>n+1);
      if(onRemoved)try{await onRemoved(receipt);}catch{setRemoveMessage('Retirada confirmada. Reabra a tela para atualizar os cadastros operacionais.');}
    }catch(error){setRemoveMessage(error.message||'Não foi possível excluir.');}
    finally{setRemoving(false);}
  };
  const saveSite = async () => {
    if (!siteEdit || siteBusy) return;
    setSiteBusy(true); setSiteError('');
    try {
      const raw = siteEdit.value.trim();
      let site = null;
      if (raw) {
        const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
        if (!['https:', 'http:'].includes(url.protocol) || !url.hostname.includes('.') || url.username || url.password) throw new Error('Informe um site HTTP ou HTTPS válido.');
        site = url.href;
      }
      const {data, error} = await client.from('fc_clientes').update({site})
        .eq('empresa_id', empresaId).eq('documento', siteEdit.documento)
        .select('documento,site').maybeSingle();
      if (error || data?.documento !== siteEdit.documento || data?.site !== site) throw new Error('A Central não confirmou a gravação do site. Confira as permissões e os dados.');
      setSiteEdit(null); setResult(null); setRevision(n => n + 1);
    } catch (error) { setSiteError(error.message || 'Não foi possível gravar o site.'); }
    finally { setSiteBusy(false); }
  };
  useEffect(() => {
    if (!client || !empresaId) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await searchCentralCustomers(client, empresaId, term, page, controller.signal, uf);
        if (!controller.signal.aborted) setResult(response);
      } catch (error) {
        if (!controller.signal.aborted) setResult({error});
      }
    }, term ? 300 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [client, empresaId, term, page, revision, uf]);

  if (!client || !empresaId) return null;
  const shown = result?.data?.length || 0;
  const first = page * pageSize + 1;
  const changePage = (next) => { setResult(null); setPage(next); };
  return <section className="central-customer-panel" aria-labelledby="central-customer-title">
    <h3 id="central-customer-title">Base central de clientes</h3>
    <div className="central-customer-filters">
    <label>Buscar cliente <input type="search" value={term} maxLength={100}
      placeholder="Nome, cidade, CPF ou CNPJ"
      onChange={event => { setResult(null); setTerm(event.target.value); setPage(0); }} /></label>
    <label>Estado <select value={uf} onChange={event => { setResult(null); setUf(event.target.value); setPage(0); }}>
      <option value="">Todos os estados</option>
      {'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ').map(value => <option key={value} value={value}>{value}</option>)}
    </select></label></div>
    {siteEdit && <div className="cadRow"><div><label>Site da empresa ({siteEdit.documento}) <input type="text" value={siteEdit.value} disabled={siteBusy} onChange={e => setSiteEdit(old => ({...old, value: e.target.value}))} placeholder="https://empresa.com.br" /></label>{siteError && <p role="alert">{siteError}</p>}<button type="button" disabled={siteBusy} onClick={saveSite}>Salvar site na Central</button><button type="button" disabled={siteBusy} onClick={() => {setSiteEdit(null);setSiteError('');}}>Cancelar</button></div></div>}
    {removeMessage&&<p role="status" className="central-customer-status">{removeMessage}</p>}
    <p role="status" className="central-customer-status">{result?.error ? `Falha ao consultar a Central${result.error.code ? ' ('+result.error.code+')' : ''}.` : !result ? 'Consultando a Central…' :
      !shown ? 'Nenhum cliente encontrado.' : `${formatNumber(first)}–${formatNumber(first+shown-1)} · página ${page+1}`}</p>
    {result?.error && <button type="button" onClick={() => {setResult(null); setRevision(n => n + 1);}}>Tentar novamente</button>}
    {result?.data?.length > 0 && <div className="central-customer-list">
      {result.data.map(row => <div className="central-customer-row" key={row.documento}>
        <div><b>{row.nome_fantasia || row.razao_social}</b><small>{row.documento} · {row.cidade}/{row.uf}</small>{row.site && <small>{row.site}</small>}</div>
        <div className="central-customer-row-actions"><details className="central-customer-actions"><summary aria-label="Mais ações">⋯</summary><button type="button" className="ghost dark" disabled={siteBusy} onClick={() => {setSiteError('');setSiteEdit({documento:row.documento,value:row.site||''});}}>Editar site</button></details>
        <button type="button" className="ghost dark" disabled={siteBusy||removing} onClick={() => onSelect({...row, website: row.site || '', inscricaoEstadual: row.inscricao_estadual || '', situacaoCadastral: row.situacao_cadastral || '', regimeTributario: row.regime_tributario || ''})}>Abrir ficha</button>{canDelete&&<button type="button" className="dangerBtn" disabled={siteBusy||removing} onClick={()=>removeCustomer(row)}>Excluir</button>}</div>
      </div>)}
    </div>}
    {(page > 0 || result?.hasMore) && <div className="central-customer-pages">
      <button type="button" className="ghost dark" disabled={page === 0} onClick={() => changePage(page - 1)}>Anterior</button>
      <span>Página {page+1}</span>
      <button type="button" className="ghost dark" disabled={!result?.hasMore} onClick={() => changePage(page + 1)}>Próxima</button>
    </div>}
  </section>;
}
