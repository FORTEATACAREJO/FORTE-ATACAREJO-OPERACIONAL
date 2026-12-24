import {DEFAULT_SALE_TABLE,DEFAULT_CUSTOMER_DISCOUNT,discountedPrice,ensureCustomerPrices,validDiscount} from './customer-pricing.mjs';
import {DEFAULT_CUSTOMER_CREDIT,withCustomerCredit} from './customer-credit.mjs';
import {BrandFilter,CustomerPrices,matchesProduct,priceRows,unitsPerPallet} from './ProductCatalog.jsx';
import {productFields,restrictProductPrices} from './product-price-fields.mjs';
import {centralCustomerDraft,lookupCentralCustomer} from './central-customer.js';
import CentralCustomers from './CentralCustomers.jsx';
import {lazy,Suspense,useEffect,useState,useRef} from 'react';
import SupplierProductCatalog,{validSupplierCatalog} from './SupplierProductCatalog.jsx';
import SupplierBuyerCodes from './SupplierBuyerCodes.jsx';
import SupplierPaymentPreferences from './SupplierPaymentPreferences.jsx';
import {customerDefaultTerm,withCustomerTerm,formatSupplierDueDays,customerTermText,supplierWithSelectedTerms,supplierRegisteredTerms,supplierPreferredTerm,sharedPaymentTerms,customerRegisteredTerms,parseCustomSupplierDueDays,CLIENT_PAYMENT_METHODS} from './supplier-terms-selection.mjs';
const DriverDirectory=lazy(()=>import('./DriverDirectory.jsx'));
import {SUPPLIER_PALLET_OPTIONS} from './supplier-pallet-preferences.mjs';
import {validCustomerDocument,normalizeCustomerAddress,CUSTOMER_UFS} from './customer-address.js';
import './pedidos-ft-quick-registry.css';
import {customerDisplayName,customerMatches} from './customer-search.mjs';

const fields={
 produtos:[
 ['codigoInterno','Código interno'],['nome','Produto'],['marca','Marca / fornecedor'],['finalidade','Finalidade'],['categoria','Categoria'],['pesoKg','Peso unitário (kg)','number'],['unidadeVenda','Unidade de venda'],['unidadeMedida','Unidade de medida'],['codigoFornecedor','Código / referência do fornecedor'],['nomeExatoContador','Descrição fiscal / contador'],['ncm','NCM'],['cest','CEST'],['custoTon','Custo base por tonelada (R$)','number'],['freteTon','Frete padrão (R$/t)','number'],['descontoPct','Desconto na compra (%)','number'],['precoVendaSugerido','Preço sugerido (R$)','number'],['margemSugerida','Margem sugerida (%)','number'],['precoTabela','Venda ao cliente · tabela (R$)','number'],['precoNegociado','Compra · preço negociado (R$)','number'],['precoNegociadoCsnDireto','Preço CSN Direto (R$)','number'],['precoNegociadoCsnFibra','Preço CSN Fibra (R$)','number'],['freteBalcaoPorSaco','Frete por unidade (R$)','number'],['palletQtd','Quantidade por palete','number'],['modalidade','Modalidade CIF/FOB'],['ultimaAtualizacaoCusto','Última atualização de custo'],['observacoes','Observações']
 ],
 fornecedores:[
  ['nome','Fornecedor / marca'],['razaoSocial','Razão social'],['cnpj','CNPJ'],['inscricaoEstadual','Inscrição estadual'],
  ['portalPedidosUrl','Endereço HTTPS do portal de pedidos','url'],['emailPedidos','E-mail para pedidos','email'],['whatsapp','WhatsApp'],['telefone','Telefone'],
  ['emailPallets','E-mail para liberação de paletes','email'],
  ['enderecoFiscal','Endereço fiscal'],['emailFiscal','E-mail fiscal','email'],['observacoesFiscais','Observações fiscais'],['emailBusca','E-mail busca IA','email'],['limiteCredito','Limite de crédito (R$)','number']
 ],
 clientes:[
  ['nome','Cliente / razão social'],['nomeFantasia','Nome fantasia'],['documento','CPF ou CNPJ'],
  ['inscricaoEstadual','Inscrição estadual'],['telefone','Telefone'],['whatsapp','WhatsApp'],['email','E-mail','email'],['website','Site da empresa','text'],
  ['cep','CEP'],['logradouro','Logradouro'],['numero','Número'],['complemento','Complemento'],['bairro','Bairro'],['cidade','Cidade'],
  ['razaoSocial','Razão social'],['situacaoCadastral','Situação cadastral'],['regimeTributario','Regime tributário'],['optanteSimples','Optante Simples'],['fonteCadastro','Fonte cadastral'],['dataAbertura','Data de abertura'],['capitalSocial','Capital social (R$)','number'],['atividadePrincipal','Atividade principal'],['representanteLegal','Representante legal'],['cpfRepresentante','CPF do representante'],['contatoResponsavel','Contato responsável'],['limiteCredito','Limite de crédito (R$)','number'],['linkLocalizacao','Link de localização'],['observacoes','Observações']
 ]
};
const labels={produtos:'Produto',fornecedores:'Fornecedor',clientes:'Cliente',motoristas:'Motorista',usuarios:'Usuário'};
const digits=v=>String(v||'').replace(/\D/g,'');
const fieldValue=(row,key)=>row[key]??'';

