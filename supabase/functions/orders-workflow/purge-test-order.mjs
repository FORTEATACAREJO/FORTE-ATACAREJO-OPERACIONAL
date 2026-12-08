// Exclusão de uma OS de teste sem efeitos externos. Não apaga cadastros,
 // vendas, documentos fiscais ou registros de auditoria.
const list=(s,k)=>Array.isArray(s[k])?s[k]:[];
const fail=m=>{throw Error(m);};
const removable=new Set(['QUEUED','BLOCKED','CANCELLED']);
const completedSupplierTest=j=>j.audience==='FORNECEDOR'&&['WHATSAPP','EMAIL'].includes(j.canal)&&['SENT','DELIVERED','READ'].includes(j.state);
export function purgeTestOrder(s,b,p){
 if(p.perfil!=='MASTER')fail('Exclusão definitiva exclusiva do MASTER.');
 const c=list(s,'cargas').find(x=>x.id===b.cargaId);
 if(!c)fail('Carga não localizada.');
 const orders=list(s,'comprasFornecedor').filter(o=>o.id===c.compraFornecedorId||o.cargaId===c.id);
 if(orders.length!==1)fail('Pedido sem vínculo único: exige revisão.');
 const o=orders[0],os=o.numero||c.numeroOS;
 if(!os||b.confirmacao!==os||b.testeConfirmado!==true)fail('Confirme que é teste e digite exatamente a OS.');
 if(c.finalizadaEm||c.estoqueConsolidado||c.fretePublicadaId||c.ordemEnviadaEm||c.ordemMotoristaEnviada||c.notaFiscalId||c.numeroNotaFiscal||o.notaFiscalId)fail('Carga com efeito fiscal ou logístico efetivo: exige revisão administrativa.');
 const official=c.numeroPedidoFornecedor||o.numeroPedidoFornecedor;
 if(official&&b.vinculosTesteConfirmados!==true)fail('Confirme a remoção exclusivamente interna do número oficial e dos documentos importados.');
 const refs=new Set([c.id,o.id,os,c.codigo].filter(Boolean));
 const matches=x=>typeof x==='string'?refs.has(x):Array.isArray(x)?x.some(matches):x&&typeof x==='object'?Object.values(x).some(matches):false;
 const relatedSales=list(s,'vendas').filter(v=>v.cargaId===c.id||(c.vendaIds||[]).includes(v.id));
 const groups=new Set(relatedSales.map(v=>v.grupoPedidoId||v.id));
 if(relatedSales.some(v=>v.cargaId&&v.cargaId!==c.id||v.nf||v.numeroNF||v.notaFiscalId||v.numeroNotaFiscal||v.chaveNfe||v.nfeId||v.entregueEm||/FATURAD|LIQUIDAD|ENTREGUE|PAGO|RECEBID/i.test(v.status||''))||list(s,'vendas').some(v=>groups.has(v.grupoPedidoId||v.id)&&!relatedSales.includes(v)))fail('Venda com vínculo inconsistente ou efeito financeiro/fiscal: exige revisão.');
 const saleRefs=new Set([...relatedSales.map(v=>v.id),...groups]);
 const saleLinked=x=>saleRefs.has(x.vendaId)||x.vendaIds?.some(id=>saleRefs.has(id));
 const linkedDocs=list(s,'documentos').filter(x=>matches(x)||saleLinked(x));
 if(linkedDocs.some(x=>b.vinculosTesteConfirmados!==true||x.cargaId!==c.id||saleLinked(x)||!x.gmailSourceId||x.storageBucket!=='forte-gmail-central'||!['XML NF','PDF NF','BOLETO FORNECEDOR'].includes(x.categoria)))fail('Documento próprio, compartilhado ou não importado: exige revisão administrativa.');
 for(const key of ['notasFiscais','contasReceber','contasPagar','boletosClientes','boletosFornecedores','comprovantesClientes','estoqueMov','pagamentosFretes']){
  if(list(s,key).some(x=>matches(x)||saleLinked(x)))fail('Existe vínculo em '+key+'. Exclusão direta bloqueada.');
 }
 const jobs=list(s,'comunicacoes').filter(matches);
 const sent=jobs.filter(completedSupplierTest);
 if(jobs.some(j=>!completedSupplierTest(j)&&(!removable.has(j.state)||j.providerId||j.sentAt||j.attemptAt)))fail('Existe envio em processamento, incerto ou de outra finalidade. Confira antes de excluir.');
 if((sent.length||o.envioAceitoEm||o.envioComprovadoEm)&&(!sent.length||b.envioTesteConfirmado!==true))fail('Confirme que o envio ao fornecedor foi somente teste e não gerou pedido externo.');
 // Fail closed for references in collections not explicitly handled. Never delete
 // shared records, emails or external documents based on a guessed relationship.
 const handled=new Set(['cargas','comprasFornecedor','vendas','comunicacoes','documentos','auditoria','workflowEvents','settings']);
 for(const [key,value] of Object.entries(s))if(!handled.has(key)&&Array.isArray(value)&&value.some(matches))fail('Existe vínculo adicional em '+key+'. Exclusão direta bloqueada.');
 if(list(s,'cargas').some(x=>x.id!==c.id&&matches(x))||list(s,'comprasFornecedor').some(x=>x.id!==o.id&&matches(x))||list(s,'vendas').some(x=>!relatedSales.includes(x)&&matches(x)))fail('Existe referência em outra operação.');
 const motivo=String(b.motivo||'').trim();if(motivo.length<5||motivo.length>500)fail('Informe o motivo da exclusão.');
 // The existing workflow audit stores the full removed internal snapshot, not the underlying files.
 const arquivoTeste=official||linkedDocs.length?{carga:structuredClone(c),pedido:structuredClone(o),documentos:structuredClone(linkedDocs)}:undefined;
 s.documentos=list(s,'documentos').filter(x=>!linkedDocs.includes(x));
 s.cargas=list(s,'cargas').filter(x=>x.id!==c.id);
 s.comprasFornecedor=list(s,'comprasFornecedor').filter(x=>x.id!==o.id);
 s.comunicacoes=list(s,'comunicacoes').filter(x=>!jobs.includes(x));
 for(const v of relatedSales){v.cargaId='';v.destinoPainel='AGUARDANDO ROTEAMENTO';}
 const seq=/^OS-(\d+)$/.exec(os);if(seq){const next=Math.max(Number(s.settings?.nextOsSeq)||1,Number(seq[1])+1);s.settings={...s.settings,nextOsSeq:next};}
 return {os,cargaId:c.id,pedidoId:o.id,vendasDesvinculadas:relatedSales.length,enviosRemovidos:jobs.length,enviosTesteAnteriores:sent.map(j=>({id:j.id,canal:j.canal,state:j.state,providerId:j.providerId||null})),motivo,arquivoTeste,documentosDesvinculados:linkedDocs.length,warning:'OS de teste removida da operação interna; documentos originais, cadastros e auditoria preservados. Nenhum pedido externo ou NF foi cancelado.'};
}
