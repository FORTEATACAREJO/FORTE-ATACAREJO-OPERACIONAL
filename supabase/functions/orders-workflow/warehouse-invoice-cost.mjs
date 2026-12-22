import {invoiceLineCost} from '../gmail-central/supplier-invoice-preview.mjs';
import {CSN_FISCAL_BRANCH} from '../gmail-central/intake.mjs';

const digits=value=>String(value||'').replace(/\D/g,'');
const code=value=>String(value||'').trim().toUpperCase().replace(/^0+(?=\d)/,'');
const name=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const unit=value=>['SC','SACO','SACOS','SACA','SACAS','SACOSACA'].includes(name(value))?'SC':name(value);

export function isOwnWarehouseDestination(form,units){
 return form?.destinoTipo==='GALPÃO'&&!form.destinoOutro&&Boolean(form.destino)&&units.some(unit=>
  unit.ativo!==false&&unit.nome===form.destino&&(!form.destinoEstoqueUnidadeId||unit.id===form.destinoEstoqueUnidadeId));
}

export function warehouseInvoiceCosts(sources,{buyer,supplier,products}){
 const buyerCnpj=digits(buyer?.cnpj), supplierCnpj=digits(supplier?.cnpj);
 if(buyerCnpj.length!==14||supplierCnpj.length!==14)return null;
 const fiscal=new Map();
 for(const source of sources){
  const m=source.metadata||{};
  const issuer=digits(m.issuer_cnpj);
  if(source.kind!=='XML_NFE'||source.allowed!==true||!/^[0-9]{44}$/.test(m.key||'')||m.protocol?.status!=='100'||
   digits(m.recipient_cnpj)!==buyerCnpj||!(issuer===supplierCnpj||supplier.id==='f-csn'&&issuer===CSN_FISCAL_BRANCH)||
   (m.issues||[]).some(issue=>/^(CHAVE_INVALIDA|CNPJ_INVALIDO|CNPJ_DESTINATARIO_NAO_CADASTRADO|IDENTIDADE_XML_DIVERGENTE|PROTOCOLO_AUTORIZACAO_DIVERGENTE|PRODUTOS_QUANTIDADES_OU_CODIGOS_INVALIDOS|VALORES_PRODUTOS_DIVERGENTES)$/.test(issue)))continue;
  fiscal.set(m.key,m);
 }
 const items=new Map(), numbers=new Set(), unresolved=new Set();
 for(const m of fiscal.values()){
  numbers.add(String(m.number||''));
  for(const line of m.items||[]){
   const candidates=products.filter(p=>unit(p.unidadeMedida||p.unidade||'sacos')===unit(line.unit));
   const matchesCode=candidates.filter(p=>{
    const refs=p.dadosFiscaisDocumento;
    return Boolean(line.code)&&digits(refs?.supplier_cnpj)===digits(m.issuer_cnpj)&&code(refs.supplier_code)===code(line.code);
   });
   const matches=matchesCode.length?matchesCode:candidates.filter(p=>[p.nome,p.nomeExatoContador].some(label=>label&&name(label)===name(line.description)));
   const cost=invoiceLineCost(line);
   if(matches.length!==1||!Number.isSafeInteger(line.quantity)||line.quantity<=0||!Number.isSafeInteger(cost)||cost<0){
    unresolved.add(String(line.description||line.code||'Produto sem identificação'));
    continue;
   }
   const p=matches[0], item=items.get(p.id)||{produtoId:p.id,produto:p.nome,qtd:0,totalFiscalCentavos:0};
   item.qtd+=line.quantity;item.totalFiscalCentavos+=cost;items.set(p.id,item);
  }
 }
 if(!items.size)return null;
 return {itens:[...items.values()],numero:[...numbers].filter(Boolean).join(' / '),unmatched:[...unresolved]};
}
