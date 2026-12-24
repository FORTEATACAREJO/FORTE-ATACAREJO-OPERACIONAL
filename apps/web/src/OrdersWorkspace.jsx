import {discountedPrice,validDiscount,PRICE_DRAFT_VERSION,recoverDraftPrices} from './customer-pricing.mjs';
import {isOwnWarehouseDestination} from '../../../supabase/functions/orders-workflow/warehouse-invoice-cost.mjs';
export {isOwnWarehouseDestination};
import {INTERNAL_OS_CANCELLED} from '../../../supabase/functions/orders-workflow/internal-os-cancellation.mjs';
import {parseMoneyInput} from './financial.js';
import {buildPedidosFTDossier} from './pedidos-ft-model.mjs';
import {assembleOSPrintPDF,cashReceiptPDF,CLIENT_BILLING_ACCEPT,prepareBillingFile} from './pedidos-ft-internal-package.mjs';
import {searchCentralCustomers} from './CentralCustomers.jsx';
import {centralCustomerDraft,customerDocumentDigits} from './central-customer.js';
import {customerAddressError} from './customer-address.js';
import {ciplanPortalBuyer,ciplanPortalFreight,ciplanPortalItems,ciplanPortalPayment} from '../../../supabase/functions/gmail-central/ciplan-portal.mjs';
import {supplierInvoiceValueDifference,supplierInvoiceValueWarning} from '../../../supabase/functions/gmail-central/supplier-invoice-preview.mjs';
import {officialNumberConflict} from '../../../supabase/functions/orders-workflow/official-number.mjs';
import {GESTAO_NAME} from './gestao-brand.js';
import {ordersForUnit} from './orders-unit-scope.mjs';
import {operationalRules} from '../../../supabase/functions/orders-workflow/operational-rules.mjs';
import FtActionIcon from './FtActionIcon.jsx';
import {customerRegisteredTerms,customerDefaultTerm,customerTermText,DEFAULT_CUSTOMER_TERM} from './supplier-terms-selection.mjs';
import {loadSaleProducts,validatePlannedDistribution,belongsToLoad,countsForDistribution} from '../../../supabase/functions/orders-workflow/load-sale-products.mjs';
import {supplierBuyerCode} from '../../../supabase/functions/orders-workflow/supplier-buyer-codes.mjs';
import {useForteViewState,useForteTabs,useForteLayer} from './use-forte-navigation.js';
import {getFile,openFile} from './fileStore';
import {purchaseSeed} from './operation-sheet-model.mjs';
import {SALE_PAYMENT_METHODS,terminalSale} from '../../../supabase/functions/orders-workflow/operation-sheet.mjs';
import {supplierPalletRule} from './supplier-pallet-preferences.mjs';
import {supplierFreightMode} from '../../../supabase/functions/orders-workflow/supplier-freight-mode.mjs';
import {commercialDraft} from '../../../supabase/functions/orders-workflow/commercial-draft.mjs';
import {votorantimBuyerCnpj,buyerAllowedForSupplier,requiredVotorantimUnit} from '../../../supabase/functions/orders-workflow/votorantim-buyer.mjs';
import {workflowCapacityCheck,capacityMessage} from '../../../supabase/functions/orders-workflow/capacity.mjs';
import {useId,useRef,useState,useEffect} from 'react';
import {supabase,getAuthContext} from './supabase';
import {hashBlob,importSupplierDocuments,readCustomerBillingDocument,searchCustomerBillingDocuments} from './gmail';
import {requiresCashReceipt,paymentInputs} from '../../../supabase/functions/orders-workflow/payment-conference.mjs';
import {SUPPLIER_INVOICE_TYPES,loadingRevision,loadingStagePending,pendingOSStage} from '../../../supabase/functions/orders-workflow/os-stages.mjs';
import {resolveSupplierIntake} from '../../../supabase/functions/gmail-central/supplier-intake.mjs';
import {DEFAULT_SUPPLIER_PURCHASE_TERM,paymentDays} from '../../../supabase/functions/orders-workflow/supplier-payment-terms.mjs';
import {PALLETS,norm,isResaleProduct,supplierProducts,supplierTerms,supplierCost,supplierLocationPrices,supplierExpeditions,palletQuantity,salePrice} from '../../../supabase/functions/orders-workflow/domain.mjs';
import {PURCHASE_MODES,searchKey,filterOrders,canEditPurchase,palletReleaseNeeded} from '../../../supabase/functions/orders-workflow/complements.mjs';
import './orders-workspace.css';
import PedidosFTQuickRegistry from './PedidosFTQuickRegistry.jsx';
import PedidosFT,{BillingSaleDocuments,LoadAttachment} from './PedidosFT.jsx';
import {SalePaymentFields} from './SaleEditor.jsx';
import {OperationIcon,OperationStatusTabs,operationStatus} from './PedidosFTLoadPanel.jsx';
import {customerDisplayName,customerSearchText,customerMatchPriority} from './customer-search.mjs';
import {driverOptionsFrom,isDriverSelectable,isDriverDraftSelectable,driverRegistrationWarnings,hasMissingSupplierTransport,supplierTransportDiffers,linkedTransportDiffers} from './pedidos-ft-drivers.mjs';
import {activeVehicleForDriver,linkedVehicleForRegistration} from './frota-vinculos.mjs';
import {BusinessDocumentSend,CustomerQuote,ReviewedPDFSend,SupplierSendPicker,OrderMirror,SalesOperations,CommunicationsPanel,LoadReportButton} from './OrderOperations';
import {purchaseReport,sharedLoadPreviewReport} from './orders-reports';
import {phone,purchaseSnapshot,supplierOrderWithoutDriver} from '../../../supabase/functions/orders-workflow/communications.mjs';
import {driverOrderSnapshot} from '../../../supabase/functions/orders-workflow/driver-dispatch.mjs';
import {internalPurchaseSnapshot} from '../../../supabase/functions/order-communications/order-document.mjs';

const money=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const br=v=>v?new Date(v.length===10?v+'T12:00:00':v).toLocaleString('pt-BR'):'—';
const blankItem=()=>({marca:'',produtoId:'',qtd:'',custoUnitario:'',precoUnitario:''});
const blank=()=>({unidadeId:'',fornecedorId:'',motoristaId:'',origem:'',destino:'',destinoTipo:'GALPÃO',modalidadeFrete:'',modalidadeCompra:'PADRAO',palletQuantidadeAjustada:'',justificativaPallets:'',pagamento:'',regraPallets:PALLETS[1],palletQuantidade:0,nfPalletsAplica:false,itens:[blankItem()],numeroPedidoFornecedor:'',dataCarregamento:new Date().toISOString().slice(0,10),fretePorTon:'',evidencia:''});
const docBy=(data,categoria,cargaId,compraFornecedorId)=>[...(data.documentos||[])].reverse().find(d=>d.categoria===categoria&&(cargaId?d.cargaId===cargaId:d.compraFornecedorId===compraFornecedorId));
function purchaseCustomerIds(form){
 return form.clientesDestinoIds??[form.clienteDestinoId||form.clienteDestino?.id].filter(Boolean);
}
function purchaseWithCustomer(form,customer,append=false){
 const ids=purchaseCustomerIds(form);
 if(append&&customer&&ids.length){
  return ids.includes(customer.id)?form:{...form,clientesDestinoIds:[...ids,customer.id]};
 }
 if(!customer)return {...form,clienteDestino:null,clienteDestinoId:'',clientesDestinoIds:[],destino:''};
  const nome=customerDisplayName(customer);
  const street=customer.logradouro?[customer.logradouro,customer.numero,customer.complemento,customer.bairro].filter(Boolean).join(', '):customer.endereco;
  const address=[street,[customer.cidade,customer.uf].filter(Boolean).join('/')].filter(Boolean).join(' — ');
  return {...form,clienteDestino:{id:customer.id,nome},clienteDestinoId:customer.id,clientesDestinoIds:[customer.id,...ids.slice(1).filter(id=>id!==customer.id)],destino:[nome,address].filter(Boolean).join(' — ')};
 }
export function fiscalUnitCosts(fiscal){
 const totals=new Map();
 for(const {produtoId,qtd,totalFiscalCentavos} of fiscal?.itens||[]){
  if(!produtoId||!Number.isFinite(qtd)||qtd<=0||!Number.isSafeInteger(totalFiscalCentavos)||totalFiscalCentavos<0)continue;
  const previous=totals.get(produtoId)||{quantity:0,cents:0};
  totals.set(produtoId,{quantity:previous.quantity+qtd,cents:previous.cents+totalFiscalCentavos});
 }
 return new Map([...totals].map(([id,{quantity,cents}])=>[id,Number((cents/100/quantity).toFixed(6))]));
}

function purchaseTablePrice(item,product){
 const override=Number(item.precoTabelaOS);
 const table=Number(product?.precoTabela);
 if(Number.isFinite(override)&&override>0)return override;
 return Number.isFinite(table)&&table>0?table:null;
}
function OrderDiscount({data,productId,loadId,items,price,editable,onPrice}){
 const [draft,setDraft]=useState(null);
 const product=(data.produtos||[]).find(p=>p.id===productId);
 const load=loadId&&(data.cargas||[]).find(c=>c.id===loadId);
 const order=load&&(data.comprasFornecedor||[]).find(p=>load.compraFornecedorId?p.id===load.compraFornecedorId&&(!p.cargaId||p.cargaId===load.id):p.cargaId===load.id);
 const item=(items??order?.itens??[]).find(i=>i.produtoId===productId);
 const table=purchaseTablePrice(item||{},product);
 if(!table)return null;
 const current=price!==''&&price!=null&&Number(price)<=table?Number(((1-Number(price)/table)*100).toFixed(2)):'';
 return <label>Desconto nesta venda (%)<input type="number" min="0" max="99.99" step="0.01" inputMode="decimal" readOnly={!editable}
  value={draft??current} onFocus={e=>e.target.select()} onBlur={()=>setDraft(null)}
  onChange={e=>{const v=e.target.value;setDraft(v);if(validDiscount(v)&&Number(v)<100)onPrice(discountedPrice(table,v));}}/>
  <small>Tabela {money(table)} · só nesta venda</small></label>;
}

function TablePriceStatus({price}){
 return price===null?<span className="ow-blocking-note">Preço de tabela não cadastrado</span>:
  <span>Preço de tabela: {money(price)} por saco</span>;
}

function PurchaseTablePriceInput({index,item,product,canEdit,onChange}){
 const price=purchaseTablePrice(item,product);
 return <div>
  <Input label={'Preço de tabela '+(index+1)} type="number" min="0.01" step="0.01" readOnly={!canEdit}
   value={canEdit&&item.precoTabelaOS===''?'':price??''}
   placeholder={price===null?'Não cadastrado':String(price)} onChange={canEdit?onChange:undefined}/>
  {item.produtoId&&<small><TablePriceStatus price={price}/></small>}
  {canEdit&&Number(item.precoTabelaOS)>0&&Number(product?.precoTabela)>0&&Number(item.precoTabelaOS)!==Number(product.precoTabela)&&
   <button type="button" className="secondary" onClick={()=>onChange(undefined)}>Usar tabela do cadastro · {money(product.precoTabela)}</button>}
 </div>;
}

function registeredCustomerPayment(customer){
 const terms=customerRegisteredTerms(customer||{});
 const methods=Array.isArray(customer?.formasPagamentoNegociadas)?
  SALE_PAYMENT_METHODS.filter(method=>customer.formasPagamentoNegociadas.some(value=>norm(value)===norm(method))):[];
 const preferred=SALE_PAYMENT_METHODS.find(method=>norm(method)===norm(customer?.formaPagamentoPadrao));
 return {
  condicaoPagamento:customer?customerDefaultTerm(customer):'',
  formaPagamento:preferred&&(!methods.length||methods.includes(preferred))?preferred:methods.length===1?methods[0]:'',
  terms,methods:methods.length?methods:SALE_PAYMENT_METHODS
 };
}

function CustomerTermInput({label,customer,value,onChange,fallback=[]}){
 const id=useId();
 const terms=[...new Set([customerDefaultTerm(customer),DEFAULT_CUSTOMER_TERM,...registeredCustomerPayment(customer).terms,...fallback].filter(Boolean).map(customerTermText))];
 return <>
  <div><Input label={label} list={id} maxLength={80} value={value} placeholder="7/14/21/28" onFocus={e=>e.target.select()} onBlur={e=>{const next=customerTermText(e.target.value);if(next!==value)onChange(next);}} onChange={onChange}/><small>Prazo em dias · altere só nesta venda. Ex. 10 ou 7/14/21.</small></div>
  {terms.length>0&&<datalist id={id}>{terms.map(term=><option key={term} value={term}/>)}</datalist>}
 </>;
}

function implantationSaleDraft(data,form,clienteId){
 const customer=(data.clientes||[]).find(row=>row.id===clienteId);
 const load=(data.cargas||[]).find(row=>row.id===form.cargaId||form.id&&row.compraFornecedorId===form.id);
 const sales=load?(data.vendas||[]).filter(row=>belongsToLoad(row,load)&&countsForDistribution(row)):[];
 const recorded=sales.filter(row=>row.clienteId===clienteId);
 const seller=recorded[0]?.vendedorId||customer?.vendedorResponsavelId||form.vendedorId||'';
 const draft=form.fichasVenda?.[clienteId];
 const payment=registeredCustomerPayment(customer);
 const lines=(form.distribuicaoPlanejada||[]).filter(row=>row.clienteId===clienteId&&form.itens.some(item=>item.produtoId===row.produtoId));
 return {
  clienteId,customer,recorded,lines,
  vendedorId:draft?.vendedorId??seller,
  destino:draft?.destino??(customer?.endereco||[customer?.logradouro,customer?.numero,customer?.bairro,customer?.cidade,customer?.uf].filter(Boolean).join(', ')),
  formaPagamento:draft?.formaPagamento??payment.formaPagamento,
  condicaoPagamento:draft?.condicaoPagamento??payment.condicaoPagamento,
 };
}

const paymentAttachmentTypes=[
 ['BOLETO CLIENTE','Boleto do cliente'],
 ['COMPROVANTE PAGAMENTO CLIENTE','Comprovante (Pix ou outro pagamento)'],
];

function PendingPaymentAttachments({entries,onAdd,onRemove}){
 return <div className="ow-payment-attachments">
  <b>Anexos de pagamento (opcional)</b>
  <p className="ow-hint">Os arquivos selecionados serão anexados ao gravar. Você também pode anexar depois.</p>
  {paymentAttachmentTypes.map(([categoria,label])=><label key={categoria} className="ow-upload">{label}
   <input type="file" multiple accept={CLIENT_BILLING_ACCEPT} onChange={e=>{
    const files=Array.from(e.currentTarget.files||[]);
    e.currentTarget.value='';
    if(files.length)onAdd(categoria,files);
   }}/>
  </label>)}
  {!!entries.length&&<ul>{entries.map(entry=><li key={entry.key}>
   {entry.file.name} · {paymentAttachmentTypes.find(([type])=>type===entry.categoria)?.[1]}
   {' '}<button type="button" className="secondary" onClick={()=>onRemove(entry.key)} aria-label={'Remover '+entry.file.name}>Remover</button>
  </li>)}</ul>}
 </div>;
}

function PlannedCustomerDistribution({form,set,data,ids,canEditPrice,renderPaymentAttachments}){
 const catalog=data.produtos||[];
 const products=[...new Map(form.itens.filter(item=>item.produtoId).map(item=>{
  const product=catalog.find(row=>row.id===item.produtoId);
  return [item.produtoId,{...item,produto:product?.nome||item.produto||'Produto a identificar'}];
 })).values()];
 if(!ids.length)return null;
 function changeCustomer(id,fields){
  set({...form,fichasVenda:{...form.fichasVenda,[id]:{...form.fichasVenda?.[id],...fields}}});
 }
 function changeLine(id,produtoId,fields){
  const plan=form.distribuicaoPlanejada||[];
  const current=plan.find(row=>row.clienteId===id&&row.produtoId===produtoId);
  const next={clienteId:id,produtoId,qtd:'',...current,...fields};
  set({...form,distribuicaoPlanejada:[...plan.filter(row=>row!==current),next]});
 }
 return <section className="ow-record" aria-label="Vendas por cliente">
  <h4>Vendas por cliente</h4>
  <p>Preencha as fichas e inclua quantos clientes precisar. O botão Gravar da OS salva as vendas juntas.</p>
  {ids.map(id=>{
   const draft=implantationSaleDraft(data,form,id);
   const {customer,recorded,lines}=draft;
   const available=products.filter(product=>!lines.some(row=>row.produtoId===product.produtoId));
   const {methods}=registeredCustomerPayment(customer);
   return <fieldset key={id} className="ow-record">
    <legend>{customerDisplayName(customer)||'Cliente vinculado'}</legend>
    {recorded.length?<ul>{recorded.map(row=><li key={row.id}>{row.produto} · {row.qtd} sacos · {money(row.precoUnitario)} por saco · {row.formaPagamento} · {row.condicaoPagamento}</li>)}</ul>:<>
     <div className="ow-grid">
      <label>Forma de pagamento<select value={draft.formaPagamento} onChange={e=>changeCustomer(id,{formaPagamento:e.target.value})}>
       <option value="">Selecione...</option>{methods.map(method=><option key={method}>{method}</option>)}
      </select></label>
      <CustomerTermInput label="Prazo do cliente" customer={customer} value={draft.condicaoPagamento}
       onChange={condicaoPagamento=>changeCustomer(id,{condicaoPagamento})}/>
      <Input label="Endereço / obra do cliente" value={draft.destino} onChange={destino=>changeCustomer(id,{destino})}/>
      {(data.usuarios||[]).some(user=>user.id===draft.vendedorId&&user.ativo!==false)?
       <p>Vendedor: {(data.usuarios||[]).find(user=>user.id===draft.vendedorId)?.nome}</p>:
       <SearchSelect label="Vendedor da venda" value="" options={(data.usuarios||[]).filter(user=>user.ativo!==false).map(user=>({value:user.id,label:user.nome}))}
        onChange={vendedorId=>changeCustomer(id,{vendedorId})}/>}
     </div>
     {products.filter(product=>lines.some(row=>row.produtoId===product.produtoId)).map(product=>{
      const line=lines.find(row=>row.produtoId===product.produtoId);
      const price=salePrice(data,id,product.produtoId,form.cargaId,form.itens);
      return <div key={product.produtoId} className="ow-record">
       <b>{product.produto}</b>
       <div className="ow-grid">
        <Input label={'Sacos de '+product.produto} type="number" min="1" step="1" value={line.qtd} onChange={qtd=>changeLine(id,product.produtoId,{qtd})}/>
        <OrderDiscount data={data} productId={product.produtoId} loadId={form.cargaId} items={form.itens} price={(canEditPrice?line.precoUnitario:undefined)??price} editable={canEditPrice} onPrice={precoUnitario=>changeLine(id,product.produtoId,{precoUnitario})}/>
        <Input label={'Preço de venda ao cliente (R$/saco) · '+product.produto} type="number" min="0.01" step="0.01" readOnly={!canEditPrice}
         value={(canEditPrice?line.precoUnitario:undefined)??(price>0?price:'')}
         onChange={precoUnitario=>changeLine(id,product.produtoId,{precoUnitario})}/>
       </div>
       {!(Number(line.precoUnitario??price)>0)&&<small className="ow-blocking-note">Preço de venda sem valor no cadastro.</small>}
       <button type="button" className="secondary" onClick={()=>set({...form,distribuicaoPlanejada:(form.distribuicaoPlanejada||[]).filter(row=>row!==line)})}>Remover {product.produto}</button>
      </div>;
     })}
     {available.length>0&&<label>Adicionar produto<select value="" onChange={e=>{if(e.target.value)changeLine(id,e.target.value,{});}}>
      <option value="">Selecione um produto da OS</option>{available.map(product=><option key={product.produtoId} value={product.produtoId}>{product.produto}</option>)}
     </select></label>}
     {!products.length&&<p>Inclua os produtos da compra na seção Produtos para distribuir a carga.</p>}
    </>}
    {renderPaymentAttachments?.(id,recorded)}
   </fieldset>;
  })}
  <ul>{products.map(product=>{
   const total=form.itens.filter(item=>item.produtoId===product.produtoId).reduce((sum,item)=>sum+Number(item.qtd||0),0);
   const allocated=ids.reduce((sum,id)=>{
    const draft=implantationSaleDraft(data,form,id);
    const rows=draft.recorded.length?draft.recorded:draft.lines;
    return sum+rows.filter(row=>row.produtoId===product.produtoId).reduce((qty,row)=>qty+Number(row.qtd||0),0);
   },0);
   return <li key={product.produtoId} className={allocated>total?'ow-blocking-note':undefined}>{product.produto} · {allocated} de {total} sacos · {allocated>total?'Excesso: '+(allocated-total):'Saldo: '+(total-allocated)}</li>;
  })}</ul>
 </section>;
}
function plannedSaleItems(state,load,clienteId){
 if(!load||!clienteId)return [];
 const products=loadSaleProducts(state,load.id);
 return (load.distribuicaoPlanejada||[]).filter(row=>row.clienteId===clienteId).flatMap(row=>{
  const product=products.find(item=>item.id===row.produtoId);
  if(!product)return [];
  const sold=(state.vendas||[]).filter(sale=>sale.produtoId===row.produtoId&&sale.clienteId===clienteId&&belongsToLoad(sale,load)&&countsForDistribution(sale))
   .reduce((sum,sale)=>sum+Number(sale.qtd||0),0);
  const qtd=Math.min(Number(row.qtd)-sold,product.saldoNaCarga);
  return qtd>0?[{...blankItem(),produtoId:product.id,marca:product.marca,qtd,precoUnitario:salePrice(state,clienteId,product.id,load.id)}]:[];
 });
}

function PurchaseDestination({form,set,units=[],routes=[],customers=[],data,canEditPrice,empresaId,explicit=false,blocked=false,implantation=false,renderPaymentAttachments,onUseCentralCustomer,onCreateCustomer}){
 const [addingCustomer,setAddingCustomer]=useState(false);
 const warehouses=[...new Set(units.filter(u=>u.ativo!==false&&u.nome).map(u=>u.nome))];
 const buyer=units.find(u=>u.id===form.unidadeId);
 const registered=warehouses.includes(form.destino);
 const choice=form.destinoTipo==='VENDA DIRETA'?'direct':form.destinoOutro?'custom':explicit&&!form.destinoEstoqueUnidadeId&&form.destinoTipo!=='GALPÃO'?'':
  registered?'warehouse:'+form.destino:form.destino&&form.destino!=='A DEFINIR'?'custom':buyer&&!explicit?'warehouse:'+buyer.nome:'';

 function choose(value){
  setAddingCustomer(false);
  const next={...form,clienteDestino:null,clienteDestinoId:'',clientesDestinoIds:[]};
  if(value.startsWith('warehouse:'))set({...next,destinoTipo:'GALPÃO',destino:value.slice(10),destinoEstoqueUnidadeId:units.find(u=>u.ativo!==false&&u.nome===value.slice(10))?.id||'',destinoOutro:false});
  else if(value==='direct')set({...next,destinoTipo:'VENDA DIRETA',destino:'',destinoEstoqueUnidadeId:'',destinoOutro:false});
  else set({...next,destinoTipo:explicit?'A DEFINIR':'GALPÃO',destino:'',destinoEstoqueUnidadeId:'',destinoOutro:value==='custom'});
 }
 const ids=purchaseCustomerIds(form);
 const selected=form.clienteDestino||customers.find(customer=>customer.id===ids[0]);
 const additionalIds=ids.slice(1);
 function selectFirstCustomer(customer){
  if(customer){set(purchaseWithCustomer(form,customer));return;}
  const next=customers.find(row=>row.id===additionalIds[0]);
  set(purchaseWithCustomer(form,next));
 }
 function addCustomer(customer){
  if(!customer)return;
  set(purchaseWithCustomer(form,customer,true));
  setAddingCustomer(false);
 }
 const destinationCustomers=selected&&!customers.some(customer=>customer.id===selected.id)?[...customers,selected]:customers;
 return <div className="ow-destination"><label>Destino<select aria-label="Destino" aria-invalid={blocked&&!choice||undefined} value={choice} onChange={e=>choose(e.target.value)}><option value="">{explicit?'A definir':'Selecione...'}</option>{warehouses.map(name=><option key={name} value={'warehouse:'+name}>{explicit?'Própria empresa — ':''}{name}{name===buyer?.nome?' — unidade compradora':''}</option>)}<option value="direct">Venda direta — cliente / obra</option><option value="custom">Outro endereço</option></select></label>
 {explicit&&choice.startsWith('warehouse:')&&<p className="ow-hint">A entrada no estoque de vendas é confirmada no desktop, pela OS.</p>}
 {choice==='direct'&&(implantation||!form.destinacaoExclusiva)&&<>
  <SaleCustomerSearch label={implantation?'Cliente do pedido (opcional)':'Cliente de destino'} customers={destinationCustomers} empresaId={empresaId}
   value={selected?.id||''} onSelect={selectFirstCustomer} onSelectCentral={onUseCentralCustomer}/>
  {additionalIds.map(id=>{
   const customer=customers.find(row=>row.id===id);
   const name=customer?customerDisplayName(customer):'Cliente vinculado';
   return <div className="ow-quick-tools" key={id}>
    <span>{name}</span>
    <button type="button" className="secondary" aria-label={'Remover '+name}
     onClick={()=>set({...form,clientesDestinoIds:ids.filter(value=>value!==id),distribuicaoPlanejada:(form.distribuicaoPlanejada||[]).filter(row=>row.clienteId!==id)})}>Remover</button>
   </div>;
  })}
  {implantation&&<PlannedCustomerDistribution form={form} set={set} data={data} ids={ids} canEditPrice={canEditPrice} renderPaymentAttachments={renderPaymentAttachments}/>}
  {addingCustomer&&<SaleCustomerSearch label="Outro cliente do pedido"
   customers={customers} excludedIds={ids} empresaId={empresaId} value="" onSelect={addCustomer}
   onSelectCentral={onUseCentralCustomer?async row=>{await onUseCentralCustomer(row,true);setAddingCustomer(false);}:undefined}/>}
  {ids.length>0&&!addingCustomer&&<button type="button" className="secondary" onClick={()=>setAddingCustomer(true)}>Incluir outro cliente</button>}
  {onCreateCustomer&&<button className="secondary" type="button" onClick={()=>onCreateCustomer(ids.length>0)}>Cadastrar cliente no pedido</button>}
 </>}
 {(choice==='direct'||choice==='custom')&&<Input label="Destino / endereço" aria-invalid={blocked||undefined} value={form.destino}
  list={choice==='custom'?'ow-purchase-destination':undefined} onChange={destino=>set({...form,destino})}/>}
 {choice==='custom'&&<datalist id="ow-purchase-destination">{routes.filter(r=>r.ativo!==false&&(r.destino||r.nome)).map((r,i)=><option key={r.id||i} value={r.destino||r.nome}/>)}</datalist>}
 </div>;
}
function SearchSelect({label,value,onChange,options,placeholder='Selecione...',searchable=true,extraMatches=[],searchStatus='',onSearchChange,searchPlaceholder,rank,invalid=false}){
 const [query,setQuery]=useState('');
 const term=searchKey(query);
 const matches=options.filter(option=>searchKey(option.search||option.label).includes(term));
 const results=[...matches,...extraMatches];
 if(rank&&term)results.sort((a,b)=>rank(a,term)-rank(b,term));
 const selected=options.find(option=>option.value===value&&!results.includes(option));
 const shown=rank&&term?(selected?[selected,...results]:results):options.filter(option=>option.value===value||matches.includes(option)).concat(extraMatches);
 function updateQuery(next){setQuery(next);onSearchChange?.(next);}
 function select(next){onChange(next);updateQuery('');}
 return <div className="ow-search"><label>{label}{searchable&&<input aria-label={'Pesquisar '+label}
  placeholder={searchPlaceholder||'Pesquisar '+label.toLowerCase()} value={query} onChange={event=>updateQuery(event.target.value)}/>}
  <select aria-label={label} aria-invalid={invalid||undefined} value={value||''} onChange={event=>select(event.target.value)}><option value="">{placeholder}</option>
   {shown.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>
  {query.trim()&&<div className="ow-matches" aria-label={'Resultados de '+label}>
   {results.map(option=><button type="button" className="secondary" key={option.value}
    onClick={()=>select(option.value)}>{option.label}</button>)}
   {searchStatus?<small role="status">{searchStatus}</small>:!results.length&&<small>Nenhum resultado encontrado.</small>}
  </div>}
 </div>;
}
function LoadSaleLink({options,busy,onLink}){
 const [saleId,setSaleId]=useState('');
 const selected=options.find(option=>option.value===saleId);
 if(!options.length)return null;
 return <details className="ow-sale-link">
  <summary>Vincular venda avulsa</summary>
  <SearchSelect label="Venda sem OS" value={selected?.value||''} options={options} onChange={setSaleId} searchable={false} placeholder="Escolha uma venda"/>
  <button type="button" disabled={busy||!selected} onClick={()=>onLink(selected.value)}>Confirmar vínculo</button>
 </details>;
}
function SaleCustomerSearch({label='Cliente, fantasia ou CPF/CNPJ',customers,excludedIds=[],empresaId,value,onSelect,onSelectCentral}){
 const [query,setQuery]=useState('');
 const [result,setResult]=useState(null);
 const term=query.trim();
 const canSearch=Boolean(supabase&&empresaId&&onSelectCentral&&term.length>=3);
 useEffect(()=>{
  if(!canSearch)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const response=await searchCentralCustomers(supabase,empresaId,term,0,controller.signal,'',true);
    if(!controller.signal.aborted)setResult({term,rows:response.data||[],error:response.error});
   }catch(error){
    if(!controller.signal.aborted)setResult({term,error});
   }
  },250);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[canSearch,empresaId,term]);
 const current=result?.term===term?result:null;
 const documentFor=customer=>customerDocumentDigits(customer.documento||customer.cpf||customer.cnpj);
 const operationalDocuments=new Set(customers.map(documentFor).filter(Boolean));
 const central=canSearch?current?.rows||[]:[];
 const centralByDocument=new Map(central.map(row=>[documentFor(row),row]).filter(([doc])=>doc));
 const operational=customers.filter(customer=>customer.ativo!==false&&!excludedIds.includes(customer.id)).map(customer=>{
  const reference=centralByDocument.get(documentFor(customer));
  return reference?{...customer,nomeFantasia:customer.nomeFantasia||customer.nome_fantasia||customer.fantasia||reference.nome_fantasia,
   razaoSocial:customer.razaoSocial||customer.razao_social||reference.razao_social}:customer;
 });
 const extraMatches=central.filter(row=>value!=='cad-'+row.id&&!operationalDocuments.has(documentFor(row))&&
  !excludedIds.includes('cad-'+row.id)).map(row=>({
   value:'central:'+row.id,customer:row,
   label:[customerDisplayName(centralCustomerDraft(row)),[row.cidade,row.uf].filter(Boolean).join('/')].filter(Boolean).join(' — '),
 }));
 const options=operational.map(customer=>{
  const reference=centralByDocument.get(documentFor(customer));
  const centralFantasy=reference?.nome_fantasia;
  const localFantasy=customer.nomeFantasia||customer.nome_fantasia||customer.fantasia;
  const matchedCentralFantasy=searchKey(term)&&searchKey(centralFantasy).includes(searchKey(term));
  const display=matchedCentralFantasy&&searchKey(localFantasy)!==searchKey(centralFantasy)?
   {...customer,nomeFantasia:centralFantasy}:customer;
  return {value:customer.id,customer:display,label:customerDisplayName(display),
   search:[customerSearchText(customer),customerSearchText(reference)].join(' ')};
 });
 return <SearchSelect label={label} value={value} options={options} extraMatches={extraMatches}
  searchPlaceholder="Nome fantasia, razão social ou CPF/CNPJ" rank={(option,term)=>customerMatchPriority(option.customer,term)}
  searchStatus={canSearch?(current?.error?'Central indisponível. Altere a busca para tentar novamente.':!current?'Buscando na Central de Cadastros…':''):''}
  onSearchChange={next=>{setQuery(next);if(next.trim()!==term)setResult(null);}}
  onChange={id=>{
   const row=central.find(customer=>'central:'+customer.id===id);
   if(row)onSelectCentral(row);
   else onSelect(operational.find(customer=>customer.id===id));
  }}/>;
}
function Input({label,value,onChange,type='text',...props}){return <label>{label}<input aria-label={label} type={type} value={value??''} onChange={e=>onChange(e.target.value)} {...props}/></label>;}
async function pdf(order,data,driver=false,internal=false){purchaseReport(order,driver,{internal}).save((driver?(order.numeroOS||order.codigo||order.id):(order.numero||order.id))+(driver?'-ORDEM-CARREGAMENTO.pdf':internal?'-PEDIDO-COPIA-INTERNA.pdf':'-PEDIDO-FORNECEDOR.pdf'));}
function documentsForLoad(data,c,includeLegacy,dossier=buildPedidosFTDossier(data,c.id)){
 if(!dossier)return [];
 const scoped=dossier.documents;
 if(!includeLegacy)return scoped;
 const saleIds=new Set(dossier.sales.map(v=>v.id));
 const sharedGroups=new Set((data.vendas||[]).filter(v=>!saleIds.has(v.id)).map(v=>v.grupoPedidoId));
 const saleRefs=new Set(dossier.sales.flatMap(v=>[v.id,...(v.grupoPedidoId&&!sharedGroups.has(v.grupoPedidoId)?[v.grupoPedidoId]:[])]));
 return [...scoped,...(data.documentos||[]).filter(d=>!d.cargaId&&!d.compraFornecedorId&&
  saleRefs.has(d.vendaId)&&(d.vendaIds||[]).every(id=>saleRefs.has(id)))];
}

