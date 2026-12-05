// Política isolada, exclusivamente server-side. Não verifica JWT por si só, não cria sessão, não provisiona acessos.
// Os três adaptadores devem ser implementados e validados antes de qualquer endpoint de produção.
export function createAgentAccessGate({issuer,audience,clientId,verifyAccessToken,loadConsent,loadLiveGrant,clock=()=>Math.floor(Date.now()/1000)}={}){
 const operations=Object.freeze({
  'frota.consultar':Object.freeze({scope:'frota:read',module:'vendas',admin:false}),
  'frota.troca.previa':Object.freeze({scope:'frota:preview',module:'vendas',admin:true})
 });
 const str=v=>typeof v==='string'&&v.length>0&&v.trim()===v;
 const deny=()=>({ok:false,code:'ACCESS_DENIED'});
 const configured=[issuer,audience,clientId].every(str)&&[verifyAccessToken,loadConsent,loadLiveGrant,clock].every(f=>typeof f==='function');
 return async function authorize({bearerToken,operation,empresaId}={}){
  if(!configured||!str(bearerToken)||!str(empresaId)||!Object.hasOwn(operations,operation))return deny();
  const rule=operations[operation];
  try{
   // The verifier MUST verify signature, issuer, audience, expiry, token type and live session.
   // No request-body identity or decoded-but-unverified JWT is accepted.
   const p=await verifyAccessToken(bearerToken);
   const now=clock();
   if(!Number.isFinite(now)||!p||p.issuer!==issuer||p.audience!==audience||p.clientId!==clientId||
      p.sessionActive!==true||!str(p.subject)||!str(p.sessionId)||!Number.isFinite(p.exp)||p.exp<=now)return deny();
   // Load records from the authoritative server on every call, never from agent input or JWT metadata.
   const key={subject:p.subject,sessionId:p.sessionId,clientId,empresaId};
   const c=await loadConsent(key);
   if(!c||!str(c.id)||c.subject!==p.subject||c.sessionId!==p.sessionId||c.clientId!==clientId||
      c.empresaId!==empresaId||c.status!=='ACTIVE'||c.revokedAt!==null||
      !Number.isFinite(c.expiresAt)||c.expiresAt<=now||!Array.isArray(c.scopes)||!c.scopes.includes(rule.scope))return deny();
   const g=await loadLiveGrant({...key,module:rule.module});
   if(!g||g.subject!==p.subject||g.sessionId!==p.sessionId||g.empresaId!==empresaId||g.module!==rule.module||
      g.active!==true||g.statusAprovacao!=='APROVADO'||g.trocarSenha!==false||g.allowed!==true||
      (rule.admin&&g.isAdmin!==true))return deny();
   const end=clock();
   if(!Number.isFinite(end)||end<now||p.exp<=end||c.expiresAt<=end)return deny();
   return Object.freeze({ok:true,subject:p.subject,sessionId:p.sessionId,clientId,empresaId,consentId:c.id,operation,scope:rule.scope,mode:'READ_ONLY',mayWrite:false});
  }catch{return deny();}
 };
}
