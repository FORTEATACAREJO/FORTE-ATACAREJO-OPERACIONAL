// A sale started from an OS can only offer products from its purchase.
export function loadSaleProducts(state,loadId){
 const load=(state.cargas||[]).find(c=>c.id===loadId);
 if(!load||load.finalizadaEm||load.status==='CANCELADA')throw Error('OS indisponível para nova venda.');
 const purchase=(state.comprasFornecedor||[]).find(o=>o.id===load.compraFornecedorId||o.cargaId===load.id);
 if(load.destinacaoExclusiva&&load.destinoTipo==='GALPÃO')throw Error('Carga exclusiva do galpão. Não permite vendas a clientes.');
 if(purchase?.status==='CANCELADO')throw Error('Compra cancelada.');
 const fiscal=load.nfPreenchimento||purchase?.nfPreenchimento;
 const items=fiscal?.itens?.length?fiscal.itens:purchase?.itens?.length?purchase.itens:load.itensPedido?.length?load.itensPedido:load.itens||[];
 const balance=new Map();
 for(const item of items)balance.set(item.produtoId,(balance.get(item.produtoId)||0)+Number(item.qtd||0));
 const linked=new Set(load.vendaIds||[]);
 for(const sale of state.vendas||[]){
  if(sale.status==='CANCELADA'||!(sale.cargaId===load.id||linked.has(sale.id)))continue;
  balance.set(sale.produtoId,(balance.get(sale.produtoId)||0)-Number(sale.qtd||0));
 }
 return (state.produtos||[]).filter(p=>balance.get(p.id)>0&&p.ativo!==false&&p.marca).map(p=>({...p,saldoNaCarga:balance.get(p.id)}));
}
export function checkLoadSaleProducts(state,loadId,items){
 const products=loadSaleProducts(state,loadId);
 const allowed=new Map(products.map(p=>[p.id,p]));
 if(!items?.length||items.some(i=>!allowed.has(i.produtoId)||allowed.get(i.produtoId).marca!==i.marca))throw Error('Selecione somente os produtos e marcas com saldo nesta OS.');
 const quantities=new Map();
 for(const item of items){
  const quantity=(quantities.get(item.produtoId)||0)+Number(item.qtd);
  if(!Number.isSafeInteger(Number(item.qtd))||Number(item.qtd)<=0||quantity>allowed.get(item.produtoId).saldoNaCarga)throw Error('Quantidade acima do saldo disponível do produto nesta OS.');
  quantities.set(item.produtoId,quantity);
 }
}
