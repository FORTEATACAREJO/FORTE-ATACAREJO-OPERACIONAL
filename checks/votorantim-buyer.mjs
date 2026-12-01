import {buyerAllowedForSupplier,requiredVotorantimUnit,assertVotorantimBuyer} from '../supabase/functions/orders-workflow/votorantim-buyer.mjs';
const mg={id:'u1',cnpj:'49.832.961/0001-51'},go={id:'u2',cnpj:'49.832.961/0002-32'};
const units=[mg,go];
if(!buyerAllowedForSupplier('f-voto-i',mg)||buyerAllowedForSupplier('f-voto-i',go)||!buyerAllowedForSupplier('f-voto-t',go)||buyerAllowedForSupplier('f-voto-t',mg))throw Error('Comprador incorreto');
if(requiredVotorantimUnit(units,'f-voto-i')!==mg||requiredVotorantimUnit(units,'f-voto-t')!==go||requiredVotorantimUnit([go,{...go}],'f-voto-t')!==null)throw Error('Unidade incorreta');
if(!buyerAllowedForSupplier('f-ciplan',mg)||!buyerAllowedForSupplier('f-ciplan',go))throw Error('Fornecedor não relacionado alterado');
let refused=0;for(const [f,u] of [['f-voto-i',go],['f-voto-t',mg]]){try{assertVotorantimBuyer(f,u)}catch{refused++}}if(refused!==2)throw Error('Validação servidor ausente');
console.log('Regra Votorantim comprador: OK');
