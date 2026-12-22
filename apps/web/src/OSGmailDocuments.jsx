import {useRef,useState} from 'react';
import {supabase} from './supabase';

const labels={
 'XML NF':'NF-e do fornecedor','PDF NF':'DANFE do fornecedor','NF FORNECEDOR':'NF-e do fornecedor',
 'NF PALLETS':'NF-e de paletes','BOLETO FORNECEDOR':'Boleto do fornecedor','BOLETO CLIENTE':'Boleto emitido para o cliente',
 'NF VENDA PDF':'NF-e da venda','COMPROVANTE PAGAMENTO CLIENTE':'Comprovante de pagamento do cliente',
 'COMPROVANTE FRETE':'Comprovante de frete','COMPROVANTE ENTREGA':'Comprovante de entrega','RECIBO A RECEBER':'Recibo do cliente'
};

export default function OSGmailDocuments({load,currentUser,onRefresh,busy=false}){
 const running=useRef(false);
 const [searching,setSearching]=useState(false);
 const [result,setResult]=useState(null);
 const [error,setError]=useState('');
 if(!supabase||!load?.numeroOS||load.status==='CANCELADA'||!['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil))return null;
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
 return <div className="ow-record" aria-label={'Busca de documentos da '+load.numeroOS}>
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
 </div>;
}
