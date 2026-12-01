// Apenas campos do formulário; não se trata de aprovação documental.
export const DRIVER_AI_FIELDS=['nome','whatsapp','cpf','cnh','categoria_cnh','endereco','placa','carreta1','carreta2','carreta3','proprietario_nome','pixFrete'];
const clean=v=>typeof v==='string'?v.trim():'';
const digits=v=>v.replace(/\D/g,'');
function validCpf(d){if(!/^\d{11}$/.test(d)||/^(\d)\1{10}$/.test(d))return false;const check=n=>{let sum=0;for(let i=0;i<n;i++)sum+=Number(d[i])*(n+1-i);const r=sum*10%11;return r===10?0:r};return check(9)===Number(d[9])&&check(10)===Number(d[10]);}
export function sanitizeDriverAi(raw){
 const fields={},warnings=[];
 for(const k of DRIVER_AI_FIELDS){
  const v=clean(raw?.[k]);if(!v)continue;
  let value=v,ok=v.length<=300&&!/[\u0000-\u001f]/.test(v);
  if(k==='cpf'||k==='cnh'){value=digits(v);ok=ok&&/^[\d.\- ]+$/.test(v)&&(k==='cpf'?validCpf(value):/^\d{11}$/.test(value));}
  if(k==='whatsapp'){value=digits(v);ok=ok&&/^[\d()+\- ]+$/.test(v)&&/^(?:55)?\d{10,11}$/.test(value);}
  if(k==='categoria_cnh'){value=v.toUpperCase().replace(/\s/g,'');ok=ok&&/^(?:ACC|[ABCDE]|A[BCDE])$/.test(value);}
  if(['placa','carreta1','carreta2','carreta3'].includes(k)){value=v.toUpperCase().replace(/[- ]/g,'');ok=ok&&/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(value);}
  if(k==='pixFrete')ok=ok&&v.length<=140;
  if(ok)fields[k]=value;else warnings.push(k);
 }
 return {fields,warnings};
}
export function applyDriverAi(form,preview,replace=false){
 const {fields}=sanitizeDriverAi(preview);const next={...form};
 for(const k of DRIVER_AI_FIELDS)if(fields[k]&&(replace||!clean(form?.[k])))next[k]=fields[k];
 return next;
}
