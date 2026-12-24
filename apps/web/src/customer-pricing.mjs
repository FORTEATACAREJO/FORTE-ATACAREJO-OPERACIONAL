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
   precoTabela:Number(p.precoTabela??DEFAULT_SALE_TABLE),descontoPct:DEFAULT_CUSTOMER_DISCOUNT,ativo:true,atualizadoEm:new Date().toISOString()});
 }
 return result;
}
