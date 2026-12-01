export function commercialDraft(confirmation,products,locations,terms,freight){
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/(\d)\s*(KG)\b/g,'$1 $2').replace(/[^A-Z0-9]+/g,' ').trim();
 const key=v=>norm(v).split(' ').sort().join(' ');
 const items=[],issues=[],used=new Set();
 for(const i of confirmation?.items||[]){
  const q=String(i.quantity||'').match(/^(\d+(?:\.\d{3})*(?:,\d{1,3})?)\s+(?:S50|S40|S20|SC|SACO|SACOS)\.?$/i);
  const qty=q?Number(q[1].replace(/\./g,'').replace(',','.')):0;
  const k=key(i.description);
  const matched=products.filter(p=>k&&[p.nome,p.nomeExatoContador].some(v=>key(v)===k));
  if(!Number.isSafeInteger(qty)||qty<=0||matched.length!==1||used.has(matched[0]?.id)){issues.push('Produto/quantidade a conferir: '+i.description+' — '+i.quantity);continue;}
  used.add(matched[0].id);
  items.push({produtoId:matched[0].id,marca:matched[0].marca||'',qtd:String(qty)});
 }
 const payment=String(confirmation?.payment||'').match(/^(\d+)\s*(?:DDL|DIAS?)\.?$/i)?.[1];
 const ts=terms.filter(t=>payment&&norm(t)===payment+' DIAS'||payment&&norm(t)===payment+' DDL'||payment&&norm(t)===payment);
 const origin=norm(confirmation?.origin).replace(/^VCB FABRICA /,'').replace(/^FABRICA /,'');
 const ls=locations.filter(l=>origin&&[norm(l.nome),norm(l.nome).replace(/ (?:DF|GO|MG)$/,'')].includes(origin));
 const day=String(confirmation?.loading||'').match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s|$)/);
 const date=day?`${day[3]}-${day[2]}-${day[1]}`:'';
 const validDate=date&&!Number.isNaN(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;
 if(confirmation?.freight&&norm(confirmation.freight)!==norm(freight))issues.push('Frete do e-mail diverge do cadastro.');
 return {items,allItemsMatched:items.length>0&&items.length===(confirmation?.items||[]).length&&!issues.length,issues,pagamento:ts.length===1?ts[0]:'',origem:ls.length===1?ls[0].nome:'',dataCarregamento:validDate?date:''};
}
