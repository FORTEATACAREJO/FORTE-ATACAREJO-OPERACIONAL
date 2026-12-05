import {validCnpj,lookupCustomerDirectory} from './customer-directory.mjs';
const digits=v=>String(v??'').replace(/\D/g,'');
const blank=v=>v==null||typeof v==='string'&&!v.trim();
const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
export function validCpf(v){
 const d=digits(v);if(d.length!==11||/^(\d)\1+$/.test(d))return false;
 return [9,10].every(n=>{const sum=[...d.slice(0,n)].reduce((t,x,i)=>t+Number(x)*(n+1-i),0);return Number(d[n])===(sum*10%11)%10;});
}
export function registryInventory(state){
 const rows=['clientes','fornecedores'].flatMap(kind=>(state[kind]||[]).map(r=>({kind,id:r.id,nome:r.nome||r.razaoSocial||'Sem nome',documento:digits(kind==='clientes'?r.documento:r.cnpj),uf:r.uf||'',record:r})));
 const groups=new Map();
 for(const r of rows){if(!r.documento)continue;const key=r.documento;groups.set(key,[...(groups.get(key)||[]),r]);}
 return rows.map(r=>{const group=groups.get(r.documento)||[];const duplicate=group.filter(x=>x.kind===r.kind).length>1;
 const status=!r.documento?'SEM DOCUMENTO':duplicate?'DUPLICADO':validCnpj(r.documento)?'CNPJ':validCpf(r.documento)?'CPF — CONFERÊNCIA PENDENTE':'INVÁLIDO';
 return {...r,status};});
}
function registryStore(s){return s.saneamentoCadastros||{consultas:{},historico:[]};}
const clientFields=['razaoSocial','nomeFantasia','cep','logradouro','numero','complemento','bairro','cidade','uf','situacaoCadastral','dataAbertura','atividadePrincipal','inscricaoEstadual'];
export function propose(record,kind,result){
 const d=result?.dados||{},patch={},conflicts=[];
 if(record.uf&&d.uf&&String(record.uf).toUpperCase()!==String(d.uf).toUpperCase())conflicts.push('uf');
 const keys=kind==='clientes'?clientFields:['razaoSocial','inscricaoEstadual'];
 for(const k of keys){
  if(blank(d[k]))continue;
  // State registration is never inferred for a different or unknown UF.
  if(k==='inscricaoEstadual'&&((record.uf&&record.uf!==d.uf)||!d.uf||result.iePendente))continue;
  if(blank(record[k]))patch[k]=d[k];else if(String(record[k]).trim().toUpperCase()!==String(d[k]).trim().toUpperCase())if(!conflicts.includes(k))conflicts.push(k);
 }
 if(kind==='clientes'&&result.simples&&blank(record.optanteSimples))patch.optanteSimples=result.simples;
 // Existing business contacts, legal name used for sales, credit and prices are not overwritten.
 return {patch,conflicts};
}
export function registryPreview(state){
 const store=registryStore(state),rows=registryInventory(state).map(({record,...r})=>{
  const lookup=store.consultas?.[r.documento];
  if(r.status!=='CNPJ')return {...r,changes:[],conflicts:[]};
  if(!lookup?.result)return {...r,status:lookup?.error?'ERRO DE CONSULTA':'A CONSULTAR',error:lookup?.error,changes:[],conflicts:[]};
  const {patch,conflicts}=propose(record,r.kind,lookup.result);
  return {...r,status:conflicts.length?'DIVERGÊNCIA':Object.keys(patch).length?'PRONTO':'SEM ALTERAÇÃO',changes:Object.entries(patch).map(([campo,valor])=>({campo,valor})),conflicts,iePendente:lookup.result.iePendente,inscricoesEstaduais:lookup.result.inscricoesEstaduais||[],consultadoEm:lookup.result.consultadoEm};
 });
 return {rows,total:rows.length,pendentes:new Set(rows.filter(r=>r.status==='A CONSULTAR').map(r=>r.documento)).size,prontos:rows.filter(r=>r.status==='PRONTO').length,nextAt:store.nextAt||0,lastBatch:store.historico?.at(-1)?{id:store.historico.at(-1).id,at:store.historico.at(-1).at,count:store.historico.at(-1).changes.length,reverted:!!store.historico.at(-1).revertedAt}:null};
}
export function nextDocument(state){const s=registryStore(state);return registryInventory(state).find(r=>r.status==='CNPJ'&&!s.consultas?.[r.documento])?.documento||null;}
export function cachedLookup(state,doc){
 const result=registryInventory(state).filter(r=>r.documento===doc&&r.status==='CNPJ').map(r=>r.record.consultaCadastral).find(x=>x?.documento===doc&&x.source==='CNPJ_WS'&&x.dados?.razaoSocial&&Array.isArray(x.inscricoesEstaduais));
 return result||null;
}
export async function fetchRegistryDocument(doc,options){return lookupCustomerDirectory({clientes:[]},doc,{refresh:true,...options});}
export function applyRegistryBatch(state,{id,at,actor}){
 const preview=registryPreview(state),store=registryStore(state),changes=[];
 for(const row of preview.rows.filter(r=>r.status==='PRONTO')){
  const record=(state[row.kind]||[]).find(r=>r.id===row.id);const result=store.consultas[row.documento].result;
  const {patch,conflicts}=propose(record,row.kind,result);if(conflicts.length||!Object.keys(patch).length)continue;
  const before=Object.fromEntries(Object.keys(patch).map(k=>[k,{present:Object.hasOwn(record,k),value:record[k]??null}]));
  Object.assign(record,patch);changes.push({kind:row.kind,id:row.id,documento:row.documento,before,after:patch});
 }
 if(changes.length){store.historico=[...(store.historico||[]),{id,at,actor,changes}];state.saneamentoCadastros=store;}
 return changes.length;
}
export function reverseRegistryBatch(state,{id,at,actor}){
 const store=registryStore(state),batch=store.historico?.at(-1);
 if(!batch||batch.id!==id||batch.revertedAt)throw Error('Lote indisponível para reversão.');
 for(const c of batch.changes){const record=(state[c.kind]||[]).find(r=>r.id===c.id);if(!record||digits(c.kind==='clientes'?record.documento:record.cnpj)!==c.documento||Object.entries(c.after).some(([k,v])=>!same(record[k],v)))throw Error('Cadastro alterado após o lote. Reverta manualmente para preservar os dados atuais.');}
 for(const c of batch.changes){const record=state[c.kind].find(r=>r.id===c.id);for(const [k,v] of Object.entries(c.before)){if(v.present)record[k]=v.value;else delete record[k];}}
 batch.revertedAt=at;batch.revertedBy=actor;return batch.changes.length;
}