async function documentURL(d){const {data:r,error}=d.gmailSourceId?await supabase.functions.invoke('orders-workflow',{body:{action:'SUPPLIER_DOC_OPEN',documentoId:d.id}}):await supabase.storage.from(d.storageBucket||'forte-vendas-dossies').createSignedUrl(d.storagePath,60);if(error||r?.error||!r?.signedUrl)throw Error(r?.error||error?.message||'Arquivo indisponível.');return r.signedUrl;}
async function readPrintDocument(doc){
 if(!doc.storagePath&&!doc.gmailSourceId)return getFile(doc.fileId);
 const response=await fetch(await documentURL(doc),{cache:'no-store'});
 if(!response.ok)throw Error('Não foi possível baixar o documento original.');
 return response.blob();
}

export function PrintOSDocuments({data,load}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [url,setUrl]=useState('');
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);

 async function print(){
  const preview=window.open('','_blank');
  if(preview){
   preview.opener=null;
   preview.document.title='Documentação da OS';
   preview.document.body.textContent='Preparando documentação…';
  }
  setBusy(true);
  setError('');
  try{
   const dossier=buildPedidosFTDossier(data,load.id);
   const documents=documentsForLoad(data,load,true,dossier);
   const details=supabase?await supabase.functions.invoke('orders-workflow',{body:{action:'OS_PRINT_DETAILS',cargaId:load.id}})
    .then(({data,error})=>error?{}:data||{}).catch(()=>({})):{};
   const bytes=await assembleOSPrintPDF({...dossier,printDetails:details},documents,readPrintDocument);
   const pdfUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
   setUrl(pdfUrl);
   if(preview&&!preview.closed)preview.location.replace(pdfUrl);
   else if(!preview)window.location.assign(pdfUrl);
  }catch(error){
   preview?.close();
   setError(error.message);
  }finally{
   setBusy(false);
  }
 }

 return <div>
  <button type="button" className="secondary" disabled={busy} onClick={print}>
   {busy?'Preparando documentação…':'Imprimir documentação da OS'}
  </button>
  {error&&<p role="alert" className="ow-error">{error}</p>}
 </div>;
}

function CashReceiptForm({numeroOS,venda,documents,disabled,onSave}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(event){
  event.preventDefault();
  const form=event.currentTarget;
  const values=new FormData(form);
  setBusy(true);setError('');
  try{
   const proof=await prepareBillingFile(values.get('comprovante'));
   await onSave(proof,{valor:values.get('valor'),data:values.get('data')});
   form.reset();
  }catch(error){setError(error.message);}
  finally{setBusy(false);}
 }
 return <details className="ft-subsection">
  <summary>Recebimento em dinheiro · {venda.cliente} · {venda.numero}</summary>
  {documents.filter(doc=>doc.recebimentoDinheiro).map(doc=>{
   const receipt=doc.recebimentoDinheiro;
   return <p key={doc.id}><strong>{receipt.numero}</strong> · {(receipt.valorCentavos/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}
    {' '}<button type="button" className="secondary" onClick={()=>cashReceiptPDF(doc,numeroOS).save(receipt.numero+'.pdf')}>Baixar registro</button></p>;
  })}
  <form onSubmit={submit}>
   <fieldset disabled={disabled||busy}>
    <label>Valor recebido em dinheiro (R$)<input name="valor" type="number" inputMode="decimal" min="0.01" step="0.01" required/></label>
    <label>Data do recebimento<input name="data" type="date" required defaultValue={new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())}/></label>
    <label>Comprovante do recebimento<input name="comprovante" type="file" required accept={CLIENT_BILLING_ACCEPT}/></label>
    <button type="submit">{busy?'Gravando…':'Registrar dinheiro e anexar comprovante'}</button>
   </fieldset>
   {error&&<p role="alert" className="ow-error">{error}</p>}
  </form>
 </details>;
}

