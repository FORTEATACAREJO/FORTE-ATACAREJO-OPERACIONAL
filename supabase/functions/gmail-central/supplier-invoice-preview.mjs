// Exact document identity before an OS exists. Never infer product IDs from a fuzzy match.
const ref=v=>String(v??'').normalize('NFKC').trim().toUpperCase().replace(/\s+/g,'');
const digits=v=>String(v??'').replace(/\D/g,'');
const key=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const unit=v=>['SC','SACO','SACOS'].includes(key(v))?'SC':key(v);
export function supplierInvoiceValueDifference(fiscalCentavos,negotiatedLines){
 if(!Number.isSafeInteger(fiscalCentavos)||fiscalCentavos<=0||!negotiatedLines?.length)return null;
 let combinadoCentavos=0;
 for(const {qtd,custoUnitario} of negotiatedLines){
  const quantity=Number(qtd),price=Number(custoUnitario);
  const total=Math.round(quantity*price*100);
  if(!Number.isSafeInteger(quantity)||quantity<=0||price<=0||!Number.isSafeInteger(total))return null;
  combinadoCentavos+=total;
 }
 if(!Number.isSafeInteger(combinadoCentavos)||combinadoCentavos===fiscalCentavos)return null;
 return {combinadoCentavos,fiscalCentavos,diferencaCentavos:fiscalCentavos-combinadoCentavos};
}

export function supplierInvoiceValueWarning(difference){
 if(!difference)return '';
 const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
 const {combinadoCentavos,fiscalCentavos,diferencaCentavos}=difference;
 return 'Valor da NF-e diferente do combinado. Combinado: '+brl.format(combinadoCentavos/100)+
  '. NF-e: '+brl.format(fiscalCentavos/100)+'. Diferença: '+brl.format(Math.abs(diferencaCentavos)/100)+
  (diferencaCentavos>0?' a mais.':' a menos.');
}

export function supplierInvoiceReferences(number){
 const original=String(number??'').trim();
 if(!/^[A-Za-z0-9][A-Za-z0-9 .\/-]{1,39}$/.test(original)||/^SO\d+$/i.test(original))throw Error('Informe o número do pedido do fornecedor. Na CIPLAN, use a Ordem SAP.');
 const short=/^0+\d+$/.test(original)?original.replace(/^0+(?=\d)/,''):original;
 return [...new Set([original,short])];
}
export async function loadSupplierInvoiceSources(db,empresa,number){
 const [original,short=original]=supplierInvoiceReferences(number);
 const sources=()=>db.from('gmail_hub_sources').select('id,dossier_id,kind,allowed,metadata').eq('empresa_id',empresa).eq('allowed',true);
 const [direct,danfe,withoutZeros]=await Promise.all([
  sources().eq('kind','XML_NFE').contains('metadata',{supplier_order_references:[original]}).limit(100),
  sources().eq('kind','DANFE').contains('metadata',{ciplan_sap_order:short}).limit(100),
  short===original?Promise.resolve({data:[],error:null}):sources().eq('kind','XML_NFE').contains('metadata',{supplier_order_references:[short]}).limit(100)
 ]);
 if(direct.error||danfe.error||withoutZeros.error)throw Error('Consulta fiscal indisponível.');
 const eligible=danfe.data.filter(d=>d.dossier_id&&/^\d{44}$/.test(d.metadata?.key||''));
 const keys=[...new Set(eligible.map(d=>d.metadata.key))];
 if(!keys.length)return [...direct.data,...withoutZeros.data];
 const linked=await sources().eq('kind','XML_NFE').in('metadata->>key',keys).limit(100);
 if(linked.error)throw Error('Consulta fiscal indisponível.');
 const withEvidence=linked.data.filter(s=>eligible.some(d=>d.dossier_id===s.dossier_id&&d.metadata.key===s.metadata.key)).map(s=>({...s,metadata:{...s.metadata,ciplan_sap_confirmed:original,vehicle_plate:s.metadata.vehicle_plate||eligible.find(d=>d.dossier_id===s.dossier_id&&d.metadata.key===s.metadata.key)?.metadata.vehicle_plate}}));
 return [...direct.data,...withoutZeros.data,...withEvidence];
}
export function invoiceLineCost(line){
 const taxes=line.taxes||{};
 const icms=Object.values(taxes.ICMS||{});
 const cent=value=>Math.round(Number(value??0)*100);
 const amounts=[line.total_cents,line.freight_cents,line.insurance_cents,line.other_cents,line.returned_ipi_cents,-line.discount_cents,
  cent(taxes.IPI?.IPITrib?.vIPI),cent(taxes.II?.vII),
  ...icms.flatMap(t=>[cent(t.vICMSST),cent(t.vFCPST),t.indDeduzDeson==='0'?0:-cent(t.vICMSDeson)])];
 return amounts.every(Number.isSafeInteger)?amounts.reduce((a,b)=>a+b,0):null;
}

