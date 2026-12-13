import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {accumulate} from './classificacao.mjs';

export const config=JSON.parse(readFileSync(new URL('./config.json',import.meta.url),'utf8'));
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function runTriage({readPage,loadCheckpoint,saveCheckpoint,empresaId,exclusions=[],batchSize=config.triagem.tamanhoLote,maxBatches=config.triagem.maxLotesPorExecucao}){
 if(!UUID.test(empresaId))throw Error('Empresa inválida.');
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>500||!Number.isInteger(maxBatches)||maxBatches<1)throw Error('Configuração de lote inválida.');
 const rules=JSON.stringify(exclusions);
 let state=await loadCheckpoint()??{version:1,empresaId,rules,after:null,summary:null,done:false};
 if(state.version!==1||state.empresaId!==empresaId||state.rules!==rules)throw Error('Checkpoint incompatível com a empresa ou regras; iniciar uma nova revisão.');
 if(state.done)return state;
 for(let i=0;i<maxBatches;i++){
  const rows=await readPage(state.after,batchSize);
  if(!Array.isArray(rows)||rows.length>batchSize)throw Error('Resposta de lote inválida.');
  let previous=state.after;
  for(const row of rows){
   if(row.empresa_id!==empresaId||!UUID.test(row.id)||previous&&row.id.toLowerCase()<=previous.toLowerCase())throw Error('Lote fora do escopo ou desordenado.');
   previous=row.id;
  }
  const next={...state,after:previous,summary:accumulate(state.summary,rows,exclusions),done:rows.length<batchSize,updatedAt:new Date().toISOString()};
  await saveCheckpoint(next);
  state=next;
  if(state.done)break;
 }
 return state;
}

export function makeReader({url,apiKey,accessToken,empresaId}){
 const base=new URL(url);
 if(base.protocol!=='https:'||!base.hostname.endsWith('.supabase.co')||base.username||base.password||base.port||base.pathname!=='/'||base.search||base.hash)throw Error('Informe a URL HTTPS oficial do Supabase.');
 return async(after,limit)=>{
  const endpoint=new URL('/rest/v1/fc_clientes',base);
  endpoint.search=new URLSearchParams({select:'id,empresa_id,documento,tipo_pessoa,razao_social,nome_fantasia,cidade,uf,ativo,site,whatsapp,email',empresa_id:'eq.'+empresaId,order:'id.asc',limit:String(limit)}).toString();
  if(after)endpoint.searchParams.set('id','gt.'+after);
  const response=await fetch(endpoint,{headers:{apikey:apiKey,Authorization:'Bearer '+accessToken,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(25000)});
  if(!response.ok)throw Error('Consulta recusada ou indisponível: HTTP '+response.status);
  return response.json();
 };
}

async function main(){
 const e=process.env;
 const empresaId=e.FORTE_PROSPECCAO_EMPRESA_ID;
 const file=e.FORTE_PROSPECCAO_CHECKPOINT;
 if(!empresaId||!file||!e.FORTE_PROSPECCAO_SUPABASE_URL||!e.FORTE_PROSPECCAO_API_KEY||!e.FORTE_PROSPECCAO_ACCESS_TOKEN)throw Error('Configure empresa, URL, credenciais autorizadas de leitura e caminho de checkpoint persistente. Não use service_role.');
 const exclusions=e.FORTE_PROSPECCAO_EXCLUSOES?JSON.parse(await readFile(e.FORTE_PROSPECCAO_EXCLUSOES,'utf8')):[];
 if(!Array.isArray(exclusions)||exclusions.some(x=>!['CNPJ','RAIZ'].includes(x.scope)||typeof x.active!=='boolean'||!new RegExp('^\\d{'+(x.scope==='CNPJ'?14:8)+'}$').test(x.key)))throw Error('Lista de exclusões inválida.');
 const options={
  empresaId,exclusions,batchSize:Number(e.FORTE_PROSPECCAO_LOTE||config.triagem.tamanhoLote),maxBatches:Number(e.FORTE_PROSPECCAO_MAX_LOTES||config.triagem.maxLotesPorExecucao),
  readPage:makeReader({url:e.FORTE_PROSPECCAO_SUPABASE_URL,apiKey:e.FORTE_PROSPECCAO_API_KEY,accessToken:e.FORTE_PROSPECCAO_ACCESS_TOKEN,empresaId}),
  loadCheckpoint:async()=>{try{return JSON.parse(await readFile(file,'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}},
  saveCheckpoint:async state=>{await mkdir(dirname(file),{recursive:true});await writeFile(file+'.tmp',JSON.stringify(state),{mode:0o600});await rename(file+'.tmp',file);}
 };
 // Um único processo por checkpoint. Modo contínuo é opt-in do operador.
 do {
  const state=await runTriage(options);
  console.log(JSON.stringify({varreduraTerminada:state.done,conciliacaoNecessaria:true,resumo:state.summary}));
  if(state.done||e.FORTE_PROSPECCAO_CONTINUO!=='true')break;
  await delay(config.triagem.intervaloSegundos*1000);
 } while(true);
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main().catch(error=>{console.error(error.message);process.exitCode=1;});
