import {useEffect,useState,useRef} from 'react';
import {supabase} from './supabase';

export default function FreteRequestsPanel({data}){
 const [rows,setRows]=useState([]);
 const [routes,setRoutes]=useState([]);
 const [message,setMessage]=useState('');
 const [selected,setSelected]=useState({});
 const [busy,setBusy]=useState(false);
 const linking=useRef(false);
 const operation=data.freteOperacao;

 useEffect(()=>{
  if(!supabase){setMessage('Consulta indisponível.');return;}
  let active=true;
  async function load(){
   try{
    const {data:items,error}=await supabase.from('fc_frete_solicitacoes')
     .select('id,status,payload,numero_pedido_fornecedor').order('created_at',{ascending:false}).limit(100);
    if(error)throw error;
    if(active){
     setRows(items||[]);
     setMessage(items?.length?'':'Nenhuma solicitação no histórico.');
    }
   }catch{
    if(active)setMessage('Não foi possível consultar o histórico de solicitações.');
   }
  }
  load();
  return()=>{active=false;};
 },[]);

 async function link(row, cargaId){
  if(!supabase||!cargaId||linking.current)return;
  linking.current=true;
  setBusy(true);
  setMessage('');
  try{
   // O RPC valida e grava o vínculo no Forte Gestão. O envio externo dependia de sync-frete-acceptances.
   const {data:result,error}=await supabase.rpc('fc_vincular_pedido_frete',{
    p_solicitacao:row.id,p_carga_vendas:cargaId
   });
   if(error||result?.ok!==true||!result.numero_pedido_fornecedor){
    throw new Error(error?.message||'O servidor não confirmou o vínculo.');
   }
   setRows(current=>current.map(item=>item.id===row.id?{
    ...item,status:'PEDIDO_VINCULADO',numero_pedido_fornecedor:result.numero_pedido_fornecedor
   }:item));
   setMessage('Pedido vinculado no Forte Gestão.');
  }catch(error){
   setMessage(error.message||'Não foi possível vincular o pedido.');
  }finally{
   linking.current=false;
   setBusy(false);
  }
 }

 async function loadRoutes(){
  if(!supabase)return;
  try{
   const {data:catalog,error}=await supabase.from('forte_op_frete_rotas')
    .select('source_id,nome,origem_cidade,origem_uf,destinos').eq('ativa',true).limit(100);
   if(error)throw error;
   setRoutes(catalog||[]);
  }catch{setMessage('Não foi possível consultar as rotas incorporadas.');}
 }

 return <section className="card">
  <h3>Frete — FORTE-OP</h3>
  <p>Consulte as rotas e solicitações já registradas. O número oficial do fornecedor e a ordem de carregamento são tratados em Pedidos FT.</p>
  <p role="status" aria-live="polite">{message}</p>
  <details onToggle={e=>{if(e.currentTarget.open)loadRoutes();}}>
   <summary>Rotas operacionais incorporadas</summary>
   <div className="flowTable"><table>
    <thead><tr><th>Rota</th><th>Origem</th><th>Destinos</th></tr></thead>
    <tbody>{routes.map(r=><tr key={r.source_id}>
     <td>{r.nome}</td><td>{r.origem_cidade}/{r.origem_uf}</td>
     <td>{Array.isArray(r.destinos)?r.destinos.map(d=>typeof d==='string'?d:(d.cidade||d.nome||JSON.stringify(d))).join(' · '):JSON.stringify(r.destinos)}</td>
    </tr>)}</tbody>
   </table></div>
  </details>
  {rows.map(row=>{
   const p=row.payload||{};
   const eligible=row.numero_pedido_fornecedor||!p.motorista?.id||!p.veiculo?.id?[]:
    (data.cargas||[]).filter(c=>c.status!=='CANCELADA'&&c.numeroPedidoFornecedor&&c.ordemRevisadaEm&&
     (data.motoristas||[]).some(m=>m.id===c.motoristaId&&m.freteMotoristaId===p.motorista.id&&m.freteVeiculoId===p.veiculo.id));
   const cargaId=eligible.find(c=>c.id===selected[row.id])?.id||'';
   return <article className="card" key={row.id}>
    <strong>{p.origem} → {p.destino}</strong>
    <p>{p.produto} · {p.quantidade} unidades a embarcar · {p.peso_t} t<br/>
     {p.quantidade_pedida!=null&&<>Pedido original: {p.quantidade_pedida} unidades · {p.peso_pedido_t} t<br/></>}
     {p.motorista?.nome} · {p.veiculo?.placa}<br/>Situação registrada: {row.status}</p>
    {row.numero_pedido_fornecedor?<p>Pedido confirmado: <b>{row.numero_pedido_fornecedor}</b></p>:
     eligible.length?<>
      <label>Ordem conferida do mesmo motorista e conjunto
       <select disabled={busy} value={cargaId} onChange={e=>setSelected({...selected,[row.id]:e.target.value})}>
        <option value="">Selecione uma ordem</option>
        {eligible.map(c=><option key={c.id} value={c.id}>{c.codigo} · Pedido {c.numeroPedidoFornecedor}</option>)}
       </select>
      </label>
      <button type="button" disabled={busy||!cargaId} onClick={()=>link(row,cargaId)}>Vincular pedido no Forte Gestão</button>
     </>:<p>Consulte a ordem e o número oficial do fornecedor em Pedidos FT.</p>}
   </article>;
  })}
  {operation&&<details><summary>Histórico do antigo Forte Frete</summary><p>Último registro: {new Date(operation.consultadoEm).toLocaleString('pt-BR')}</p><p>{operation.usuarios?.length||0} usuários no histórico anterior · {operation.cargas?.length||0} cargas consultadas. Os perfis antigos não concedem automaticamente acesso ao FORTE-OP.</p><details><summary>Contas antigas para reconciliação</summary>{(operation.usuarios||[]).map(u=><p key={u.user_id}>{u.nome} · {u.perfil} · {u.status_aprovacao}{u.ativo?' · ativo':' · inativo'}</p>)}</details>{(operation.cargas||[]).map(c=><article className="card" key={c.id}><b>{c.origem_cidade}/{c.origem_uf} → {c.destino_cidade}/{c.destino_uf}</b><p>{c.produto} · {c.audiencia==='privada'?'Enviada diretamente':'Publicada'} · {c.oferta_status||c.status}</p>{c.destinatario_motorista_id&&<p>Destinatário: {(data.motoristas||[]).find(m=>m.freteMotoristaId===c.destinatario_motorista_id)?.nome||operation.motoristas?.find(m=>m.id===c.destinatario_motorista_id)?.nome||'Cadastro histórico sem correspondência'}</p>}{(operation.viagens||[]).filter(t=>t.carga_id===c.id).map(t=><p key={t.id}>Motorista: {(data.motoristas||[]).find(m=>m.freteMotoristaId===t.motorista_id)?.nome||operation.motoristas?.find(m=>m.id===t.motorista_id)?.nome||'Cadastro histórico sem correspondência'} · Pedido: {t.numero_pedido_fornecedor||'aguardando vínculo'} · Andamento: {t.status} · Pagamento: {t.pagamento_status}</p>)}</article>)}</details>}</section>
}
