import {searchKey} from '../../../supabase/functions/orders-workflow/complements.mjs';

export function customerDisplayName(customer={}){
 const fantasy=String(customer.nomeFantasia||customer.nome_fantasia||customer.fantasia||'').trim();
 const legal=String(customer.razaoSocial||customer.razao_social||customer.nome||'').trim();
 if(!fantasy)return legal||'Cliente sem nome';
 if(!legal||searchKey(fantasy)===searchKey(legal))return fantasy;
 return fantasy+' • '+legal;
}

export function customerSearchText(customer={}){
 return [customer.nomeFantasia,customer.nome_fantasia,customer.fantasia,customer.razaoSocial,customer.razao_social,customer.nome,customer.apelido,
  customer.documento,customer.cpf,customer.cnpj].filter(Boolean).join(' ');
}

export function customerMatches(customer,query){
 return !searchKey(query)||searchKey(customerSearchText(customer)).includes(searchKey(query));
}

export function customerMatchPriority(customer,query){
 const term=searchKey(query);
 if(!term)return 0;
 const docs=[customer.documento,customer.cpf,customer.cnpj].map(searchKey);
 if(docs.includes(term))return 0;
 const fantasy=searchKey(customer.nomeFantasia||customer.nome_fantasia||customer.fantasia);
 if(fantasy===term)return 1;
 if(fantasy.startsWith(term))return 2;
 if(fantasy.includes(term))return 3;
 return 4;
}