export default function PedidosFTQuickRegistry({request,data,onSave,onClose,onManageUsers,onPickDriver,onDataRefresh,onRegisterTerm,onChooseTerm,currentUser}){
 const {kind,mode='view',id=''}=request;
 const collection=data[kind]||[];
 const [recordId,setRecordId]=useState(id);
 const [editing,setEditing]=useState(mode==='edit'||mode==='new');
 const selected=collection.find(r=>r.id===recordId);
 const [draft,setDraft]=useState(()=>mode==='new'?{ativo:true,...request.initialCustomer}:{...(selected||{})});
 const [negotiatedPrices,setNegotiatedPrices]=useState({});
 const [discounts,setDiscounts]=useState({});
 const [brand,setBrand]=useState('');
 const saleProducts=(data.produtos||[]).filter(p=>p.ativo!==false&&(!request.productIds||request.productIds.includes(p.id)));
 const [error,setError]=useState('');
 const [recordQuery,setRecordQuery]=useState('');
 const [centralAccess,setCentralAccess]=useState(null);
 useEffect(()=>{if(kind!=='clientes'||editing)return;let alive=true;import('./supabase.js').then(({supabase,getAuthContext})=>{if(alive)setCentralAccess({client:supabase,empresaId:getAuthContext()?.profile?.empresa_id});}).catch(()=>{if(alive)setCentralAccess(null);});return()=>{alive=false;};},[kind,editing]);
 const [busy,setBusy]=useState(false);
 const [lookupBusy,setLookupBusy]=useState(false),[lookupStatus,setLookupStatus]=useState('');
 const lookupLock=useRef(false);
 const saveLock=useRef(false);
 const [customTerm,setCustomTerm]=useState('');
 const [termError,setTermError]=useState('');
 const customerTerms=customerRegisteredTerms(draft);
 const availableTerms=[...new Set([...sharedPaymentTerms(data,'clientes'),...customerTerms])];
 function toggleCustomerTerm(term){
  setDraft(row=>{
   const terms=customerRegisteredTerms(row);
   const next=terms.includes(term)?terms.filter(t=>t!==term):[...terms,term];
   return {...row,prazosPagamento:next,condicaoPagamento:next.some(t=>customerTermText(t)===customerTermText(row.condicaoPagamento))?row.condicaoPagamento:next[0]||''};
  });
 }
 function addCustomerTerm(){
  const parsed=parseCustomSupplierDueDays(customTerm);
  if(parsed.error){setTermError(parsed.error);return;}
  const term=formatSupplierDueDays(parsed.days);
  setDraft(row=>({...row,prazosPagamento:[...new Set([...customerRegisteredTerms(row),term])],condicaoPagamento:term}));
  setCustomTerm('');setTermError('');
 }
 const activeLocations=(data.locais||[]).filter(l=>l.ativo!==false);
 const linkedLocations=Array.isArray(draft.expedicoes)?draft.expedicoes:activeLocations.filter(l=>l.nome===draft.localCarregamentoPadrao).map(l=>l.id);
 const linkedOptions=activeLocations.filter(l=>linkedLocations.includes(l.id));
 function toggleLocation(id){
  setDraft(row=>{
   const current=Array.isArray(row.expedicoes)?row.expedicoes:activeLocations.filter(l=>l.nome===row.localCarregamentoPadrao).map(l=>l.id);
   const next=current.includes(id)?current.filter(x=>x!==id):[...current,id];
   const options=activeLocations.filter(l=>next.includes(l.id));
   return {...row,expedicoes:next,localCarregamentoPadrao:options.length===1?options[0].nome:options.some(l=>l.nome===row.localCarregamentoPadrao)?row.localCarregamentoPadrao:''};
  });
 }
 useEffect(()=>{const close=e=>{if(e.key==='Escape'&&!busy)onClose()};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[onClose,busy]);
 function pick(row){setLookupStatus('');setRecordId(row.id);setDraft(structuredClone(row));setNegotiatedPrices({});setDiscounts({});setEditing(true);setError('');setRecordQuery('');}
 function create(){setLookupStatus('');setRecordId('');setDraft({ativo:true});setNegotiatedPrices({});setDiscounts({});setEditing(true);setError('');}
 function edit(){if(!selected)return;setDraft(structuredClone(selected));setEditing(true);setError('');}
 function setValue(key,value){setDraft(row=>({...row,[key]:value,...(key==='documento'&&digits(value)!==digits(row.documento)?{consultaCadastral:null}: {})}));}
 async function consultCustomer(refresh=false){
  if(lookupLock.current)return;
  const doc=digits(draft.documento);setError('');setLookupStatus('');
  if(!validCustomerDocument(doc)){setError('Informe CPF ou CNPJ válido.');return;}
  const matches=collection.filter(c=>digits(c.documento)===doc);
  if(matches.length>1){setError('Documento duplicado. Confira os cadastros existentes.');return;}
  if(matches.length&&matches[0].id!==recordId){
   if(recordId){setError('Documento já pertence a outra ficha. Abra o cadastro existente.');return;}
   pick(matches[0]);setLookupStatus('Cadastro existente recuperado, sem nova consulta externa.');return;
  }
  if(doc.length!==14){setLookupStatus('CPF: consulta somente aos cadastros internos; dados novos devem ser informados pelo titular.');return;}
  lookupLock.current=true;setLookupBusy(true);
  try{
   const {supabase,getAuthContext}=await import('./supabase.js');
   const central=refresh?null:await lookupCentralCustomer(supabase,getAuthContext()?.profile?.empresa_id,doc);
   const {data:result,error:failure}=central?{data:central}:await supabase.functions.invoke('orders-workflow',{
    body:{action:'CUSTOMER_DIRECTORY',documento:doc,refresh},
   });
   if(failure||result?.error||result?.documento!==doc||!result?.dados?.razaoSocial){let detail=result?.error;try{if(!detail&&failure?.context?.json)detail=(await failure.context.json()).error;}catch{}throw Error(detail||'Consulta indisponível. Os dados digitados foram preservados.');}
   setDraft(old=>{
    if(digits(old.documento)!==doc)return old;
    const next={...old};
    for(const [k,v] of Object.entries(result.dados))if(!String(old[k]??'').trim()||refresh&&!['telefone','email','whatsapp','website'].includes(k))next[k]=v;
    if(!String(old.nome||'').trim())next.nome=result.dados.nomeFantasia||result.dados.razaoSocial;
    return {...next,consultaCadastral:{documento:doc,source:result.source,consultadoEm:result.consultadoEm,dados:result.dados,iePendente:result.iePendente,inscricoesEstaduais:result.inscricoesEstaduais,simples:result.simples}};
   });
   setLookupStatus((result.source==='CENTRAL_CADASTROS'?'Pré-cadastro localizado na Central de Cadastros. Confira e salve a ficha.':result.cache?'Dados recuperados da ficha salva.':'Dados recebidos da CNPJ.ws. Confira e salve a ficha.')+(result.iePendente?' IE não confirmada; confira antes de uso fiscal.':''));
  }catch(e){setError(e.message);}finally{lookupLock.current=false;setLookupBusy(false);}
 }
 async function registerSupplierTerm(term){
  if(saveLock.current)throw Error('Aguarde a gravação atual.');
  saveLock.current=true;
  setBusy(true);
  try{await onRegisterTerm(selected?.id,term);}
  finally{saveLock.current=false;setBusy(false);}
 }
 async function save(e){
  e.preventDefault();
  if(lookupLock.current||saveLock.current)return;
  if(!['produtos','fornecedores','clientes'].includes(kind))return;
  saveLock.current=true;
  setError('');setBusy(true);
  try{
   if(!String(draft.nome||'').trim())throw Error('Informe o nome principal do cadastro.');
   let item={...draft,nome:String(draft.nome).trim(),ativo:draft.ativo!==false};
   if(kind==='fornecedores'){
    if(!supplierPreferredTerm(item))throw Error('Selecione pelo menos um prazo negociado (à vista ou um ou mais dias).');
    item={...item,prazosPagamento:[...supplierRegisteredTerms(selected||{}),...supplierRegisteredTerms(item)]};
    item=supplierWithSelectedTerms(item);
    if(Array.isArray(item.expedicoes)){
     if(!item.expedicoes.length||item.expedicoes.some(id=>!activeLocations.some(l=>l.id===id)))throw Error('Selecione ao menos uma expedição ativa do fornecedor.');
     if(item.localCarregamentoPadrao&&!activeLocations.some(l=>item.expedicoes.includes(l.id)&&l.nome===item.localCarregamentoPadrao))throw Error('Selecione uma expedição padrão entre as vinculadas.');
    }
    if(!['CIF','FOB'].includes(item.modalidadeFrete))throw Error('Selecione CIF ou FOB.');
    if(!SUPPLIER_PALLET_OPTIONS.some(option=>option.value===item.condicaoPaletes))throw Error('Selecione a condição de paletes do fornecedor.');
    if(!validSupplierCatalog(item.produtosNegociados||[],data,recordId))throw Error('Confira os produtos e os custos unitários negociados.');
    item.produtosNegociados=(item.produtosNegociados||[]).map(row=>({produtoId:row.produtoId,custoUnitario:Number(row.custoUnitario)}));
   }else if(kind==='clientes'){
    item=withCustomerCredit(withCustomerTerm(item));
    item=normalizeCustomerAddress(item);
    if(item.website!==undefined){const raw=String(item.website||'').trim();if(raw){let url;try{url=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw);}catch{throw Error('Confira o endereço do site da empresa.');}if(!['http:','https:'].includes(url.protocol)||!url.hostname.includes('.')||url.username||url.password)throw Error('Informe um site HTTP ou HTTPS válido.');item.website=url.href;}else item.website='';}
    if(item.documento&&!validCustomerDocument(item.documento))throw Error('Confira o CPF/CNPJ informado.');
    if(item.cep&&(!/^\d{8}$/.test(item.cep)||item.cep==='00000000'))throw Error('Confira o CEP informado.');
    if(item.uf&&!CUSTOMER_UFS.includes(item.uf))throw Error('Confira a UF informada.');
   }
   if(kind==='produtos'){
    restrictProductPrices(item);
    if(item.precoTabela==null||item.precoTabela==='')item.precoTabela=DEFAULT_SALE_TABLE;
    if(!Number(item.palletQtd)&&unitsPerPallet(item))item.palletQtd=unitsPerPallet(item);
    if(!String(item.marca||'').trim()||!(Number(item.pesoKg)>0))throw Error('Informe a marca e o peso unitário positivo.');
    if(item.palletQtd!==''&&item.palletQtd!=null&&(!Number.isSafeInteger(Number(item.palletQtd))||Number(item.palletQtd)<=0))throw Error('Quantidade por palete deve ser inteira e positiva.');
   }
   for(const [key,label,type] of fields[kind]||[])if(type==='number'&&item[key]!==''&&item[key]!=null){const value=Number(item[key]);if(!Number.isFinite(value)||value<0)throw Error('Confira '+label+'.');item[key]=value;}
   const key=kind==='clientes'?digits(item.documento):kind==='fornecedores'?digits(item.cnpj):'';
   if(collection.some(r=>r.id!==recordId&&key&&digits(kind==='clientes'?r.documento:r.cnpj)===key))throw Error('Já existe outro cadastro com este CPF/CNPJ.');
   if(collection.some(r=>r.id!==recordId&&String(r.nome||'').trim().toLowerCase()===item.nome.toLowerCase()&&(kind!=='produtos'||String(r.marca||'').trim().toLowerCase()===String(item.marca||'').trim().toLowerCase())))throw Error('Já existe outro cadastro com este nome.');
   const savedId=recordId||'cad-'+crypto.randomUUID();
   const prices=kind==='clientes'?Object.entries(negotiatedPrices).filter(([,v])=>String(v).trim()).map(([produtoId,value])=>({produtoId,precoFinal:Number(String(value).replace(',','.'))})):[];
   if(prices.some(p=>!Number.isFinite(p.precoFinal)||p.precoFinal<=0||!saleProducts.some(x=>x.id===p.produtoId)))throw Error('Confira os preços negociados.');
   if(kind==='clientes')for(const [produtoId,value] of Object.entries(discounts)){
    if(!validDiscount(value))throw Error('Informe um desconto de 0 a 100% para cada produto alterado.');
    prices.push({produtoId,descontoPct:Number(value)});
   }
   await onSave(kind,{...item,id:savedId},selected||null,kind==='produtos'?priceRows(negotiatedPrices):prices);
   onClose();
  }catch(err){setError(err.message||'Não foi possível salvar o cadastro.');}finally{saveLock.current=false;setBusy(false);}
 }
 if(kind==='motoristas')return <Suspense fallback={<div role="status">Abrindo cadastro de motoristas…</div>}><DriverDirectory initialMode={mode} initialView={mode==='link-vehicle'?'veiculos':'motoristas'} initialDriverId={['link-vehicle','edit','profile'].includes(mode)?id:''} forForm={request.forForm} data={data} onClose={onClose} onPick={mode==='link-vehicle'||request.forForm==='dossie'?undefined:(id,vehicle,confirmed)=>onPickDriver?.(id,request.forForm,vehicle,confirmed)} onDataRefresh={onDataRefresh} initialCargaId={request.cargaId} currentUser={currentUser}
  isAdmin={currentUser?.master===true||['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil)}/></Suspense>;
 if(kind==='usuarios')return <div className="ft-quick-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="ft-quick-modal" role="dialog" aria-modal="true" aria-label="Atalhos de usuários">
   <header><h2>Usuários e permissões</h2><button type="button" onClick={onClose}>← Voltar ao pedido</button></header>
   <p>As aprovações, convites e alterações de acesso são realizadas pelo cadastro administrativo, sem alterar a autenticação a partir do pedido.</p>
   <ul>{collection.filter(x=>x.ativo!==false).slice(0,25).map(x=><li key={x.id}>{x.nome} — {x.perfil||'Perfil a conferir'}</li>)}</ul>
   <button type="button" onClick={()=>{onClose();onManageUsers();}}>Abrir gestão de usuários</button>
  </section>
 </div>;
 return <div className="ft-quick-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
  <section className="ft-quick-modal" role="dialog" aria-modal="true" aria-label={'Cadastro rápido de '+labels[kind]}>
   <header><div><h2>{editing?(recordId?'Corrigir cadastro':'Novo cadastro'):'Consultar cadastro'} — {labels[kind]}</h2><p>Os campos já preenchidos no pedido serão mantidos.</p></div><button type="button" onClick={onClose} disabled={busy}>← Voltar ao pedido</button></header>
   {!recordId&&mode!=='new'&&!editing&&<label>Buscar {labels[kind].toLowerCase()}<input autoFocus placeholder={kind==='clientes'?'Nome fantasia, razão social ou CPF/CNPJ':kind==='produtos'?'Nome, marca ou código':'Digite o nome ou documento'} value={recordQuery} onChange={e=>setRecordQuery(e.target.value)}/></label>}
   {kind==='clientes'&&!recordId&&!editing&&centralAccess?.empresaId&&<CentralCustomers {...centralAccess} onSelect={row=>{
     const existing=collection.find(c=>digits(c.documento)===row.documento);
     if(existing){pick(existing);return;}
     create();setDraft(centralCustomerDraft(row));
   }}/>}
   {!recordId&&!editing&&kind==='produtos'&&<BrandFilter products={collection} value={brand} onChange={setBrand}/>}
   {!recordId&&!editing&&<div className="ft-quick-list">{collection.filter(x=>(kind==='produtos'?matchesProduct(x,brand,recordQuery):kind==='clientes'?customerMatches(x,recordQuery):[x.nome,x.razaoSocial,x.cnpj,x.documento,x.marca,x.codigoInterno,x.codigoFornecedor].some(value=>String(value||'').toLocaleLowerCase('pt-BR').includes(recordQuery.trim().toLocaleLowerCase('pt-BR'))))).map(x=><button className="ft-quick-record" key={x.id} type="button" onClick={()=>pick(x)}>{kind==='clientes'?customerDisplayName(x):kind==='produtos'?[x.marca,x.nome].filter(Boolean).join(' · '):x.nome||x.razaoSocial||'Sem nome'}</button>)}</div>}
   {recordId&&!editing&&<div className="ft-quick-summary"><strong>{kind==='clientes'?customerDisplayName(selected||{}):selected?.nome||'Cadastro selecionado'}</strong><p>{selected?.cnpj||selected?.documento||''} · {selected?.telefone||selected?.whatsapp||''}</p>{kind==='clientes'&&<p>Prazo padrão (dias) · {customerDefaultTerm(selected)}</p>}<div className="ft-quick-actions"><button type="button" onClick={edit}>Editar cadastro</button><button type="button" onClick={create}>+ Novo</button><button type="button" className="secondary" onClick={()=>setRecordId('')}>Buscar outro</button></div></div>}
   {editing&&<form onSubmit={save}>
    {kind==='produtos'&&<CustomerPrices product={draft} data={data} values={negotiatedPrices} onChange={setNegotiatedPrices}/>} 
    {kind==='clientes'&&<div className="ft-customer-lookup"><label>CPF ou CNPJ<input inputMode="numeric" value={draft.documento||''} onChange={e=>setValue('documento',e.target.value)} disabled={lookupBusy}/></label><div className="ft-quick-actions"><button type="button" className="ft-consult" disabled={busy||lookupBusy} onClick={()=>consultCustomer(false)}>{lookupBusy?'Consultando…':'Consultar cadastro'}</button>{draft.consultaCadastral&&<button type="button" className="secondary" disabled={busy||lookupBusy} onClick={()=>consultCustomer(true)}>Atualizar na API</button>}</div>{lookupStatus&&<p role="status">{lookupStatus}</p>}{draft.consultaCadastral?.consultadoEm&&<small>Fonte: CNPJ.ws · {new Date(draft.consultaCadastral.consultadoEm).toLocaleDateString('pt-BR')}</small>}</div>}
    <fieldset disabled={lookupBusy||busy} className="ft-customer-fieldset">
    {kind==='clientes'&&<label>Limite de crédito (R$)<input type="number" min="0" step="0.01" inputMode="decimal" onFocus={e=>e.target.select()} value={draft.limiteCredito??DEFAULT_CUSTOMER_CREDIT} onChange={e=>setValue('limiteCredito',e.target.value)}/></label>}
    {kind==='clientes'&&<label>Prazo padrão negociado (dias)<input list="quick-customer-terms" maxLength={80} value={draft.condicaoPagamento??customerDefaultTerm(draft)} placeholder="7/14/21/28" onFocus={e=>e.target.select()} onChange={e=>setValue('condicaoPagamento',e.target.value)}/><datalist id="quick-customer-terms">{availableTerms.map(t=><option key={t} value={t}/>)}</datalist></label>}
    <div className="ft-quick-grid">
     {(kind==='produtos'?productFields(fields.produtos,draft):fields[kind]||[]).filter(([key])=>kind!=='clientes'||['nome','razaoSocial','nomeFantasia','inscricaoEstadual','situacaoCadastral','regimeTributario'].includes(key)).map(([key,label,type])=><label key={key}>{label}<input type={type||'text'} placeholder={key==='palletQtd'&&unitsPerPallet(draft)?'Automático · '+unitsPerPallet(draft):undefined} value={key==='precoTabela'&&kind==='produtos'?(draft[key]??DEFAULT_SALE_TABLE):fieldValue(draft,key)} step={type==='number'?'any':undefined} onChange={e=>setValue(key,e.target.value)}/></label>)}
     <label>Cadastro ativo<select value={draft.ativo===false?'nao':'sim'} onChange={e=>setValue('ativo',e.target.value==='sim')}><option value="sim">Sim</option><option value="nao">Não</option></select></label>
     {kind==='clientes'&&<label>UF<select value={draft.uf||''} onChange={e=>setValue('uf',e.target.value)}><option value="">Selecione</option>{CUSTOMER_UFS.map(uf=><option key={uf}>{uf}</option>)}</select></label>}
     {kind==='fornecedores'&&<>
      <label>Frete CIF ou FOB<select value={draft.modalidadeFrete||''} onChange={e=>setValue('modalidadeFrete',e.target.value)}><option value="">Selecione</option><option value="CIF">CIF</option><option value="FOB">FOB</option></select></label>
      <label>Condição de paletes<select value={draft.condicaoPaletes||''} onChange={e=>setValue('condicaoPaletes',e.target.value)}><option value="">Selecione</option>{SUPPLIER_PALLET_OPTIONS.map(o=><option value={o.value} key={o.value}>{o.label}</option>)}</select></label>
     </>}
    </div>
    {kind==='clientes'&&[
     ['Endereço',['cep','logradouro','numero','complemento','bairro','cidade','linkLocalizacao']],
     ['Contatos',['telefone','whatsapp','email','website','contatoResponsavel']],
     ['Dados fiscais complementares',['optanteSimples','fonteCadastro','dataAbertura','capitalSocial','atividadePrincipal','representanteLegal','cpfRepresentante']],
     ['Observações',['observacoes']]
    ].map(([section,keys])=><details key={section} className="ft-customer-section"><summary>{section}</summary><div className="ft-quick-grid">{fields.clientes.filter(([key])=>keys.includes(key)).map(([key,label,type])=><label key={key}>{label}<input type={type||'text'} step={type==='number'?'any':undefined} value={fieldValue(draft,key)} onChange={e=>setValue(key,e.target.value)}/></label>)}</div></details>)}
    {kind==='fornecedores'&&<>
      <fieldset className="ow-supplier-section">
       <legend>Expedições / locais de carregamento</legend>
       <p>Marque as unidades de retirada deste fornecedor. O pedido mostrará somente as unidades vinculadas.</p>
       <div className="ft-supplier-due-grid" role="group" aria-label="Expedições vinculadas">
        {activeLocations.map(l=><label key={l.id} className="ft-supplier-due-choice"><input type="checkbox" checked={linkedLocations.includes(l.id)} onChange={()=>toggleLocation(l.id)}/><span>{l.nome}</span></label>)}
       </div>
       <label>Local de carregamento padrão<select value={draft.localCarregamentoPadrao||''} onChange={e=>setValue('localCarregamentoPadrao',e.target.value)}>
        <option value="">Selecionar no pedido</option>
        {linkedOptions.map(l=><option key={l.id} value={l.nome}>{l.nome}</option>)}
       </select></label>
       {!linkedOptions.length&&<p role="status">Marque as expedições disponíveis antes de escolher o local padrão.</p>}
      </fieldset>
      <SupplierBuyerCodes supplier={draft} units={data.unidades||[]} onChange={setDraft}/>
      <SupplierPaymentPreferences key={recordId||'novo'} catalogState={data} supplier={draft} registered={selected} onChange={setDraft} onRegisterTerm={onRegisterTerm?registerSupplierTerm:undefined} onChooseTerm={request.forForm==='fornecedor'||request.forForm==='ordem'?term=>onChooseTerm?.(selected?.id,term):undefined}/>
      <SupplierProductCatalog supplier={draft} catalogState={data} onChange={setDraft}/>
    </>}
    {kind==='clientes'&&<details className="ft-customer-section"><summary>Produtos e preços negociados</summary><fieldset className="ow-supplier-section">
     {saleProducts.map(product=>{
      const rule=(data.precosClientes||[]).find(p=>p.clienteId===recordId&&p.produtoId===product.id&&p.ativo!==false);
      const pct=discounts[product.id]??rule?.descontoPct??draft.descontoPadraoPct??DEFAULT_CUSTOMER_DISCOUNT;
      const table=Number(product.precoTabela??DEFAULT_SALE_TABLE);
      const fixed=negotiatedPrices[product.id]??(product.id in discounts?null:rule?.precoFinal);
      return <div key={product.id}><strong>{product.nome}</strong>
       <p>Tabela {table.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</p>
       <label>Desconto (%)<input type="number" min="0" max="100" step="0.01" value={pct} onFocus={e=>e.target.select()} onChange={e=>{
        setDiscounts({...discounts,[product.id]:e.target.value});
        setNegotiatedPrices(old=>{const next={...old};delete next[product.id];return next;});
       }}/></label>
       <label>Preço unitário (R$)<input inputMode="decimal" value={fixed??(validDiscount(pct)?discountedPrice(table,pct).toFixed(2).replace('.',','):'')} onFocus={e=>e.target.select()} onChange={e=>{
        setNegotiatedPrices({...negotiatedPrices,[product.id]:e.target.value});
        setDiscounts(old=>{const next={...old};delete next[product.id];return next;});
       }}/></label></div>;
     })}
    </fieldset></details>}
    {kind==='clientes'&&<details className="ft-customer-section"><summary>Condições de pagamento negociadas</summary><fieldset className="ow-supplier-section">
     <p>Marque apenas os prazos acordados com este cliente. Cada combinação é uma condição completa.</p>
     <div className="ft-supplier-due-grid" role="group" aria-label="Prazos negociados do cliente">{availableTerms.map(term=><label className="ft-supplier-due-choice" key={term}><input type="checkbox" checked={customerTerms.includes(term)} onChange={()=>toggleCustomerTerm(term)}/><span>{term}</span></label>)}</div>
     <label>Outros prazos (dias)<input value={customTerm} onChange={e=>{setCustomTerm(e.target.value);setTermError('');}} placeholder="Ex.: 7,14,21" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addCustomerTerm();}}}/></label>
     <button type="button" className="secondary" disabled={!customTerm.trim()} onClick={addCustomerTerm}>+ Incluir condição negociada</button>
     {termError&&<p role="alert">{termError}</p>}
     <p>Formas de recebimento negociadas (opcional)</p>
     <div className="ft-supplier-due-grid">{CLIENT_PAYMENT_METHODS.map(method=><label className="ft-supplier-due-choice" key={method}><input type="checkbox" checked={(draft.formasPagamentoNegociadas||[]).includes(method)} onChange={()=>setDraft(row=>{const current=row.formasPagamentoNegociadas||[];return {...row,formasPagamentoNegociadas:current.includes(method)?current.filter(x=>x!==method):[...current,method]};})}/><span>{method}</span></label>)}</div>
    </fieldset></details>}
    </fieldset>
    {error&&<p className="ft-quick-error" role="alert">{error}</p>}
    <div className="ft-quick-actions"><button type="submit" className="ft-registry-save" disabled={busy||lookupBusy}>{busy?'Gravando…':'Salvar e voltar ao pedido'}</button><button type="button" className="secondary" disabled={busy} onClick={()=>recordId?(setEditing(false),setError('')):onClose()}>Cancelar</button></div>
   </form>}
   {!editing&&<div className="ft-quick-actions"><button type="button" className="secondary" onClick={create}>+ Novo {labels[kind]}</button></div>}
  </section>
 </div>;
}
