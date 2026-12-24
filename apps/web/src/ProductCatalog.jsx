import {DEFAULT_SALE_TABLE,DEFAULT_CUSTOMER_DISCOUNT,discountedPrice,ensureCustomerPrices,validDiscount} from './customer-pricing.mjs';
import React,{useState} from 'react';
import {unitsPerPallet} from '../../../supabase/functions/orders-workflow/domain.mjs';
export {unitsPerPallet};
const key=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
export function matchesProduct(p,brand,query){
 const words=key(query).split(/\s+/);
 const label=key([p.marca,p.nome,p.codigoInterno,p.codigoFornecedor,p.codigoContador,p.gtin,p.ncm,p.fornecedoresTexto].join(' '));
 return (!brand||key(p.marca)===brand)&&words.every(word=>label.includes(word));
}
export function BrandFilter({products,value,onChange}){
 const options=[...new Set(products.map(p=>key(p.marca)).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 return <label style={{display:'grid',gap:4,minWidth:0,flex:'1 1 165px'}}>Marca
  <select value={value} onChange={e=>onChange(e.target.value)}><option value="">Todas as marcas</option>
   {options.map(x=><option key={x}>{x}</option>)}</select></label>;
}
export function CustomerPrices({product,data,values,onChange}){
 const [search,setSearch]=useState('');
 const existing=(data.precosClientes||[]).filter(p=>p.produtoId===product.id&&p.ativo!==false);
 const saved=new Map(existing.filter(p=>Number(p.precoFinal)>0).map(p=>[p.clienteId,p.precoFinal]));
 const entries=(data.clientes||[]).filter(c=>c.ativo!==false&&(key(search)?
  key([c.nome,c.razaoSocial,c.nomeFantasia,c.fantasia,c.documento].join(' ')).includes(key(search)):saved.has(c.id)||values[c.id]!=null));
 return <section style={{display:'grid',gap:10,padding:14,background:'#eef5fc',borderRadius:12,margin:'12px 0'}}>
  <strong>Preço de venda por cliente (R$ por unidade)</strong>
  <label>Buscar cliente<input type="search" placeholder="Nome, fantasia ou documento" value={search} onChange={e=>setSearch(e.target.value)}/></label>
  {!entries.length&&<small>{search?'Nenhum cliente encontrado.':'Busque um cliente para definir um preço diferente da tabela.'}</small>}
  {entries.slice(0,15).map(c=><label key={c.id}>{c.nomeFantasia||c.fantasia||c.nome||c.razaoSocial} · {c.documento}
   <input type="number" step="0.01" min="0.01" inputMode="decimal" placeholder={String(discountedPrice(product.precoTabela??DEFAULT_SALE_TABLE,existing.find(r=>r.clienteId===c.id)?.descontoPct??DEFAULT_CUSTOMER_DISCOUNT)).replace('.',',')} value={values[c.id]??saved.get(c.id)??''}
    onChange={e=>{const value=e.target.value;onChange(old=>({...old,[c.id]:value}));}}/></label>)}
  {entries.length>15&&<small>Mostrando 15 clientes. Refine a busca.</small>}
  <small>Preço fixo substitui o desconto. Apague o valor fixo para voltar a 10% nas próximas vendas.</small>
 </section>;
}
export function priceRows(values){
 return Object.entries(values).map(([clienteId,v])=>({clienteId,precoFinal:v===''?null:Number(v)}));
}
export function mergePrices(data,product,rows){
 const prices=[...(data.precosClientes||[])];
 for(const {clienteId,precoFinal} of rows){
  if(!(data.clientes||[]).some(c=>c.id===clienteId&&c.ativo!==false)||precoFinal!==null&&(!Number.isFinite(precoFinal)||precoFinal<=0||Math.abs(precoFinal*100-Math.round(precoFinal*100))>1e-6))throw Error('Confira o cliente e o preço de venda em reais.');
  const index=prices.findIndex(r=>r.clienteId===clienteId&&r.produtoId===product.id&&r.ativo!==false);
  if(index<0&&precoFinal===null)continue;
  const row={...(prices[index]||{id:'pc-'+crypto.randomUUID()}),clienteId,produtoId:product.id,ativo:true,descontoPct:precoFinal===null?DEFAULT_CUSTOMER_DISCOUNT:0,precoTabela:Number(product.precoTabela??DEFAULT_SALE_TABLE),atualizadoEm:new Date().toISOString()};
  if(precoFinal===null)delete row.precoFinal;else row.precoFinal=precoFinal;
  if(index<0)prices.push(row);else prices[index]=row;
 }
 return prices;
}
export function ProductRow({item,edit,toggle,remove}){
 const per=unitsPerPallet(item);
 return <div style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) auto',gap:10,alignItems:'center',border:'1px solid #d2deeb',padding:12,borderRadius:12,background:item.ativo===false?'#f5f5f5':'white'}}>
  <button type="button" onClick={edit} style={{textAlign:'left',display:'grid',gap:4,background:'transparent',padding:0,color:'#102947',whiteSpace:'normal',overflowWrap:'anywhere',border:0}}>
   <small style={{color:'#22589c'}}>{item.marca} {item.ativo===false?' · Inativo':''}</small>
   <strong style={{fontSize:16}}>{item.nome}</strong>
   <small>{per?per+' un./palete':'Palete a definir'} · {Number(item.precoTabela)>0?'Venda '+Number(item.precoTabela).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Sem preço de tabela'}</small>
  </button>
  <button type="button" className="secondary" onClick={edit}>Editar</button>
  <details style={{gridColumn:'1/-1'}}><summary style={{cursor:'pointer',color:'#475a75'}}>Mais ações</summary>
   <button type="button" className="secondary" onClick={toggle}>{item.ativo===false?'Ativar':'Desativar'}</button>
   {remove&&<button type="button" className="dangerBtn" onClick={remove}>Excluir</button>}</details>
 </div>;
}
