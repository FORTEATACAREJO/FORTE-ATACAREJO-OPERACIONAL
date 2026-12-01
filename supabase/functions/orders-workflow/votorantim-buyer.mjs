// Regra comercial Forte: um portal, dois estabelecimentos compradores.
const buyers=Object.freeze({'f-voto-i':'49832961000151','f-voto-t':'49832961000232'});
export function votorantimBuyerCnpj(supplierId){return buyers[supplierId]||'';}
export function buyerAllowedForSupplier(supplierId,unit){
 const expected=votorantimBuyerCnpj(supplierId);
 return !expected||String(unit?.cnpj||'').replace(/\D/g,'')===expected;
}
export function requiredVotorantimUnit(units,supplierId){
 if(!votorantimBuyerCnpj(supplierId))return null;
 const matches=(units||[]).filter(u=>u.ativo!==false&&buyerAllowedForSupplier(supplierId,u));
 return matches.length===1?matches[0]:null;
}
export function assertVotorantimBuyer(supplierId,unit){
 if(!buyerAllowedForSupplier(supplierId,unit))throw Error(supplierId==='f-voto-i'?'Votorantim / Itaú vende exclusivamente para a matriz Monte Carmelo/MG.':'Votorantim / Tocantins vende exclusivamente para a filial Caldas Novas/GO.');
}
