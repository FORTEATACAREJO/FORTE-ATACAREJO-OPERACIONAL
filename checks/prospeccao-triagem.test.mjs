import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyCustomer,accumulate} from '../services/prospeccao/classificacao.mjs';
import {runTriage,config} from '../services/prospeccao/triagem.mjs';
const empresaId='00000000-0000-4000-8000-000000000001';
const base={empresa_id:empresaId,documento:'12345678000199',tipo_pessoa:'JURIDICA',ativo:true,uf:'GO',cidade:'CALDAS NOVAS',razao_social:'MATERIAIS DE CONSTRUÇÃO EXEMPLO'};
test('exclusões de MASTER e filiais são respeitadas sem exclusão de homônimos',()=>{
 assert.equal(classifyCustomer({...base,razao_social:'Herói Distribuidora'}).status,'NAO_PROSPECTAR');
 assert.equal(classifyCustomer({...base,cidade:'CATALÃO',razao_social:'Elo Materiais'}).status,'NAO_PROSPECTAR');
 assert.equal(classifyCustomer({...base,cidade:'OUTRA',razao_social:'Elo Materiais'}).status,'REVISAO_SEGMENTO');
 assert.equal(classifyCustomer(base,[{scope:'RAIZ',key:'12345678',active:true}]).status,'NAO_PROSPECTAR');
});
test('fabricantes e atacadistas ficam retidos; artefatos e lojas não são excluídos por nome',()=>{
 for(const name of ['Votorantim Cimentos','CIPLAN','Distribuidora de Cimentos','CSN Cimentos','Cimento LIZ'])assert.equal(classifyCustomer({...base,razao_social:name}).status,'REVISAO_CONCORRENTE');
 assert.equal(classifyCustomer({...base,cnae_principal:'2320-6/00'}).status,'REVISAO_CONCORRENTE');
 assert.equal(classifyCustomer({...base,razao_social:'FABRICACAO E COMERCIO DE ARTEFATOS DE CIMENTO EXEMPLO'}).priority,'A');
 assert.equal(classifyCustomer(base).priority,'B');
 assert.equal(classifyCustomer({...base,uf:'MG'}).status,'FORA_REGIAO');
 assert.equal(classifyCustomer({...base,ativo:false}).status,'INATIVO');
 assert.equal(classifyCustomer({...base,whatsapp:'numero de teste'}).contatoAutorizado,false);
});
test('retoma após falha sem duplicação e rejeita lote de outra empresa',async()=>{
 const rows=[1,2,3].map(n=>({...base,id:'00000000-0000-4000-8000-00000000000'+n}));
 let saved=null,fail=false;
 const opts={empresaId,batchSize:2,maxBatches:1,loadCheckpoint:async()=>saved,saveCheckpoint:async v=>{saved=v;},readPage:async(after,limit)=>{if(fail)throw Error('timeout');return rows.filter(x=>!after||x.id>after).slice(0,limit);}};
 await runTriage(opts);assert.equal(saved.summary.total,2);assert.equal(saved.done,false);
 fail=true;await assert.rejects(runTriage(opts),/timeout/);assert.equal(saved.summary.total,2);
 fail=false;await runTriage(opts);assert.equal(saved.summary.total,3);assert.equal(saved.done,true);
 await runTriage(opts);assert.equal(saved.summary.total,3);
 await assert.rejects(runTriage({...opts,loadCheckpoint:async()=>null,readPage:async()=>[{...rows[0],empresa_id:'outra'}]}),/escopo/);
 assert.equal(accumulate(null,rows).total,3);
});

test('configuração mantém processamento independente da campanha semanal',()=>{
 assert.equal(config.triagem.tamanhoLote,200);
 assert.equal(config.triagem.maxLotesPorExecucao,100);
 assert.equal(config.triagem.concorrencia,1);
 assert.equal(config.triagem.intervaloSegundos,300);
 assert.equal(config.campanha.maxCampanhasPorSemana,1);
 assert.equal(config.campanha.maxContatosPorCnpjPorSemana,1);
 assert.equal(config.campanha.whatsappSomenteAutorizado,true);
 assert.equal(config.campanha.diaHorarioConfirmados,true);
 assert.equal(config.campanha.envioAutomatico,false);
});

import {prepararSolicitacao,semanaComercial} from '../services/prospeccao/captacao.mjs';
test('entrada comercial preserva quantidade, destino CIF e valida marcas sem disparar mensagens',()=>{
 const pedido={documento:'12.345.678/0001-99',empresa:'Exemplo',cidade:'Catalão',uf:'GO',canal:'EMAIL',email:'compras@example.invalid',whatsapp:'64999999999',autorizacaoWhatsApp:true,itens:[{categoria:'CIMENTO',marca:'CSN',quantidade:800,unidade:'SACOS'}]};
 const r=prepararSolicitacao(pedido);
 assert.equal(r.itens[0].quantidade,800);assert.equal(r.modalidade,'CIF');assert.equal(r.envioAutomatico,false);assert.equal(r.contatoVerificado,false);assert.equal(r.autorizacaoWhatsAppPendente,true);
 assert.throws(()=>prepararSolicitacao({...pedido,itens:[{...pedido.itens[0],marca:'LIZ'}]}),/Marca/);
 assert.throws(()=>prepararSolicitacao({...pedido,itens:[{...pedido.itens[0],quantidade:0}]}),/Quantidade/);
});
test('semana comercial respeita segunda-feira e fuso de Brasília',()=>{
 assert.equal(semanaComercial(new Date('2026-12-14T02:59:00Z')),'2026-12-07');
 assert.equal(semanaComercial(new Date('2026-12-14T03:00:00Z')),'2026-12-14');
});
