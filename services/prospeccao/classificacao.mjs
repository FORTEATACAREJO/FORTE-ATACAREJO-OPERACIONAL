// Triagem comercial conservadora. Não envia mensagens nem altera a Central.
const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const digits=v=>String(v??'').replace(/\D/g,'');
const inScope=new Set(['GO','MT']);
const competitors=new Set(['2320600','4674500']);
const segments=[
 ['A',/\b(PRE MOLDADOS?|PRE FABRICADOS?|CONCRETEIRA|CONCRETO USINADO|BLOCOS DE CONCRETO|ARTEFATOS DE CONCRETO|ARTEFATOS DE CIMENTO)\b/],
 ['B',/\b(MATERIAIS (DE|PARA) CONSTRUCAO|MATERIAL (DE|PARA) CONSTRUCAO|HOME CENTER)\b/],
 ['C',/\b(CONSTRUTORA|CONSTRUCOES|INCORPORADORA|INCORPORACOES|ENGENHARIA)\b/],
 ['D',/\b(FERRAGISTA|FERRAGENS|DEPOSITO DE MATERIAIS)\b/],
 ['E',/\b(FAZENDA|AGROPECUARIA|SILOS)\b/]
];
const brand=/\b(CIPLAN|VOTORANTIM CIMENTOS|CIMENTOS? TOCANTINS|CSN CIMENTOS|CIMENTO NACIONAL|CIMENTOS? CAMPEAO|CIMENTO LIZ|LIZ CIMENTOS)\b/;
const wholesale=/\b(DISTRIBUIDORA DE CIMENTOS?|DISTRIBUIDOR DE CIMENTOS?|ATACADISTA DE CIMENTOS?|FABRICACAO DE CIMENTOS?|FABRICA DE CIMENTOS?)\b/;
export function classifyCustomer(row, exclusions=[]){
 const doc=digits(row.documento), uf=norm(row.uf), city=norm(row.cidade);
 const legal=norm(row.razao_social), trade=norm(row.nome_fantasia), name=legal+' '+trade;
 const finish=(status,reason,priority=null)=>({status,reason,priority,siteInformado:!!String(row.site??'').trim(),whatsappInformado:!!String(row.whatsapp??'').trim(),emailInformado:!!String(row.email??'').trim(),contatoAutorizado:false});
 if(row.ativo!==true)return finish('INATIVO','CADASTRO_INATIVO');
 if(doc.length!==14||norm(row.tipo_pessoa)!=='JURIDICA')return finish('FORA_PERFIL','NAO_PESSOA_JURIDICA');
 if(exclusions.some(x=>x.active===true&&((x.scope==='CNPJ'&&digits(x.key)===doc)||(x.scope==='RAIZ'&&digits(x.key).length===8&&doc.startsWith(digits(x.key))))))return finish('NAO_PROSPECTAR','EXCLUSAO_CONFIRMADA');
 if(uf==='GO'&&((city==='CALDAS NOVAS'&&/\bHEROI DISTRIBUIDORA\b/.test(name))||(city==='CATALAO'&&/\bELO MATERIAIS\b/.test(name))))return finish('NAO_PROSPECTAR','EXCLUSAO_NOMINAL_MASTER');
 if(!inScope.has(uf))return finish('FORA_REGIAO','UF_NAO_AUTORIZADA_NESTA_ETAPA');
 const codes=[row.cnae_principal,...(Array.isArray(row.cnaes_secundarios)?row.cnaes_secundarios:[])].map(digits);
 if(codes.some(c=>competitors.has(c)))return finish('REVISAO_CONCORRENTE','CNAE_CIMENTO');
 if(brand.test(name)||wholesale.test(name))return finish('REVISAO_CONCORRENTE','INDICIO_NOME_COMERCIAL');
 if(/\b(DISTRIBUIDORA|DISTRIBUICAO|ATACADISTA|ATACADO)\b/.test(name)&&/\bCIMENTOS?\b/.test(name))return finish('REVISAO_CONCORRENTE','INDICIO_ATACADO_CIMENTO');
 const priority=segments.find(([,pattern])=>pattern.test(name))?.[0]??null;
 return priority?finish('POTENCIAL_A_VALIDAR','SEGMENTO_INFERIDO_NOME',priority):finish('REVISAO_SEGMENTO','ATIVIDADE_NAO_CONFIRMADA');
}
export function accumulate(summary,rows,exclusions=[]){
 const result=structuredClone(summary??{total:0,status:{},prioridade:{},siteInformado:0,whatsappInformado:0,emailInformado:0});
 for(const row of rows){
  const c=classifyCustomer(row,exclusions);
  result.total++;
  result.status[c.status]=(result.status[c.status]??0)+1;
  if(c.priority)result.prioridade[c.priority]=(result.prioridade[c.priority]??0)+1;
  for(const key of ['siteInformado','whatsappInformado','emailInformado'])if(c[key])result[key]++;
 }
 return result;
}