export default function OrdersWorkspace({data,onCommit,currentUser,initialTab='fornecedor',onNavigate,onBilling,onRefresh,embedded=false,standalone=false,onSaveRegistry,onManageUsers,focusCargaId='',saleIds=[],extraActions,homeLink,onOpenPurchases,dossierNavigation,directOrder=false,allowSaleAttachment=false,renderLoadAudit,initialPurchaseEdit=false,showScopedSupplier=false,operationStage='',initialSupplierIntakeId='',initialIntakeFiscal,onOpenImplantation,onImplantationPurchaseSaved,onCloseImplantationSale,initialSaleCustomerId='',editOSCorrections=false,returnStageName='',onFinishOSEdit}){
 const auth=getAuthContext()?.profile;
 const scopedEditor=embedded&&!!focusCargaId;
 const directScopedPanel=scopedEditor&&(showScopedSupplier||initialTab==='ordem');
 const tabsKey=(standalone?'pedidos-ft-':'orders-')+(focusCargaId||initialTab)+(operationStage?'-'+operationStage:directScopedPanel?(showScopedSupplier?'-fornecedor':'-ordem'):'');

 const draftOwner=auth?.user_id||currentUser?.authUserId||currentUser?.user_id||currentUser?.id;
 const draftScope=draftOwner?JSON.stringify([auth?.empresa_id||currentUser?.empresaId||'',draftOwner]):'';
 const newPurchaseKey=initialSupplierIntakeId||JSON.stringify([...saleIds].sort());
 const purchaseDraftId=form=>form.id||form.intakeId||(form.ciplanPortalNumber?'ciplan:'+form.ciplanPortalNumber:'');
 const draftKey=(orderId)=>draftScope?'forte:pedido-rascunho:'+draftScope+':'+(orderId||newPurchaseKey):'';
 function recoverPurchase(base){
  const key=draftKey(purchaseDraftId(base));
  if(!key)return base;
  try{
   const saved=JSON.parse(localStorage.getItem(key)||'null');
   if(saved?.revision===(base.revisao||0)&&Array.isArray(saved.fields?.itens))return recoverDraftPrices(base,saved,data);
  }catch{}
  return base;
 }
 function clearPurchaseDraft(orderId){
  const key=draftKey(orderId);
  if(key)try{localStorage.removeItem(key);}catch{}
 }
 const [unitFilter,setUnitFilter]=useState('');
 const selectedUnit=(data.unidades||[]).some(unit=>unit.id===unitFilter)?unitFilter:'';
 const [dossierFocus,setDossierFocus]=useState(focusCargaId);
 const [tab,setTab]=useForteTabs(tabsKey,initialTab,directScopedPanel?[initialTab]:(standalone||initialTab==='dossie')?['fornecedor','venda','ordem','cargas','dossie']:['fornecedor','venda','ordem','cargas'],{resetOnMount:standalone||directOrder||!!operationStage||scopedEditor||initialTab==='dossie'}),[supplier,setSupplier]=useState(()=>initialTab==='fornecedor'?recoverPurchase(saleIds.length?{...blank(),...purchaseSeed(data,saleIds)}:blank()):blank()),[loading,setLoading]=useState(()=>{const c=(data.cargas||[]).find(c=>c.id===focusCargaId);return c?{...blank(),...c,cargaId:c.id,codigoClienteFornecedor:c.codigoFornecedor||supplierBuyerCode((data.fornecedores||[]).find(f=>f.id===c.fornecedorId),(data.unidades||[]).find(u=>u.id===c.unidadeId)),pagamento:c.condicaoFornecedor||'',origem:c.localCarregamento||c.origem||'',evidencia:c.evidenciaPedido||c.numeroPedidoFornecedor||''}:blank();}),[sale,setSale]=useState(()=>{
  const customer=onCloseImplantationSale&&(data.clientes||[]).find(row=>row.id===initialSaleCustomerId&&row.ativo!==false);
  const planned=customer?plannedSaleItems(data,(data.cargas||[]).find(row=>row.id===focusCargaId),customer.id):[];
  const payment=registeredCustomerPayment(customer);
  return {osVendaId:onCloseImplantationSale?focusCargaId:'',clienteId:customer?.id||'',ordemCompraCliente:'',
   vendedorId:customer?.vendedorResponsavelId||'',destino:customer?.endereco||
    [customer?.logradouro,customer?.numero,customer?.bairro,customer?.cidade,customer?.uf].filter(Boolean).join(', '),
   formaPagamento:payment.formaPagamento,condicaoPagamento:payment.condicaoPagamento,fretePorTon:0,freteIncluso:false,itens:planned.length?planned:[blankItem()]};
 }),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[preview,setPreview]=useState(null),[expanded,setExpanded]=useState(focusCargaId),[filters,setFilters]=useForteViewState('order-filters',{query:'',status:'',from:'',to:''},currentUser?.authUserId||currentUser?.id||'');const lock=useRef(false),pending=useRef(new Map());
 const [logisticsReason,setLogisticsReason]=useState('');
 const logisticsRevision=useRef(loadingRevision((data.cargas||[]).find(load=>load.id===focusCargaId)||{}));
 const [paymentFiles,setPaymentFiles]=useState({});
 const [savedEditDocuments,setSavedEditDocuments]=useState(false);
 const paymentSaveLock=useRef(false);
 const preparedPaymentFiles=useRef(new Map());
 const [savingPaymentFiles,setSavingPaymentFiles]=useState(false);
 const mayAttachCustomerPayments=Boolean(supabase)&&(
  ['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil||auth?.perfil)||currentUser?.permissoes?.faturamento===true||auth?.permissoes?.faturamento===true);
 const purchaseAttachmentScope='compra:'+(supplier.id||supplier.intakeId||supplier.ciplanPortalNumber||focusCargaId||'nova');
 function clearPaymentFiles(key){
  for(const entry of paymentFiles[key]||[])preparedPaymentFiles.current.delete(entry.key);
  setPaymentFiles(old=>Object.fromEntries(Object.entries(old).filter(([scope])=>scope!==key)));
 }
 function pendingPaymentAttachments(key){
  if(!mayAttachCustomerPayments)return null;
  const entries=paymentFiles[key]||[];
  return <PendingPaymentAttachments entries={entries} onAdd={(categoria,files)=>{
   if(entries.length+files.length>20){setError('Selecione até 20 anexos de pagamento por venda.');return;}
   const added=files.map(file=>({key:crypto.randomUUID(),file,categoria}));
   setPaymentFiles(old=>({...old,[key]:[...(old[key]||[]),...added]}));
  }} onRemove={id=>{
   preparedPaymentFiles.current.delete(id);
   setPaymentFiles(old=>({...old,[key]:(old[key]||[]).filter(entry=>entry.key!==id)}));
  }}/>;
 }
 async function uploadPendingPayments(key){
  const entries=paymentFiles[key]||[];
  const documents=[];
  for(const entry of entries){
   let metadata=preparedPaymentFiles.current.get(entry.key);
   if(!metadata){
    const file=await prepareBillingFile(entry.file);
    metadata=await storeOrderFile(file);
    preparedPaymentFiles.current.set(entry.key,metadata);
   }
   documents.push({...metadata,categoria:entry.categoria});
  }
  return documents.length?documents:undefined;
 }
 function purchasePaymentAttachments(clienteId,recorded){
  if(!recorded.length)return pendingPaymentAttachments(purchaseAttachmentScope+':'+clienteId);
  const load=(data.cargas||[]).find(row=>row.id===supplier.cargaId||supplier.id&&row.compraFornecedorId===supplier.id);
  if(!load)return null;
  const groupIds=[...new Set(recorded.map(row=>row.grupoPedidoId||row.id))];
  return groupIds.map(id=>{
   const rows=recorded.filter(row=>(row.grupoPedidoId||row.id)===id);
   const documents=(data.documentos||[]).filter(doc=>doc.cargaId===load.id&&
    (doc.storagePath||doc.fileId||doc.gmailSourceId)&&paymentAttachmentTypes.some(([type])=>type===doc.categoria)&&
    (doc.vendaId===id||rows.some(row=>row.id===doc.vendaId)||!doc.vendaId&&groupIds.length===1&&doc.clienteId===clienteId));
   return <BillingSaleDocuments key={id} sale={{id}} load={load} documents={documents}
    disabled={!mayAttachCustomerPayments||busy} renderInput={fileInput}
    onOpenDocument={doc=>doc.storagePath||doc.gmailSourceId?openDoc(doc):openFile(doc.fileId).catch(e=>setError(e.message))}
    paymentOnly/>;
  });
 }
 const [quickRegistry,setQuickRegistry]=useState(null);
 useForteLayer('pedidos-ft-cadastro-'+(standalone?'standalone':'embedded'),quickRegistry,setQuickRegistry);
 const [purchaseContext,setPurchaseContext]=useState('');
 const [generatedPurchase,setGeneratedPurchase]=useState(null);
 const [orderStage,setOrderStage]=useState(null);
 const communicationsDialog=useRef(null);
 const [communicationsScope,setCommunicationsScope]=useState(null);
 const [supplierSendOptions,setSupplierSendOptions]=useState({});
 const generatedHeading=useRef(null);
 const generatedOrder=(data.comprasFornecedor||[]).find(order=>order.id===(generatedPurchase?.id||purchaseContext));
 const generatedLoad=(data.cargas||[]).find(load=>load.id===generatedOrder?.cargaId||generatedOrder&&load.compraFornecedorId===generatedOrder.id);
 useEffect(()=>{
  if(tab==='fornecedor'&&generatedPurchase)generatedHeading.current?.focus();
 },[tab,generatedPurchase]);
 const existingPurchase=supplier.id?supplier:(data.comprasFornecedor||[]).find(order=>order.id===purchaseContext);
 const purchaseResponsible=existingPurchase?existingPurchase.responsavelPedido:currentUser;
 const [returnField,setReturnField]=useState(0);
 const [operationFilter,setOperationFilter]=useState('Pendentes');
 const editorBaseline=useRef(standalone&&initialTab==='fornecedor'?{tab:initialTab,value:JSON.stringify(supplier)}:null);
 useEffect(()=>{
  if(tab!=='fornecedor'||(initialSupplierIntakeId&&!purchaseDraftId(supplier))||(!supplier.id&&(purchaseContext||generatedPurchase)))return;
  const key=draftKey(purchaseDraftId(supplier));
  if(!key)return;
  const fields=Object.fromEntries([...Object.keys(blank()),'destinoEstoqueUnidadeId','destinoOutro','clienteDestino','clienteDestinoId','clientesDestinoIds','distribuicaoPlanejada','fichasVenda','veiculoId','placaVeiculo','freteMotoristaId','gmailInvoiceSourceId','origemPreenchimento','codigoClienteFornecedor','numeroPedidoFornecedor'].filter(field=>field in supplier).map(field=>[field,supplier[field]]));
  try {
   const prior=localStorage.getItem(key);
   const unchanged=editorBaseline.current?.value===JSON.stringify(supplier);
   if(!prior&&(unchanged||JSON.stringify(fields)===JSON.stringify(blank())))return;
   localStorage.setItem(key,JSON.stringify({revision:supplier.revisao||0,priceVersion:PRICE_DRAFT_VERSION,fields}));
  }catch{}
 },[tab,supplier,purchaseContext,generatedPurchase,draftScope,newPurchaseKey]);
 const [fleetLinks,setFleetLinks]=useState([]),[fleetVehicles,setFleetVehicles]=useState([]);
 const [fleetLoaded,setFleetLoaded]=useState(false),[fleetError,setFleetError]=useState('');
 const [capacityDraft,setCapacityDraft]=useState(null),[capacitySaving,setCapacitySaving]=useState(false);
 const capacitySaveLock=useRef(false);
 const [cifSendOpen,setCifSendOpen]=useState(false),[cifSending,setCifSending]=useState(false);
 const cifSendLock=useRef(false);

 useEffect(()=>{
  if(!supabase){setFleetLoaded(true);return;}if(quickRegistry){return;}
  let alive=true;setFleetLoaded(false);
  Promise.all([
   supabase.from('fc_frota_vinculos').select('id,motorista_operacional_id,veiculo_id,fim_em').is('fim_em',null).limit(500),
   supabase.from('fc_veiculos').select('id,placa,tipo,capacidade_kg,transportadora_nome,ativo,placas_carretas').limit(500)
  ]).then(([lr,vr])=>{
   if(!alive)return;
   if(lr.error||vr.error)throw new Error(lr.error?.message||vr.error?.message);
   setFleetLinks(lr.data||[]);setFleetVehicles(vr.data||[]);setFleetError('');
  }).catch(e=>{if(alive)setFleetError('Não foi possível consultar o vínculo atual: '+e.message);})
  .finally(()=>{if(alive)setFleetLoaded(true);});
  return ()=>{alive=false;};
 },[quickRegistry]);
 const [invoicePreview,setInvoicePreview]=useState(null),[invoiceBusy,setInvoiceBusy]=useState(false);const invoiceLock=useRef(false),invoiceForm=useRef(supplier);invoiceForm.current=supplier;const [capacityPrompt,setCapacityPrompt]=useState(null);const capacityReply=useRef(null),capacityLock=useRef(false);
 async function checkBeforeContinue(body){
  if(body.action==='SUPPLIER_SEND'){
   const order=(data.comprasFornecedor||[]).find(o=>o.id===body.id);
   if(supplierFreightMode(order)==='CIF')return body;
  }
  const candidate=(data.motoristas||[]).find(m=>m.id===body.motoristaId);if((['SUPPLIER_CREATE','SUPPLIER_EDIT'].includes(body.action)||body.action==='LOAD_ASSIGN'&&body.prepararCadastro===true)&&isDriverDraftSelectable(candidate)&&!isDriverSelectable(candidate))return body;const capacityState={...data,motoristas:(data.motoristas||[]).map(driver=>{const vehicle=activeVehicleFor(driver.id)?.vehicle;return vehicle?{...driver,placa1:vehicle.placa,placa2:'',placa3:'',placa4:'',capacidadeMaximaKg:Number(vehicle.capacidade_kg)||0,capacidadeAlvoKg:Number(vehicle.capacidade_kg)||0}:driver;})};const check=workflowCapacityCheck(capacityState,body);if(!check?.underfilled&&!check?.above)return body;const accepted=await new Promise(resolve=>{capacityReply.current=resolve;setCapacityPrompt(check);});if(!accepted)throw new Error("Operação cancelada. Ajuste a quantidade ou o conjunto para continuar.");return {...body,capacityConfirmation:check.snapshot};}
 function answerCapacity(yes){const reply=capacityReply.current;capacityReply.current=null;setCapacityPrompt(null);reply?.(yes);}
 const [creditPrompt,setCreditPrompt]=useState(null);
 const activeSaleLoadId=tab==='venda'?sale.osVendaId:dossierFocus;
 const activeSaleLoad=(data.cargas||[]).find(load=>load.id===activeSaleLoadId);
 const saleBelongsToActiveOS=draft=>(!standalone&&!onCloseImplantationSale)||Boolean(activeSaleLoad&&
  draft?.osVendaId===activeSaleLoad.id&&activeSaleLoad.id===dossierFocus);
 const pendingCreditRequests=(data.solicitacoesCredito||[]).filter(request=>
  request.status==='PENDENTE'&&saleBelongsToActiveOS(request.venda));
 const visibleCreditPrompt=creditPrompt&&saleBelongsToActiveOS(creditPrompt.draft)?creditPrompt:null;

 const [creditLimit,setCreditLimit]=useState('');
 const parsedCreditLimit=parseMoneyInput(creditLimit);
 const creditPromptRef=useRef(null);
 useEffect(()=>{if(visibleCreditPrompt)creditPromptRef.current?.scrollIntoView?.({block:'center'});},[visibleCreditPrompt]);
 const isCreditMaster=String(currentUser?.perfil||'').toUpperCase()==='MASTER';
 const canEditImplantationSalePrice=['MASTER','ADMINISTRADOR'].includes(norm(currentUser?.perfil??auth?.perfil))||currentUser?.permissoes?.editarPreco===true;
 const implantationPricing=Boolean(onImplantationPurchaseSaved)||operationStage==='implantacao';
 const purchaseLoad=(data.cargas||[]).find(load=>load.id===supplier.cargaId||supplier.id&&load.compraFornecedorId===supplier.id);
 const purchaseCustomerSales=!saleIds.length&&(!purchaseLoad||(!purchaseLoad.finalizadaEm&&purchaseLoad.status!=='CANCELADA'&&pendingOSStage(purchaseLoad)==='implantacao'));
 const ciplanPending=(data.ciplanPortalOrders||[]).filter(row=>!officialNumberConflict(data,row.numero));
 const activeCiplan=ciplanPending.find(row=>row.numero===supplier.ciplanPortalNumber);
 const warehouseStageLoad=['carregamento','conferencia'].includes(operationStage)?(data.cargas||[]).find(load=>load.id===focusCargaId):null;
 const warehouseTarget=warehouseStageLoad||(tab==='fornecedor'?supplier:null);
 const showWarehouseCost=isOwnWarehouseDestination(warehouseTarget,data.unidades||[]);
 const warehouseLoad=(data.cargas||[]).find(load=>warehouseStageLoad?load.id===warehouseStageLoad.id:
  Boolean(supplier.id)&&load.compraFornecedorId===supplier.id);
 const warehouseOrder=(data.comprasFornecedor||[]).find(order=>warehouseLoad?
  order.id===warehouseLoad.compraFornecedorId||order.cargaId===warehouseLoad.id:order.id===supplier.id);
 const officialNumber=String((warehouseStageLoad?warehouseStageLoad.numeroPedidoFornecedor||warehouseOrder?.numeroPedidoFornecedor:supplier.numeroPedidoFornecedor)||'').trim();
 const invoiceSupplier=warehouseTarget?.fornecedorId||warehouseOrder?.fornecedorId||'';
 const invoiceBuyer=warehouseTarget?.unidadeId||warehouseOrder?.unidadeId||'';
 const matchesSavedWarehouse=warehouseStageLoad||warehouseOrder?.fornecedorId===invoiceSupplier&&warehouseOrder?.unidadeId===invoiceBuyer&&
  String(warehouseOrder?.numeroPedidoFornecedor||'').trim()===officialNumber;
 const savedWarehouseInvoice=matchesSavedWarehouse?(warehouseLoad?.nfPreenchimento||warehouseOrder?.nfPreenchimento):null;
 const [warehouseLookup,setWarehouseLookup]=useState(null);
 const canLookUpWarehouseCost=Boolean(supabase)&&['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil);
 const warehouseReservation=supplier.ciplanPortalNumber?'ciplan:'+supplier.ciplanPortalNumber:supplier.intakeId||initialSupplierIntakeId||'';
 const warehouseDestinationId=(data.unidades||[]).find(unit=>unit.nome===warehouseTarget?.destino&&unit.ativo!==false)?.id||'';
 const linkedWarehouseLoadId=matchesSavedWarehouse?warehouseLoad?.id||'':'';
 const warehouseXmls=(data.documentos||[]).filter(doc=>linkedWarehouseLoadId&&doc.cargaId===linkedWarehouseLoadId&&doc.categoria==='XML NF')
  .map(doc=>[doc.id,doc.validationStatus,doc.gmailSourceId]);
 const requestWarehouseCost=showWarehouseCost&&!savedWarehouseInvoice?.itens?.length&&canLookUpWarehouseCost&&
  Boolean(linkedWarehouseLoadId||officialNumber&&invoiceSupplier&&invoiceBuyer);
 const warehouseLookupKey=JSON.stringify([linkedWarehouseLoadId,warehouseReservation,warehouseDestinationId,
  officialNumber,invoiceSupplier,invoiceBuyer,warehouseXmls]);
 useEffect(()=>{
  if(!requestWarehouseCost)return;
  let active=true;
  const finish=invoice=>{if(active)setWarehouseLookup({key:warehouseLookupKey,invoice});};
  async function lookup(){
   if(linkedWarehouseLoadId||warehouseReservation){
    const {data:result}=await supabase.functions.invoke('orders-workflow',{body:{action:'OS_WAREHOUSE_INVOICE_COST',
     cargaId:linkedWarehouseLoadId,reservationId:warehouseReservation,destinoUnidadeId:warehouseDestinationId,unidadeId:invoiceBuyer}});
    if(!active)return;
    if(result?.invoice||warehouseXmls.length){finish(result?.invoice||null);return;}
   }
   if(!officialNumber||!invoiceSupplier||!invoiceBuyer){finish(null);return;}
   const {data:result,error}=await supabase.functions.invoke('gmail-central',{body:{action:'PREVIEW_SUPPLIER_INVOICE',
    numeroPedidoFornecedor:officialNumber,fornecedorId:invoiceSupplier,unidadeId:invoiceBuyer}});
   finish(!error&&result?.status==='FOUND'&&!result.incomplete?{itens:result.items,numero:result.invoiceNumber}:null);
  }
  lookup().catch(()=>finish(null));
  return ()=>{active=false;};
 },[requestWarehouseCost,warehouseLookupKey,linkedWarehouseLoadId,warehouseReservation,warehouseDestinationId,
  officialNumber,invoiceSupplier,invoiceBuyer,warehouseXmls.length]);
 const centralCustomerLock=useRef(false);
 function selectSaleCustomer(customer,registry=data){
  const clienteId=customer?.id||'';
  const planned=plannedSaleItems(registry,activeSaleLoad,clienteId);
  const payment=registeredCustomerPayment(customer);
  setSale(old=>({...old,clienteId,ordemCompraCliente:'',
   vendedorId:customer?.vendedorResponsavelId||old.vendedorId,
   destino:customer?.endereco||[customer?.logradouro,customer?.numero,customer?.bairro,customer?.cidade,customer?.uf].filter(Boolean).join(', '),
   formaPagamento:payment.formaPagamento,condicaoPagamento:payment.condicaoPagamento,
   itens:planned.length?planned:old.itens.map(item=>({...item,itemOrdemCompraCliente:'',precoUnitario:salePrice(registry,clienteId,item.produtoId,old.osVendaId)})),
  }));
 }
 async function selectCentralSaleCustomer(row,forForm='venda',appendCustomer=false){
  if(centralCustomerLock.current)return;
  const draft=centralCustomerDraft(row);
  if(customerAddressError(draft)){
   setQuickRegistry({kind:'clientes',mode:'new',forForm,appendCustomer,initialCustomer:draft});
   return;
  }
  centralCustomerLock.current=true;
  setError('');setBusy(true);
  try{
   const id='cad-'+row.id;
   const saved=await onSaveRegistry('clientes',{...draft,id},null);
   const customer=saved.clientes.find(item=>item.id===id);
   if(!customer)throw Error('Cliente não localizado após a gravação.');
   if(forForm==='fornecedor')setSupplier(old=>purchaseWithCustomer(old,customer,appendCustomer));
   else selectSaleCustomer(customer,saved);
  }catch(error){
   if(onRefresh&&error.message.includes('já cadastrad')){
    await onRefresh().catch(()=>{});
    setError('O cliente já aparece no cadastro operacional. Digite o nome novamente para selecioná-lo.');
   }else setError(error.message||'Não foi possível selecionar o cliente da Central.');
  }finally{centralCustomerLock.current=false;setBusy(false);}
 }
 async function saveCreditLimit(){
  if(lock.current||!isCreditMaster||!onSaveRegistry||!(parsedCreditLimit>0))return;
  const customer=(data.clientes||[]).find(row=>row.id===visibleCreditPrompt?.draft.clienteId);
  if(!customer)return;
  lock.current=true;setBusy(true);setError('');setMessage('');
  try{
   const next={...customer,limiteCredito:parsedCreditLimit,historicoLimiteCredito:[
    ...(customer.historicoLimiteCredito||[]),{at:new Date().toISOString(),actor:draftOwner,
     anterior:Number(customer.limiteCredito||0),novo:parsedCreditLimit},
   ]};
   await onSaveRegistry('clientes',next,customer);
   setCreditPrompt(null);
   setMessage('Limite de crédito salvo. Confira e grave a venda.');
  }catch(error){setError(error.message);}
  finally{lock.current=false;setBusy(false);}
 }
 async function saveSale(draft,credit={},addAnother=false){
  if(!saleBelongsToActiveOS(draft)){
   setError('A venda precisa pertencer à OS aberta. Abra a inclusão de cliente na OS correta.');
   return;
  }
  if(paymentSaveLock.current)return;
  paymentSaveLock.current=true;
  setSavingPaymentFiles(true);
  const attachmentKey='venda:'+draft.osVendaId+':'+draft.clienteId;
  try{
   const scoped=Boolean(addAnother&&draft.osVendaId);
   const remaining=scoped&&loadSaleProducts(data,draft.osVendaId).some(product=>product.saldoNaCarga>
    draft.itens.filter(item=>item.produtoId===product.id).reduce((total,item)=>total+Number(item.qtd||0),0));
   const documentosPagamento=draft.osVendaId?await uploadPendingPayments(attachmentKey):undefined;
   const result=await run({action:'SALE_CREATE',...draft,...credit,documentosPagamento,
     ...(onCloseImplantationSale?{vendaNaImplantacao:true}:{})});
   setCreditPrompt(null);
   if(result.creditRequested){setMessage('Solicitação de crédito enviada à fila do MASTER.');return;}
   clearPaymentFiles(attachmentKey);
   if(remaining){
    const next={osVendaId:draft.osVendaId,vendedorId:draft.vendedorId,clienteId:'',ordemCompraCliente:'',
     destino:'',formaPagamento:'',condicaoPagamento:'',fretePorTon:0,freteIncluso:false,itens:[blankItem()]};
    setSale(next);editorBaseline.current={tab:'venda',value:JSON.stringify(next)};
    setMessage('Venda gravada. Selecione o próximo cliente desta OS.');
    window.scrollTo({top:0,behavior:'instant'});
    return;
   }
   setSale(old=>({...old,ordemCompraCliente:'',itens:[blankItem()]}));
   if(onCloseImplantationSale){onCloseImplantationSale('Venda gravada nesta OS.');return;}
    if(standalone){returnToDossier(3);setMessage(scoped?'Venda gravada. Toda a quantidade da OS foi distribuída.':'Venda gravada. Confira o vínculo na distribuição da OS.');}
  }catch(error){
   setError(error.message);
   if(error.message.includes('excede o crédito disponível')){setCreditLimit('');setCreditPrompt({draft,addAnother});}
  }finally{paymentSaveLock.current=false;setSavingPaymentFiles(false);}
 }
 async function run(body){if(capacityLock.current)throw new Error("Conclua a confirmação de capacidade.");capacityLock.current=true;try{return await commit(await checkBeforeContinue(body));}catch(e){setError(e.message);throw e;}finally{capacityLock.current=false;}}
 async function commit(body){
  if(lock.current)throw new Error('Aguarde a operação atual.');
  lock.current=true;
  setBusy(true);setError('');setMessage('');
  const signature=JSON.stringify(body);
  const key=body.action==='SUPPLIER_CREATE'&&draftKey(purchaseDraftId(body));
  const requestKey=key?key+':request':'';
  let requestId=pending.current.get(signature);
  if(!requestId&&requestKey)try{
   const saved=JSON.parse(localStorage.getItem(requestKey)||'null');
   if(saved?.signature===signature&&typeof saved.requestId==='string')requestId=saved.requestId;
  }catch{}
  if(!requestId)requestId=crypto.randomUUID();
  pending.current.set(signature,requestId);
  if(requestKey)try{localStorage.setItem(requestKey,JSON.stringify({signature,requestId}));}catch{}
  try{
   const out=await onCommit({...body,requestId});
   pending.current.delete(signature);
   if(requestKey)try{localStorage.removeItem(requestKey);}catch{}
   if(editOSCorrections&&body.action==='DOCUMENT_ADD'&&out.id)setSavedEditDocuments(true);
   setMessage(out.warning||(body.action==='SUPPLIER_CREATE'&&out.numero?
    'Nossa OS '+out.numero+' gerada e gravada. '+(String(body.numeroPedidoFornecedor||'').trim()?'Número do fornecedor vinculado.':'Pedido ainda não enviado.'):
    'Gravação confirmada no servidor.'));
   return out;
  }catch(e){setError(e.message);throw e;}
  finally{lock.current=false;setBusy(false);}
 }
 const action=body=>run(body).catch(()=>{});
 const activeVehicleFor=(motoristaId)=>activeVehicleForDriver({links:fleetLinks,vehicles:fleetVehicles,driverId:motoristaId});
 const selectDriver=(form,set,motoristaId)=>{
  const binding=activeVehicleFor(motoristaId);
  set({...form,...(form===supplier&&motoristaId!==form.motoristaId?{fretePorTon:'',freteMotoristaId:''}:{}),motoristaId,veiculoId:binding?.vehicle.id||'',placaVeiculo:binding?.vehicle.placa||''});
 };
 const canCorrectDriver=!!supabase&&['MASTER','ADMINISTRADOR'].includes(norm(currentUser?.perfil??auth?.perfil));
 const openDriverCorrection=(id,mode)=>setQuickRegistry({kind:'motoristas',id,mode,forForm:tab==='ordem'?'ordem':'fornecedor'});
 const driverNotice=(id,mode,content,actionLabel)=>canCorrectDriver&&id?
  <button type="button" className="ow-driver-alert ow-driver-alert-action" onClick={()=>openDriverCorrection(id,mode)}>
   {content}<span className="ow-driver-alert-link">{actionLabel}</span>
  </button>:<div className="ow-driver-alert" role="status">{content}</div>;
 const linkedVehicleNotice=(form)=>{
  if(!form.motoristaId)return null;
  const binding=activeVehicleFor(form.motoristaId);
  if(!fleetLoaded)return <p className="ow-hint" role="status">Consultando veículo vinculado ao motorista…</p>;
  if(fleetError)return <p className="ow-driver-alert" role="alert">{fleetError}</p>;
  if(!binding)return driverNotice(form.motoristaId,'link-vehicle',<span>Nenhum veículo atualmente vinculado a este motorista.</span>,'Vincular placa ou conjunto');
  return <p className="ow-fleet-linked" role="status">Veículo vinculado automaticamente: <strong>{binding.vehicle.placa}</strong> · {binding.vehicle.tipo||'Veículo'}{binding.vehicle.transportadora_nome?' · '+binding.vehicle.transportadora_nome:''}. O vínculo permanece até a desvinculação manual.</p>;
 };
 async function saveVehicleCapacity(vehicle,value){
  const kg=Number(value);
  if(capacitySaveLock.current)return;
  if(!Number.isSafeInteger(kg)||kg<=0||kg>2147483647){setError('Informe a capacidade de carga do conjunto em kg inteiros positivos.');return;}
  capacitySaveLock.current=true;setCapacitySaving(true);setError('');setMessage('');
  try{
   const user=await supabase.auth.getUser();
   if(user.error||!user.data.user)throw Error('Sessão expirada.');
   const [profile,grant]=await Promise.all([supabase.from('fc_perfis').select('empresa_id').eq('user_id',user.data.user.id).maybeSingle(),supabase.rpc('access_current_module',{p_app:'vendas'})]);
   if(profile.error||!profile.data?.empresa_id||grant.error||!grant.data?.allowed||!grant.data?.isAdmin)throw Error('Somente Master ou Administrador pode corrigir a capacidade.');
   let update=supabase.from('fc_veiculos').update({capacidade_kg:kg,updated_at:new Date().toISOString()}).eq('empresa_id',profile.data.empresa_id).eq('id',vehicle.id);
   update=vehicle.capacidade_kg==null?update.is('capacidade_kg',null):update.eq('capacidade_kg',vehicle.capacidade_kg);
   const result=await update.select('id,capacidade_kg').single();
   if(result.error||!result.data||Number(result.data.capacidade_kg)!==kg)throw Error(result.error?.message||'Não foi possível confirmar a alteração. Atualize o cadastro.');
   setFleetVehicles(rows=>rows.map(row=>row.id===vehicle.id?{...row,capacidade_kg:result.data.capacidade_kg}:row));
   setCapacityDraft(null);setMessage('Capacidade do veículo '+vehicle.placa+' salva: '+kg.toLocaleString('pt-BR')+' kg.');
  }catch(e){setError(e.message);}finally{capacitySaveLock.current=false;setCapacitySaving(false);}
 }
 function vehicleCapacityEditor(form){
  const vehicle=activeVehicleFor(form.motoristaId)?.vehicle;
  if(!supabase||!fleetLoaded||fleetError||!vehicle||!standalone)return null;
  const value=capacityDraft?.id===vehicle.id?capacityDraft.value:(Number(vehicle.capacidade_kg)>0?String(vehicle.capacidade_kg):'');
  return <div className="ow-grid" key={vehicle.id}><Input label="Capacidade máxima do conjunto (kg)" type="number" min="1" step="1" value={value} onChange={value=>setCapacityDraft({id:vehicle.id,value})}/><button type="button" className="secondary" disabled={busy||capacitySaving||!Number.isSafeInteger(Number(value))||Number(value)<=0||Number(value)===Number(vehicle.capacidade_kg)} onClick={()=>saveVehicleCapacity(vehicle,value)}>{capacitySaving?'Salvando capacidade…':'Salvar capacidade do veículo'}</button><small>Informe a capacidade útil comprovada do conjunto. O valor será utilizado nas próximas cargas deste veículo.</small></div>;
 }
 const allDrivers=data.motoristas||[];
 const driverOptions=driverOptionsFrom(allDrivers.map(driver=>{
  const linked=linkedVehicleForRegistration({links:fleetLinks,vehicles:fleetVehicles,driverId:driver.id});
  return linked?{...driver,placa1:linked.placa,placasBusca:[driver.placa1,...(linked.placas_carretas||[])],
   ...(linked.ativo!==false?{capacidadeMaximaKg:Number(linked.capacidade_kg)||0,capacidadeAlvoKg:0,capacidade_operacional_kg:0}:{})}:driver;
 }),{draft:tab==='fornecedor'||tab==='dossie'});
 const driverStatusWarning=(motoristaId='')=>tab==='fornecedor'&&motoristaId&&isDriverDraftSelectable(allDrivers.find(m=>m.id===motoristaId))&&!isDriverSelectable(allDrivers.find(m=>m.id===motoristaId))?driverNotice(motoristaId,'edit',<span>Cadastro ativo para preparar o pedido. Conferência documental e vínculo do conjunto necessários antes do envio ou expedição.</span>,'Abrir ficha do motorista'):driverOptions.length===0?<div className="ow-driver-alert" role="status"><strong>Nenhum motorista habilitado para pedidos</strong><p>Existem {allDrivers.length} cadastro(s), mas nenhum está ativo e aprovado para seleção. Consulte os motoristas, confira as pendências documentais e vincule o conjunto no cadastro da frota. Cadastros inativos não podem ser usados para expedir cargas.</p><div className="ow-driver-actions"><button type="button" className="secondary" onClick={()=>setQuickRegistry({kind:'motoristas',id:'',mode:'view',forForm:tab==='ordem'?'ordem':'fornecedor'})}>Conferir motoristas</button></div></div>:motoristaId&&!driverOptions.some(m=>m.value===motoristaId)?driverNotice(motoristaId,'edit',<span>O motorista vinculado ao pedido está inativo ou pendente de aprovação. Confira o cadastro antes de emitir nova ordem.</span>,'Conferir cadastro do motorista'):null;
 const driverWarning=(motoristaId='')=>{const driver=allDrivers.find(m=>m.id===motoristaId);const notices=driver?driverRegistrationWarnings(driver):[];return <>{driverStatusWarning(motoristaId)}{notices.length>0&&driverNotice(motoristaId,'edit',<><strong>Avisos cadastrais — {driver.nome}</strong><span>{notices.join(' • ')}</span><small>Você pode preparar o pedido enquanto regulariza o cadastro.</small></>,'Corrigir pendências')}</>};
 const supplierOptions=(data.fornecedores||[]).filter(f=>f.ativo!==false).map(f=>({value:f.id,label:f.nome}));const unitOptions=(data.unidades||[]).map(u=>({value:u.id,label:u.nome+' • '+(u.cnpj||'')}));
 const brands=[...new Set((data.produtos||[]).filter(isResaleProduct).map(p=>p.marca).filter(Boolean))];
 const portalSupplier=(data.fornecedores||[]).find(f=>f.id===(existingPurchase?.fornecedorId||supplier.fornecedorId));
 const portalName=norm(portalSupplier?.nome);
 const defaultPortal=portalName.includes('CIPLAN')?'https://crm.ciplan.com.br/orders/sale-order':/VOTORANTIM|TOCANTINS|ITAU/.test(portalName)?'https://loja.juntossomosmais.com.br/':'';
 const portalLink=(()=>{try{const url=new URL(portalSupplier?.portalPedidosUrl||defaultPortal);return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';}catch{return '';}})();
 const chooseSupplier=(value,form,set)=>{
  const suppliers=data.fornecedores||[];
  const f=suppliers.find(f=>f.id===value);
  const preferenciaPaletes=supplierPalletRule(f);
  const pickup=supplierExpeditions(data,value).find(location=>location.nome===f?.localCarregamentoPadrao);
  const origem=pickup?.nome||'';
  const required=requiredVotorantimUnit(data.unidades,value);
  set({...form,...(votorantimBuyerCnpj(value)?{unidadeId:required?.id||''}:{}),...(form===supplier&&form.fornecedorId&&form.fornecedorId!==value?{numeroPedidoFornecedor:'',gmailInvoiceSourceId:''}:{}),fornecedorId:value,origem,regraPallets:preferenciaPaletes||PALLETS[1],modalidadeCompra:'PADRAO',
   palletQuantidadeAjustada:'',justificativaPallets:'',pagamento:f?DEFAULT_SUPPLIER_PURCHASE_TERM:'',
   modalidadeFrete:supplierFreightMode(f),itens:saleIds.length?purchaseSeed(data,saleIds).itens:[blankItem()],cargaId:''});
 };
 const changeItem=(form,set,index,patch)=>set({...form,palletQuantidadeAjustada:'',justificativaPallets:'',itens:form.itens.map((i,n)=>n===index?{...i,...patch}:i)});
 function items(form,set,commercial=false){
 const officialPurchase=!commercial&&Boolean(form.ciplanPortalNumber);
 const warehousePricing=!commercial&&form===supplier&&showWarehouseCost;const blocks=commercial?null:purchaseBlocks(form);const scoped=!!(commercial&&form.osVendaId);let osProducts=[];if(scoped){try{osProducts=loadSaleProducts(data,form.osVendaId);}catch{}}const products=commercial?(scoped?osProducts:(data.produtos||[])).filter(isResaleProduct):supplierProducts(data,form.fornecedorId).filter(p=>!supplierLocationPrices(data,form.fornecedorId,p.id).length||supplierCost(data,form.fornecedorId,p.id,form.modalidadeCompra,form.origem,form.unidadeId)!=null||form.itens.some(i=>i.produtoId===p.id));return <><h3>Produtos</h3>{form.itens.map((i,index)=><div className="ow-item" key={index}>{commercial&&!scoped&&<SearchSelect label={'Marca '+(index+1)} value={i.marca} options={brands.map(x=>({value:x,label:x}))} onChange={marca=>changeItem(form,set,index,{marca,produtoId:'',precoUnitario:''})}/>}<SearchSelect label={'Produto '+(index+1)} invalid={blocks?.product(i)} value={i.produtoId} options={products.filter(p=>!commercial||scoped||p.marca===i.marca).map(p=>({value:p.id,label:scoped?p.nome+" — saldo "+p.saldoNaCarga:p.nome}))} onChange={produtoId=>changeItem(form,set,index,{produtoId,...(!commercial&&produtoId!==i.produtoId?{precoTabelaOS:undefined}:{}),...(scoped?{marca:products.find(p=>p.id===produtoId)?.marca||''}:{}),[commercial?'precoUnitario':'custoUnitario']:commercial?salePrice(data,form.clienteId,produtoId,form.osVendaId):supplierCost(data,form.fornecedorId,produtoId,form.modalidadeCompra,form.origem,form.unidadeId)??''})}/><div className="ow-grid"><Input label={(officialPurchase?'Quantidade da compra ':'Quantidade ')+(index+1)} readOnly={officialPurchase} aria-invalid={blocks?.quantity(i)||undefined} type="number" min="1" step="1" value={i.qtd} onChange={qtd=>changeItem(form,set,index,{qtd})}/>{warehousePricing?<Input label={'Custo unitário da NF-e '+(index+1)} type="number" readOnly step="any"
   value={warehouseUnitCosts.get(i.produtoId)??''}/>:(implantationPricing||form===supplier&&purchaseCustomerSales)&&!commercial?<PurchaseTablePriceInput index={index} item={i} product={products.find(product=>product.id===i.produtoId)}
  canEdit={isCreditMaster&&Boolean(i.produtoId)} onChange={precoTabelaOS=>changeItem(form,set,index,{precoTabelaOS})}/>:<Input label={(commercial?'Preço unitário ':'Custo unitário ')+(index+1)} aria-invalid={blocks?.cost(i)||undefined} type="number" min="0.01" step={commercial?'0.01':'0.0001'} readOnly={!commercial} value={commercial?i.precoUnitario:form.gmailInvoiceSourceId?i.custoUnitario:supplierCost(data,form.fornecedorId,i.produtoId,form.modalidadeCompra,form.origem,form.unidadeId)??''} onChange={value=>changeItem(form,set,index,{[commercial?'precoUnitario':'custoUnitario']:value})}/>}</div>{commercial&&form.clienteId&&i.produtoId&&<OrderDiscount key={form.clienteId+':'+i.produtoId} data={data} productId={i.produtoId} loadId={form.osVendaId} price={i.precoUnitario} editable={canEditImplantationSalePrice} onPrice={precoUnitario=>changeItem(form,set,index,{precoUnitario})}/>}{commercial&&form.ordemCompraCliente?.trim()&&<Input label={'Item da ordem de compra '+(index+1)+' (opcional)'} inputMode="numeric" value={i.itemOrdemCompraCliente} onChange={itemOrdemCompraCliente=>changeItem(form,set,index,{itemOrdemCompraCliente})}/>}<small>{commercial?'Preço de venda: alterações são conferidas conforme a permissão do seu perfil.':warehousePricing?(warehouseUnitCosts.has(i.produtoId)?warehouseInvoiceLabel:warehouseMissingCost):implantationPricing?'Somente o perfil Master pode ajustar o preço de tabela neste pedido.':'Custo automático: preço negociado para o fornecedor e a expedição; sem preço específico, confira o cadastro.'}</small>{!officialPurchase&&<button type="button" className="secondary" onClick={()=>set({...form,itens:form.itens.filter((_,n)=>n!==index)})}>Remover produto</button>}</div>)}{!officialPurchase&&<button type="button" className={blocks&&!form.itens.length?'secondary ow-blocking-note':'secondary'} onClick={()=>set({...form,itens:[...form.itens,blankItem()]})}>+ Adicionar produto</button>}</>;}
 function sum(form,commercial=false){let weight=0,total=0,suggestion=0,palletError='';form.itens.forEach(i=>{const p=(data.produtos||[]).find(p=>p.id===i.produtoId),q=Number(i.qtd||0);weight+=q*Number(p?.pesoKg||0);total+=q*Number(commercial?i.precoUnitario:supplierCost(data,form.fornecedorId,i.produtoId,form.modalidadeCompra,form.origem,form.unidadeId)||0);});try{suggestion=palletQuantity(data,form.itens,form.regraPallets);}catch(e){palletError=e.message;}return {weight,total,suggestion,palletError};}
 function capacity(form,weight=sum(form).weight,request=tab==='fornecedor'){const m=(data.motoristas||[]).find(m=>m.id===form.motoristaId),linked=activeVehicleFor(form.motoristaId),max=Number(linked?linked.vehicle.capacidade_kg||0:m?.capacidadeMaximaKg||m?.capacidadeAlvoKg||m?.capacidade_operacional_kg||0);return {m,max,blocked:!!m&&!(request&&isDriverDraftSelectable(m)&&!isDriverSelectable(m))&&(!max||weight>max&&!request),above:weight>max,request,weight};}
 function capacityNotice(form,weight){const c=capacity(form,weight);return c.m&&<p className={c.blocked?'ow-error':'ow-hint'} role={c.blocked?'alert':undefined}>Carga: {c.weight.toLocaleString('pt-BR')} kg • capacidade máxima: {c.max>0?c.max.toLocaleString('pt-BR')+' kg':'Não informada'} • {!c.max?'Cadastre a capacidade do conjunto.':c.blocked?'Não é permitido expedir: reduza a quantidade ou selecione outro motorista.':c.above?'Pedido acima da capacidade: será exigida confirmação. A expedição deverá ser reduzida.':'disponível: '+(c.max-c.weight).toLocaleString('pt-BR')+' kg'}</p>;}
 function purchaseBlocks(form,totals=sum(form)){
  return {
   supplier:!form.fornecedorId, unit:!form.unidadeId, payment:!String(form.pagamento||'').trim(),
   origin:!form.origem, destination:!!form.ciplanPortalNumber&&(!String(form.destino||'').trim()||form.destinoTipo==='A DEFINIR'),
   freight:!form.modalidadeFrete, pallets:!!totals.palletError, capacity:capacity(form).blocked,
   product:item=>!item.produtoId, quantity:item=>!(Number(item.qtd)>0),
   cost:item=>!!item.produtoId&&!(Number(supplierCost(data,form.fornecedorId,item.produtoId,form.modalidadeCompra,form.origem,form.unidadeId))>0)
  };
 }
 const quickButtons=(kind,id)=>standalone&&onSaveRegistry?<div className="ow-quick-tools" role="group" aria-label={'Atalhos de cadastro: '+kind}>
  <button className="ft-action ft-action-edit" type="button" onClick={()=>setQuickRegistry({kind,id:id||'',mode:id?'edit':'view',forForm:tab==='ordem'?'ordem':'fornecedor'})} disabled={!id&&kind!=='motoristas'} title="Corrigir cadastro selecionado"><FtActionIcon kind="edit"/>Editar</button>
  <button type="button" onClick={()=>setQuickRegistry({kind,id:'',mode:'new',forForm:tab==='ordem'?'ordem':'fornecedor'})} title="Cadastrar sem sair do pedido">＋ Novo</button>
  <button type="button" onClick={()=>setQuickRegistry({kind,id:id||'',mode:'view',forForm:tab==='ordem'?'ordem':'fornecedor'})} title="Consultar os cadastros">⌕ Consultar</button>
 </div>:null;
 function purchaseIdentity(form,set,compact=false){
  const blocks=purchaseBlocks(form);
  const registered=(data.fornecedores||[]).find(f=>f.id===form.fornecedorId);
  const contact=[registered?.emailPedidos||registered?.email,registered?.whatsapp||registered?.telefone].filter(Boolean).join(' • ');
  return <><div className="ow-grid"><SearchSelect label="Unidade compradora" invalid={blocks.unit} searchable={!compact} value={form.unidadeId} options={unitOptions.filter(o=>!form.ciplanPortalNumber||o.value===form.unidadeId).filter(o=>buyerAllowedForSupplier(form.fornecedorId,(data.unidades||[]).find(u=>u.id===o.value)))} onChange={unidadeId=>set({...form,unidadeId,destino:form.destino===(data.unidades||[]).find(u=>u.id===form.unidadeId)?.nome&&!form.destinoOutro&&form.destinoTipo!=='VENDA DIRETA'?'':form.destino,gmailInvoiceSourceId:'',itens:form.itens.map(i=>({...i,custoUnitario:supplierCost(data,form.fornecedorId,i.produtoId,form.modalidadeCompra,form.origem,unidadeId)??''}))})}/><SearchSelect label="Fornecedor" invalid={blocks.supplier} searchable={!compact||supplierOptions.length>8} value={form.fornecedorId} options={form.ciplanPortalNumber?supplierOptions.filter(option=>option.value===form.fornecedorId):supplierOptions} onChange={value=>{if(!form.ciplanPortalNumber)chooseSupplier(value,form,set);}}/></div>{quickButtons('fornecedores',form.fornecedorId)}{(!compact||form.fornecedorId&&form.unidadeId)&&<p className="ow-hint">Código cliente Forte neste fornecedor: {supplierBuyerCode((data.fornecedores||[]).find(f=>f.id===form.fornecedorId),(data.unidades||[]).find(u=>u.id===form.unidadeId))||'PENDENTE PARA ESTE CNPJ — complete no cadastro do fornecedor'}</p>}{standalone&&contact&&<p className="ow-hint">Contato para pedidos: {contact}</p>}</>;
 }
 function agreedFreightField(form,set){
  if(form!==supplier||form.modalidadeFrete!=='FOB'||!form.motoristaId)return null;
  if(!(currentUser?.master||currentUser?.admin||['MASTER','ADMINISTRADOR'].includes(norm(currentUser?.perfil??auth?.perfil))||currentUser?.permissoes?.editarFrete===true))return null;
  const saved=form.id?(data.cargas||[]).find(c=>c.compraFornecedorId===form.id||c.id===form.cargaId):null;
  if(form.id&&(!saved||saved.motoristaId!==form.motoristaId))return <p className="ow-hint">Grave a alteração de motorista antes de informar o frete.</p>;
  const locked=!!(saved&&(saved.finalizadaEm||saved.etapasConcluidas?.protocolo||saved.modalidadeFrete!=='FOB'||(data.documentos||[]).some(d=>d.cargaId===saved.id&&d.categoria==='COMPROVANTE FRETE'&&d.validationStatus==='VALIDADO')));
  const rate=!locked&&form.freteMotoristaId===form.motoristaId?form.fretePorTon:(saved?.fretePorTon??'');
  const tons=sum(form).weight/1000;
  const valid=Number.isFinite(Number(rate))&&Number(rate)>0;
  return <section className="ow-preview">
   <Input label="Frete combinado com o motorista (R$/tonelada)" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="A combinar" value={rate} readOnly={locked}
    onChange={fretePorTon=>set({...form,fretePorTon,freteMotoristaId:form.motoristaId})}/>
   <strong>{tons.toLocaleString('pt-BR')} t · Frete total {valid&&tons>0?money(tons*Number(rate)):'a calcular'}</strong>
   <p className="ow-hint">Valor interno da OS. {saved?'O frete é salvo separadamente sobre o peso gravado.':'Será salvo ao gravar o pedido.'}</p>
   {saved&&!locked&&<button type="button" disabled={busy||!valid||Number(rate)===Number(saved.fretePorTon)||Number(saved.pesoKg)!==sum(form).weight}
    onClick={()=>run({action:'FREIGHT_AGREEMENT',cargaId:saved.id,motoristaEsperado:form.motoristaId,fretePorTon:rate}).catch(()=>{})}>Salvar frete combinado</button>}
   {saved&&Number(saved.pesoKg)!==sum(form).weight&&<small>Grave o novo peso antes de salvar o frete.</small>}
  </section>;
 }
 function logistics(form,set,identityAlreadyShown=false){
  const blocks=purchaseBlocks(form);
  const registered=(data.fornecedores||[]).find(f=>f.id===form.fornecedorId);
  const lockPalletRule=!!supplierPalletRule(registered)||!!form.id;
  const showPurchaseMode=!standalone||norm(registered?.nome).includes('CSN');
  return <>{!identityAlreadyShown&&purchaseIdentity(form,set)}{showPurchaseMode&&<label>Tipo de compra<select aria-label="Tipo de compra" value={form.modalidadeCompra||'PADRAO'} onChange={e=>set({...form,modalidadeCompra:e.target.value,itens:form.itens.map(i=>({...i,custoUnitario:supplierCost(data,form.fornecedorId,i.produtoId,e.target.value,form.origem,form.unidadeId)??''}))})}>{PURCHASE_MODES.filter(x=>x==='PADRAO'||norm((data.fornecedores||[]).find(f=>f.id===form.fornecedorId)?.nome).includes('CSN')).map(x=><option key={x} value={x}>{({PADRAO:'Padrão',CSN_DIRETO:'CSN Direto',CSN_FIBRA:'CSN Fibra'})[x]}</option>)}</select></label>}<SearchSelect label="Prazo do fornecedor" invalid={blocks.payment} searchable={!identityAlreadyShown} value={form.pagamento} options={supplierTerms(data,form.fornecedorId,form.pagamento).map(x=>({value:x,label:x}))} onChange={pagamento=>set({...form,pagamento,itens:form.itens.map(i=>({...i,custoUnitario:supplierCost(data,form.fornecedorId,i.produtoId,form.modalidadeCompra,form.origem,form.unidadeId)??''}))})}/>{form.fornecedorId&&<button type="button" className="secondary" onClick={()=>{
   const pagamento=prompt('Prazo negociado para este pedido (ex.: 7/14/21):',form.pagamento);
   if(pagamento===null)return;
   if(!paymentDays(pagamento).length){setError('Informe um prazo válido, como 14 dias ou 7/14/21.');return;}
   setError('');set({...form,pagamento:pagamento.trim()});
  }}>Informar prazo deste pedido</button>}<SearchSelect label="Motorista, CPF ou placa" invalid={blocks.capacity} value={form.motoristaId} options={driverOptions} onChange={motoristaId=>selectDriver(form,set,motoristaId)}/>{quickButtons('motoristas',form.motoristaId)}{agreedFreightField(form,set)}{linkedVehicleNotice(form)}{vehicleCapacityEditor(form)}{driverWarning(form.motoristaId)}<div className="ow-grid"><SearchSelect label="Expedição / origem" invalid={blocks.origin} searchable={!identityAlreadyShown} value={form.origem} options={supplierExpeditions(data,form.fornecedorId).filter(l=>{const products=supplierProducts(data,form.fornecedorId);return !form.fornecedorId||!form.unidadeId||!products.length||products.some(p=>!supplierLocationPrices(data,form.fornecedorId,p.id).length||supplierCost(data,form.fornecedorId,p.id,form.modalidadeCompra,l.nome,form.unidadeId)!=null);}).map(l=>({value:l.nome,label:l.nome}))} onChange={origem=>set({...form,origem,itens:form.itens.map(i=>({...i,custoUnitario:supplierCost(data,form.fornecedorId,i.produtoId,form.modalidadeCompra,origem,form.unidadeId)??''}))})}/><PurchaseDestination data={data} canEditPrice={canEditImplantationSalePrice} form={form} set={set} blocked={blocks.destination} explicit={standalone&&tab==='fornecedor'} units={data.unidades||[]} routes={data.rotas||[]} customers={data.clientes||[]} implantation={form===supplier&&purchaseCustomerSales} renderPaymentAttachments={purchasePaymentAttachments} onUseCentralCustomer={onSaveRegistry&&tab==='fornecedor'?(row,append)=>selectCentralSaleCustomer(row,'fornecedor',append):undefined} onCreateCustomer={onSaveRegistry&&tab==='fornecedor'?appendCustomer=>setQuickRegistry({kind:'clientes',mode:'new',forForm:'fornecedor',appendCustomer}):undefined} empresaId={auth?.empresa_id||currentUser?.empresa_id||currentUser?.empresaId}/></div><div className="ow-grid"><label>Frete conforme cadastro do fornecedor<input aria-label="Frete conforme fornecedor" aria-invalid={blocks.freight||undefined} readOnly value={form.modalidadeFrete||"NÃO CONFIGURADO — EDITAR FORNECEDOR"}/></label>{lockPalletRule?<label>Condição de paletes<input readOnly value={form.id||supplierPalletRule(registered)?form.regraPallets:'NÃO CONFIGURADA NO FORNECEDOR'}/></label>:<label>Regra de pallets<select value={form.regraPallets} onChange={e=>set({...form,regraPallets:e.target.value,palletQuantidadeAjustada:'',justificativaPallets:'',palletQuantidade:e.target.value===PALLETS[1]?0:sum(form).suggestion})}>{PALLETS.map(x=><option key={x} value={x}>{x===PALLETS[3]?'Solicitar pallets com liberação do fornecedor':x}</option>)}</select></label>}<Input label="Quantidade de pallets" aria-invalid={blocks.pallets||undefined} type="number" min="0" step="1" readOnly={lockPalletRule&&form.regraPallets===PALLETS[1]} value={form.palletQuantidadeAjustada===''||form.palletQuantidadeAjustada==null?sum(form).suggestion:form.palletQuantidadeAjustada} onChange={palletQuantidadeAjustada=>set({...form,palletQuantidadeAjustada})}/></div><small>Cálculo da carga: {sum(form).suggestion} pallets.</small>{form.palletQuantidadeAjustada!==''&&Number(form.palletQuantidadeAjustada)!==sum(form).suggestion&&<Input label="Justificativa do ajuste de pallets" value={form.justificativaPallets} onChange={justificativaPallets=>set({...form,justificativaPallets})}/>} {sum(form).palletError&&<p role="alert" className="ow-error">{sum(form).palletError}</p>}{capacityNotice(form)}</>;}
 async function storeOrderFile(file){
  if(file.size>10*1024*1024)throw Error('Anexe arquivo de até 10 MB.');
  if(!['application/pdf','application/xml','text/xml','image/png','image/jpeg','image/webp'].includes(file.type)&&!/\.xml$/i.test(file.name))
   throw Error('Use XML, PDF ou imagem.');
  const empresa=getAuthContext()?.profile?.empresa_id;
  if(!empresa)throw Error('Entre no sistema.');
  const hash=await hashBlob(file);
  const path=empresa+'/'+crypto.randomUUID()+'/'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
  const {error}=await supabase.storage.from('forte-vendas-dossies').upload(path,file,{upsert:false});
  if(error)throw Error('Falha ao enviar arquivo: '+error.message);
  return {path,hash,filename:file.name};
 }
 async function upload(file,body,strict=false){
  if(!file)return;
  try{
   const stored=await storeOrderFile(file);
   try{return await run({action:'DOCUMENT_ADD',...body,...stored});}
   catch(e){
    if(!strict)await supabase.storage.from('forte-vendas-dossies').remove([stored.path]);
    throw e;
   }
  }catch(e){setError(e.message);if(strict)throw e;}
 }
 function loadDocuments(c){return documentsForLoad(data,c,Boolean(renderLoadAudit));}
 function freightReceiptStatus(c){
  const receipt=c.freteComprovanteSync;
  const validated=(data.documentos||[]).some(d=>d.cargaId===c.id&&d.categoria==='COMPROVANTE FRETE'&&d.validationStatus==='VALIDADO');
  if(!validated)return null;
  return <p className="ow-hint">Comprovante de frete validado e vinculado internamente.
   {receipt?.status==='DISTRIBUÍDO'&&' O histórico registra distribuição ao antigo Forte Frete.'}</p>;
 }
 function fileInput(label,body,disabled=false,multiple=false){
  const supplierInvoice=body.categoria==='NF FORNECEDOR';
  const billingFile=!!(body.vendaId||body.clienteId)&&body.categoria!=='ANEXO DA VENDA';
  const accept=supplierInvoice?'.xml,.pdf':billingFile?CLIENT_BILLING_ACCEPT:'.xml,.pdf,image/png,image/jpeg,image/webp';
  return <label className="ow-upload">{label}<input aria-label={label} type="file" disabled={disabled||savingPaymentFiles} accept={accept} multiple={multiple} onChange={async e=>{
   const selected=Array.from(e.target.files||[]);
   e.target.value='';
   if(!selected.length||paymentSaveLock.current)return;
   paymentSaveLock.current=true;
   setSavingPaymentFiles(true);
   try{
    for(const file of selected){
    if(supplierInvoice&&!/\.(xml|pdf)$/i.test(file.name))throw Error('Selecione a nota fiscal em PDF ou XML.');
    const categoria=supplierInvoice?(/\.xml$/i.test(file.name)?'XML NF':'PDF NF'):body.categoria;
    const prepared=billingFile?await prepareBillingFile(file):file;
    const complementoOS=editOSCorrections;
    await upload(prepared,{...body,categoria,...(complementoOS?{complementoOS:true}:{})},multiple);
    }
   }catch(error){setError(error.message);}
   finally{paymentSaveLock.current=false;setSavingPaymentFiles(false);}
  }}/></label>;
 }
 const [aiUploads,setAiUploads]=useState({});
 const aiUploadLock=useRef(false);
 async function readAI(files,target){const selected=Array.from(files||[]);if(!selected.length||aiUploadLock.current)return;const names=selected.map(file=>file.name);const report=(status,error='')=>setAiUploads(old=>({...old,[target]:{names,status,error}}));setPreview(null);if(selected.length>4||selected.reduce((n,f)=>n+f.size,0)>5*1024*1024){report('error','Anexe até 4 arquivos, total máximo de 5 MB.');return;}aiUploadLock.current=true;report('reading');setBusy(true);setError('');try{const attachments=await Promise.all(selected.map(async file=>({filename:file.name,mimeType:file.type,contentBase64:await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(file);})})));const {data:out,error}=await supabase.functions.invoke('orders-workflow',{body:{action:'AI_EXTRACT',attachments}});if(error||out?.error)throw new Error(out?.error||'Não foi possível ler o documento por IA.');setPreview({...out,target,filename:names.join(', ')});report('ready');}catch(e){report('error',e.message||'Não foi possível abrir os arquivos selecionados.');}finally{aiUploadLock.current=false;setBusy(false);}}
 const plateKey=v=>String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
 function invoiceFields(old,r){
  const f=(data.fornecedores||[]).find(x=>x.id===r.fornecedorId),u=(data.unidades||[]).find(x=>x.id===r.unidadeId);
  if(!f||!u)return old;
  const locations=supplierExpeditions(data,f.id);
  const exact=locations.filter(l=>norm(l.nome)===norm(r.issuerCity)||norm(l.nome)===norm(r.issuerCity+' '+r.issuerUf)||norm(l.nome)===norm(r.issuerCity+'/'+r.issuerUf));
  const origem=old.origem||(exact.length===1?exact[0].nome:locations.length===1&&norm(r.issuerUf)==='DF'&&norm(r.issuerCity)==='BRASILIA'&&norm(locations[0].nome).includes('SOBRADINHO')&&norm(f.nome).includes('CIPLAN')?locations[0].nome:'');
  const issue=Date.parse(String(r.issuedAt||'').slice(0,10));
  const days=(r.installments||[]).map(i=>(Date.parse(i.due)-issue)/86400000).sort((a,b)=>a-b);
  const terms=supplierTerms(data,f.id).filter(term=>days.length&&JSON.stringify(paymentDays(term))===JSON.stringify(days));
  const pagamento=old.pagamento||(terms.length===1?terms[0]:'');
  const next={...old,fornecedorId:f.id,unidadeId:u.id,origem,pagamento,modalidadeFrete:old.modalidadeFrete||supplierFreightMode(f),regraPallets:old.fornecedorId===f.id?old.regraPallets:supplierPalletRule(f)||PALLETS[1],origemPreenchimento:'GMAIL — XML conferido',gmailInvoiceSourceId:r.sourceId};
  const plate=plateKey(r.vehiclePlate),matches=plate&&fleetLoaded?allDrivers.filter(d=>isDriverSelectable(d)&&[activeVehicleFor(d.id)?.vehicle.placa,d.placa1,d.placa2,d.placa3,d.placa4].some(value=>plateKey(value)===plate)):[];
  if(matches.length===1&&!old.motoristaId){const v=activeVehicleFor(matches[0].id)?.vehicle;Object.assign(next,{motoristaId:matches[0].id,veiculoId:v?.id||'',placaVeiculo:v?.placa||plate});}
  return {...next,itens:r.items.map(i=>({...blankItem(),produtoId:i.produtoId,marca:i.marca,qtd:String(i.qtd),custoUnitario:i.custoUnitario??''}))};
 }
 function commercialFields(form,c){
  return commercialDraft(c,supplierProducts(data,form.fornecedorId),supplierExpeditions(data,form.fornecedorId),supplierTerms(data,form.fornecedorId),supplierFreightMode((data.fornecedores||[]).find(f=>f.id===form.fornecedorId)));
 }
 function alternateCommercialSupplier(form,c){
  if(form.id||form.gmailInvoiceSourceId||!['f-voto-t','f-voto-i'].includes(form.fornecedorId))return null;
  const alternatives=(data.fornecedores||[]).filter(f=>f.ativo!==false&&['f-voto-t','f-voto-i'].includes(f.id)&&f.id!==form.fornecedorId&&commercialFields({...form,fornecedorId:f.id},c).allItemsMatched);
  return alternatives.length===1?alternatives[0]:null;
 }
 function useCommercialSupplier(form,c,f){
  const unit=requiredVotorantimUnit(data.unidades,f?.id);
  if(!f||!unit||form.id||form.gmailInvoiceSourceId||!confirm('Alterar fornecedor para '+f.nome+' e unidade compradora para '+unit.nome+'?'))return;
  const next={...form,unidadeId:unit.id,fornecedorId:f.id,origem:'',pagamento:'',modalidadeCompra:'PADRAO',modalidadeFrete:supplierFreightMode(f),regraPallets:supplierPalletRule(f)||PALLETS[1],palletQuantidadeAjustada:'',justificativaPallets:'',gmailInvoiceSourceId:''};
  if(!commercialFields(next,c).allItemsMatched)return;
  const updated=applyCommercial(next,c);
  invoiceForm.current=updated;setSupplier(updated);
  setInvoicePreview(old=>old?{...old,criteria:{...old.criteria,fornecedorId:f.id,unidadeId:unit.id}}:old);
  setMessage('Fornecedor e unidade compradora corrigidos conforme regra comercial. Confira custo e condições; NF pendente.');
 }
 function applyCommercial(old,c){
  if(old.gmailInvoiceSourceId||String(old.numeroPedidoFornecedor||'').trim()!==c.number)return old;
  const required=requiredVotorantimUnit(data.unidades,old.fornecedorId);
  if(votorantimBuyerCnpj(old.fornecedorId)&&!required)return old;
  if(required&&old.unidadeId!==required.id){if(old.id)return old;old={...old,unidadeId:required.id};}
  const m=commercialFields(old,c);
  if(!m.allItemsMatched)return old;
  const next={...old,origemPreenchimento:'GMAIL — confirmação comercial; NF pendente',origem:m.origem||old.origem,pagamento:m.pagamento||old.pagamento,dataCarregamento:m.dataCarregamento||old.dataCarregamento};
  return {...next,itens:m.items.map(i=>({...blankItem(),...i,custoUnitario:supplierCost(data,next.fornecedorId,i.produtoId,next.modalidadeCompra,next.origem,next.unidadeId)??''}))};
 }
 async function searchInvoice(form=supplier){const number=String(form.numeroPedidoFornecedor||'').trim();if(!number||invoiceLock.current)return;invoiceLock.current=true;setInvoiceBusy(true);setInvoicePreview(null);setError('');setMessage('');try{const criteria={numeroPedidoFornecedor:number,fornecedorId:form.fornecedorId,unidadeId:form.unidadeId};const {data:r,error}=await supabase.functions.invoke('gmail-central',{body:{action:'PREVIEW_SUPPLIER_INVOICE',...criteria}});if(error||r?.error){let detail=r?.error;try{if(!detail&&error?.context?.json)detail=(await error.context.json()).error;}catch{}throw Error(detail||error?.message||'Consulta indisponível.');}const current=invoiceForm.current;if(String(current.numeroPedidoFornecedor||'').trim()!==number||current.fornecedorId!==criteria.fornecedorId||current.unidadeId!==criteria.unidadeId)return;setInvoicePreview({...r,criteria});if(r.status==='FOUND'&&!r.incomplete){setSupplier(old=>invoiceFields(old,r));setMessage('NF localizada. Produtos, quantidades e custos foram atualizados pela nota. Confira os demais campos.');}else if(r.status==='NOT_FOUND'){const c=r.orderConfirmation;if(c&&!current.id&&!current.gmailInvoiceSourceId&&!current.itens.some(i=>i.produtoId||Number(i.qtd)>0)&&commercialFields(current,c).allItemsMatched)setSupplier(old=>applyCommercial(old,c));setMessage(c?('Pedido '+c.number+' localizado no Gmail — '+[c.buyer,...(c.items||[]).map(i=>i.quantity+' • '+i.description),c.payment&&'Pagamento: '+c.payment,c.freight&&'Frete: '+c.freight,c.origin&&'Expedição: '+c.origin,c.loading&&'Previsão: '+c.loading].filter(Boolean).join(' | ')+'. NF/XML ainda não localizado. Confira a marca e a unidade compradora; dados comerciais não substituem a NF.'+(r.confirmationWarning?' '+r.confirmationWarning:'')+(r.incomplete?' Pesquisa fiscal parcial.':'') ):(r.incomplete?'O XML correspondente ao pedido não foi encontrado nos e-mails consultados. A busca atingiu o limite de mensagens. Você pode preencher os campos manualmente.':'NF ainda não localizada. Continue manualmente e atualize após a emissão.')+(r.confirmationWarning?' '+r.confirmationWarning:''));}}catch(e){setError(e.message);}finally{invoiceLock.current=false;setInvoiceBusy(false);}}
 const invoiceMatches=invoicePreview&&invoicePreview.criteria.numeroPedidoFornecedor===String(supplier.numeroPedidoFornecedor||'').trim()&&(!invoicePreview.criteria.fornecedorId||invoicePreview.criteria.fornecedorId===supplier.fornecedorId)&&(!invoicePreview.criteria.unidadeId||invoicePreview.criteria.unidadeId===supplier.unidadeId)&&(!invoicePreview.fornecedorId||!supplier.fornecedorId||invoicePreview.fornecedorId===supplier.fornecedorId)&&(!invoicePreview.unidadeId||!supplier.unidadeId||invoicePreview.unidadeId===supplier.unidadeId);
 const matchedWarehousePreview=!warehouseStageLoad&&invoiceMatches&&invoicePreview.status==='FOUND'&&!invoicePreview.incomplete?
  {itens:invoicePreview.items,numero:invoicePreview.invoiceNumber}:null;
 const warehouseInvoice=savedWarehouseInvoice?.itens?.length?savedWarehouseInvoice:
  matchedWarehousePreview||(warehouseLookup?.key===warehouseLookupKey?warehouseLookup.invoice:null);
 const warehouseUnitCosts=fiscalUnitCosts(warehouseInvoice);
 const warehouseInvoiceLabel=warehouseInvoice?.numero?'NF-e '+warehouseInvoice.numero+' do fornecedor.':'NF-e do fornecedor.';
 const warehouseMissingCost=requestWarehouseCost&&warehouseLookup?.key!==warehouseLookupKey?
  'Buscando o custo da NF-e…':'Custo fiscal indisponível. Confira o XML da NF-e do fornecedor.';
 const warehouseCostSummary=showWarehouseCost&&<section aria-label="Custo da carga interna">
    <h4>Custo unitário da NF-e</h4>
    {warehouseUnitCosts.size>0?<><p>{warehouseInvoiceLabel}</p>
     {(warehouseInvoice.itens||[]).filter((item,index,rows)=>rows.findIndex(row=>row.produtoId===item.produtoId)===index&&
      warehouseUnitCosts.has(item.produtoId)).map(item=><p key={item.produtoId}>
      {item.produto||data.produtos?.find(product=>product.id===item.produtoId)?.nome} · {warehouseUnitCosts.get(item.produtoId).toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:6})}
     </p>)}</>:<p>{warehouseMissingCost}</p>}
   {warehouseInvoice?.unmatched?.length>0&&<p>Itens a identificar no XML: {warehouseInvoice.unmatched.join(' · ')}</p>}
   </section>;
 const aiButton=target=>{
  const upload=aiUploads[target];
  return <div><label className="ow-upload">Preencher com IA — selecionar PDF ou prints
   <input aria-label={'Preencher com IA '+target} type="file" multiple accept=".pdf,image/png,image/jpeg,image/webp" disabled={busy} onChange={e=>{readAI(e.target.files,target);e.target.value='';}}/>
  </label>{upload&&<div role={upload.status==='error'?'alert':'status'}>
   <p>{upload.status==='reading'?'Lendo arquivos com IA…':upload.status==='error'?upload.error:'Leitura concluída.'}</p>
   <ul>{upload.names.map((name,index)=><li key={index}>{name}</li>)}</ul>
  </div>}</div>;
 };
 async function openDoc(d){try{window.open(await documentURL(d),'_blank','noopener,noreferrer');}catch(e){setError(e.message);}}
 async function readInternalDocument(d){const response=await fetch(await documentURL(d),{cache:'no-store'});if(!response.ok)throw Error('Não foi possível baixar o documento original.');return new Uint8Array(await response.arrayBuffer());}
 async function sendBusiness(order,driver,channel='WHATSAPP',confirmed=false,semMotorista=!order.motoristaId){
  if(!driver&&!confirmed)await run({action:'SUPPLIER_PREVIEW',id:order.id,semMotorista});
  const prior=(data.comunicacoes||[]).some(j=>j.compraFornecedorId===order.id&&j.audience==='FORNECEDOR'&&j.canal==='EMAIL'&&(j.order?.revisao||0)===(order.revisao||0)&&['SENT','DELIVERED','READ','UNCERTAIN','FAILED'].includes(j.state));
  if(!driver&&(prior||order.pedidoRegistradoExternamente)&&!confirm('Enviar cópia desta versão por e-mail? Confira o histórico para evitar duplicidade.'))return 'Reenvio dispensado.';
  const queued=await run(driver?{action:'DRIVER_SEND',cargaId:order.id}:{action:'SUPPLIER_SEND',id:order.id,canal:'EMAIL',semMotorista,reenviar:prior||order.pedidoRegistradoExternamente===true,deferDispatch:true});
  const ids=queued.jobIds||[],id=ids[0];if(!id)throw new Error('Envio não foi preparado. Atualize a carga antes de continuar.');
  const dispatch=jobId=>supabase.functions.invoke('order-communications',{body:{action:'DISPATCH',jobId}});
  if(ids.length>1){
   const messages=[];
   for(const jobId of ids){
    try{const {data:out,error}=await dispatch(jobId);const result=out?.outcomes?.find(j=>j.id===jobId);
     messages.push(jobId.split(':').at(-1)+' — '+(result?.state==='SENT'?'PDF aceito pelo provedor.':result?.reason||out?.error||error?.message||'Confira o histórico.'));
    }catch(e){messages.push(e.message);}
   }
   if(onRefresh)await onRefresh().catch(()=>{});
   return messages.join(' • ');
  }
  const {data:out,error}=await dispatch(id);
  if(error||out?.error)throw new Error(out?.error||'Não foi possível confirmar o resultado. Confira o histórico antes de reenviar.');
  if(onRefresh)try{await onRefresh();}catch{}
  const result=out.outcomes?.find(j=>j.id===id);
  if(channel==='EMAIL'&&result?.state==='SENT')return 'Hostinger aceitou o e-mail com PDF. Confira a pasta Enviados; a entrega ao destinatário ainda não está comprovada.';
  if(['SENT','DELIVERED','READ'].includes(result?.state))return ({SENT:'WhatsApp Business aceitou o envio do PDF. A entrega será exibida quando confirmada.',DELIVERED:'PDF entregue pelo WhatsApp Business.',READ:'WhatsApp Business confirmou a leitura.'})[result.state];
  return result?.reason||out.message||'Envio preparado. Confira a situação no acompanhamento.';
 }
 function internalPurchasePDF(order){
  const load=(data.cargas||[]).find(c=>c.id===order.cargaId||c.compraFornecedorId===order.id);
  const transport=load||order;
  const driver=(data.motoristas||[]).find(m=>m.id===transport.motoristaId);
  const vehicle=activeVehicleFor(transport.motoristaId)?.vehicle;
  return pdf(internalPurchaseSnapshot(order,load,driver,vehicle),data,false,true);
 }
 async function retryCancellationNotices(cancellationId){
  const {data:result,error}=await supabase.functions.invoke('order-communications',{body:{action:'DISPATCH',cancellationId,retryRejected:true}});
  if(error||result?.error)throw Error(result?.error||error?.message||'Não foi possível atualizar os avisos.');
  await onRefresh?.();
 }
 async function notifySupplierCancellation(order){
  if(!confirm('Enviar ao fornecedor, por e-mail, a solicitação de cancelamento desta OS?'))return;
  try{
   const queued=await run({action:'SUPPLIER_NOTIFY_CANCEL',id:order.id});
   const {data:result,error}=await supabase.functions.invoke('order-communications',{body:{action:'DISPATCH',jobId:queued.jobIds[0]}});
   if(error||result?.error)throw Error(result?.error||error.message);
   setMessage(result.outcomes?.[0]?.reason||result.message);
   await onRefresh?.();
  }catch(e){setError(e.message);}
 }
 function reviewedSupplier(order,emailOnly=false){
  const supplier=(data.fornecedores||[]).find(f=>f.id===order.fornecedorId);
  const email=supplier?.emailPedidos||supplier?.email;
  const whatsapp=emailOnly?'':phone(supplier?.whatsapp);
  const semMotorista=supplierSendOptions[order.id]??!order.motoristaId;
  const missingTransport=!semMotorista&&order.modalidadeFrete!=='CIF'&&hasMissingSupplierTransport(order);
  const binding=fleetLoaded&&!fleetError?activeVehicleFor(order.motoristaId):null;
  const differs=!semMotorista&&order.modalidadeFrete!=='CIF'&&supplierTransportDiffers(order,binding);
  const blocked=differs?'O conjunto vinculado mudou. Edite e salve a compra para atualizar as placas antes de enviar.':missingTransport?'Confira o cadastro do motorista e do conjunto antes de enviar.':'';
  return <>
   {order.motoristaId&&<label><select aria-label="Motorista no pedido ao fornecedor" value={semMotorista?'sem':'com'}
    onChange={e=>setSupplierSendOptions(old=>({...old,[order.id]:e.target.value==='sem'}))}>
    <option value="com">Enviar com motorista</option><option value="sem">Enviar sem motorista</option>
   </select></label>}
   <SupplierSendPicker key={JSON.stringify([purchaseSnapshot(order),order.revisao,email,whatsapp,semMotorista])}
    order={order} email={email} phone={whatsapp} busy={busy} blocked={blocked} emailOnly={emailOnly}
    onPreview={()=>pdf(semMotorista?supplierOrderWithoutDriver(order):order,data)}
    onEmail={()=>sendBusiness(order,false,'EMAIL',false,semMotorista)}
    onPrepareWhatsapp={async()=>{
     const signal=AbortSignal.timeout(15000);
     const {data:prepared,error}=await supabase.functions.invoke('order-communications',{
      signal,
      body:{action:'SUPPLIER_WHATSAPP_PREPARE',id:order.id,snapshot:purchaseSnapshot(order),semMotorista}
     });
     if(error||!prepared?.pdf||!prepared?.phone){
      if(signal.aborted)throw Error('O preparo demorou mais que o esperado. Tente novamente.');
      if(error?.context?.status===401)throw Error('Sua sessão expirou. Entre novamente no Forte Gestão.');
      let detail=prepared?.error;
      if(!detail)try{detail=(await error?.context?.json())?.error;}catch{}
      throw Error(detail||'Não foi possível preparar o PDF para o WhatsApp.');
     }
     return prepared;
    }}/></>;
 }
 function shareDriverOrder(c){
  const snapshot={...driverOrderSnapshot(c),dataCarregamento:c.dataCarregamento};
  const driver=(data.motoristas||[]).find(m=>m.id===c.motoristaId);
  const fleet=activeVehicleFor(c.motoristaId);
  const changedBinding=c.vinculoFrotaId&&(!fleetLoaded||fleetError||!fleet||linkedTransportDiffers(c,fleet));
  const blocked=palletReleaseNeeded(c,data)?'Registre a liberação dos paletes antes do envio.':
   !isDriverSelectable(driver)?'Confira o cadastro do motorista antes do envio.':
   changedBinding?'Confira o conjunto atual e grave novamente a ordem.':'';
  return <ReviewedPDFSend key={JSON.stringify(snapshot)} previewLabel="Prévia da ordem de carregamento"
   sendLabel="Enviar ao motorista" makePDF={()=>purchaseReport(snapshot,true)}
   shareFilename={(c.numeroOS||c.codigo)+'-ORDEM-CARREGAMENTO.pdf'} busy={busy} blocked={blocked}/>;
 }
 function reviewedBilling(c){
  const reference=c.numeroOS||c.codigo;
  const message=encodeURIComponent('Olá! Segue a '+reference+' para faturamento.');
  return <ReviewedPDFSend key={c.id} autoPreview previewLabel="Prévia para faturamento"
   sendLabel="Abrir WhatsApp do faturamento" shareFilename={reference+'-FATURAMENTO.pdf'}
   shareUrl={'https://wa.me/5564999862600?text='+message} busy={busy}
   makePDF={async generatedAt=>{
    const {data:preview,error}=await supabase.functions.invoke('order-communications',{body:{action:'INTERNAL_LOAD_PREVIEW',cargaId:c.id}});
    if(error||!preview?.reviewToken)throw Error(preview?.error||error?.message||'Prévia para faturamento indisponível.');
    const sections=preview.sections.filter(section=>['Identificação da carga','Clientes e faturamento','Documentos vinculados'].includes(section.title));
    return sharedLoadPreviewReport(sections,generatedAt,'Faturamento');
   }}/>;
 }
 const receipts=(order,driver=false,showExternalReceipt=true,showSend=true,quoteSales)=>{const category=driver?'COMPROVANTE ENVIO MOTORISTA':'COMPROVANTE ENVIO FORNECEDOR',receipt=docBy(driver?{...data,documentos:(data.documentos||[]).filter(d=>!d.ordemAnterior&&(!d.motoristaId||d.motoristaId===order.motoristaId))}:data,category,driver?order.id:null,driver?null:order.id);return <><div className="ow-actions">{showSend&&<BusinessDocumentSend order={order} driver={driver} data={data} onSend={sendBusiness} busy={busy} explicitRecipient={standalone} onDownloadInternal={quoteSales?()=>internalPurchasePDF(order).catch(e=>setError(e.message)):undefined}/>}{quoteSales?<CustomerQuote key={order.id} sales={quoteSales} reference={order.numero}/>:(!driver||showSend)&&<button type="button" className="secondary" disabled={driver&&(!order.numeroPedidoFornecedor||!order.ordemRevisadaEm)} onClick={()=>(!driver&&standalone&&!showExternalReceipt?internalPurchasePDF(order):pdf(order,data,driver)).catch(e=>setError(e.message))}>{driver?'Gerar ordem de carregamento (PDF)':standalone&&!showExternalReceipt?'Baixar PDF do pedido — cópia interna':'Gerar PDF do pedido ao fornecedor'}</button>}</div>{showExternalReceipt&&<details><summary>Registrar envio feito fora do sistema / portal</summary>{fileInput('Anexar '+category.toLowerCase(),{categoria:category,...(driver?{cargaId:order.id}:{compraFornecedorId:order.id})})}<button type="button" disabled={!receipt||!!(driver?order.ordemEnviadaEm:order.envioComprovadoEm)} onClick={()=>{const destinatario=prompt('Destinatário que recebeu o envio:');if(!destinatario)return;const canal=prompt(driver?'Canal: WHATSAPP, EMAIL ou PORTAL':'Canal: EMAIL ou PORTAL','PORTAL');if(!canal)return;action({action:driver?'DRIVER_RECEIPT':'SUPPLIER_RECEIPT',...(driver?{cargaId:order.id}:{id:order.id}),documentoId:receipt.id,destinatario,canal});}}>Registrar envio comprovado</button></details>}</>;};
 function findOrder(){const matches=(data.cargas||[]).filter(c=>c.status!=='CANCELADA'&&c.fornecedorId===loading.fornecedorId&&norm(c.numeroPedidoFornecedor)===norm(loading.numeroPedidoFornecedor));if(matches.length!==1){setError('Não foi possível encontrar o pedido com identificação inequívoca. Selecione o fornecedor, informe o número e confira manualmente o documento.');return;}const c=matches[0];setLoading({...blank(),...c,cargaId:c.id,codigoClienteFornecedor:c.codigoFornecedor||supplierBuyerCode((data.fornecedores||[]).find(f=>f.id===c.fornecedorId),(data.unidades||[]).find(u=>u.id===c.unidadeId)),itens:c.itens||[],pagamento:c.condicaoFornecedor||'',origem:c.localCarregamento||c.origem||'',regraPallets:c.regraPallets||PALLETS[1],dataCarregamento:c.dataCarregamento||new Date().toISOString().slice(0,10),evidencia:c.evidenciaPedido||c.numeroPedidoFornecedor});setMessage('Carga encontrada pelo fornecedor e número oficial. Confira os dados antes de gravar.');setError('');}
 function assignmentChanged(c){return !!c&&(loading.motoristaId!==c.motoristaId||scopedEditor&&driverOrPlateChanged||loading.modalidadeFrete!==c.modalidadeFrete||loading.origem!==(c.localCarregamento||c.origem)||loading.destino!==c.destino||loading.regraPallets!==c.regraPallets||Number(loading.palletQuantidadeAjustada===''||loading.palletQuantidadeAjustada==null?sum(loading).suggestion:loading.palletQuantidadeAjustada)!==Number(c.palletQuantidade||0)||String(loading.codigoClienteFornecedor||'')!==String(c.codigoFornecedor||c.fornecedorSnapshot?.codigoCliente||c.fornecedorSnapshot?.codigoForte||''));}
 const sa=sum(sale,true),su=sum(supplier),lo=loading.cargaId?(data.cargas||[]).find(c=>c.id===loading.cargaId):null;
 const supplierBlocks=purchaseBlocks(supplier,su);
 const supplierPending=supplierBlocks.supplier||supplierBlocks.unit||supplierBlocks.payment||supplierBlocks.origin||supplierBlocks.destination||
  supplierBlocks.freight||supplierBlocks.pallets||supplierBlocks.capacity||!supplier.itens.length||
  supplier.itens.some(item=>supplierBlocks.product(item)||supplierBlocks.quantity(item)||supplierBlocks.cost(item));
 const scopedSupplierOrder=(showScopedSupplier||operationStage==='implantacao')&&scopedEditor?buildPedidosFTDossier(data,focusCargaId)?.order:null;
 const canEditDriverRegistry=scopedEditor&&canCorrectDriver;
 const currentLoadingVehicle=activeVehicleFor(loading.motoristaId)?.vehicle;
 const driverOrPlateChanged=!!lo&&(lo.motoristaId!==loading.motoristaId||
  !!currentLoadingVehicle&&(String(lo.veiculoId||'')!==String(currentLoadingVehicle.id)||linkedTransportDiffers(lo,activeVehicleFor(loading.motoristaId))));

 const scopedCifDriver=scopedEditor&&tab==='ordem'&&lo?.modalidadeFrete==='CIF';
 async function updateCifDriver(load,conferir=false){
  return run({action:'CIF_DRIVER_UPDATE',cargaId:load.id,motoristaId:loading.motoristaId,
   veiculoId:currentLoadingVehicle?.id||'',conferir,dataCarregamento:loading.dataCarregamento});
 }
 async function sendCifDriverOrder(load){
  if(cifSendLock.current)return;
  cifSendLock.current=true;
  setCifSending(true);
  try{
   if(!load.ordemRevisadaEm||loading.dataCarregamento!==load.dataCarregamento)await updateCifDriver(load,true);
   setMessage(await sendBusiness(load,true));
   setCifSendOpen(false);
  }catch(e){setError(e.message);}
  finally{cifSendLock.current=false;setCifSending(false);}
 }
 function cifDriverPanel(load){
  const driver=allDrivers.find(m=>m.id===loading.motoristaId);
  const binding=activeVehicleFor(loading.motoristaId);
  const vehicle=binding?.vehicle;
  const registeredPlates=vehicle?[vehicle.placa,...(vehicle.placas_carretas||[])]:[driver?.placa1,driver?.placa2,driver?.placa3,driver?.placa4];
  const plates=registeredPlates.filter(Boolean);
  const changed=driverOrPlateChanged||!!driver&&(load.motorista!==driver.nome||JSON.stringify(load.placas||[])!==JSON.stringify(plates));
  const waiting=!!supabase&&(!fleetLoaded||!!fleetError);
  const locked=busy||cifSending||!!load.finalizadaEm;
  const contact=phone(driver?.whatsapp||driver?.telefone);
  const blocked=changed?'Salve o motorista e as placas para enviar a ordem.':
   !load.numeroPedidoFornecedor?'Registre o número oficial do pedido do fornecedor na OS.':
   !contact?'Cadastre o WhatsApp do motorista com DDD.':
   !plates.length?'Registre a placa do conjunto para enviar.':'';
  const stagePurchase=operationStage==='carregamento'&&!load.numeroPedidoFornecedor&&buildPedidosFTDossier(data,load.id)?.order;
  const orderConfirmed=!!load.ordemRevisadaEm&&!changed&&loading.dataCarregamento===load.dataCarregamento;
  return <section aria-label="Motorista da carga CIF">
   <h3>Motorista · {load.numeroOS||load.codigo}</h3>
   <p>{load.fornecedor} · Frete CIF · Motorista indicado pela fábrica</p>
   <SearchSelect label="Motorista da ordem, CPF ou placa" invalid={!load.motoristaId&&!String(load.motorista||'').trim()} value={loading.motoristaId} options={driverOptions}
    onChange={id=>{setCifSendOpen(false);selectDriver(loading,setLoading,id);}}/>
   {driver&&<p>Placas: {plates.join(' / ')||'A registrar'}</p>}
   {canEditDriverRegistry&&driver&&<div className="ow-actions">
    <button type="button" className="secondary" disabled={locked} onClick={()=>setQuickRegistry({kind:'motoristas',id:driver.id,mode:'profile',forForm:'dossie'})}>Abrir ficha completa do motorista</button>
    <button type="button" className="secondary" disabled={locked} onClick={()=>setQuickRegistry({kind:'motoristas',id:driver.id,mode:'link-vehicle',forForm:'ordem'})}>Alterar placa / conjunto</button>
   </div>}
   {fleetError&&<p role="alert">{fleetError}</p>}
   {stagePurchase&&<div className="ow-actions">
    <Input label="Número oficial do pedido" aria-invalid={!load.numeroPedidoFornecedor||undefined} value={loading.numeroPedidoFornecedor} disabled={locked}
     onChange={numeroPedidoFornecedor=>setLoading({...loading,numeroPedidoFornecedor})}/>
    <button type="button" className="secondary" disabled={locked||!String(loading.numeroPedidoFornecedor||'').trim()} onClick={()=>{
     const evidencia=prompt('Informe a referência do retorno do fornecedor:');
     if(evidencia?.trim())action({action:'OFFICIAL_CONFIRM',id:stagePurchase.id,numeroPedidoFornecedor:loading.numeroPedidoFornecedor,evidencia});
    }}>Registrar número oficial</button>
   </div>}
   <div className="ow-load-actions">
    <button type="button" className="secondary" disabled={locked||waiting||!driver||!changed}
     onClick={()=>updateCifDriver(load).catch(()=>{})}>Salvar motorista na OS</button>
    <button type="button" disabled={locked} aria-expanded={cifSendOpen} onClick={()=>setCifSendOpen(v=>!v)}>Enviar ordem de carregamento</button>
   </div>
   {operationStage==='carregamento'&&!cifSendOpen&&<div className="ow-actions">
    <Input label="Data do carregamento" type="date" value={loading.dataCarregamento} disabled={locked}
     onChange={dataCarregamento=>setLoading({...loading,dataCarregamento})}/>
    <button type="button" className="ow-stage-confirm" disabled={locked||waiting||changed||!driver||!load.numeroPedidoFornecedor||!loading.dataCarregamento||orderConfirmed}
     onClick={()=>updateCifDriver(load,true).catch(()=>{})}>{orderConfirmed?'Ordem conferida':'Gravar ordem conferida'}</button>
    {operationStage==='carregamento'&&!orderConfirmed&&<small className="ow-blocking-note">Grave e confira a ordem para avançar.</small>}
   </div>}
   {cifSendOpen&&<section className="ow-preview" aria-label="Conferir envio ao motorista">
    <h4>Conferir envio ao motorista</h4>
    <p><b>Para:</b> {driver?.nome||'Motorista a definir'}{contact&&' · '+contact}</p>
    <p><b>Pedido:</b> {load.numeroPedidoFornecedor||'A registrar'} · <b>Placas:</b> {plates.join(' / ')||'A registrar'}</p>
    <p><b>Retirada:</b> {load.localCarregamento||load.origem} · <b>Destino:</b> {load.destino}</p>
    <Input label="Data do carregamento" type="date" value={loading.dataCarregamento} disabled={locked}
     onChange={dataCarregamento=>setLoading({...loading,dataCarregamento})}/>
    {blocked&&<p role="status">{blocked}</p>}
    <button type="button" disabled={locked||waiting||!!blocked||!loading.dataCarregamento}
     onClick={()=>sendCifDriverOrder(load)}>{cifSending?'Enviando…':'Confirmar e enviar por WhatsApp'}</button>
   </section>}
  </section>;
 }
 const saleCustomer=(data.clientes||[]).find(c=>c.id===sale.clienteId);
 const saleCustomerPayment=registeredCustomerPayment(saleCustomer);
 const salesGroups=Object.values((data.vendas||[]).filter(v=>v.status!=='CANCELADA').reduce((out,v)=>{const key=v.grupoPedidoId||v.id;out[key]??={id:key,numero:v.numeroVenda,cliente:v.cliente,rows:[]};out[key].rows.push(v);return out;},{}));
 const recordedSaleLinks=new Set((data.cargas||[]).flatMap(c=>c.vendaIds||[]));
 const unassignedSales=salesGroups.filter(g=>!recordedSaleLinks.has(g.id)&&
  g.rows.every(v=>!v.cargaId&&!recordedSaleLinks.has(v.id)&&!terminalSale(v)))
  .map(g=>({value:g.id,label:g.numero+' • '+g.cliente}));
 async function changeDossierDriver(c,motoristaId){
  const binding=activeVehicleFor(motoristaId);
  const candidate=allDrivers.find(m=>m.id===motoristaId);
  return run({action:'LOAD_ASSIGN',revisarMotorista:true,prepararCadastro:isDriverDraftSelectable(candidate)&&!isDriverSelectable(candidate),cargaId:c.id,fornecedorId:c.fornecedorId,motoristaId,veiculoId:binding?.vehicle.id||'',placaVeiculo:binding?.vehicle.placa||'',modalidadeFrete:c.modalidadeFrete,origem:c.localCarregamento||c.origem,destino:c.destino,regraPallets:c.regraPallets,palletQuantidadeAjustada:c.palletQuantidade,justificativaPallets:c.justificativaPallets||''});
 }
 function backFromEditor(){const form=tab==='fornecedor'?supplier:tab==='ordem'?loading:tab==='venda'?sale:null;const baseline=editorBaseline.current;if(form&&baseline?.tab===tab&&baseline.value!==JSON.stringify(form)&&!confirm('Existem alterações ainda não gravadas. Voltar à OS sem salvar?'))return;returnToDossier();}
 function returnToDossier(field=returnField){setOrderStage(null);editorBaseline.current=null;setQuickRegistry(null);setReturnField(field);setError('');setPreview(null);setGeneratedPurchase(null);setTab('dossie',{replace:true});}
 async function savePurchase(){
  if(paymentSaveLock.current)return;
  paymentSaveLock.current=true;
  setSavingPaymentFiles(true);
  const {clienteDestino,fichasVenda,...purchase}=supplier;
  let out;
  try{
   if(!supplier.id&&supplier.modalidadeFrete==='FOB'&&supplier.motoristaId&&supplier.freteMotoristaId===supplier.motoristaId&&String(supplier.fretePorTon??'').trim()&&!(Number(supplier.fretePorTon)>0))throw Error('Informe o frete combinado por tonelada ou deixe em branco.');
   const ids=purchaseCustomerIds(supplier);
   const products=supplier.itens.map(item=>({...item,produto:(data.produtos||[]).find(p=>p.id===item.produtoId)?.nome}));
   const plan=(supplier.distribuicaoPlanejada||[]).filter(row=>ids.includes(row.clienteId)&&products.some(item=>item.produtoId===row.produtoId));
   const direct=supplier.destinoTipo==='VENDA DIRETA';
   const vendasImplantacao=purchaseCustomerSales&&direct?ids.flatMap(id=>{
    const draft=implantationSaleDraft(data,supplier,id);
    if(draft.recorded.length)return [];
    const name=customerDisplayName(draft.customer)||'Cliente vinculado';
    if(!draft.lines.length||!draft.destino.trim()||!draft.vendedorId||!draft.formaPagamento||!draft.condicaoPagamento.trim())
     throw Error(name+' — confira endereço, vendedor, forma de pagamento, prazo e produtos.');
    const itens=draft.lines.map(row=>{
     const price=canEditImplantationSalePrice?row.precoUnitario:undefined;
     return {produtoId:row.produtoId,qtd:row.qtd,precoUnitario:price??salePrice(data,id,row.produtoId,supplier.cargaId,supplier.itens)};
    });
    if(itens.some(row=>!(Number(row.precoUnitario)>0)))throw Error(name+' — informe um preço de venda para cada produto.');
    return [{clienteId:id,vendedorId:draft.vendedorId,destino:draft.destino,formaPagamento:draft.formaPagamento,condicaoPagamento:draft.condicaoPagamento,itens}];
   }):[];
   const distribuicaoPlanejada=validatePlannedDistribution(direct?plan:[],products,ids);
   for(const venda of vendasImplantacao){
    venda.documentosPagamento=await uploadPendingPayments(purchaseAttachmentScope+':'+venda.clienteId);
   }
   out=await run({...purchase,distribuicaoPlanejada,...(vendasImplantacao.length?{vendasImplantacao}:{}),action:supplier.id?'SUPPLIER_EDIT':'SUPPLIER_CREATE',
    fretePorTon:!supplier.id&&supplier.modalidadeFrete==='FOB'&&supplier.motoristaId&&supplier.freteMotoristaId===supplier.motoristaId?supplier.fretePorTon:'',
    ...(standalone?{destinacaoExclusiva:true}:{}),vendaIds:saleIds,palletQuantidade:su.suggestion,
    itens:supplier.itens.map(i=>({...i,custoUnitario:supplier.gmailInvoiceSourceId?i.custoUnitario:
     supplierCost(data,supplier.fornecedorId,i.produtoId,supplier.modalidadeCompra,supplier.origem,supplier.unidadeId)}))});
   if(vendasImplantacao.length&&out.vendasImplantacao?.length!==vendasImplantacao.length)
    throw Error('Vendas não confirmadas pelo servidor. Atualize a OS antes de gravar novamente.');
   for(const id of ids)clearPaymentFiles(purchaseAttachmentScope+':'+id);
  }catch(error){setError(error.message);return;}
  finally{paymentSaveLock.current=false;setSavingPaymentFiles(false);}
  clearPurchaseDraft(purchaseDraftId(supplier));
  setSupplier(blank());
  setInvoicePreview(null);
  if(out.id){
   setGeneratedPurchase(out);
   setOrderStage(supplier.purchaseChannel==='EMAIL'?{orderId:out.id,stage:'supplier',emailOnly:true}:null);
   if(standalone){
    setPurchaseContext(out.id);
    if(out.cargaId)setDossierFocus(out.cargaId);
    editorBaseline.current=null;
   }
  }
  if(onImplantationPurchaseSaved&&out.cargaId){
   onImplantationPurchaseSaved(out.cargaId,out.vendasImplantacao?.length?'':out.clienteDestinoId??(supplier.clienteDestinoId||clienteDestino?.id||''));
  }
  if(standalone||!supplier.gmailInvoiceSourceId||!out.cargaId)return;
  try{
   const synced=await run({action:'SUPPLIER_DOCS_SYNC',cargaId:out.cargaId});
   setMessage(synced.count?'OS gravada; '+synced.count+' documento(s) vinculados.':'OS gravada. Nenhum documento vinculado automaticamente; confira a conciliação.');
  }catch(e){setError('OS gravada. Importação documental pendente: '+e.message);}
 }
 function editPurchase(order){
  const next={...blank(),...order,itens:structuredClone(order.itens||[])};
  editorBaseline.current={tab:'fornecedor',value:JSON.stringify(next)};
  setSupplier(recoverPurchase(next));
  window.scrollTo({top:0,behavior:'smooth'});
 }
 function billingForLoad(load){
  const rows=(buildPedidosFTDossier(data,load.id)?.sales||[]).filter(v=>!v.excluidaEm&&!/REPROVAD/i.test(v.status||''));
  if(load.destinoTipo==='GALPÃO'&&(load.destinacaoExclusiva||!rows.length))return <p className="ow-hint">Cliente: Forte Atacarejo Ltda. • Unidade própria. Faturamento ao cliente dispensado.</p>;
  const qty=rows.reduce((total,v)=>total+Number(v.qtd||0),0);
  const ready=rows.length>0&&qty===Number(load.qtd)&&rows.every(v=>v.clienteId&&Number(v.precoUnitario)>0&&v.formaPagamento&&v.condicaoPagamento);
  return ready?reviewedBilling(load):<p className="ow-hint">Distribua toda a carga entre os clientes e confira os preços e as condições de pagamento antes de enviar ao faturamento.</p>;
 }
 function conferenceForLoad(load){
  const request=async body=>{
   const {data:result,error}=await supabase.functions.invoke('order-communications',{body:{cargaId:load.id,...body}});
   if(error||result?.error){
    let detail=result?.error;
    if(!detail)try{detail=(await error?.context?.json())?.error;}catch{}
    throw Error(detail||error?.message||'Conferência indisponível.');
   }
   return result;
  };
  return <ReviewedPDFSend key={load.id} previewLabel="Prévia da conferência" sendLabel="Enviar dossiê ao Pedro"
   busy={busy} externalReview makePDF={async generatedAt=>{
    const preview=await request({action:'INTERNAL_LOAD_PREVIEW',conference:true});
    if(!preview?.reviewToken)throw Error('Prévia da conferência indisponível.');
    return {pdf:sharedLoadPreviewReport(preview.sections,generatedAt,'Conferência — Pedro'),reviewToken:preview.reviewToken};
   }} onSend={async (generatedAt,reviewToken)=>{
    const result=await request({action:'INTERNAL_DOSSIER_SEND',documentType:'CONFERENCE',role:'PEDRO',generatedAt,reviewToken});
    if(onRefresh)await onRefresh().catch(()=>{});
    return result.message;
   }}/>;
 }
 function purchaseActions(order,load,edit=()=>editPurchase(order)){
  const stage=orderStage?.orderId===order.id?orderStage.stage:'';
  const archived=order.status==='CANCELADO'||load?.status==='CANCELADA';
  const canOpenDriver=!!load&&!archived&&!load.finalizadaEm;
  const canSendInternal=!!load&&!archived&&isCreditMaster&&!!supabase;
  const canQuote=standalone&&!!load&&!archived;
  const choose=next=>setOrderStage(stage===next?null:{orderId:order.id,stage:next});
  if(archived)return <p>Pedido excluído · OS anulada</p>;
  return <>
   <div className="ow-actions ow-purchase-toolbar" role="group" aria-label="Ações do pedido">
    <button type="button" disabled title="Abra a edição para gravar alterações">Gravar</button>
    <button type="button" className="secondary" disabled={busy||!canEditPurchase(data,order)} onClick={edit}>Editar</button>
    <button type="button" className="secondary" aria-expanded={stage==='supplier'} onClick={()=>choose('supplier')}>Fornecedor</button>
    <button type="button" className="secondary" aria-expanded={stage==='driver'} disabled={!canOpenDriver} onClick={()=>choose('driver')}>Motorista</button>
    <button type="button" className="secondary" aria-expanded={stage==='billing'} disabled={!canSendInternal&&!canQuote} onClick={()=>choose('billing')}>Faturamento</button>
    <button type="button" className="secondary" aria-expanded={stage==='conference'} disabled={!canSendInternal} onClick={()=>choose('conference')}>Conferência</button>
   </div>
   {stage==='supplier'&&<section aria-label="Pedido ao fornecedor">{reviewedSupplier(order,orderStage?.emailOnly)}</section>}
   {stage==='driver'&&canOpenDriver&&(load.ordemRevisadaEm&&load.numeroPedidoFornecedor?shareDriverOrder(load):<>
    <p className="ow-hint">Informe o número oficial do fornecedor e confira a ordem de carregamento para enviar.</p>
    <button type="button" onClick={()=>openFTSection('ordem',load.id,2)}>Preparar ordem ao motorista</button>
   </>)}
   {stage==='billing'&&(canSendInternal||canQuote)&&<section aria-label="Faturamento da OS">
    {canSendInternal&&billingForLoad(load)}
    {canQuote&&<CustomerQuote key={order.id} sales={buildPedidosFTDossier(data,load.id)?.sales||[]} reference={order.numero}/>}
    {standalone&&tab!=='dossie'&&<button type="button" className="secondary" onClick={()=>returnToDossier(3)}>Abrir distribuição da OS</button>}
   </section>}
   {stage==='conference'&&canSendInternal&&conferenceForLoad(load)}
  </>;
 }
 function intakeDriverFields(fiscal){
  const identification=fiscal?.driver;
  if(!identification?.id)return {};
  const driver=(data.motoristas||[]).find(row=>row.id===identification.id);
  return driver&&isDriverDraftSelectable(driver)?{motoristaId:driver.id,veiculoId:identification.vehicleId,placaVeiculo:identification.plate}:{};
 }
 function openCiplanPortal(confirmation){
  if(supplier.ciplanPortalNumber===confirmation.numero&&tab==='fornecedor')return;
  const baseline=editorBaseline.current;
  if(tab==='fornecedor'&&baseline?.tab==='fornecedor'&&baseline.value!==JSON.stringify(supplier)&&
     !confirm('Abrir a confirmação da Ciplan e sair do pedido em edição?'))return;
  const registered=(data.fornecedores||[]).find(f=>f.id==='f-ciplan'&&f.ativo!==false);
  if(!registered){setError('Confira o cadastro da CIPLAN antes de abrir o pedido.');return;}
  const buyer=ciplanPortalBuyer(data);
  if(!buyer){setError('Confira o cadastro da filial de Caldas Novas.');return;}
  const expeditions=supplierExpeditions(data,registered.id);
  const origin=expeditions.length===1?expeditions[0].nome:'';
  const fiscal=confirmation.fiscalGmail||(initialSupplierIntakeId==='ciplan:'+confirmation.numero?initialIntakeFiscal:null);
  const registeredPlan=confirmation.distribuicaoPlanejada||[];
  const planCustomers=[...new Set(registeredPlan.map(item=>item.clienteId))];
  const firstCustomer=(data.clientes||[]).find(customer=>customer.id===planCustomers[0]&&customer.ativo!==false);
  const next={...blank(),...intakeDriverFields(fiscal),numero:confirmation.os,fornecedorId:registered.id,unidadeId:buyer.id,origem:origin,ciplanPortalNumber:confirmation.numero,
   numeroPedidoFornecedor:confirmation.numero,origemPreenchimento:'PORTAL CIPLAN — Gmail fiscal',
   destinoTipo:'A DEFINIR',modalidadeFrete:ciplanPortalFreight,pagamento:fiscal?.payment?.term||ciplanPortalPayment,
   regraPallets:supplierPalletRule(registered)||PALLETS[1],
   itens:ciplanPortalItems(confirmation,supplierProducts(data,registered.id)).map(item=>({...blankItem(),...item,
    custoUnitario:item.produtoId?supplierCost(data,registered.id,item.produtoId,'PADRAO',origin,buyer.id)??'':''}))};
  setError('');setMessage('');setPreview(null);setInvoicePreview(null);setGeneratedPurchase(null);setPurchaseContext('');
  setDossierFocus('');setExpanded('');
  const draft=firstCustomer?{...purchaseWithCustomer({...next,destinoTipo:'VENDA DIRETA'},firstCustomer),
   clientesDestinoIds:planCustomers,distribuicaoPlanejada:registeredPlan}:next;
  const recovered=recoverPurchase(draft);
  setSupplier(recovered);editorBaseline.current={tab:'fornecedor',value:JSON.stringify(recovered)};
  setTab('fornecedor');window.scrollTo({top:0,behavior:'instant'});
 }
 function openSupplierIntake(row){
  const order=resolveSupplierIntake(data,row);
  if(order?.cargaId){openFTSection('dossie',order.cargaId,2);return;}
  const supplierRecord=(data.fornecedores||[]).find(f=>f.id===row.fornecedorId&&f.ativo!==false);
  if(!supplierRecord){setError('Confira o cadastro deste fornecedor.');return;}
  const baseline=editorBaseline.current;
  if(tab==='fornecedor'&&baseline?.tab==='fornecedor'&&baseline.value!==JSON.stringify(supplier)&&
     !confirm('Abrir outro pedido e sair da edição atual?'))return;
  const fiscal=row.fiscalGmail||(initialSupplierIntakeId===row.id?initialIntakeFiscal:null);
  const buyerCnpj=fiscal?.buyerCnpj||row.cnpjComprador;
  const buyers=(data.unidades||[]).filter(u=>u.ativo!==false&&buyerCnpj&&String(u.cnpj||'').replace(/\D/g,'')===buyerCnpj);
  const origins=supplierExpeditions(data,row.fornecedorId);
  const driver=(data.motoristas||[]).find(m=>m.id===row.motoristaRecebidoId);
  const pickable=driver&&isDriverDraftSelectable(driver);
  const catalog=supplierProducts(data,row.fornecedorId);
  const receivedItems=(row.itensRecebidos||[]).map(received=>{
   const matches=catalog.filter(p=>[p.nome,p.nomeExatoContador].some(name=>name&&norm(name)===norm(received.produto)));
   const product=matches.length===1?matches[0]:null;
   return {...blankItem(),produtoId:product?.id||'',marca:product?.marca||'',qtd:String(received.qtd)};
  });
  const town=norm(row.origemRecebida||'').replace(/^VCB\s*[-–]\s*/,'').replace(/^(?:FABRICA|CD)\s+/,'');
  const matchingOrigins=origins.filter(origin=>town&&norm(origin.nome).replace(/(?:\s+[-/]?\s*|[-/]\s*)[A-Z]{2}$/,'')===town);
  const terms=row.prazoRecebido?supplierTerms(data,row.fornecedorId).filter(term=>JSON.stringify(paymentDays(term))===JSON.stringify([row.prazoRecebido])):[];
  const next={...blank(),numero:row.os||'',intakeId:row.os?row.id:'',fornecedorId:row.fornecedorId,unidadeId:buyers.length===1?buyers[0].id:'',
   pagamento:fiscal?.payment?.term||(terms.length===1?terms[0]:''),
   ...(row.motoristaRecebidoId?(pickable?{motoristaId:driver.id,veiculoId:row.veiculoRecebidoId||'',placaVeiculo:row.placa||''}:{}):intakeDriverFields(fiscal)),
   numeroPedidoFornecedor:row.numero||'',origem:matchingOrigins.length===1?matchingOrigins[0].nome:origins.length===1?origins[0].nome:'',
   origemPreenchimento:row.channel+' — '+row.contact+' — '+row.messageId,
   modalidadeFrete:supplierFreightMode(supplierRecord),destinoTipo:'A DEFINIR',
   regraPallets:supplierPalletRule(supplierRecord)||PALLETS[1],
   itens:receivedItems.length?receivedItems:[{...blankItem(),qtd:row.qtd?String(row.qtd):''}]};
  setError('');setMessage('Confira o produto, o prazo e o destino antes de gravar a OS.');
  setPreview(null);setInvoicePreview(null);setGeneratedPurchase(null);setPurchaseContext('');setDossierFocus('');setExpanded('');
  const draft=recoverPurchase(next);
  setSupplier(draft);editorBaseline.current={tab:'fornecedor',value:JSON.stringify(draft)};
  setTab('fornecedor');window.scrollTo({top:0,behavior:'instant'});
 }
 useEffect(()=>{
  if(!initialSupplierIntakeId)return;
  if(initialSupplierIntakeId.startsWith('ciplan:')){
   const entry=ciplanPending.find(row=>'ciplan:'+row.numero===initialSupplierIntakeId);
   if(entry&&entry.frete===ciplanPortalFreight)openCiplanPortal(entry);
   else if(entry)setError('Confira no portal o frete informado neste pedido.');
   return;
  }
  const entry=(data.supplierIntake||[]).find(row=>row.id===initialSupplierIntakeId);
  if(entry)openSupplierIntake(entry);
 },[initialSupplierIntakeId]);
 function continueAgentPurchase(draft){
  setGeneratedPurchase(null);
  const registered=(data.fornecedores||[]).find(f=>f.id===draft.fornecedorId);
  const next={...blank(),...draft,freteMotoristaId:draft.motoristaId,destinoTipo:'A DEFINIR',
   regraPallets:supplierPalletRule(registered)||PALLETS[1],
   itens:draft.itens.map(item=>({...blankItem(),...item,marca:(data.produtos||[]).find(p=>p.id===item.produtoId)?.marca||''}))};
  setError('');setPreview(null);setPurchaseContext('');setSupplier(next);
  editorBaseline.current={tab:'fornecedor',value:JSON.stringify(blank())};
  setMessage('Dados da prévia carregados. Confira e grave o pedido para gerar a OS.');
  setTab('fornecedor');window.scrollTo({top:0,behavior:'instant'});
 }
 function openFTSection(target,cargaId,field=0){
  if(target==='venda')setCreditPrompt(null);
  setReturnField(field);setError('');setMessage('');setPreview(null);
  if(target==='pedido-email'){
   openFTSection('novo-fornecedor');
   setSupplier(old=>({...old,purchaseChannel:'EMAIL'}));
   return;
  }
  if(target==='novo-fornecedor'){setGeneratedPurchase(null);const next=blank();editorBaseline.current={tab:'fornecedor',value:JSON.stringify(next)};setPurchaseContext('');setSupplier(recoverPurchase(next));setFilters({...filters,query:'',status:'',from:'',to:''});setTab('fornecedor');window.scrollTo({top:0,behavior:'instant'});return;}
  if(target==='venda'){const next={...sale,osVendaId:cargaId||'',clienteId:'',ordemCompraCliente:'',destino:'',condicaoPagamento:'',formaPagamento:'',itens:[blankItem()]};setSale(next);editorBaseline.current={tab:'venda',value:JSON.stringify(next)};}
  if(cargaId){setDossierFocus(cargaId);setExpanded(cargaId);}
  const c=(data.cargas||[]).find(x=>x.id===cargaId);
  if(c&&target==='ordem'){
   const f=(data.fornecedores||[]).find(x=>x.id===c.fornecedorId);
   const unit=(data.unidades||[]).find(x=>x.id===c.unidadeId);
   const linkedOrder=(data.comprasFornecedor||[]).find(o=>o.id===c.compraFornecedorId||o.cargaId===c.id);
   const next={...blank(),...c,cargaId:c.id,numeroPedidoFornecedor:c.numeroPedidoFornecedor||linkedOrder?.numeroPedidoFornecedor||'',codigoClienteFornecedor:c.codigoFornecedor||supplierBuyerCode(f,unit),pagamento:c.condicaoFornecedor||'',origem:c.localCarregamento||c.origem||'',evidencia:c.evidenciaPedido||c.numeroPedidoFornecedor||''};
   editorBaseline.current={tab:'ordem',value:JSON.stringify(next)};setLoading(next);
  }
  if(c&&target==='fornecedor'){
   const o=(data.comprasFornecedor||[]).find(x=>x.id===c.compraFornecedorId||x.cargaId===c.id);
   if(o){setGeneratedPurchase(null);if(field===1&&canEditPurchase(data,o)){const next={...blank(),...o,itens:structuredClone(o.itens||[])};editorBaseline.current={tab:'fornecedor',value:JSON.stringify(next)};setSupplier(recoverPurchase(next));}else{editorBaseline.current=null;setSupplier(blank());}setPurchaseContext(o.id);setFilters({...filters,query:o.numero||c.codigo||'',status:'',from:'',to:''});}else {setError('Esta carga não possui pedido de compra registrado. Confira a origem da operação.');return;}
  }
  setTab(target);
  window.scrollTo({top:0,behavior:'instant'});
 }
 useEffect(()=>{
  if(scopedEditor&&initialPurchaseEdit)openFTSection('fornecedor',focusCargaId,1);
 },[scopedEditor,initialPurchaseEdit,focusCargaId]);
 const communicationsDossier=communicationsScope?.cargaId?buildPedidosFTDossier(data,communicationsScope.cargaId):null;
 const communicationsData=communicationsDossier?{
  comprasFornecedor:communicationsDossier.order?[communicationsDossier.order]:[],
  comunicacoes:communicationsDossier.communications,
  retornosFornecedor:communicationsDossier.returns,
 }:data;
 async function dispatchCommunications(){
  async function dispatch(body){
   const {data:out,error}=await supabase.functions.invoke('order-communications',{body:{action:'DISPATCH',...body}});
   if(error||out?.error)throw Error(out?.error||'Envio indisponível. Confira a configuração da integração.');
   return out;
  }
  if(!communicationsDossier){
   if(communicationsScope?.scoped)throw Error('Selecione uma OS.');
   const out=await dispatch({});
   if(onRefresh)await onRefresh();
   return out.message;
  }
  const jobs=communicationsDossier.communications.filter(job=>job.id&&job.audience!=='CLIENTE'&&
   (job.audience!=='INTERNO'||isCreditMaster&&job.kind===INTERNAL_OS_CANCELLED)&&
   ['QUEUED','BLOCKED'].includes(job.state)).slice(0,10);
  if(!jobs.length)return 'Nenhum envio pendente nesta OS.';
  let sent=0,blocked=0;
  try{
   for(const job of jobs){
    const out=await dispatch({jobId:job.id});
    sent+=Number(out.sent||0);blocked+=Number(out.blocked||0);
   }
  }finally{if(onRefresh)await onRefresh();}
  return sent+' envio(s) aceito(s) pelo provedor; '+blocked+' bloqueado(s) nesta OS.';
 }
 const openCommunications=event=>{
  const options=event.currentTarget.closest('details');
  if(options){
   options.open=false;
   options.querySelector('summary')?.focus();
  }
  const cargaId=tab==='venda'?sale.osVendaId:tab==='ordem'?loading.cargaId:
   tab==='fornecedor'?(generatedLoad?.id||existingPurchase?.cargaId):tab==='dossie'&&standalone?
    ordersForUnit(data.cargas,selectedUnit).find(load=>load.id===dossierFocus)?.id:dossierFocus||expanded;
  setCommunicationsScope({scoped:standalone||embedded||Boolean(focusCargaId||cargaId),cargaId:cargaId||(embedded?focusCargaId:'')});
  communicationsDialog.current.showModal();
 };
 const communicationsAction=<button type="button" className="secondary" onClick={openCommunications}>Histórico de comunicação</button>;
 const purchaseMenu=<>{communicationsAction}{extraActions}</>;
 const visibleOperationLoads=tab==='cargas'?ordersForUnit(data.cargas,(focusCargaId||standalone&&dossierFocus)?'':selectedUnit).filter(c=>(focusCargaId||standalone&&dossierFocus)?c.id===(focusCargaId||dossierFocus)&&c.status!=='CANCELADA':standalone?operationStatus(c)==='Pendentes':!operationFilter||operationStatus(c)===operationFilter):[];
 const stageLoad=operationStage?(data.cargas||[]).find(c=>c.id===focusCargaId):null;
 const stageOrderConfirmed=operationStage==='carregamento'&&!!lo?.ordemRevisadaEm&&!assignmentChanged(lo)&&loading.dataCarregamento===lo.dataCarregamento&&loading.numeroPedidoFornecedor===lo.numeroPedidoFornecedor&&loading.evidencia===(lo.evidenciaPedido||lo.numeroPedidoFornecedor||'');
 const finishDocumentEdit=savedEditDocuments&&onFinishOSEdit&&
  <div className="ow-actions"><button type="button" disabled={busy||savingPaymentFiles} onClick={onFinishOSEdit}>
   Concluir e voltar · {returnStageName}
  </button></div>;
 function stageDocuments(load,{invoiceOnly=false,validate=false,withoutSales=false}={}){
  const documents=loadDocuments(load).filter(d=>(d.storagePath||d.fileId||d.gmailSourceId)&&
   (!withoutSales||!d.vendaId)&&
   (!invoiceOnly||SUPPLIER_INVOICE_TYPES.includes(d.categoria)));
  const invoicePending=invoiceOnly&&loadingStagePending(data,load).includes('Nota fiscal do fornecedor anexada');
  return <section className={invoicePending?'ow-blocking-section':undefined} aria-label={invoiceOnly?'Nota fiscal do fornecedor':'Documentos da OS'}>
   <h4>{invoiceOnly?'Nota fiscal do fornecedor':'Documentos da OS'}</h4>
   {documents.map(doc=><div className="ow-docrow" key={doc.id}>
    <span><strong>{doc.categoria}</strong><br/>{doc.filename} · {doc.validationStatus}</span>
    <button type="button" className="secondary" onClick={()=>doc.storagePath||doc.gmailSourceId?openDoc(doc):openFile(doc.fileId).catch(e=>setError(e.message))}>Abrir arquivo</button>
    {validate&&doc.cargaId===load.id&&doc.categoria!=='COMPROVANTE FRETE'&&doc.validationStatus!=='VALIDADO'&&
     <button type="button" disabled={busy} onClick={()=>{
      const evidencia=prompt('Informe a referência conferida no documento:');
      if(evidencia?.trim())action({action:'DOCUMENT_VALIDATE',cargaId:load.id,documentoId:doc.id,evidencia});
     }}>Validar documento</button>}
   </div>)}
   {!documents.length&&<p>Nenhum arquivo anexado nesta etapa.</p>}
   {invoiceOnly&&isCreditMaster&&supabase&&<button type="button" className="secondary" disabled={busy||!!load.finalizadaEm} onClick={async()=>{
    setBusy(true);setError('');setMessage('');
    try{
     const result=await importSupplierDocuments(supabase,load.id);
     if(result.count)await onRefresh?.();
     setMessage(result.count?result.count+' documento(s) vinculado(s).':'Nenhum novo documento vinculado.');
    }catch(error){setError(error.message);}
    finally{setBusy(false);}
   }}>Buscar nota fiscal no Gmail</button>}
   {invoiceOnly&&fileInput('Anexar nota fiscal do fornecedor (PDF ou XML)',{cargaId:load.id,categoria:'NF FORNECEDOR'},busy||Boolean(load.finalizadaEm&&!editOSCorrections))}
  </section>;
 }
 if(editOSCorrections&&stageLoad&&operationStage==='carregamento'&&
    (stageLoad.etapasConcluidas?.carregamento||stageLoad.ordemRevisadaEm||stageLoad.finalizadaEm||stageLoad.modalidadeFrete==='CIF')){
  const original=(stageLoad.itensPedido||stageLoad.itens||[]);
  const haveFleet=Boolean(supabase)&&(!fleetLoaded||!!fleetError);
  return <section className="ow" aria-label="Corrigir carregamento da OS">
   <h3>Carregamento · {stageLoad.numeroOS}</h3>
   {error&&<p role="alert" className="ow-error">{error}</p>}
   {message&&<p role="status" className="ow-success">{message}</p>}
   <fieldset disabled={busy||savingPaymentFiles||!!capacityPrompt}>
    <SearchSelect label="Motorista, CPF ou placa" value={loading.motoristaId} options={driverOptions}
     onChange={motoristaId=>selectDriver(loading,setLoading,motoristaId)}/>
    {linkedVehicleNotice(loading)}
    {driverWarning(loading.motoristaId)}
    <Input label="Data do carregamento" type="date" value={loading.dataCarregamento}
     onChange={dataCarregamento=>setLoading(old=>({...old,dataCarregamento}))}/>
    <h4>Quantidade carregada</h4>
    <div className="ow-grid">{loading.itens.map((item,index)=><div key={item.produtoId}>
     <Input label={'Quantidade de '+item.produto} type="number" step="1" min="1"
      max={original.find(line=>line.produtoId===item.produtoId)?.qtd} value={item.qtd} readOnly={Boolean(stageLoad.estoqueConsolidado)}
      onChange={qtd=>setLoading(old=>({...old,itens:old.itens.map((line,i)=>i===index?{...line,qtd}:line)}))}/>
     <small>Pedido ao fornecedor {original.find(line=>line.produtoId===item.produtoId)?.qtd||item.qtd} sacos</small>
    </div>)}</div>
    {stageLoad.estoqueConsolidado&&<p className="ow-hint">Quantidade registrada no estoque. Regularize a entrada para alterar a quantidade.</p>}
    <Input label="Motivo da correção" maxLength={500} value={logisticsReason} onChange={setLogisticsReason}/>
    <button type="button" className="ft-approve-action" disabled={haveFleet||!logisticsReason.trim()||!loading.itens.length}
     onClick={()=>run({action:'LOAD_LOGISTICS_CORRECT',cargaId:stageLoad.id,revisao:logisticsRevision.current,motoristaId:loading.motoristaId,
      veiculoId:currentLoadingVehicle?.id||'',dataCarregamento:loading.dataCarregamento,motivo:logisticsReason,
      itens:loading.itens.map(({produtoId,qtd})=>({produtoId,qtd}))}).then(result=>{
       logisticsRevision.current=result.revisao;setLogisticsReason('');
      }).catch(()=>{})}>
     Gravar correção do carregamento
    </button>
   </fieldset>
   {capacityPrompt&&<div role="alertdialog" aria-label="Confirmar capacidade" className="ow-preview">
    <p>{capacityMessage(capacityPrompt)}</p>
    <button type="button" onClick={()=>answerCapacity(true)}>Sim</button>
    <button type="button" className="secondary" onClick={()=>answerCapacity(false)}>Não</button>
   </div>}
   {stageDocuments(stageLoad,{invoiceOnly:true})}
   {finishDocumentEdit}
   {warehouseCostSummary}
  </section>;
 }
 if(stageLoad&&['faturamento','conferencia'].includes(operationStage)){
  const billing=operationStage==='faturamento';
  const dossier=buildPedidosFTDossier(data,stageLoad.id);
  const canEditPayment=['MASTER','ADMINISTRADOR'].includes(currentUser?.perfil);
  const canChangeDocs=!busy&&(!stageLoad.finalizadaEm||editOSCorrections);
  const canAttachBilling=!busy&&(editOSCorrections?(canEditPayment||currentUser?.permissoes?.faturamento===true):!stageLoad.finalizadaEm);
  const cashInputs=paymentInputs(data,stageLoad);
  const canRegisterCash=!stageLoad.finalizadaEm&&(!editOSCorrections||!stageLoad.etapasConcluidas?.conferencia||pendingOSStage(stageLoad)==='protocolo');
  const cashForm=(venda,documents)=><CashReceiptForm key={venda.id} numeroOS={stageLoad.numeroOS} venda={venda}
   documents={documents} disabled={!canChangeDocs}
   onSave={(file,recebimentoDinheiro)=>upload(file,{cargaId:stageLoad.id,vendaId:venda.id,
    categoria:'COMPROVANTE PAGAMENTO CLIENTE',recebimentoDinheiro,...(editOSCorrections?{complementoOS:true}:{})},true)}/>;
  const openStageFile=doc=>doc.storagePath||doc.gmailSourceId?openDoc(doc):openFile(doc.fileId).catch(e=>setError(e.message));
  return <section className="ow" aria-label={billing?'Faturamento da OS':'Conferência da OS'}>
   {error&&<p role="alert" className="ow-error">{error}</p>}
   {message&&<p role="status" className="ow-success">{message}</p>}
   {!billing&&warehouseCostSummary}
   {billing&&editOSCorrections&&!dossier?.sales?.length&&<p>{stageLoad.clienteDestinoId||stageLoad.clientesDestinoIds?.length?'Anexe boleto ou comprovante escolhendo o cliente de destino desta OS.':'Informe o cliente de destino ou lance a venda antes de anexar o boleto do cliente.'}</p>}
   {billing?dossier?.clients?.flatMap(client=>client.salesGroups.map(group=>{
    const items=dossier.sales.filter(sale=>String(sale.clienteId||sale.cliente||sale.id)===client.id&&
     (sale.grupoPedidoId||sale.id)===group.id&&!sale.excluidaEm&&!/REPROVAD|ANULAD/i.test(sale.status||''));
    const sale=items[0];
    if(!sale)return null;
    const ids=new Set([group.id,...items.map(item=>item.id)]);
    const documents=(dossier.documents||[]).filter(doc=>(ids.has(doc.vendaId)||
     !doc.vendaId&&client.salesGroups.length===1&&doc.clienteId===client.id)&&
     ['NF VENDA PDF','BOLETO CLIENTE','COMPROVANTE PAGAMENTO CLIENTE','RECIBO A RECEBER'].includes(doc.categoria)&&
     (doc.storagePath||doc.fileId||doc.gmailSourceId));
    const paymentPending=items.some(item=>!String(item.formaPagamento||'').trim()||!String(item.condicaoPagamento||'').trim());
    const canChangePayment=canEditPayment&&!stageLoad.finalizadaEm&&!documents.length&&items.every(item=>!terminalSale(item));
    return <section className="ow-record" key={group.id} aria-label={'Faturamento de '+client.nome+' · '+group.numero}>
     <h4>{client.nome} · {group.numero}</h4>
     <p>{items.map(item=>item.qtd+' × '+item.produto).join(' · ')}</p>
     <p className={paymentPending?'ow-blocking-note':undefined}><strong>{sale.formaPagamento||'Forma de pagamento a definir'}</strong>{sale.condicaoPagamento&&' · '+sale.condicaoPagamento}</p>
     {canChangePayment&&<details className="ft-subsection">
      <summary>Editar pagamento desta venda</summary>
      <SalePaymentFields key={[group.id,sale.formaPagamento,sale.condicaoPagamento].join(':')} sale={sale} busy={busy}
       onSave={(anterior,formaPagamento,condicaoPagamento)=>action({action:'SALE_PAYMENT_EDIT',cargaId:stageLoad.id,
        vendaId:group.id,anterior,formaPagamento,condicaoPagamento})}/>
     </details>}
     <BillingSaleDocuments sale={{...group,formaPagamento:sale.formaPagamento}} load={stageLoad}
      documents={documents} disabled={!canAttachBilling} renderInput={fileInput} onOpenDocument={openStageFile}
      excludePaymentProof={requiresCashReceipt(sale)} showAttachments={editOSCorrections}/>
     {canRegisterCash&&cashInputs.groups.get(group.id)?.dinheiro&&cashForm(cashInputs.groups.get(group.id),documents)}
    </section>;
   })):stageDocuments(stageLoad,{validate:true})}
   {!billing&&canRegisterCash&&[...cashInputs.groups.values()].filter(venda=>venda.dinheiro).map(venda=>cashForm(venda,
    cashInputs.docs.filter(entry=>entry.vendaId===venda.id).map(entry=>entry.doc)))}
   {billing&&<details className="ft-subsection"><summary>Outros documentos da carga</summary>
    {stageDocuments(stageLoad,{withoutSales:true})}

   </details>}
   <LoadAttachment key={stageLoad.id} data={data} load={stageLoad} clients={dossier?.clients} disabled={!canChangeDocs} renderInput={fileInput}/>
   {finishDocumentEdit}
   {!editOSCorrections&&isCreditMaster&&supabase&&(billing?billingForLoad(stageLoad):conferenceForLoad(stageLoad))}
  </section>;
 }
 return <section className={'card ow'+(tab==='venda'?' ow-sale-editor':'')}>
 {stageLoad&&operationStage==='carregamento'&&<>{stageDocuments(stageLoad,{invoiceOnly:true})}{finishDocumentEdit}{warehouseCostSummary}</>}
 {standalone&&tab==='dossie'&&!quickRegistry&&!busy&&homeLink&&<nav className="ow-standalone-navigation" aria-label="Forte Gestão">{homeLink}</nav>}
 {tab==='dossie'&&dossierNavigation}
 {onOpenImplantation&&!focusCargaId&&!initialSupplierIntakeId&&(tab==='dossie'||tab==='fornecedor')&&
  <button type="button" className="secondary" onClick={onOpenImplantation}>Abrir cargas a implantar</button>}
 {isCreditMaster&&!scopedEditor&&(!standalone||tab==='dossie')&&<details className="ow-record"><summary>Regras operacionais — MASTER</summary><p>Liberação manual de paletes: {operationalRules(data).manualPalletRelease?'Obrigatória':'Dispensada'}. A alteração vale para os dois módulos.</p><button type="button" className="secondary" disabled={busy} onClick={()=>{const next=!operationalRules(data).manualPalletRelease;if(confirm(next?'Exigir liberação manual de paletes?':'Dispensar liberação manual de paletes?'))action({action:'OPERATIONAL_RULES_SAVE',rules:{manualPalletRelease:next}});}}>{operationalRules(data).manualPalletRelease?'Desativar exigência':'Ativar exigência'}</button></details>}{!standalone&&!scopedEditor&&<header><h2>{GESTAO_NAME} — Compras e carregamento</h2>{communicationsAction}</header>}{!standalone&&scopedEditor&&communicationsAction}{standalone?(tab!=='dossie'&&<nav className="ow-standalone-navigation" aria-label="Navegação de compras"><button type="button" className="secondary ow-back ft-action ft-action-back" disabled={busy} onClick={backFromEditor}><FtActionIcon kind="back"/>Voltar a Compras</button><span className="ow-context-os">{tab==='fornecedor'&&!purchaseContext&&!supplier.id?(supplier.ciplanPortalNumber?supplier.numero:'Nova OS'):(tab==='venda'?(activeSaleLoad?.numeroOS||activeSaleLoad?.codigo):(data.cargas||[]).find(x=>x.id===dossierFocus)?.numeroOS)||''}</span>{!(tab==='fornecedor'&&!purchaseContext&&!supplier.id)&&<span>{({fornecedor:'Pedido ao fornecedor',venda:'Pedido de venda',ordem:'Ordem de carregamento',cargas:'Todas as cargas'})[tab]||'Compras'}</span>}<details className="ft-admin-tools"><summary aria-label="Mais opções">⋮</summary><div className="ft-toolbar-menu">{purchaseMenu}</div></details></nav>):!scopedEditor&&!(directOrder&&tab==='fornecedor')&&<nav className="ow-tabs">{isCreditMaster&&onOpenPurchases&&<button type="button" className="secondary" onClick={()=>onOpenPurchases('dossie')}>Agente Master e dossiês</button>}{[['fornecedor','📦','Pedido ao Fornecedor'],['venda','🛒','Pedido de Venda'],['ordem','🚚','Ordem de Carregamento'],['cargas','📄','Painel de Cargas']].map(([id,icon,title])=><button type="button" key={id} className={tab===id?'selected':'secondary'} onClick={()=>id==='fornecedor'&&onOpenPurchases?onOpenPurchases(id):setTab(id)}><OperationIcon symbol={icon}/>{title}</button>)}</nav>}{error&&<p role="alert" className="ow-error">{error}</p>}{message&&<p role="status" className="ow-success">{message}</p>}{busy&&<p role="status">Aguarde a confirmação do servidor…</p>}<fieldset disabled={busy||savingPaymentFiles||!!capacityPrompt}>
 <datalist id="ow-locais">{(data.locais||[]).map(x=><option key={x.id} value={x.nome}/>)}</datalist><datalist id="ow-destinos">{[...(data.unidades||[]),...(data.rotas||[])].map(x=><option key={x.id} value={x.nome||x.destino}/>)}</datalist>
 {preview&&<aside className="ow-preview"><h3>Confira os dados lidos pela IA</h3>
 <p>O pedido do fornecedor será usado para localizar o XML da nota no Gmail.</p>
 <dl>{[
  ['Número do pedido do fornecedor',preview.preview?.campos?.numeroPedidoFornecedor],
  ['Fornecedor',preview.preview?.campos?.fornecedor],
  ['Data de carregamento',preview.preview?.campos?.dataCarregamento],
  ['Motorista',preview.preview?.campos?.motorista],
  ['Placas',preview.preview?.campos?.placas?.join(' / ')],
  ['Origem',preview.preview?.campos?.origem],
  ['Destino',preview.preview?.campos?.destino]
 ].filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>{preview.target==='fornecedor'&&!preview.preview?.campos?.numeroPedidoFornecedor&&<div>
 <p role="status">A IA não encontrou o número do pedido. Informe o número oficial do fornecedor para buscar no Gmail.</p>
 <Input label="Número oficial do fornecedor" value={preview.numeroConfirmado??supplier.numeroPedidoFornecedor??''} onChange={numeroConfirmado=>setPreview(old=>({...old,numeroConfirmado}))}/>
 </div>}<button type="button" onClick={()=>{const fields=preview.preview?.campos||{},set=preview.target==='ordem'?setLoading:setSupplier;const old=preview.target==='ordem'?loading:supplier;const next={...old,origemPreenchimento:'IA — '+preview.filename+' — conferida pelo usuário',...Object.fromEntries(['numeroPedidoFornecedor','dataCarregamento'].filter(k=>fields[k]).map(k=>[k,String(fields[k])]))};if(preview.target==='ordem'){if(fields.origem)next.origem=String(fields.origem);if(fields.destino)next.destino=String(fields.destino);}else{next.numeroPedidoFornecedor=String(preview.numeroConfirmado??next.numeroPedidoFornecedor??'').trim();if(next.numeroPedidoFornecedor!==old.numeroPedidoFornecedor)next.gmailInvoiceSourceId='';}invoiceForm.current=next;set(next);setPreview(null);if(preview.target==='fornecedor'&&String(next.numeroPedidoFornecedor||'').trim())searchInvoice(next);}}>{preview.target==='fornecedor'&&String(preview.numeroConfirmado??preview.preview?.campos?.numeroPedidoFornecedor??supplier.numeroPedidoFornecedor??'').trim()?'Conferi: preencher e buscar no Gmail':'Conferi: preencher campos lidos'}</button><button type="button" className="secondary" onClick={()=>{setAiUploads(old=>({...old,[preview.target]:undefined}));setPreview(null);}}>Descartar leitura</button></aside>}
 {!focusCargaId&&(tab==='dossie'||tab==='cargas')&&<label className="ow-unit-filter">Unidade da operação<select value={selectedUnit} onChange={event=>setUnitFilter(event.target.value)}><option value="">Todas as unidades</option>{(data.unidades||[]).map(unit=><option key={unit.id} value={unit.id}>{unit.nome}</option>)}</select></label>}
 {tab==='dossie'&&<PedidosFT unitFilter={selectedUnit} onRefreshDocuments={onRefresh}
  onOpenDriverProfile={(id,cargaId)=>setQuickRegistry({kind:'motoristas',id,cargaId,mode:'profile',forForm:'dossie'})} onStartEmailPurchase={()=>openFTSection('pedido-email')} onContinueAgentPurchase={standalone?continueAgentPurchase:undefined} onRegistry={standalone&&onSaveRegistry?kind=>setQuickRegistry({kind,mode:'view',forForm:'dossie'}):undefined} onUsers={onManageUsers} onRefreshConfirmation={onRefresh} onUnlinkSupplierOrder={(id,cargaId,numeroPedidoFornecedor,motivo)=>run({action:'OFFICIAL_UNLINK',id,cargaId,numeroPedidoFornecedor,motivo})} onSearchSupplierOrder={supabase?async orderId=>{const {data:r,error}=await supabase.functions.invoke('gmail-central',{body:{action:'SEARCH_ORDER_CONFIRMATION',orderId}});if(error||r?.error){let detail=r?.error;try{if(!detail&&error?.context?.json)detail=(await error.context.json()).error;}catch{}throw Error(detail||error?.message||'Consulta Gmail indisponível.');}return r;}:undefined} onLinkSupplierOrder={supabase?async(orderId,messageId)=>{const {data:r,error}=await supabase.functions.invoke('gmail-central',{body:{action:'LINK_ORDER_CONFIRMATION',orderId,messageId}});if(error||r?.error||!r?.ok){let detail=r?.error;try{if(!detail&&error?.context?.json)detail=(await error.context.json()).error;}catch{}throw Error(detail||error?.message||'Não foi possível vincular.');}if(onRefresh)await onRefresh();return r;}:undefined} onSearchWhatsappSupplierOrder={supabase?async id=>{
 const {data:r,error}=await supabase.functions.invoke('orders-workflow',{body:{action:'SUPPLIER_WHATSAPP_SEARCH',id}});
 if(error||r?.error){let detail=r?.error;try{detail||=(await error?.context?.json())?.error;}catch{}throw Error(detail||error?.message||'Retorno indisponível.');}
 return r.candidates||[];
 }:undefined} onConfirmSupplierOrder={(id,numeroPedidoFornecedor,evidencia)=>run({action:'OFFICIAL_CONFIRM',id,numeroPedidoFornecedor,evidencia})} extraActions={purchaseMenu} data={data} fleetLinks={fleetLinks} fleetVehicles={fleetVehicles} currentUser={currentUser} onGo={openFTSection} onOpenDocument={d=>d.fileId&&!d.storagePath&&!d.gmailSourceId?openFile(d.fileId).catch(e=>setError(e.message)):openDoc(d)} renderLoadAttachment={fileInput} renderFreightReceiptStatus={freightReceiptStatus} onReadInternalDocument={readInternalDocument} onInternalRecipients={supabase?async(body)=>{const {data:r,error}=await supabase.functions.invoke('order-communications',{body});if(error||r?.error){let detail=r?.error;try{if(!detail&&error?.context?.json)detail=(await error.context.json()).error;}catch{}throw Error(detail||error?.message||'Configuração indisponível.');}return r.config;}:undefined} onSearchClientDocs={supabase?(cargaId,vendaId)=>searchCustomerBillingDocuments(supabase,cargaId,vendaId):undefined}
  onLinkClientDoc={supabase?async(cargaId,vendaId,candidate)=>{
   const {file,categoria}=await readCustomerBillingDocument(supabase,cargaId,vendaId,candidate);
   const saved=await upload(file,{cargaId,vendaId,categoria},true);
   if(!saved?.id)throw Error('O servidor não confirmou o anexo. Confira os documentos da OS.');
  }:undefined} onSyncSupplierDocs={supabase?async id=>{
   const result=await importSupplierDocuments(supabase,id);
   if(result.count)await onRefresh?.();
   return result;
  }:undefined} initialCargaId={dossierFocus} returnField={returnField} onSetDestination={(id,destinoTipo,destino)=>run({action:'LOAD_DESTINATION',cargaId:id,destinoTipo,destino})} onSaveAgreedFreight={(cargaId,fretePorTon)=>run({action:'FREIGHT_AGREEMENT',cargaId,fretePorTon})} onWarehouseReceipt={(id,importar)=>run({action:'WAREHOUSE_RECEIPT',cargaId:id,importar,recebimentoIntegral:importar})} onValidateDocument={(id,d)=>{const evidencia=prompt('Referência conferida no documento:');if(evidencia)action({action:'DOCUMENT_VALIDATE',cargaId:id,documentoId:d.id,evidencia});}} onReleasePallets={id=>{const evidencia=prompt('Referência da autorização recebida do fornecedor:');if(evidencia)action({action:'PALLETS_RELEASE',cargaId:id,evidencia});}} onFinalize={(id,observacao)=>run({action:'PEDRO_CLOSE',cargaId:id,conferidoImpresso:true,observacao})} onNotifySupplierCancellation={notifySupplierCancellation} onRetryCancellationNotices={isCreditMaster&&supabase?retryCancellationNotices:undefined} onPurchaseToolbar={(o,c)=>purchaseActions(o,c,()=>openFTSection('fornecedor',c.id,1))} onBillingActions={supabase&&isCreditMaster?billingForLoad:undefined} onSelectCarga={id=>{setDossierFocus(id);setCreditPrompt(null);}} onLinkVehicle={id=>setQuickRegistry({kind:'motoristas',id,mode:'link-vehicle',forForm:'dossie'})} driverOptions={driverOptions} onChangeDriver={changeDossierDriver} busy={busy}/>}
 {tab==='fornecedor'&&<>{standalone&&<section className="ow-record" aria-label="Responsável pelo pedido">
   <h3>Responsável pelo pedido</h3>
   {existingPurchase&&!purchaseResponsible?<p>{existingPurchase.criadaPor||'Responsável não registrado nesta OS antiga.'}</p>:<>
    <div>Nome: {purchaseResponsible?.nome||'Não informado'}</div>
    <div>CPF: {purchaseResponsible?.cpf||'Não informado'}</div>
    <div>WhatsApp: {purchaseResponsible?.whatsapp||'Não informado'}</div>
   </>}
  </section>}{(supplier.id||(!generatedPurchase&&(!standalone||!purchaseContext)))&&<><h3>{supplier.id?'Editar pedido · Nossa OS '+supplier.numero:supplier.purchaseChannel==='EMAIL'?'Novo pedido por e-mail':standalone||directOrder?'Novo pedido':'Novo pedido ao fornecedor'}</h3><p className="ow-hint"><strong>Nossa OS:</strong> {supplier.numero||'Gerada automaticamente ao gravar o pedido (OS-000001, OS-000002…)'}</p>{standalone&&!supplier.id&&<section className="ow-supplier-section" aria-label="Fornecedor e unidade compradora">
 <h4>Fornecedor e unidade compradora</h4>
 {purchaseIdentity(supplier,setSupplier,true)}
 </section>}
 {supplier.intakeId&&(()=>{
  const intake=(data.supplierIntake||[]).find(row=>row.id===supplier.intakeId);
  return intake&&<aside className="ow-preview" aria-label="Dados recebidos do fornecedor">
   <h4>{intake.os} · Pedido {intake.numero}</h4>
   <p>{intake.qtd?intake.qtd+' sacos · ':''}{intake.placa||'Placa a informar'} · {intake.motoristaRecebidoNome||intake.motoristaInformado||'Motorista a informar'}</p>
   {intake.channel==='Gmail'&&/^[a-f0-9]+$/i.test(intake.messageId)&&<a href={'https://mail.google.com/mail/u/?authuser='+encodeURIComponent(intake.mailbox==='fiscalvotorantim@gmail.com'?intake.mailbox:'fiscalforteatacarejo@gmail.com')+'#all/'+intake.messageId} target="_blank" rel="noreferrer">Abrir e-mail original</a>}
   {intake.motoristaRecebidoId&&!supplier.motoristaId&&<p>Motorista identificado pela placa. Confira a situação do cadastro antes de habilitar a ordem de carregamento.</p>}
  </aside>;
 })()}
 {(()=>{
  const reservationId=supplier.ciplanPortalNumber?'ciplan:'+supplier.ciplanPortalNumber:supplier.intakeId;
  const fiscal=activeCiplan?.fiscalGmail||(data.supplierIntake||[]).find(row=>row.id===supplier.intakeId)?.fiscalGmail||
   (reservationId&&reservationId===initialSupplierIntakeId?initialIntakeFiscal:null);
  const buyer=(data.unidades||[]).find(unit=>unit.id===supplier.unidadeId);
  const reservationTotal=buyer&&(!fiscal?.buyerCnpj||String(buyer.cnpj||'').replace(/\D/g,'')===fiscal.buyerCnpj)?fiscal?.totalFiscalCentavos:null;
  const total=reservationTotal??(invoiceMatches?invoicePreview.totalFiscalCentavos:null);
  const negotiated=supplier.itens.map(item=>({qtd:item.qtd,custoUnitario:supplierCost(data,supplier.fornecedorId,
   item.produtoId,supplier.modalidadeCompra,supplier.origem,supplier.unidadeId)}));
  const warning=supplierInvoiceValueWarning(supplierInvoiceValueDifference(total,negotiated));
  return warning&&<p role="alert" className="ow-blocking-note">{implantationPricing?'Valor da NF-e diverge do combinado. Confira os valores antes de gravar.':warning+' Confira os valores antes de gravar.'}</p>;
 })()}
 {initialIntakeFiscal?.driver?.requiresReview&&<p role="status" className="ow-hint">
  Motorista previsto na OS: {initialIntakeFiscal.driver.name} · {initialIntakeFiscal.driver.plate}. Cadastro a regularizar.
 </p>}
 {activeCiplan?<aside className="ow-preview">
  <h4>Confirmação do portal CIPLAN · {activeCiplan.numero}</h4>
  <p>{activeCiplan.itens.map(item=>item.codigo+' · '+item.produto+' × '+item.qtd).join(' • ')}</p>
  <p>Confira a expedição e informe o destino.</p>
  {activeCiplan.prazo!==14&&<p role="status">O e-mail informa {activeCiplan.prazo} dias. Confira e ajuste o prazo, se necessário.</p>}
 </aside>:<>{standalone&&!supplier.id&&<h4>Identificação e importação do pedido</h4>}<Input label="Número do pedido do fornecedor (opcional)" value={supplier.numeroPedidoFornecedor} placeholder="Digite o número oficial já recebido" onChange={numeroPedidoFornecedor=>setSupplier(old=>({...old,numeroPedidoFornecedor,gmailInvoiceSourceId:''}))} onBlur={()=>{if(!supplier.gmailInvoiceSourceId&&String(supplier.numeroPedidoFornecedor||'').trim()&&!invoiceMatches)searchInvoice();}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();searchInvoice();}}}/><small>{portalName.includes('CIPLAN')?'Informe a Ordem SAP com os zeros à esquerda.':'Se já recebeu o número oficial, informe-o com os zeros à esquerda.'}</small><div className="ow-actions"><button type="button" className="secondary" disabled={invoiceBusy||busy||!String(supplier.numeroPedidoFornecedor||'').trim()} onClick={()=>searchInvoice()}>{invoiceBusy?'Buscando pedido, NF, XML e boletos…':'Buscar no Gmail — pedido, NF, XML e boletos'}</button></div>{invoiceMatches&&invoicePreview.status==='NOT_FOUND'&&invoicePreview.orderConfirmation&&(()=>{const c=invoicePreview.orderConfirmation,m=commercialFields(supplier,c),alternative=!m.allItemsMatched?alternateCommercialSupplier(supplier,c):null;return <aside className="ow-preview"><h3>Pedido {c.number} localizado no Gmail</h3><p>{c.buyer} · {c.payment} · {c.freight}</p><p>{c.origin} · {c.loading}</p>{c.items.map((i,n)=><p key={n}>{i.description} · {i.quantity}</p>)}{m.issues.map((v,n)=><p role="alert" key={n}>{v}</p>)}{!m.allItemsMatched&&<p>Confira o fornecedor, marca e produto no cadastro. Nenhum produto divergente foi preenchido automaticamente.</p>}{alternative&&<div><p>Fornecedor compatível com os produtos e frete do e-mail: {alternative.nome}.</p><button type="button" onClick={()=>useCommercialSupplier(supplier,c,alternative)}>Corrigir fornecedor e preencher pedido</button></div>}{m.allItemsMatched&&<button type="button" onClick={()=>{if(supplier.itens.some(i=>i.produtoId||Number(i.qtd)>0)&&!confirm('Substituir os itens pelos dados da confirmação comercial?'))return;setSupplier(old=>applyCommercial(old,c));}}>Preencher dados da confirmação</button>}<small>Unidade compradora e destino exigem conferência. Custos do cadastro são provisórios até o XML. Não é uma nota fiscal.</small></aside>;})()}{invoiceMatches&&invoicePreview.status!=='NOT_FOUND'&&<aside className="ow-preview">{invoicePreview.status==='AMBIGUOUS'?<p>Mais de uma NF encontrada. Não foi possível definir uma única carga automaticamente.</p>:<><h3>NF-e {invoicePreview.invoiceNumber}{!implantationPricing&&' · '+money(invoicePreview.totalFiscalCentavos/100)}</h3>{invoicePreview.items.map(i=><p key={i.produtoId}>{i.marca} · {i.produto} · {i.qtd}{!implantationPricing&&' · '+money(i.totalFiscalCentavos/100)}</p>)}{invoicePreview.documents?.map((d,i)=><p key={i}>{d.kind} · {d.filename}</p>)}{invoicePreview.unmatched?.map((i,n)=><p key={n} role="alert">Produto a conferir: {i.description} · {i.quantity}</p>)}{invoicePreview.vehiclePlate&&<p>Placa no XML: {invoicePreview.vehiclePlate}</p>}{invoicePreview.incomplete&&<p role="alert">Pesquisa parcial: repita antes de vincular automaticamente.</p>}{invoicePreview.status==='FOUND'&&!invoicePreview.incomplete&&<button type="button" onClick={()=>setSupplier(old=>invoiceFields(old,invoicePreview))}>Preencher dados com a NF-e</button>}<small>Conferir expedição, condições comerciais e destino. Documentos serão vinculados à OS na gravação se os dados forem compatíveis.</small></>}</aside>}{supplier.gmailInvoiceSourceId&&<button type="button" className="secondary" onClick={()=>setSupplier(old=>({...old,gmailInvoiceSourceId:'',origemPreenchimento:'MANUAL'}))}>Continuar manualmente sem vínculo com esta NF</button>}{aiButton('fornecedor')}</>}{standalone&&!supplier.id&&<h4>Pagamento, transporte e paletes</h4>}{logistics(supplier,setSupplier,standalone&&!supplier.id)}{items(supplier,setSupplier)}{supplierPending&&<p className="ow-blocking-note">Corrija os campos em vermelho para gravar o pedido.</p>}<p className="ow-total">{(su.weight/1000).toLocaleString('pt-BR')} t • {!implantationPricing&&<>{money(su.total)} • </>}{su.suggestion} pallets (automático)</p><button type="button" className="ft-approve-action ow-operational-save" disabled={busy||supplierPending} data-stage-action={supplierPending?'blocked':undefined} onClick={savePurchase}>Gravar</button>{supplier.id&&<button type="button" className="secondary" onClick={()=>{editorBaseline.current=null;setSupplier(blank());}}>Descartar edição</button>}{!supplier.ciplanPortalNumber&&<p className="ow-hint">Gere o pedido para criar a OS e liberar as opções de envio.</p>}<footer className="ow-contact">Contato para o fornecedor: <a href="tel:+5534999209335">(34) 99920-9335</a></footer></>}
 {(generatedPurchase||standalone&&purchaseContext)&&!supplier.id&&<section className="ow-preview" aria-label={generatedPurchase?'Pedido gerado':'Ações da OS'}>
  <h3 ref={generatedHeading} tabIndex={-1}>{generatedPurchase?'Pedido gerado · '+generatedPurchase.numero:'OS '+(generatedOrder?.numero||'')}</h3>
  {generatedOrder?purchaseActions(generatedOrder,generatedLoad):<p role="status">Aguardando a atualização dos dados desta OS.</p>}
  {!standalone&&<button type="button" className="secondary" onClick={()=>{setOrderStage(null);setGeneratedPurchase(null);}}>Fechar opções de envio</button>}
 </section>}
 <h3>{standalone&&purchaseContext?'Compra desta OS':'Pedidos registrados'}</h3>{(!standalone||!purchaseContext)&&<div className="ow-grid"><Input label="Buscar pedido, fornecedor, motorista, CPF, placa ou produto" value={filters.query} onChange={query=>setFilters({...filters,query})}/><label>Status do pedido<select aria-label="Status do pedido" value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="">Em operação</option><option value="__todos">Todos</option>{[...new Set((data.comprasFornecedor||[]).map(o=>o.status))].map(x=><option key={x}>{x}</option>)}</select></label><Input label="Pedidos desde" type="date" value={filters.from} onChange={from=>setFilters({...filters,from})}/><Input label="Pedidos até" type="date" value={filters.to} onChange={to=>setFilters({...filters,to})}/></div>}{(standalone&&purchaseContext?(data.comprasFornecedor||[]).filter(o=>o.id===purchaseContext):filterOrders((data.comprasFornecedor||[]).filter(o=>filters.status||o.status!=='CANCELADO'),{...filters,status:filters.status==='__todos'?'':filters.status})).slice().reverse().map(o=><details key={o.id} open={standalone&&purchaseContext===o.id?true:undefined} className="ow-record"><summary><b>Nossa OS: {o.numero||o.id}</b> • {o.fornecedor} • {o.status}{!standalone&&<> • Protocolo: {o.protocolo||'Aguardando motorista'}</>}</summary><p>{o.produto||o.itens?.map(i=>i.produto).join(' / ')} • {Number(o.pesoKg||0)/1000} t • {br(o.criadaEm)}</p><p>Pedido da indústria: {o.numeroPedidoFornecedor||'Aguardando retorno'}{!standalone&&<> • {o.codigoCarga||'Dossiê aguardando envio'}</>}</p>{generatedOrder?.id!==o.id&&!supplier.id&&purchaseActions(o,(data.cargas||[]).find(c=>c.id===o.cargaId||c.compraFornecedorId===o.id))}
 <div className="ow-actions">{o.status==='CANCELADO'&&<button type="button" onClick={()=>notifySupplierCancellation(o)} disabled={busy}>Avisar cancelamento por e-mail</button>}</div><details><summary>Histórico do pedido</summary>{(o.historico||[]).map((h,i)=><p key={h.id||i}>{br(h.at)} • {h.acao} • {h.motivo||'Pedido criado'}</p>)}</details>{o.status!=='CANCELADO'&&o.itens?.length?<>{!implantationPricing&&<OrderMirror order={o} run={run} showSend={false}/>}{receipts(o,false,true,!standalone)}{standalone&&o.id===purchaseContext&&portalLink&&<a className="ow-portal-link" href={portalLink} target="_blank" rel="noopener noreferrer">Abrir portal de {portalSupplier.nome}</a>}</>:<p>Pedido anterior: confira no painel existente.</p>}<button type="button" disabled={o.status==='CANCELADO'} onClick={()=>{const n=prompt('Número oficial do fornecedor:',o.numeroPedidoFornecedor||'');if(!n)return;const evidencia=prompt('Referência do retorno ou documento que você conferiu:');if(evidencia)action({action:'OFFICIAL_CONFIRM',id:o.id,numeroPedidoFornecedor:n,evidencia});}}>Conferir retorno — registrar número oficial</button></details>)}</>}
 {isCreditMaster&&pendingCreditRequests.length>0&&<details key={standalone?activeSaleLoadId:"credito"}><summary>Solicitações de limite de crédito</summary>{pendingCreditRequests.map(r=><div key={r.id}><p>{r.cliente} · limite mínimo {money(r.minimum)} · {r.venda.condicaoPagamento}</p><p>{r.venda.itens.map(item=>(data.produtos||[]).find(p=>p.id===item.produtoId)?.nome+' × '+item.qtd+' a '+money(item.precoUnitario)).join(' · ')}</p><button type="button" onClick={()=>{setCreditPrompt({draft:r.venda,id:r.id});setCreditLimit(String(r.minimum));}}>Revisar limite e venda</button></div>)}</details>}
 {visibleCreditPrompt&&<section aria-label="Limite de crédito" ref={creditPromptRef}>
  <h3>Deseja alterar o limite de crédito do cliente?</h3>
  {isCreditMaster?<><Input label="Novo limite de crédito (R$)" inputMode="decimal" value={creditLimit} onChange={setCreditLimit}/>
   <div className="ow-actions">
    {onSaveRegistry&&!visibleCreditPrompt.id&&<button type="button" className="secondary" disabled={busy||!(parsedCreditLimit>0)}
     onClick={saveCreditLimit}>Salvar limite</button>}
    <button type="button" disabled={busy||!(parsedCreditLimit>0)} onClick={()=>saveSale(visibleCreditPrompt.draft,
     {novoLimiteCredito:parsedCreditLimit,...(visibleCreditPrompt.id?{creditRequestId:visibleCreditPrompt.id}:{})},visibleCreditPrompt.addAnother)}>
     <FtActionIcon kind="save"/>Salvar limite e gravar venda
    </button>
    <button type="button" className="secondary" onClick={()=>setCreditPrompt(null)}>Cancelar</button>
   </div>
  </>:<div className="ow-actions">
   <button type="button" disabled={busy} onClick={()=>saveSale(visibleCreditPrompt.draft,{solicitarCredito:true},visibleCreditPrompt.addAnother)}>Solicitar ao MASTER</button>
   <button type="button" className="secondary" onClick={()=>setCreditPrompt(null)}>Cancelar</button>
  </div>}
 </section>}
 {tab==='venda'&&<><h3>{onCloseImplantationSale?'Venda · '+activeSaleLoad?.numeroOS:'Novo pedido de venda'}</h3>
  {onCloseImplantationSale&&<button type="button" className="secondary" disabled={busy} onClick={()=>onCloseImplantationSale()}>Voltar à Implantação</button>}
  <SaleCustomerSearch customers={data.clientes||[]} empresaId={auth?.empresa_id||currentUser?.empresa_id||currentUser?.empresaId}
  value={sale.clienteId} onSelect={selectSaleCustomer} onSelectCentral={onSaveRegistry?selectCentralSaleCustomer:undefined}/>{quickButtons('clientes',sale.clienteId)}<p>{(data.clientes||[]).find(c=>c.id===sale.clienteId)?.whatsapp} • {(data.clientes||[]).find(c=>c.id===sale.clienteId)?.email}</p><SearchSelect label="Vendedor" value={sale.vendedorId} options={(data.usuarios||[]).filter(v=>v.ativo!==false).map(v=>({value:v.id,label:v.nome}))} onChange={vendedorId=>setSale({...sale,vendedorId})}/>{quickButtons('usuarios',sale.vendedorId)}<Input label="Endereço / obra" list="ow-obras" value={sale.destino} onChange={destino=>setSale({...sale,destino})}/><datalist id="ow-obras">{((data.clientes||[]).find(c=>c.id===sale.clienteId)?.obras||[]).map(o=><option key={o.id} value={o.endereco||o.nome}/>)}</datalist><Input label="OS / ordem de compra do cliente (opcional, até 15 caracteres)" value={sale.ordemCompraCliente} onChange={ordemCompraCliente=>setSale({...sale,ordemCompraCliente,itens:ordemCompraCliente.trim()?sale.itens:sale.itens.map(i=>({...i,itemOrdemCompraCliente:''}))})}/><small>Referência do cliente para a NF-e, independente da nossa OS.</small>{sale.osVendaId&&<p className="ow-hint">Produtos da compra desta OS. Marca definida automaticamente pelo produto.</p>}{items(sale,setSale,true)}<div className="ow-grid"><Input label="Frete R$/tonelada" type="number" min="0" step="0.01" value={sale.fretePorTon} onChange={fretePorTon=>setSale({...sale,fretePorTon})}/><label className="ow-check"><input type="checkbox" checked={sale.freteIncluso} onChange={e=>setSale({...sale,freteIncluso:e.target.checked})}/> Frete já incluso no preço</label><label>Forma de recebimento<select value={sale.formaPagamento} onChange={e=>setSale({...sale,formaPagamento:e.target.value})}><option value="">Selecione...</option>{saleCustomerPayment.methods.map(x=><option key={x}>{x}</option>)}</select></label><CustomerTermInput label="Condição / prazo do cliente" customer={saleCustomer}
  fallback={(data.pagamentos||[]).filter(row=>row.ativo!==false).map(row=>row.descricao)}
  value={sale.condicaoPagamento} onChange={condicaoPagamento=>setSale({...sale,condicaoPagamento})}/></div><p className="ow-total">Produtos {money(sa.total)} • {(sa.weight/1000).toLocaleString('pt-BR')} t • frete {money(sa.weight/1000*Number(sale.fretePorTon||0))} • total {money(sa.total+(sale.freteIncluso?0:sa.weight/1000*Number(sale.fretePorTon||0)))}</p>
  {sale.osVendaId&&sale.clienteId&&pendingPaymentAttachments('venda:'+sale.osVendaId+':'+sale.clienteId)}
  <div className="ow-actions">
  <button type="button" disabled={busy||!saleBelongsToActiveOS(sale)} onClick={()=>saveSale(sale)}>Gravar venda</button>
  {sale.osVendaId&&<button type="button" className="secondary" disabled={busy||!saleBelongsToActiveOS(sale)} onClick={()=>saveSale(sale,{},true)}>Gravar e adicionar outro cliente</button>}
 </div>{!standalone&&onNavigate&&<button type="button" className="secondary" onClick={()=>onNavigate('painelUnicoVendas')}>Abrir Painel de Vendas</button>}{!embedded&&!standalone&&<SalesOperations data={data} groups={salesGroups} run={run} busy={busy}/>}</>}
 {scopedCifDriver&&cifDriverPanel(lo)}
 {tab==='ordem'&&!scopedCifDriver&&<><h3>Ordem de carregamento</h3><Input label="1. Número oficial do pedido do fornecedor" aria-invalid={operationStage==='carregamento'&&!lo?.numeroPedidoFornecedor||undefined} value={loading.numeroPedidoFornecedor} onChange={numeroPedidoFornecedor=>setLoading({...loading,numeroPedidoFornecedor,cargaId:loading.cargaId||focusCargaId||''})}/>{(standalone||scopedEditor)&&loading.cargaId?<Input label="Fornecedor do pedido" readOnly value={lo?.fornecedor||supplierOptions.find(o=>o.value===loading.fornecedorId)?.label||''}/>:<SearchSelect label="Fornecedor do pedido" value={loading.fornecedorId} options={supplierOptions} onChange={fornecedorId=>setLoading({...loading,fornecedorId,codigoClienteFornecedor:supplierBuyerCode((data.fornecedores||[]).find(f=>f.id===fornecedorId),(data.unidades||[]).find(u=>u.id===loading.unidadeId)),modalidadeFrete:loading.cargaId?loading.modalidadeFrete:supplierFreightMode((data.fornecedores||[]).find(f=>f.id===fornecedorId)),cargaId:focusCargaId||''})}/>} {quickButtons('fornecedores',loading.fornecedorId)}{(!standalone&&!scopedEditor||!loading.cargaId)&&<button type="button" className="secondary" onClick={findOrder}>Buscar pedido confirmado</button>}{!scopedEditor&&aiButton('ordem')}{!loading.cargaId?<>{logistics(loading,setLoading)}{items(loading,setLoading)}<p className="ow-hint">Pedido realizado fora do sistema: grave a ordem com os dados conferidos, sem reenviar ao fornecedor.</p></>:<p className="ow-total">{lo?.codigo} • {lo?.produto} • {Number(lo?.pesoKg||0)/1000} t • {lo?.destino}</p>}{lo&&<div className="ow-preview"><h3>Condições desta carga ao vincular o motorista</h3><p className="ow-hint">Fornecedor: {lo.fornecedor}. Estas informações pertencem à carga e não alteram o cadastro geral do motorista.</p><Input label="Código cliente Forte neste fornecedor" value={loading.codigoClienteFornecedor||''} readOnly placeholder="Código do CNPJ comprador no cadastro do fornecedor" onChange={codigoClienteFornecedor=>setLoading({...loading,codigoClienteFornecedor})}/><div className="ow-grid"><label>Modalidade desta carga<input aria-label="Modalidade desta carga" readOnly value={loading.modalidadeFrete||"NÃO CONFIGURADO"} /></label><Input label="Expedição (origem da carga)" list="ow-locais" readOnly={standalone||scopedEditor} value={loading.origem} onChange={origem=>setLoading({...loading,origem})}/>{standalone&&<small>Local herdado do pedido ao fornecedor. Para corrigir, revise a compra da mesma OS.</small>}<Input label="Destino desta carga" value={loading.destino} onChange={destino=>setLoading({...loading,destino})}/><label>Pallets desta carga<select aria-label="Pallets desta carga" value={loading.regraPallets} onChange={e=>setLoading({...loading,regraPallets:e.target.value,palletQuantidadeAjustada:'',justificativaPallets:''})}>{PALLETS.map(v=><option key={v}>{v}</option>)}</select></label><Input label="Quantidade de pallets da carga" type="number" min="0" step="1" value={loading.palletQuantidadeAjustada===''||loading.palletQuantidadeAjustada==null?sum(loading).suggestion:loading.palletQuantidadeAjustada} onChange={palletQuantidadeAjustada=>setLoading({...loading,palletQuantidadeAjustada})}/></div>{loading.palletQuantidadeAjustada!==''&&Number(loading.palletQuantidadeAjustada)!==sum(loading).suggestion&&<Input label="Justificativa dos pallets desta carga" value={loading.justificativaPallets} onChange={justificativaPallets=>setLoading({...loading,justificativaPallets})}/>}</div>}{lo&&<details><summary>Quantidade efetiva a expedir — manter pedido original</summary><p>Pedido: {Number(lo.pesoPedidoKg||lo.pesoKg)/1000} t. A expedição deve caber no conjunto aprovado.</p>{(loading.itens||[]).map((item,i)=><Input key={item.produtoId} label={'Expedir '+item.produto} type="number" min="1" step="1" value={item.qtd} onChange={qtd=>setLoading({...loading,itens:loading.itens.map((x,n)=>n===i?{...x,qtd}:x)})}/>)}<Input label="Motivo da quantidade a expedir" value={loading.motivoExpedicao||''} onChange={motivoExpedicao=>setLoading({...loading,motivoExpedicao})}/><button type="button" onClick={()=>run({action:'LOAD_SHIPMENT',cargaId:lo.id,motoristaId:loading.motoristaId,itens:loading.itens.map(i=>({produtoId:i.produtoId,qtd:i.qtd})),motivo:loading.motivoExpedicao}).catch(()=>{})}><FtActionIcon kind="save"/>Salvar expedição sem alterar pedido ao fornecedor</button></details>}{lo&&<SearchSelect label="Motorista da ordem, CPF ou placa" invalid={Boolean(lo&&!lo.motoristaId&&!String(lo.motorista||'').trim())} value={loading.motoristaId} options={driverOptions} onChange={motoristaId=>selectDriver(loading,setLoading,motoristaId)}/>}{lo&&linkedVehicleNotice(loading)}{lo&&canEditDriverRegistry&&loading.motoristaId&&<div className="ow-actions">
  <button type="button" className="secondary" onClick={()=>setQuickRegistry({kind:'motoristas',id:loading.motoristaId,mode:'profile',forForm:'dossie'})}>Editar cadastro do motorista</button>
  <button type="button" className="secondary" onClick={()=>setQuickRegistry({kind:'motoristas',id:loading.motoristaId,mode:'link-vehicle',forForm:'ordem'})}>Alterar placa / conjunto</button>
 </div>}{lo&&driverWarning(loading.motoristaId)}{lo?.motoristaId&&lo.modalidadeFrete==='FOB'&&fileInput('Anexar comprovante de frete do motorista',{cargaId:lo.id,categoria:'COMPROVANTE FRETE'},!!lo.finalizadaEm||lo.status==='CANCELADA'||loading.motoristaId!==lo.motoristaId)}{lo&&<button type="button" disabled={capacity(loading,Number(lo.pesoKg)).blocked||!!sum(loading).palletError} onClick={()=>run({...loading,...(scopedEditor?{veiculoId:currentLoadingVehicle?.id||''}:{}),action:'LOAD_ASSIGN',revisarMotorista:scopedEditor?driverOrPlateChanged:lo.motoristaId!==loading.motoristaId,cargaId:lo.id}).then(r=>setLoading({...loading,codigoClienteFornecedor:r.codigoFornecedor})).catch(()=>{})}><FtActionIcon kind="save"/>Salvar motorista e condições da carga</button>}<div className="ow-grid"><Input label="Data do carregamento" type="date" value={loading.dataCarregamento} onChange={dataCarregamento=>setLoading({...loading,dataCarregamento})}/></div>{!standalone&&<Input label="Documento / retorno conferido" value={loading.evidencia} onChange={evidencia=>setLoading({...loading,evidencia})}/>}{capacityNotice(loading,lo?Number(lo.pesoKg):undefined)}<button type="button" className={operationStage==='carregamento'?'ow-stage-confirm':'ow-operational-save'} disabled={stageOrderConfirmed||busy||(standalone&&!String(loading.numeroPedidoFornecedor||'').trim())||capacity(loading,lo?Number(lo.pesoKg):undefined).blocked||(!lo&&!!sum(loading).palletError)||assignmentChanged(lo)} onClick={()=>run({action:'LOADING_SAVE',...loading,evidencia:standalone?(loading.numeroPedidoFornecedor===lo?.numeroPedidoFornecedor&&lo?.evidenciaPedido||String(loading.numeroPedidoFornecedor||'').trim()):loading.evidencia,itens:loading.itens.map(i=>({...i,custoUnitario:supplierCost(data,loading.fornecedorId,i.produtoId,loading.modalidadeCompra,loading.origem,loading.unidadeId)}))}).then(r=>{setLoading({...loading,cargaId:r.cargaId});setExpanded(r.cargaId);}).catch(()=>{})}><FtActionIcon kind="save"/>{stageOrderConfirmed?'Ordem conferida':'Gravar ordem conferida'}</button>{lo?.ordemRevisadaEm&&<>{(standalone||generatedPurchase?.cargaId===lo.id)&&lo.numeroPedidoFornecedor&&lo.status!=='CANCELADA'&&!lo.finalizadaEm&&shareDriverOrder(lo)}{scopedEditor&&(assignmentChanged(lo)||(supabase&&!fleetLoaded))?<p>Salve o motorista e o veículo e grave a ordem conferida antes de enviar.</p>:receipts(lo,true,true,!standalone&&generatedPurchase?.cargaId!==lo.id)}{(currentUser?.master||currentUser?.admin||currentUser?.permissoes?.editarFrete===true)&&<section className="ow-preview"><h3>2. Frete combinado — informação interna do Forte Vendas</h3><p>O valor não acompanha a ordem nem é exibido ao motorista. Fechamento e pagamento são tratados nesta segunda etapa.</p>{loading.modalidadeFrete!=='CIF'&&<Input label="Frete combinado R$/tonelada — editável" placeholder="Valor combinado" type="number" min="0" step="0.01" value={loading.fretePorTon} onChange={fretePorTon=>setLoading({...loading,fretePorTon})}/>}<p className="ow-hint">Informe o valor combinado. Zero informado significa frete zero.</p><button type="button" disabled={lo.modalidadeFrete!=='CIF'&&!String(loading.fretePorTon??'').trim()} onClick={()=>run({action:'FREIGHT_SAVE',cargaId:lo.id,fretePorTon:lo.modalidadeFrete==='CIF'?0:loading.fretePorTon}).catch(()=>{})}><FtActionIcon kind="save"/>Salvar valor interno do frete</button><p>Valor registrado: {lo.fretePorTon==null?'A combinar':money(lo.fretePorTon)+'/t • Total '+money(lo.freteValor)}</p></section>}</>}</>}
 {(showScopedSupplier||operationStage==='implantacao'&&tab==='cargas')&&scopedEditor&&<section aria-label="Fornecedor da OS">
  <h3>Fornecedor · {scopedSupplierOrder?.numero||focusCargaId}</h3>
  {operationStage==='implantacao'&&scopedSupplierOrder&&canEditPurchase(data,scopedSupplierOrder)&&
   <button type="button" className="secondary" onClick={()=>openFTSection('fornecedor',focusCargaId,1)}>Editar pedido</button>}
  {editOSCorrections&&scopedSupplierOrder&&!canEditPurchase(data,scopedSupplierOrder)&&<>
   <ul>{(scopedSupplierOrder.itens||[]).map(item=><li key={item.produtoId}>{item.produto} · {item.qtd} sacos</li>)}</ul>
   <p className="ow-hint">Use Carregamento para corrigir a quantidade efetiva ou o motorista da OS. O pedido e a nota fiscal registram a compra original.</p>
  </>}
  {scopedSupplierOrder&&scopedSupplierOrder.status!=='CANCELADO'?reviewedSupplier(scopedSupplierOrder):
   <p>Esta OS precisa de um pedido de compra vinculado para enviar ao fornecedor.</p>}
 </section>}
 {tab==='cargas'&&!showScopedSupplier&&operationStage!=='implantacao'&&<><h3>{standalone?'Ajustes da OS':'Dossiê da carga — pedidos, notas e pagamentos'}</h3>{!standalone&&!focusCargaId&&<OperationStatusTabs status={operationFilter} onChange={setOperationFilter}/>}<div className="ow-dossiers">{visibleOperationLoads.slice().reverse().map(c=>!standalone&&operationStatus(c)!=='Pendentes'?<details key={c.id} className="ow-record"><summary><OperationIcon symbol={c.finalizadaEm&&c.status!=='CANCELADA'?'✓':'×'}/>{c.numeroOS||c.codigo} · {c.fornecedor||c.marca} · {operationStatus(c)}</summary><LoadReportButton data={data} load={c}/></details>:<details key={c.id} open={expanded===c.id} className="ow-record" onToggle={e=>{if(e.target!==e.currentTarget)return;if(e.currentTarget.open)setExpanded(c.id);else if(expanded===c.id)setExpanded('');}}><summary><b>{c.numeroOS||c.codigo}</b> • {c.fornecedor||c.marca} • pedido {c.numeroPedidoFornecedor||'aguardando'} • {c.fase}</summary>{(()=>{const o=(data.comprasFornecedor||[]).find(o=>o.id===c.compraFornecedorId);return o&&o.status!=='CANCELADO'&&o.itens?.length?<details><summary>Pedido ao fornecedor • espelho, envio e retorno</summary><OrderMirror order={o} run={run} showSend={false}/>{receipts(o,false,true,!standalone&&!scopedEditor)}{standalone&&o.id===purchaseContext&&portalLink&&<a className="ow-portal-link" href={portalLink} target="_blank" rel="noopener noreferrer">Abrir portal de {portalSupplier.nome}</a>}<button type="button" disabled={!!c.finalizadaEm} onClick={()=>{const n=prompt('Número oficial do fornecedor:',o.numeroPedidoFornecedor||'');if(!n)return;const evidencia=prompt('Referência do retorno conferido:');if(evidencia)action({action:'OFFICIAL_CONFIRM',id:o.id,numeroPedidoFornecedor:n,evidencia});}}>Registrar número oficial do pedido</button></details>:null;})()}<p>{c.motorista||'Motorista a definir'} • {(c.placas||[]).join(' / ')} • {Number(c.pesoKg||0)/1000} t • {c.destino||c.unidade}</p>{String(c.regraPallets||'').startsWith('Solicitar')&&<div className="ow-hint"><p>Liberação de pallets: {palletReleaseNeeded(c,data)?'PENDENTE — carregamento bloqueado':c.liberacaoPalletsFornecedor.evidencia}</p><button type="button" disabled={!!c.finalizadaEm||!palletReleaseNeeded(c,data)} onClick={()=>{const evidencia=prompt('Referência da autorização de pallets recebida do fornecedor:');if(evidencia)action({action:'PALLETS_RELEASE',cargaId:c.id,evidencia});}}>Registrar autorização do fornecedor</button></div>}{!standalone&&freightReceiptStatus(c)}{c.freteAndamento&&<p>Histórico do Forte Frete: {c.freteAndamento} · pagamento: {c.fretePagamentoStatus||'pendente'}</p>}
 {renderLoadAudit&&c.modalidadeFrete==='CIF'&&<p>Frete CIF incluído na compra.</p>}
 {renderLoadAudit&&c.modalidadeFrete==='FOB'&&<p>Frete FOB{c.fretePorTon==null?' • valor a informar':' • '+money(c.fretePorTon)+'/t'}</p>}
 {!standalone&&<section aria-label="Documentos da OS">
  <h4>Documentos da OS</h4>
  {loadDocuments(c).filter(d=>d.storagePath||d.fileId||d.gmailSourceId).map(d=>
   <div key={d.id} className="ow-docrow">
    <span><b>{d.categoria||'Documento'}</b><br/>{d.filename} • {d.validationStatus}</span>
    <button type="button" className="secondary" onClick={()=>d.storagePath||d.gmailSourceId?openDoc(d):openFile(d.fileId).catch(e=>setError(e.message))}>Abrir arquivo</button>
    {d.cargaId===c.id&&<button type="button" disabled={d.categoria==='COMPROVANTE FRETE'?(!currentUser?.master||!!d.validadoFinanceiroPor):d.validationStatus==='VALIDADO'} onClick={()=>{
     const evidencia=prompt('Referência conferida no documento (pedido, NF ou destinatário):');
     if(evidencia)action({action:'DOCUMENT_VALIDATE',cargaId:c.id,documentoId:d.id,evidencia});
    }}>Validar documento</button>}
   </div>)}
  <LoadAttachment data={data} load={c} clients={buildPedidosFTDossier(data,c.id)?.clients} allowSaleAttachment={allowSaleAttachment} label="Anexar manualmente" disabled={busy||!!c.finalizadaEm||c.status==='CANCELADA'} renderInput={fileInput}/>
 </section>}
 {c.ordemRevisadaEm&&receipts(c,true,true,!standalone)}{!standalone&&<LoadReportButton data={data} load={c}/>}<button type="button" className="secondary" disabled={!!c.finalizadaEm} onClick={()=>{const itens=(c.itens||[]).map(i=>{const qtd=prompt("Quantidade final de "+i.produto,String(i.qtd));return {...i,qtd};});if(itens.some(i=>i.qtd===null))return;const motivo=prompt("Motivo do ajuste da compra/carga:","Adequação à capacidade do carregamento");if(motivo)action({action:"LOAD_ADJUST",cargaId:c.id,itens,motivo});}}>Ajustar quantidade da carga antes do envio</button><h4>Vendas vinculadas</h4>
 {salesGroups.filter(g=>g.rows.some(v=>v.cargaId?v.cargaId===c.id:(c.vendaIds||[]).includes(v.id))).map(g=>{
  const sale=g.rows[0];
  const boleto=g.rows.every(v=>/^BOLETO(?: BANCARIO)?$/.test(norm(v.formaPagamento)));
  return <div className="ow-docrow" key={g.id}>
   <span>{[g.numero,g.cliente,sale.status,sale.formaPagamento].filter(Boolean).join(' • ')}
    {renderLoadAudit&&g.rows.filter(v=>v.cargaId?v.cargaId===c.id:(c.vendaIds||[]).includes(v.id)).map(v=><small key={v.id}><br/>{v.qtd} {v.produto}</small>)}
   </span>
   {boleto&&onBilling&&<button type="button" className="secondary" onClick={()=>onBilling(sale)}>Boleto Itaú</button>}
  </div>;
 })}
 {!c.finalizadaEm&&c.status!=='CANCELADA'&&!c.estoqueConsolidado&&c.itens?.length>0&&
  !(c.destinacaoExclusiva&&c.destinoTipo==='GALPÃO')&&
  <LoadSaleLink options={unassignedSales} busy={busy} onLink={vendaId=>action({action:'SALE_LINK',cargaId:c.id,vendaId})}/>}
 {renderLoadAudit?.(c)}
 <div className="ow-load-actions" role="group" aria-label="Ações da carga">
  {!scopedEditor&&<button type="button" className="secondary" onClick={()=>{setLoading({...blank(),...c,cargaId:c.id,codigoClienteFornecedor:c.codigoFornecedor||supplierBuyerCode((data.fornecedores||[]).find(f=>f.id===c.fornecedorId),(data.unidades||[]).find(u=>u.id===c.unidadeId)),itens:c.itens||[],pagamento:c.condicaoFornecedor||'',origem:c.localCarregamento||c.origem||'',regraPallets:c.regraPallets||PALLETS[1],dataCarregamento:c.dataCarregamento||new Date().toISOString().slice(0,10),evidencia:c.evidenciaPedido||''});setTab('ordem');}}>Ordem de carregamento</button>}
  <button type="button" className="secondary" onClick={()=>onNavigate('conferencia')}>XML e notas recebidas</button>
  <button type="button" disabled={!!c.finalizadaEm||!c.itens?.length} onClick={()=>action({action:'LOAD_FINALIZE',cargaId:c.id})}>Conferir e solicitar confirmação</button>
 </div></details>)}</div>{!visibleOperationLoads.length&&<p>Nenhuma carga nesta situação.</p>}</>}
 </fieldset>
 <dialog ref={communicationsDialog} className="ow-communications-dialog" aria-label="Histórico de comunicação" onClose={()=>setCommunicationsScope(null)}>
  <form method="dialog" className="ow-actions"><button type="submit" className="secondary">Fechar</button></form>
  {communicationsScope&&(communicationsScope.scoped&&!communicationsDossier?<p>Abra uma OS para consultar os envios.</p>:
   <CommunicationsPanel data={communicationsData} onOpenSupplierFile={openDoc}
    onReview={isCreditMaster||currentUser?.admin?(providerId,id)=>run({action:'SUPPLIER_EMAIL_REVIEW',providerId,id}):undefined}
    unitFilter={communicationsDossier?'':selectedUnit} onDispatch={dispatchCommunications}/>)}
 </dialog>
 {quickRegistry&&<PedidosFTQuickRegistry currentUser={currentUser} request={{...quickRegistry,cargaId:quickRegistry.cargaId||focusCargaId||dossierFocus||existingPurchase?.cargaId,...(quickRegistry.kind==='clientes'&&sale.osVendaId?{productIds:(()=>{try{return loadSaleProducts(data,sale.osVendaId).map(p=>p.id);}catch{return [];}})()}:{})}} data={data} onSave={async(kind,item,original,prices)=>{const saved=await onSaveRegistry(kind,item,original,prices);if(kind==='clientes'&&quickRegistry.forForm==='fornecedor'&&tab==='fornecedor')setSupplier(old=>purchaseWithCustomer(old,saved.clientes.find(customer=>customer.id===item.id),quickRegistry.appendCustomer));if(kind==='clientes'&&tab==='venda')setSale(old=>({...old,clienteId:item.id,condicaoPagamento:customerDefaultTerm(item),formaPagamento:item.formasPagamentoNegociadas?.length===1?item.formasPagamentoNegociadas[0]:old.formaPagamento,destino:(item.endereco||[item.logradouro,item.numero,item.cidade,item.uf].filter(Boolean).join(', '))||old.destino,itens:old.itens.map(i=>({...i,precoUnitario:i.produtoId?salePrice(saved,item.id,i.produtoId,old.osVendaId):i.precoUnitario}))}));return saved;}} onClose={()=>setQuickRegistry(null)}
 onRegisterTerm={async (fornecedorId,term)=>{
  if(!fornecedorId||!term)throw Error('Selecione um fornecedor e uma condição de pagamento.');
  await run({action:'SUPPLIER_TERM',fornecedorId,pagamento:term});
 }}
 onChooseTerm={(fornecedorId,term)=>{
  if(!fornecedorId||!term)return;
  setSupplier(form=>form.fornecedorId===fornecedorId?{...form,pagamento:term}:form);
  setLoading(form=>form.fornecedorId===fornecedorId?{...form,pagamento:term}:form);
 }} onManageUsers={onManageUsers} onPickDriver={(id,forForm,vehicle,confirmed)=>{const record=confirmed?.id===id?confirmed:allDrivers.find(m=>m.id===id);if(!(forForm==='fornecedor'?isDriverDraftSelectable(record):isDriverSelectable(record))){setError('Motorista não está ativo e aprovado para seleção. Confira os documentos na ficha interna e atualize a consulta.');return;}const linked=vehicle===undefined?activeVehicleFor(id)?.vehicle:vehicle;const setForm=forForm==='ordem'?setLoading:setSupplier;setForm(form=>({...form,motoristaId:id,veiculoId:linked?.id||'',placaVeiculo:linked?.placa||''}));setQuickRegistry(null);}} onDataRefresh={onRefresh}/>}{capacityPrompt&&<div className="ow-capacity-backdrop"><div role="alertdialog" aria-modal="true" aria-labelledby="capacity-title" aria-describedby="capacity-description" className="ow-capacity-dialog" onKeyDown={e=>{if(e.key==="Escape")answerCapacity(false);if(e.key==="Tab"){const buttons=e.currentTarget.querySelectorAll("button");if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons[1].focus();}else if(!e.shiftKey&&document.activeElement===buttons[1]){e.preventDefault();buttons[0].focus();}}}}><h3 id="capacity-title">{capacityPrompt.above?"Pedido acima da capacidade — expedição limitada":"Capacidade não completamente utilizada"}</h3><p id="capacity-description">{capacityMessage(capacityPrompt)}</p><div className="ow-actions"><button type="button" className="secondary" autoFocus onClick={()=>answerCapacity(false)}>Não</button><button type="button" onClick={()=>answerCapacity(true)}>Sim</button></div></div></div>}</section>;
}
