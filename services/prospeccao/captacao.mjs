// Normalização de solicitações recebidas. Não envia ofertas, não grava cadastros.
export const MARCAS_ATIVAS=Object.freeze(['CSN','TOCANTINS','CIPLAN','CAMPEAO','NACIONAL']);
export const CANAIS=Object.freeze(['SITE','EMAIL','WHATSAPP','EQUIPE_COMERCIAL']);
const text=(v,max=200)=>String(v??'').trim().slice(0,max);
const digits=v=>String(v??'').replace(/\D/g,'');
export function prepararSolicitacao(input){
 const documento=digits(input.documento);
 if(documento.length!==14)throw Error('Informe o CNPJ da empresa.');
 if(!CANAIS.includes(input.canal))throw Error('Canal inválido.');
 const empresa=text(input.empresa),cidade=text(input.cidade),uf=text(input.uf,2).toUpperCase();
 if(!empresa||!cidade||!['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'].includes(uf))throw Error('Informe empresa e destino.');
 if(!Array.isArray(input.itens)||input.itens.length<1||input.itens.length>30)throw Error('Informe produtos para cotação.');
 const itens=input.itens.map(i=>{
  const categoria=text(i.categoria,30).toUpperCase(),marca=text(i.marca,30).toUpperCase();
  if(!['CIMENTO','ARGAMASSA AC I','ARGAMASSA AC II','ARGAMASSA AC III'].includes(categoria))throw Error('Produto inválido.');
  if(!MARCAS_ATIVAS.includes(marca)&&marca!=='SEM PREFERENCIA')throw Error('Marca não disponível para cotação.');
  const quantidade=Number(i.quantidade),unidade=text(i.unidade,12).toUpperCase();
  if(!Number.isFinite(quantidade)||quantidade<=0||!['SACOS','TONELADAS','PALLETS'].includes(unidade))throw Error('Quantidade inválida.');
  if(unidade!=='TONELADAS'&&!Number.isInteger(quantidade))throw Error('Informe quantidade inteira.');
  return {categoria,marca,quantidade,unidade};
 });
 const email=text(input.email,254).toLowerCase(),whatsapp=digits(input.whatsapp);
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('E-mail inválido.');
 if(whatsapp&&!/^(?:55)?[1-9][0-9][0-9]{8,9}$/.test(whatsapp))throw Error('WhatsApp inválido.');
 if(!email&&!whatsapp)throw Error('Informe um canal de retorno.');
 return {documento,empresa,cidade,uf,canal:input.canal,itens,comprador:text(input.comprador),email,whatsapp,modalidade:'CIF',status:'RECEBIDA_A_VALIDAR',identidadeConfirmada:false,contatoVerificado:false,autorizacaoWhatsAppPendente:input.autorizacaoWhatsApp===true&&!!whatsapp,envioAutomatico:false,observacao:text(input.observacao,1500)};
}
export function semanaComercial(data=new Date()){
 const partes=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(data);
 const p=Object.fromEntries(partes.map(x=>[x.type,x.value]));
 const d=new Date(Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day)));
 d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
 return d.toISOString().slice(0,10);
}
