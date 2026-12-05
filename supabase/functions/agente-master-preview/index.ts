import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import {masterPreview} from './master-preview.mjs';
const origins=new Set(['https://pedidos-ft.onrender.com','https://forte-vendas.onrender.com','https://forte-agente-master-homologacao.onrender.com']);
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'';
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS',...(origins.has(origin)?{'Access-Control-Allow-Origin':origin}:{})};
 const out=(data:unknown,status=200)=>Response.json(data,{status,headers});
 if(origin&&!origins.has(origin))return out({error:'Origem não permitida.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return out({error:'Método inválido.'},405);
 try{
 const auth=req.headers.get('Authorization')||'';
 if(!auth.startsWith('Bearer '))return out({error:'Entre no sistema.'},401);
 const url=Deno.env.get('SUPABASE_URL')!, anon=Deno.env.get('SUPABASE_ANON_KEY')!;
 const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
 const {data:{user},error}=await client.auth.getUser(auth.slice(7));
 if(error||!user)return out({error:'Sessão inválida.'},401);
 const {data:p,error:pe}=await client.from('fc_perfis').select('empresa_id,ativo,status_aprovacao,trocar_senha').eq('user_id',user.id).single();
 const grant=await client.rpc('access_current_module',{p_app:'vendas'});
 const permission=await client.rpc('fc_operacao_autorizada');
 if(pe||!p?.empresa_id||!p.ativo||p.status_aprovacao!=='APROVADO'||p.trocar_senha||grant.error||!grant.data?.allowed||!['MASTER','ADMINISTRADOR'].includes(grant.data.role)||permission.error||permission.data!==true)return out({error:'Acesso administrativo necessário.'},403);
 const raw=await req.text();if(raw.length>10000)return out({error:'Comando muito longo.'},413);
 const b=JSON.parse(raw);
 if(b.action==='STATUS')return out({status:'OK',aiConfigured:!!Deno.env.get('OPENAI_API_KEY'),executionEnabled:false});
 if(b.action!=='PREVIEW'||typeof b.command!=='string'||!b.command.trim()||b.command.length>6000)return out({error:'Comando inválido.'},400);
 const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 const {data:row,error:re}=await admin.from('fc_app_state').select('estado').eq('empresa_id',p.empresa_id).single();
 if(re||!row)return out({error:'Cadastros indisponíveis.'},503);
 const preview=await masterPreview(b.command,row.estado,Deno.env.get('OPENAI_API_KEY'));
 return out({preview,requiresReview:true,executionEnabled:false});
 }catch(e){const msg=e instanceof Error?e.message:'';return out({error:/^IA indisponível \(\d+\)\.$|^IA não configurada\.$/.test(msg)?msg:'Não foi possível gerar a prévia.'},503);}
});