// Exact document identity before an OS exists. Never infer product IDs from a fuzzy match.
const ref=v=>String(v??'').normalize('NFKC').trim().toUpperCase().replace(/\s+/g,'');
const digits=v=>String(v??'').replace(/\D/g,'');
const key=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const unit=v=>['SC','SACO','SACOS'].includes(key(v))?'SC':key(v);
export function supplierInvoiceReferences(number){
 const original=String(number??'').trim();
 if(!/^[A-Za-z0-9][A-Za-z0-9 .\/-]{1,39}$/.test(original))throw Error('Informe o número oficial do pedido.');
 const protocol=ref(original).match(/^SO(\d{8})$/);
 return protocol?[original,protocol[1]]:[original];
}
export function supplierInvoiceReferenceFilter(number){
 return supplierInvoiceReferences(number).map(value=>'metadata.cs.'+JSON.stringify({supplier_order_references:[value]})).join(',');
}
export function previewSupplierInvoice(sources,{number,issuer,buyer,products}){
 const invalid=/^(CHAVE_INVALIDA|CNPJ_INVALIDO|CNPJ_DESTINATARIO_NAO_CADASTRADO|IDENTIDADE_XML_DIVERGENTE|PROTOCOLO_AUTORIZACAO_DIVERGENTE|PRODUTOS_QUANTIDADES_OU_CODIGOS_INVALIDOS|VALORES_PRODUTOS_DIVERGENTES|DUPLICATAS_DIVERGENTES)$/;
 const matches=(sources||[]).filter(s=>{const m=s.metadata||{},refs=[...new Set((m.supplier_order_references||[]).map(ref).filter(Boolean))];return s.allowed===true&&s.kind==='XML_NFE'&&s.dossier_id&&/^\d{44}$/.test(m.key||'')&&m.protocol?.status==='100'&&digits(issuer).length===14&&digits(buyer).length===14&&digits(m.issuer_cnpj)===digits(issuer)&&digits(m.recipient_cnpj)===digits(buyer)&&refs.length===1&&(refs[0]===ref(number)||(/CIPLAN/.test(key(m.issuer_name))&&supplierInvoiceReferences(number).slice(1).includes(refs[0])))&&!(m.customer_order_references||[]).length&&!(m.issues||[]).some(x=>invalid.test(x));});
 const unique=[...new Map(matches.map(s=>[s.metadata.key,s])).values()];
 if(!unique.length)return {status:'NOT_FOUND'};
 if(unique.length!==1)return {status:'AMBIGUOUS',count:unique.length};
 const src=unique[0],m=src.metadata,items=new Map(),unmatched=[];
 for(const line of m.items||[]){
  const found=(products||[]).filter(p=>[p.nome,p.nomeExatoContador].map(key).filter(Boolean).includes(key(line.description))&&unit(p.unidadeMedida||p.unidade||'sacos')===unit(line.unit));
  if(found.length!==1||!Number.isSafeInteger(line.quantity)||line.quantity<=0){unmatched.push({description:line.description,quantity:line.quantity});continue;}
  const p=found[0],existing=items.get(p.id)||{produtoId:p.id,produto:p.nome,marca:p.marca,qtd:0,totalFiscalCentavos:0};
  existing.qtd+=line.quantity;existing.totalFiscalCentavos+=Number(line.total_cents||0);items.set(p.id,existing);
 }
 return {status:unmatched.length||!items.size?'REVIEW':'FOUND',supplierOrderNumber:m.supplier_order_references[0],sourceId:src.id,dossierId:src.dossier_id,key:m.key,invoiceNumber:m.number,totalFiscalCentavos:m.total_cents,issuedAt:m.issued_at,items:[...items.values()],unmatched,installments:m.installments||[],vehiclePlate:/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(m.vehicle_plate||'')?m.vehicle_plate:'',issuerCity:m.issuer_city||'',issuerUf:m.issuer_uf||''};
}

// Evaluate only authorized issuer/buyer pairs, never choose among multiple identities.
export function discoverSupplierInvoice(sources,pairs){
 const candidates=(pairs||[]).map(pair=>({pair,preview:previewSupplierInvoice(sources,pair)})).filter(x=>x.preview.status!=='NOT_FOUND');
 if(!candidates.length)return {status:'NOT_FOUND'};
 if(candidates.length!==1||candidates[0].preview.status==='AMBIGUOUS')return {status:'AMBIGUOUS'};
 const {pair,preview}=candidates[0];return {...preview,fornecedorId:pair.fornecedorId,unidadeId:pair.unidadeId};
}
