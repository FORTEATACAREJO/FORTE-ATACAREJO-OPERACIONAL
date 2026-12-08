const digits=v=>String(v??'').replace(/\D/g,'');
export function validCnpj(v){
 const d=digits(v);if(d.length!==14||/^(\d)\1+$/.test(d))return false;
 const check=(n,w)=>{const sum=w.reduce((t,k,i)=>t+Number(d[i])*k,0);const r=sum%11;return Number(d[n])===(r<2?0:11-r);};
 return check(12,[5,4,3,2,9,8,7,6,5,4,3,2])&&check(13,[6,5,4,3,2,9,8,7,6,5,4,3,2]);
}
export async function lookupCustomerDirectory(state,document,{refresh=false,fetcher=fetch,now=new Date().toISOString()}={}){
 const cnpj=digits(document);if(!validCnpj(cnpj))throw Error('Informe um CNPJ válido.');
 const matches=(state.clientes||[]).filter(c=>digits(c.documento)===cnpj);
 if(matches.length>1)throw Error('CNPJ duplicado na base. Confira as fichas existentes.');
 const stored=[state.saneamentoCadastros?.consultas?.[cnpj]?.result,matches[0]?.consultaCadastral].filter(x=>x?.documento===cnpj&&x?.source==='CNPJ_WS'&&x?.dados?.razaoSocial).sort((a,b)=>(Date.parse(b.consultadoEm)||0)-(Date.parse(a.consultadoEm)||0))[0];
 if(!refresh&&stored?.documento===cnpj&&stored?.dados?.razaoSocial&&stored?.source==='CNPJ_WS')return {...stored,cache:true};
 const response=await fetcher('https://publica.cnpj.ws/cnpj/'+cnpj,{signal:AbortSignal.timeout(5000),headers:{Accept:'application/json'}});
 if(!response.ok)throw Object.assign(Error(response.status===404?'CNPJ não localizado.':response.status===429?'Limite da API atingido. Aguarde nova janela de consulta.':'Consulta cadastral indisponível. Tente novamente.'),{status:response.status});
 const company=await response.json(),e=company?.estabelecimento;
 if(!e||digits(e.cnpj)!==cnpj||typeof company.razao_social!=='string'||!company.razao_social.trim())throw Error('Resposta cadastral incompleta ou divergente.');
 const uf=e.estado?.sigla||'',ies=Array.isArray(e.inscricoes_estaduais)?e.inscricoes_estaduais.filter(x=>x?.ativo===true&&x.estado?.sigla===uf&&x.inscricao_estadual):[];
 const unique=[...new Set(ies.map(x=>String(x.inscricao_estadual)))];
 const inscricoesEstaduais=(Array.isArray(e.inscricoes_estaduais)?e.inscricoes_estaduais:[]).filter(x=>x?.inscricao_estadual&&/^[A-Z]{2}$/.test(x.estado?.sigla||'')&&typeof x.ativo==='boolean').map(x=>({numero:String(x.inscricao_estadual),uf:x.estado.sigla,ativo:x.ativo,atualizadoEm:x.atualizado_em||null}));
 const dados={documento:cnpj,razaoSocial:company.razao_social,nomeFantasia:e.nome_fantasia,cep:digits(e.cep),logradouro:[e.tipo_logradouro,e.logradouro].filter(Boolean).join(' '),numero:e.numero,complemento:e.complemento,bairro:e.bairro,cidade:e.cidade?.nome,uf,situacaoCadastral:e.situacao_cadastral,dataAbertura:e.data_inicio_atividade,atividadePrincipal:e.atividade_principal?.descricao,telefone:[e.ddd1,e.telefone1].filter(Boolean).join(''),email:e.email,inscricaoEstadual:unique.length===1?unique[0]:undefined};
 return {documento:cnpj,dados:Object.fromEntries(Object.entries(dados).filter(([,v])=>typeof v==='string'&&v.trim())),source:'CNPJ_WS',consultadoEm:now,iePendente:unique.length!==1,inscricoesEstaduais,simples:company.simples?.simples==='Sim'?'Sim':company.simples?.simples==='Não'?'Não':null,cache:false};
}
