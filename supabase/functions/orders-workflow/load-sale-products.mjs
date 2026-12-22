// A distribuição direta usa a NF-e da OS e respeita eventuais reduções da expedição.
const lines=items=>{
 const totals=new Map();
 for(const item of items||[]){
  if(!item.produtoId)continue;
  const previous=totals.get(item.produtoId);
  totals.set(item.produtoId,{...item,qtd:(previous?.qtd||0)+Number(item.qtd||0)});
 }
 return [...totals.values()];
};
export const countsForDistribution=sale=>!sale.excluidaEm&&!/CANCELAD|ANULAD|REPROVAD|EXCLUI/i.test(sale.status||'');
export const belongsToLoad=(sale,load)=>sale.cargaId?sale.cargaId===load.id:
 (load.vendaIds||[]).includes(sale.id)||(load.vendaIds||[]).includes(sale.grupoPedidoId);
export function loadDistributionItems(state,load){
 const purchase=(state.comprasFornecedor||[]).find(order=>load.compraFornecedorId?
  order.id===load.compraFornecedorId&&(!order.cargaId||order.cargaId===load.id):order.cargaId===load.id);
 const fiscal=load.nfPreenchimento?.itens||purchase?.nfPreenchimento?.itens||load.nfQuantidadesPorProduto;
 const actual=load.itens?.length?load.itens:purchase?.itens?.length?purchase.itens:load.itensPedido;
 if(!fiscal?.length)return lines(actual);
 const dispatched=new Map(lines(actual).map(item=>[item.produtoId,item.qtd]));
 return lines(fiscal).map(item=>({...item,qtd:dispatched.size?Math.min(item.qtd,dispatched.get(item.produtoId)||0):item.qtd}))
  .filter(item=>item.qtd>0);
}

export function validatePlannedDistribution(plan,items,customerIds){
 if(!Array.isArray(plan)||plan.length>500)throw Error('Confira a distribuição por cliente.');
 const available=new Map(lines(items).map(item=>[item.produtoId,item]));
 const used=new Map(),seen=new Set();
 return plan.map(({clienteId,produtoId,qtd})=>{
  const key=JSON.stringify([clienteId,produtoId]),product=available.get(produtoId),quantity=Number(qtd);
  if(!customerIds.includes(clienteId)||!product||seen.has(key)||!Number.isSafeInteger(quantity)||quantity<=0)
   throw Error('Confira o cliente, o produto e a quantidade na distribuição.');
  const total=(used.get(produtoId)||0)+quantity;
  if(total>product.qtd)throw Error('Distribuição de '+(product.produto||produtoId)+': '+total+' sacos para '+product.qtd+' disponíveis na OS.');
  used.set(produtoId,total);seen.add(key);
  return {clienteId,produtoId,qtd:quantity};
 });
}

export function loadSaleProducts(state,loadId){
 const load=(state.cargas||[]).find(c=>c.id===loadId);
 if(!load||load.finalizadaEm||load.status==='CANCELADA')throw Error('OS indisponível para nova venda.');
 const purchase=(state.comprasFornecedor||[]).find(o=>o.id===load.compraFornecedorId||o.cargaId===load.id);
 if(load.destinacaoExclusiva&&load.destinoTipo==='GALPÃO')throw Error('Carga exclusiva do galpão. Não permite vendas a clientes.');
 if(purchase?.status==='CANCELADO')throw Error('Compra cancelada.');
 const balance=new Map(loadDistributionItems(state,load).map(item=>[item.produtoId,item.qtd]));
 for(const sale of state.vendas||[]){
  if(!countsForDistribution(sale)||!belongsToLoad(sale,load))continue;
  balance.set(sale.produtoId,(balance.get(sale.produtoId)||0)-Number(sale.qtd||0));
 }
 return (state.produtos||[]).filter(p=>balance.get(p.id)>0&&p.ativo!==false&&p.marca).map(p=>({...p,saldoNaCarga:balance.get(p.id)}));
}
export function checkLoadSaleProducts(state,loadId,items){
 const allowed=new Map(loadSaleProducts(state,loadId).map(p=>[p.id,p]));
 if(!items?.length||items.some(i=>!allowed.has(i.produtoId)||allowed.get(i.produtoId).marca!==i.marca))throw Error('Selecione somente os produtos e marcas com saldo nesta OS.');
 const quantities=new Map();
 for(const item of items){
  const quantity=(quantities.get(item.produtoId)||0)+Number(item.qtd);
  const product=allowed.get(item.produtoId);
  if(!Number.isSafeInteger(Number(item.qtd))||Number(item.qtd)<=0||quantity>product.saldoNaCarga)
   throw Error('Quantidade acima do saldo disponível do produto '+product.nome+' nesta OS ('+product.saldoNaCarga+' sacos).');
  quantities.set(item.produtoId,quantity);
 }
}
