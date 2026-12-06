import {build} from 'esbuild';
const {chromium}=await import(process.env.FORTE_PLAYWRIGHT_MODULE||'../qa/node_modules/playwright/index.mjs');
import assert from 'node:assert/strict';
const fixture={consultadoEm:'2026-10-17T13:00:00Z',usuarios:[{user_id:'ref-only',nome:'Funcionário de teste',perfil:'OPERADOR_GERAL',status_aprovacao:'APROVADO',ativo:true}],cargas:[{id:'carga',origem_cidade:'Arcos',origem_uf:'MG',destino_cidade:'Caldas Novas',destino_uf:'GO',produto:'Cimento',audiencia:'privada',oferta_status:'aceita',destinatario_motorista_id:'driver'}],viagens:[{id:'trip',carga_id:'carga',motorista_id:'driver',numero_pedido_fornecedor:'000123',status:'em_viagem',pagamento_status:'pendente'}]};
const mock=`window.tables=[];window.links=[];export const supabase={
 rpc:async(name,body)=>{
  window.links.push({name,body});
  if(window.links.length===1)return {error:{message:'Vínculo recusado'}};
  return {data:{ok:true,numero_pedido_fornecedor:'000123'}};
 },
 from(name){window.tables.push(name);return {select(){return this},order(){return this},eq(){return this},limit:async()=>({data:name==='fc_frete_solicitacoes'?[{id:'r',status:'RECEBIDA',payload:{origem:'Arcos',destino:'Caldas Novas',motorista:{id:'driver'},veiculo:{id:'truck'}}}]:[{source_id:'rota',nome:'Rota local',origem_cidade:'Arcos',origem_uf:'MG',destinos:['Caldas Novas']}]})};}
};`;
const result=await build({stdin:{contents:`import React from 'react';import{createRoot}from'react-dom/client';import Panel from './apps/web/src/FreteRequestsPanel.jsx';createRoot(document.getElementById('root')).render(<Panel data={{freteOperacao:${JSON.stringify(fixture)},motoristas:[{id:'local',freteMotoristaId:'driver',freteVeiculoId:'truck',nome:'Motorista de teste'}],cargas:[{id:'ordem',codigo:'OS',motoristaId:'local',numeroPedidoFornecedor:'000123',ordemRevisadaEm:'2026-10-17'}]}}/>);`,resolveDir:process.cwd(),sourcefile:'frete-panel-harness.jsx',loader:'jsx'},bundle:true,jsx:'automatic',write:false,format:'iife',plugins:[{name:'fixture',setup(b){b.onResolve({filter:/^\.\/supabase$/},()=>({path:'mock',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:mock}));}}]});
const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:['--no-sandbox']});
try {
 for (const width of [390,1280]) {
  const page=await browser.newPage({viewport:{width,height:844}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.install();
  await page.setContent('<html lang="pt-BR"><div id="root"></div></html>');
  await page.addScriptTag({content:result.outputFiles[0].text});
  await page.getByLabel('Ordem conferida do mesmo motorista e conjunto').selectOption('ordem');
  const link=page.getByRole('button',{name:'Vincular pedido no Forte Gestão'});
  await link.click();
  await page.getByRole('status').filter({hasText:'Vínculo recusado'}).waitFor();
  assert.equal(await page.getByText('Pedido confirmado:').count(),0);
  await link.click();
  await page.getByRole('status').filter({hasText:'Pedido vinculado no Forte Gestão.'}).waitFor();
  await page.getByText('Pedido confirmado:').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.links),Array.from({length:2},()=>({
   name:'fc_vincular_pedido_frete',body:{p_solicitacao:'r',p_carga_vendas:'ordem'}
  })));
  await page.getByText('Rotas operacionais incorporadas').click();
  await page.getByText('Rota local').waitFor();
  await page.getByText('Histórico do antigo Forte Frete',{exact:true}).click();
  await page.getByText('Contas antigas para reconciliação',{exact:true}).click();
  await page.getByText(/Funcionário de teste/).waitFor();
  await page.getByText(/Pedido: 000123/).waitFor();
  assert.match(await page.locator('body').innerText(),/Motorista de teste/);
  await page.clock.fastForward(60000);
  assert.deepEqual(await page.evaluate(()=>window.tables),['fc_frete_solicitacoes','forte_op_frete_rotas']);
  assert.deepEqual(errors,[]);
  await page.close();
 }
}finally{await browser.close();}
