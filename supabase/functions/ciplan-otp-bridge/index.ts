import {createClient} from 'npm:@supabase/supabase-js@2.57.4';
import {lookupOtp,MAILBOX} from './mail.mjs';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth:{persistSession:false,autoRefreshToken:false},
});
const reply = (body:object, status=200) => Response.json(body, {
  status, headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'},
});
const ok = (result:any) => {
  if (result.error) throw Error('Integração indisponível.');
  return result.data;
};

function equals(left:string, right:string) {
  if (!/^[a-f0-9]{64}$/.test(left) || !/^[a-f0-9]{64}$/.test(right)) return false;
  let difference=0;
  for (let i=0; i<64; i++) difference |= left.charCodeAt(i)^right.charCodeAt(i);
  return difference===0;
}

async function gmailClient() {
  const config=ok(await db.from('gmail_hub_config').select('client_id,email').eq('id',true).single());
  if(config.email!==MAILBOX) throw Error('Gmail indisponível.');
  const stored=ok(await db.rpc('gmail_hub_secrets_read'));
  const secret=stored?.client_secret||Deno.env.get('GOOGLE_CLIENT_SECRET');
  if (!stored?.refresh_token || !secret) throw Error('Gmail indisponível.');
  const response=await fetch('https://oauth2.googleapis.com/token', {
    method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
    body:new URLSearchParams({grant_type:'refresh_token',client_id:config.client_id,client_secret:secret,refresh_token:stored.refresh_token}),
  });
  if (!response.ok) throw Error('Gmail indisponível.');
  const token=(await response.json()).access_token;
  if (!token) throw Error('Gmail indisponível.');
  return async(path:string)=>{
    const result=await fetch('https://gmail.googleapis.com/gmail/v1/users/me'+path,{
      headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(8000),
    });
    if(!result.ok) throw Error('Gmail indisponível.');
    return result.json();
  };
}

Deno.serve(async request=>{
  if(request.method!=='POST') return reply({status:'METODO_INVALIDO'},405);
  try {
    const key=request.headers.get('x-forte-ciplan-key')||'';
    if(!/^[a-f0-9]{64}$/.test(key) || !equals(key,String(ok(await db.rpc('fc_ciplan_otp_bridge_key'))||'')))
      return reply({status:'NAO_AUTORIZADO'},403);
    if(Number(request.headers.get('content-length'))>512) return reply({status:'REQUISICAO_INVALIDA'},400);
    const text=await request.text();
    if(text.length>512) return reply({status:'REQUISICAO_INVALIDA'},400);
    const body=JSON.parse(text);
    if(body.action==='STATUS'){
      const gmail=await gmailClient();
      const profile=await gmail('/profile?fields=emailAddress');
      return profile.emailAddress===MAILBOX ? reply({status:'GMAIL_CONECTADO'}) : reply({status:'CONTA_DIVERGENTE'},409);
    }
    if(!['BEGIN','READ'].includes(body.action)||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(body.attempt))
      return reply({status:'REQUISICAO_INVALIDA'},400);
    if(body.action==='BEGIN'){
      const begun=ok(await db.rpc('fc_ciplan_otp_begin',{p_attempt:body.attempt}));
      return begun ? reply({status:'CRIADA'}) : reply({status:'EM_ANDAMENTO'},409);
    }
    const attempt=ok(await db.from('ciplan_otp_attempt').select('started_at,expires_at,consumed').eq('account','242489').eq('attempt_id',body.attempt).maybeSingle());
    if(!attempt||attempt.consumed||Date.parse(attempt.expires_at)<=Date.now())
      return reply({status:'TENTATIVA_ENCERRADA'},409);
    const result=await lookupOtp(await gmailClient(),Date.parse(attempt.started_at));
    if(result.status==='AGUARDANDO') return reply(result);
    const updated=ok(await db.from('ciplan_otp_attempt').update({consumed:true}).eq('account','242489')
      .eq('attempt_id',body.attempt).eq('consumed',false).gt('expires_at',new Date().toISOString()).select('attempt_id').maybeSingle());
    return updated ? reply(result) : reply({status:'TENTATIVA_ENCERRADA'},409);
  }catch {
    return reply({status:'INTEGRACAO_INDISPONIVEL'},503);
  }
});
