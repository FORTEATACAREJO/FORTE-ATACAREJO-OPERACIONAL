import {useState} from 'react';
import {SALE_PAYMENT_METHODS,terminalSale} from '../../../supabase/functions/orders-workflow/operation-sheet.mjs';
const label=row=>row.load?.codigo||row.external?.numeroVenda||row.sales[0]?.numeroVenda||row.id;
export default function SaleEditor({row,run,busy,onSaved}){const [items,setItems]=useState(row.sales.map(v=>({id:v.id,qtd:v.qtd,precoUnitario:v.precoUnitario,itemOrdemCompraCliente:v.itemOrdemCompraCliente??''}))),[ordemCompraCliente,setOrdemCompraCliente]=useState(row.sales[0].ordemCompraCliente||''),[destino,setDestino]=useState(row.sales[0].destino||''),[reason,setReason]=useState('');return <><h3>Editar {label(row)}</h3><label>OS / ordem de compra do cliente (opcional, até 15 caracteres)<input value={ordemCompraCliente} onChange={e=>{setOrdemCompraCliente(e.target.value);if(!e.target.value.trim())setItems(old=>old.map(x=>({...x,itemOrdemCompraCliente:''})));}}/></label>{items.map((i,index)=><div className="sheet-form" key={i.id}><b>{row.sales[index].produto}</b><label>Quantidade<input type="number" min="1" step="1" value={i.qtd} onChange={e=>setItems(old=>old.map(x=>x.id===i.id?{...x,qtd:e.target.value}:x))}/></label><label>Preço unitário<input type="number" min="0.01" step="0.01" value={i.precoUnitario} onChange={e=>setItems(old=>old.map(x=>x.id===i.id?{...x,precoUnitario:e.target.value}:x))}/></label>{ordemCompraCliente.trim()&&<label>Item da ordem de compra (opcional)<input inputMode="numeric" value={i.itemOrdemCompraCliente} onChange={e=>setItems(old=>old.map(x=>x.id===i.id?{...x,itemOrdemCompraCliente:e.target.value}:x))}/></label>}</div>)}<label>Endereço / obra<input value={destino} onChange={e=>setDestino(e.target.value)}/></label><label>Motivo da edição<input value={reason} onChange={e=>setReason(e.target.value)}/></label><button type="button" disabled={busy} onClick={()=>run({action:'SALE_EDIT',vendaId:row.sales[0].grupoPedidoId||row.sales[0].id,itens:items,destino,ordemCompraCliente,motivo:reason}).then(onSaved).catch(()=>{})}>Salvar edição</button></>;}

export function SalePaymentEditor({row,run,busy,onSaved}){
 const sales=[...new Map(row.sales.filter(v=>!terminalSale(v)).map(v=>[v.grupoPedidoId||v.id,v])).entries()];
 const [id,setId]=useState(sales.length===1?sales[0][0]:'');
 const selected=sales.find(([key])=>key===id)?.[1];
 return <>
  <label>Venda<select value={selected?id:''} disabled={busy} onChange={e=>setId(e.target.value)}>
   <option value="">Selecione a venda</option>
   {sales.map(([key,v])=><option key={key} value={key}>{v.cliente} · {v.numeroVenda}</option>)}
  </select></label>
  {selected&&<SalePaymentFields key={id} sale={selected} busy={busy} onSave={(anterior,formaPagamento,condicaoPagamento)=>
   run({action:'SALE_PAYMENT_EDIT',cargaId:row.load.id,vendaId:id,anterior,formaPagamento,condicaoPagamento}).then(onSaved).catch(()=>{})}/>}
 </>;
}
export function SalePaymentFields({sale,busy,onSave}){
 const [anterior]=useState(()=>({formaPagamento:sale.formaPagamento||'',condicaoPagamento:sale.condicaoPagamento||''}));
 const [forma,setForma]=useState(anterior.formaPagamento),[prazo,setPrazo]=useState(anterior.condicaoPagamento);
 const changed=forma!==anterior.formaPagamento||prazo.trim()!==anterior.condicaoPagamento;
 return <>
  <label>Forma de pagamento<select value={forma} disabled={busy} onChange={e=>setForma(e.target.value)}>
   <option value="">Selecione a forma</option>
   {SALE_PAYMENT_METHODS.map(value=><option key={value}>{value}</option>)}
  </select></label>
  <label>Condição de pagamento<input value={prazo} maxLength={80} disabled={busy} onChange={e=>setPrazo(e.target.value)}/></label>
  <button type="button" disabled={busy||!changed||!SALE_PAYMENT_METHODS.includes(forma)||!prazo.trim()}
   onClick={()=>onSave(anterior,forma,prazo.trim())}>Salvar pagamento</button>
 </>;
}
