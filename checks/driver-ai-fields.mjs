import {sanitizeDriverAi,applyDriverAi} from '../supabase/functions/orders-workflow/driver-ai-fields.mjs';
const same=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}));};
const good={nome:'MOTORISTA TESTE',whatsapp:'(34) 99999-9999',cpf:'529.982.247-25',cnh:'01234567890',categoria_cnh:'a e',placa:'ABC-1D23',carreta1:'ABC-1234',pixFrete:'chave-teste',ativo:true,empresa_id:'injetado'};
same(sanitizeDriverAi(good).fields,{nome:'MOTORISTA TESTE',whatsapp:'34999999999',cpf:'52998224725',cnh:'01234567890',categoria_cnh:'AE',placa:'ABC1D23',carreta1:'ABC1234',pixFrete:'chave-teste'});
same(sanitizeDriverAi({cpf:'11111111111',cnh:'123',placa:'abc',whatsapp:'não sei',categoria_cnh:'Z'}).fields,{});
same(applyDriverAi({nome:'MANUAL',cpf:'',ativo:false},{nome:'IA',cpf:'52998224725',ativo:true}),{nome:'MANUAL',cpf:'52998224725',ativo:false});
same(sanitizeDriverAi({cpf:52998224725,cnh:1234567890}).fields,{});
same(sanitizeDriverAi({}).fields,{});
console.log('Cadastro de motorista IA: 5 verificações OK');