export function previewSupplierInvoice(sources,{number,issuer,buyer,products}){
 const invalid=/^(CHAVE_INVALIDA|CNPJ_INVALIDO|CNPJ_DESTINATARIO_NAO_CADASTRADO|IDENTIDADE_XML_DIVERGENTE|PROTOCOLO_AUTORIZACAO_DIVERGENTE|PRODUTOS_QUANTIDADES_OU_CODIGOS_INVALIDOS|VALORES_PRODUTOS_DIVERGENTES|DUPLICATAS_DIVERGENTES)$/;
 const matches=(sources||[]).filter(s=>{const m=s.metadata||{},refs=[...new Set((m.supplier_order_references||[]).map(ref).filter(Boolean))];return s.allowed===true&&s.kind==='XML_NFE'&&s.dossier_id&&/^\d{44}$/.test(m.key||'')&&m.protocol?.status==='100'&&digits(issuer).length===14&&digits(buyer).length===14&&digits(m.issuer_cnpj)===digits(issuer)&&digits(m.recipient_cnpj)===digits(buyer)&&refs.length===1&&(/CIPLAN/.test(key(m.issuer_name))?m.ciplan_sap_confirmed===String(number).trim():refs[0]===ref(number))&&!(m.customer_order_references||[]).length&&!(m.issues||[]).some(x=>invalid.test(x));});
 const unique=[...new Map(matches.map(s=>[s.metadata.key,s])).values()];
 if(!unique.length)return {status:'NOT_FOUND'};
 if(unique.length!==1)return {status:'AMBIGUOUS',count:unique.length};
 const src=unique[0],m=src.metadata,items=new Map(),unmatched=[];
 const costs=(m.items||[]).map(invoiceLineCost);
 const costMismatch=!costs.length||costs.some(c=>c===null||c<0)||costs.reduce((a,b)=>a+b,0)!==m.total_cents;
 for(const [index,line] of (m.items||[]).entries()){
  const found=(products||[]).filter(p=>[p.nome,p.nomeExatoContador].map(key).filter(Boolean).includes(key(line.description))&&unit(p.unidadeMedida||p.unidade||'sacos')===unit(line.unit));
  if(found.length!==1||!Number.isSafeInteger(line.quantity)||line.quantity<=0){unmatched.push({description:line.description,quantity:line.quantity});continue;}
  const p=found[0],existing=items.get(p.id)||{produtoId:p.id,produto:p.nome,marca:p.marca,qtd:0,totalFiscalCentavos:0};
  existing.qtd+=line.quantity;existing.totalFiscalCentavos+=costs[index]??0;items.set(p.id,existing);
 }
 return {status:costMismatch||unmatched.length||!items.size?'REVIEW':'FOUND',costMismatch,supplierOrderNumber:String(number).trim(),sourceId:src.id,dossierId:src.dossier_id,key:m.key,invoiceNumber:m.number,totalFiscalCentavos:m.total_cents,issuedAt:m.issued_at,items:[...items.values()].map(i=>({...i,custoUnitario:i.totalFiscalCentavos/100/i.qtd})),unmatched,installments:m.installments||[],vehiclePlate:/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(m.vehicle_plate||'')?m.vehicle_plate:'',issuerCity:m.issuer_city||'',issuerUf:m.issuer_uf||''};
}

// Evaluate only authorized issuer/buyer pairs, never choose among multiple identities.
export function discoverSupplierInvoice(sources,pairs){
 const candidates=(pairs||[]).map(pair=>({pair,preview:previewSupplierInvoice(sources,pair)})).filter(x=>x.preview.status!=='NOT_FOUND');
 if(!candidates.length)return {status:'NOT_FOUND'};
 if(candidates.length!==1||candidates[0].preview.status==='AMBIGUOUS')return {status:'AMBIGUOUS'};
 const {pair,preview}=candidates[0];return {...preview,fornecedorId:pair.fornecedorId,unidadeId:pair.unidadeId};
}
