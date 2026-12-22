import {useRef,useState} from 'react';
import {supabase} from './supabase';

const labels={
 'XML NF':'NF-e do fornecedor','PDF NF':'DANFE do fornecedor','NF FORNECEDOR':'NF-e do fornecedor',
 'NF PALLETS':'NF-e de paletes','BOLETO FORNECEDOR':'Boleto do fornecedor','BOLETO CLIENTE':'Boleto emitido para o cliente',
 'NF VENDA PDF':'NF-e da venda','COMPROVANTE PAGAMENTO CLIENTE':'Comprovante de pagamento do cliente',
 'COMPROVANTE FRETE':'Comprovante de frete','COMPROVANTE ENTREGA':'Comprovante de entrega','RECIBO A RECEBER':'Recibo do cliente'
};

export function PalletGmailSearch({load,reservationId,fiscal,currentUser,canEdit=false,busy=false,onRefresh,onFiscal}){
 const running=useRef(false);
 const [searching,setSearching]=useState(false),[result,setResult]=useState(null),[error,setError]=useState('');
 const permissions=currentUser?.permissoes||{};
 const allowed=canEdit||['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil)||
  permissions.vendas===true||permissions['carga-direta']===true||permissions['VENDAS E COMPRAS']?.editar===true;
 if(!supabase||!allowed||(!load?.numeroOS&&!reservationId)||load?.status==='CANCELADA')return null;
 async function search(){
  if(running.current)return;
  running.current=true;setSearching(true);setError('');setResult(null);
  try{
   const {data,error}=await supabase.functions.invoke('gmail-central',{body:{action:'SEARCH_PALLET_INVOICE',
    ...(reservationId?{reservationId}:{cargaId:load.id})}});
   let detail=data?.error;
   if(error&&!detail)try{detail=(await error.context?.json())?.error;}catch{}
   if(error||detail)throw Error(detail||'Não foi possível buscar a NF de paletes.');
   setResult(data);
   if(data?.fiscal)onFiscal?.(data.fiscal);
   if(data?.numbers?.length)await onRefresh?.();
  }catch(error){setError(error.message);}
  finally{running.current=false;setSearching(false);}
 }
 const known=fiscal?.palletNumbers||[];
 return <section className="ow-record" aria-label="NF de paletes">
  {known.length>0&&<p>NF-e de paletes referenciada: {known.join(' · ')}</p>}
  <button type="button" className="secondary" disabled={busy||searching} onClick={search}>
   {searching?'Buscando NF de paletes…':'Buscar NF de paletes no Gmail'}
  </button>
  {error&&<p role="alert">{error}</p>}
  {result&&<p role="status">{result.numbers?.length?
   'NF-e '+result.numbers.join(' · ')+(result.waitingForSave?' localizada. Clique em Gravar para anexar ao dossiê.':' vinculada aos documentos da OS.'):
   'Nenhuma NF de paletes pôde ser confirmada para esta OS.'}{result.incomplete?' A consulta ao Gmail foi parcial.':''}</p>}
 </section>;
}

export default function OSGmailDocuments({load,currentUser,onRefresh,busy=false,canEdit=false}){
 const running=useRef(false);
 const [searching,setSearching]=useState(false);
 const [result,setResult]=useState(null);
 const [error,setError]=useState('');
 if(!supabase||!load?.numeroOS||load.status==='CANCELADA')return null;
 const canSearchAll=['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil);
 async function search(){
  if(running.current)return;
  running.current=true;setSearching(true);setError('');setResult(null);
  try{
   const {data,error}=await supabase.functions.invoke('gmail-central',{body:{action:'SEARCH_OS_DOCUMENTS',cargaId:load.id}});
   let message=data?.error;
   if(error&&!message)try{message=(await error.context?.json())?.error;}catch{}
   if(error||message)throw Error(message||'Não foi possível consultar os documentos desta OS.');
   setResult(data);
   if(data?.imported)await onRefresh?.();
  }catch(error){setError(error.message);}
  finally{running.current=false;setSearching(false);}
 }
 return <><PalletGmailSearch load={load} currentUser={currentUser} onRefresh={onRefresh} busy={busy} canEdit={canEdit}/>
 {canSearchAll&&<div className="ow-record" aria-label={'Busca de documentos da '+load.numeroOS}>
  <button type="button" className="secondary" disabled={busy||searching} onClick={search}>
   {searching?'Buscando documentos…':'Buscar documentos desta OS no Gmail'}
  </button>
  {error&&<p role="alert">{error}</p>}
  {result&&<>
   <p role="status">{result.imported>0?result.imported+' documento(s) novo(s) anexado(s) à '+load.numeroOS+'.':
    'Nenhum documento novo confirmado para '+load.numeroOS+'.'}{result.incomplete?' A consulta foi parcial.':''}</p>
   {result.warnings?.length>0&&<ul>{result.warnings.map(warning=><li key={warning}>{warning}</li>)}</ul>}
   {result.documents?.length>0&&<details>
    <summary>Documentos localizados nesta OS ({result.documents.length})</summary>
    <ul>{result.documents.map(doc=><li key={doc.id}>{labels[doc.categoria]||doc.categoria}
     {doc.numero?' · '+doc.numero:''}{doc.filename?' · '+doc.filename:''}{doc.novo?' · Anexado agora':''}</li>)}</ul>
   </details>}
  </>}
 </div>}</>;
}
