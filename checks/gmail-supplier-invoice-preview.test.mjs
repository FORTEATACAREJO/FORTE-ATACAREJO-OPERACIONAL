import {test} from 'node:test';
import assert from 'node:assert/strict';
import {previewSupplierInvoice,discoverSupplierInvoice,invoiceLineCost} from '../supabase/functions/gmail-central/supplier-invoice-preview.mjs';
const criteria={number:'0006020972',issuer:'12345678000100',buyer:'49832961000232',products:[{id:'p',nome:'Cimento CP II 50 kg',marca:'CIPLAN',unidadeMedida:'sacos'}]};
const xml={id:'x',dossier_id:'d',allowed:true,kind:'XML_NFE',metadata:{key:'1'.repeat(44),protocol:{status:'100'},issuer_cnpj:criteria.issuer,recipient_cnpj:criteria.buyer,supplier_order_references:[criteria.number],customer_order_references:[],items:[{description:'CIMENTO CP II 50 KG',unit:'SC',quantity:760,total_cents:2204000,discount_cents:0,freight_cents:0,insurance_cents:0,other_cents:0,returned_ipi_cents:0}],total_cents:2204000,number:'1',issues:[]}};
test('busca anterior à OS identifica fornecedor, comprador, referência, produto e quantidade',()=>{const r=previewSupplierInvoice([xml],criteria);assert.equal(r.status,'FOUND');assert.equal(r.items[0].qtd,760);assert.equal(r.items[0].marca,'CIPLAN');assert.equal(r.totalFiscalCentavos,2204000);});
test('não importa referência, comprador, autorização ou produto divergente',()=>{assert.equal(previewSupplierInvoice([xml],{...criteria,number:'6020972'}).status,'NOT_FOUND');assert.equal(previewSupplierInvoice([xml],{...criteria,buyer:'49832961000151'}).status,'NOT_FOUND');assert.equal(previewSupplierInvoice([{...xml,allowed:false}],criteria).status,'NOT_FOUND');assert.equal(previewSupplierInvoice([xml],{...criteria,products:[]}).status,'REVIEW');});
test('múltiplas notas diferentes não são tratadas como uma única carga',()=>{assert.equal(previewSupplierInvoice([xml,{...xml,id:'y',metadata:{...xml.metadata,key:'2'.repeat(44)}}],criteria).status,'AMBIGUOUS');});

test('descobre comprador e fornecedor somente quando a identidade é única',()=>{const pair={...criteria,fornecedorId:'f',unidadeId:'u'};const result=discoverSupplierInvoice([xml],[pair,{...pair,buyer:'49832961000151',unidadeId:'other'}]);assert.equal(result.fornecedorId,'f');assert.equal(result.unidadeId,'u');assert.equal(discoverSupplierInvoice([xml],[pair,{...pair,unidadeId:'duplicated'}]).status,'AMBIGUOUS');assert.equal(discoverSupplierInvoice([xml],[{...pair,number:'wrong'}]).status,'NOT_FOUND');});
test('placa do XML é retornada somente no formato válido',()=>{assert.equal(previewSupplierInvoice([{...xml,metadata:{...xml.metadata,vehicle_plate:'ABC1D23'}}],criteria).vehiclePlate,'ABC1D23');assert.equal(previewSupplierInvoice([{...xml,metadata:{...xml.metadata,vehicle_plate:'INVALID'}}],criteria).vehiclePlate,'');});

test('CIPLAN usa apenas a Ordem SAP comprovada',()=>{
 const source={...xml,metadata:{...xml.metadata,issuer_name:'CIPLAN CIMENTO PLANALTO',supplier_order_references:['41561918'],ciplan_sap_confirmed:'0006020972'}};
 assert.equal(previewSupplierInvoice([source],criteria).status,'FOUND');
 assert.equal(previewSupplierInvoice([source],{...criteria,number:'SO41561918'}).status,'NOT_FOUND');
 assert.equal(previewSupplierInvoice([source],{...criteria,number:'41561918'}).status,'NOT_FOUND');
});

test('custo por item desconta desconto e soma ICMS-ST sem duplicar ICMS próprio',()=>{
 assert.equal(invoiceLineCost({total_cents:1950979,discount_cents:109620,freight_cents:0,insurance_cents:0,other_cents:0,returned_ipi_cents:0,taxes:{ICMS:{ICMS10:{vICMS:'100.00',vICMSST:'2414.21'}}}}),2082780);
 assert.equal(previewSupplierInvoice([{...xml,metadata:{...xml.metadata,total_cents:2204001}}],criteria).status,'REVIEW');
});
