// Only explicit, unambiguous supplier statements are accepted automatically.
const normalize=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
export function palletDecision(text){
 const raw=String(text||'').slice(0,12000);
 // Quoted/forwarded text and questions must not become an authorization.
 if(/(?:^|\n)\s*(?:>|-{2,}|De:|From:|Em .+ escreveu:|On .+ wrote:)/im.test(raw)||raw.includes('?'))return null;
 const lines=normalize(raw).split(/[\r\n;]+/).map(v=>v.trim()).filter(Boolean);
 const mentions=lines.filter(v=>/\b(?:PALETES|PALLETS|PALETES?)\b/.test(v));
 if(mentions.length!==1)return null;
 const line=mentions[0];
 const m=line.match(/^(?:OS[- ]?\d{3,12}\s*[:\-–]\s*)?(?:(?:PALETES|PALLETS)\s*[:\-]?\s*(LIBERADOS|AUTORIZADOS|NAO AUTORIZADOS|NAO LIBERADOS|RECUSADOS)\s*[:\-]?\s*(\d+)|(\d+)\s+(?:PALETES|PALLETS)\s+(LIBERADOS|AUTORIZADOS|NAO AUTORIZADOS|NAO LIBERADOS|RECUSADOS))[.!]?$/);
 if(!m)return null;
 const status=m[1]||m[4],quantity=Number(m[2]||m[3]);
 if(!Number.isSafeInteger(quantity)||quantity<0)return null;
 return {status:/^NAO|RECUSADOS/.test(status)?'RECUSADO':'LIBERADO',quantity};
}
export function applyPalletReturn(state,order,load,{text,providerId,channel,at}){
 if(!order||!load||!providerId||!['WHATSAPP','EMAIL'].includes(channel)||!Number.isFinite(Date.parse(at))||load.finalizadaEm||load.status==='CANCELADA'||order.status==='CANCELADO'||!String(load.regraPallets||'').startsWith('Solicitar'))return false;
 const d=palletDecision(text);if(!d)return false;
 const required=Number(load.palletQuantidade);
 if(!Number.isSafeInteger(required)||required<=0||d.quantity>required)return false;
 const prev=load.retornoPalletsFornecedor;
 if(prev&&(prev.providerId===providerId&&prev.channel===channel||Date.parse(prev.at)>=Date.parse(at)))return false;
 const result={...d,status:d.status==='LIBERADO'&&d.quantity!==required?'PARCIAL':d.status,providerId,channel,at};
 load.retornoPalletsFornecedor=result;order.retornoPalletsFornecedor=structuredClone(result);
 const evidence=result.status==='LIBERADO'?{evidencia:channel+' | '+providerId,at,actor:'RETORNO AUTOMATICO DO FORNECEDOR',quantidade:d.quantity}:null;
 load.liberacaoPalletsFornecedor=evidence;order.liberacaoPalletsFornecedor=structuredClone(evidence);
 state.auditoria=[...(state.auditoria||[]),{id:'pallet-'+channel+'-'+providerId,acao:'RETORNO DE PALETES DO FORNECEDOR',dataHora:at,detalhe:order.numero+' | '+result.status+' | '+d.quantity+' paletes',usuario:'INTEGRAÇÃO',cargaId:load.id}];
 return true;
}
