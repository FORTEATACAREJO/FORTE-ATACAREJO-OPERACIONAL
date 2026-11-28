export function normalizePhone(value){
 let phone=String(value||'').replace(/\D/g,'');
 if(/^0\d{2}[1-9]\d[2-9]\d{7,8}$/.test(phone))phone=phone.slice(3);
 if(/^\d{10,11}$/.test(phone))phone='55'+phone;
 return /^55[1-9]\d[2-9]\d{7,8}$/.test(phone)?phone:'';
}
export function internalPhones(config){
 return [...new Set([config?.faturamento_whatsapp,config?.fechamento_whatsapp].map(normalizePhone).filter(Boolean))];
}
export function searchContacts({query,threads=[],profiles=[],internal=null,central=[]}){
 const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 const term=norm(query),number=String(query||'').replace(/\D/g,''),normalizedNumber=normalizePhone(query);
 if(term.length<2)return [];
 const rows=new Map();
 const add=(name,value,source)=>{const phone=normalizePhone(value);if(!phone)return;const n=String(name||'').trim().slice(0,100);const prev=rows.get(phone);if(!prev||n)rows.set(phone,{name:n||prev?.name||'',phone,source});};
 for(const t of threads)add(t.name,t.phone,'WhatsApp oficial');
 for(const [key,label] of [['faturamento_whatsapp','Faturamento'],['fechamento_whatsapp','Fechamento de cargas']])if(internal?.[key]){
  const phone=normalizePhone(internal[key]);if(!rows.has(phone))add(label,phone,'Destinatário interno');
 }
 const allowed=new Set(internalPhones(internal));
 for(const c of central)if(c.status==='APROVADO'&&allowed.has(normalizePhone(c.whatsapp)))add(c.nome,c.whatsapp,'Cadastro interno');
 for(const p of profiles)if(p.ativo&&p.status_aprovacao==='APROVADO')add(p.nome,p.whatsapp,'Cadastro interno');
 return [...rows.values()].filter(r=>norm(r.name).includes(term)||r.phone.includes(term)||number.length>=3&&r.phone.includes(number)||normalizedNumber&&r.phone===normalizedNumber).slice(0,25);
}
