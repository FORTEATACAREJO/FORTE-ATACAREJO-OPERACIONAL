export const DEFAULT_SALE_TABLE=45;
export const DEFAULT_CUSTOMER_DISCOUNT=10;
export const discountedPrice=(base,percent)=>Math.round(Number(base)*(100-Number(percent)))/100;
export function validDiscount(value){
 return String(value??'').trim()!==''&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=100;
}
export function ensureCustomerPrices(data,kind,item,prices=data.precosClientes||[]){
 if(!['produtos','clientes'].includes(kind))return prices;
 const product=kind==='produtos';
 const seen=new Set(prices.filter(r=>r.ativo!==false&&(product?r.produtoId:r.clienteId)===item.id)
  .map(r=>product?r.clienteId:r.produtoId));
 const rows=product?data.clientes:data.produtos;
 const result=product?prices.map(r=>r.produtoId===item.id?{...r,precoTabela:Number(item.precoTabela??DEFAULT_SALE_TABLE)}:r):[...prices];
 for(const row of rows||[]){
  if(!row.id||seen.has(row.id))continue;
  seen.add(row.id);
  const p=product?item:row;
  result.push({id:'pc-'+crypto.randomUUID(),clienteId:product?row.id:item.id,produtoId:p.id,
   precoTabela:Number(p.precoTabela??DEFAULT_SALE_TABLE),descontoPct:Number((product?row:item).descontoPadraoPct??DEFAULT_CUSTOMER_DISCOUNT),ativo:true,atualizadoEm:new Date().toISOString()});
 }
 return result;
}

export const PRICE_DRAFT_VERSION=1;
export function recoverDraftPrices(base,saved,data){
 const merged={...base,...saved.fields};
 if(base.id||saved.priceVersion===PRICE_DRAFT_VERSION)return merged;
 const previous=new Map();
 const itens=merged.itens.map(item=>{
  const product=(data.produtos||[]).find(p=>p.id===item.produtoId);
  if(!product||!(Number(product.precoTabela)>0)||item.precoTabelaOS==null)return item;
  previous.set(item.produtoId,Number(item.precoTabelaOS));
  const {precoTabelaOS,...rest}=item;
  return rest;
 });
 if(!previous.size)return merged;
 const result={...merged,itens};
 if(Array.isArray(merged.distribuicaoPlanejada)){
  result.distribuicaoPlanejada=merged.distribuicaoPlanejada.map(line=>{
   const old=previous.get(line.produtoId);
   if(!old||line.precoUnitario==null)return line;
   const rule=(data.precosClientes||[]).find(r=>r.clienteId===line.clienteId&&r.produtoId===line.produtoId&&r.ativo!==false);
   if(Number(line.precoUnitario)!==discountedPrice(old,rule?.descontoPct??DEFAULT_CUSTOMER_DISCOUNT))return line;
   const {precoUnitario,...rest}=line;
   return rest;
  });
 }
 return result;
}
