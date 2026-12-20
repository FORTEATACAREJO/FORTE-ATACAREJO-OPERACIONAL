import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isDriverSelectable,driverOptionsFrom,hasMissingSupplierTransport,supplierTransportDiffers} from '../apps/web/src/pedidos-ft-drivers.mjs';

test('somente motoristas ativos e aprovados entram no seletor',()=>{
 const rows=[
  {id:'ativo',nome:'Motorista de teste',ativo:true,statusCadastro:'APROVADO',placa1:'AAA1B23',capacidadeMaximaKg:40000},
  {id:'legado',nome:'Legado',ativo:false,statusCadastro:'LEGADO'},
  {id:'inativo-aprovado',nome:'Aprovado mas inativo',ativo:false,statusCadastro:'APROVADO'},
  {id:'pendente',nome:'Pendência',ativo:true,status_ia:'PENDENTE_CONFERENCIA_DOCUMENTAL'},
  {id:'analise',nome:'Análise',ativo:true,statusCadastro:'EM_ANALISE'},
  {id:'sem-ativacao',nome:'Sem validação',statusCadastro:'APROVADO'},
  {id:'recusado',nome:'Recusado',ativo:true,statusCadastro:'RECUSADO'}
 ];
 assert.deepEqual(rows.filter(isDriverSelectable).map(m=>m.id),['ativo']);
 const options=driverOptionsFrom(rows);
 assert.deepEqual(options.map(m=>m.value),['ativo']);
 assert.match(options[0].label,/limite 40.000 kg/);
 assert.equal(isDriverSelectable(rows[2]),false,'aprovado, mas inativo, não pode ser selecionado');
});
test('modal não deve aceitar motorista do cadastro inativo nem ignorar aprovação',()=>{
 assert.deepEqual(driverOptionsFrom([{id:'x',ativo:false,statusCadastro:'APROVADO'}]),[]);
 assert.equal(isDriverSelectable({id:'teste',ativo:true,statusCadastro:'LEGADO'}),false);
 assert.equal(isDriverSelectable(null),false);
});

test('ordena motoristas pelo nome entre cadastros aprovados e liberados para preparar pedidos',()=>{
 const drivers=[
  {id:'z',nome:'Zaqueu',ativo:true},
  {id:'b',nome:'Bruno',ativo:true},
  {id:'a',nome:'Álvaro',cadastroAdministrativoLiberado:true,statusCadastro:'PENDENTE'},
  {id:'c',nome:'cleuber',ativo:true}
 ];
 assert.deepEqual(driverOptionsFrom(drivers,{draft:true}).map(item=>item.value),['a','b','c','z']);
 assert.deepEqual(driverOptionsFrom(drivers).map(item=>item.value),['b','c','z']);
});

test('pré-aprovação cadastral pelo gestor não substitui a habilitação operacional',()=>{
 const preApproved={id:'pre',nome:'Motorista pré-aprovado',ativo:false,statusCadastro:'LEGADO',preAprovadoCadastro:true,documentosConferidos:false};
 assert.equal(isDriverSelectable(preApproved),false);
 assert.equal(driverOptionsFrom([preApproved]).length,0,'o motorista deve continuar bloqueado para expedição');
});


test('pedido CIF pode ser conferido sem dados de transporte',()=>{
 const order={modalidadeFrete:' cif ',pesoKg:38000};
 assert.equal(hasMissingSupplierTransport(order),false);
 assert.equal(hasMissingSupplierTransport({...order,motoristaSnapshot:{cpf:'',capacidadeMaximaKg:1},placas:[]}),false);
});

test('pedido FOB exige placas, CPF, contato e capacidade suficiente no snapshot',()=>{
 const driver={cpf:'00000000000',telefone:'00000000000',capacidadeAlvoKg:38000};
 const order={modalidadeFrete:'FOB',pesoKg:38000,placas:['AAA1B23'],motoristaSnapshot:driver};
 assert.equal(hasMissingSupplierTransport(order),false);
 for(const patch of [
  {placas:[]},
  {motoristaSnapshot:undefined},
  {motoristaSnapshot:{...driver,cpf:''}},
  {motoristaSnapshot:{...driver,telefone:''}},
  {motoristaSnapshot:{...driver,capacidadeAlvoKg:0}},
  {pesoKg:38001}
 ])assert.equal(hasMissingSupplierTransport({...order,...patch}),true,JSON.stringify(patch));
 assert.equal(hasMissingSupplierTransport({pesoKg:38000}),true);
});

test('modalidade ausente ou inválida não recebe a dispensa de transporte do CIF',()=>{
 for(const modalidadeFrete of ['', 'desconhecida', undefined])assert.equal(hasMissingSupplierTransport({modalidadeFrete,pesoKg:38000}),true);
});

test('confere placas e vínculo do conjunto sem bloquear CIF',()=>{
 const order={modalidadeFrete:'FOB',placas:['AAA1B23','BBB2C34'],veiculoId:'v',vinculoFrotaId:'l'};
 const binding={vehicle:{id:'v',placa:'AAA-1B23',placas_carretas:['BBB2C34']},link:{id:'l'}};
 assert.equal(supplierTransportDiffers(order,binding),false);
 assert.equal(supplierTransportDiffers({...order,placas:['AAA1B23']},binding),true);
 assert.equal(supplierTransportDiffers({...order,modalidadeFrete:'CIF',placas:[]},binding),false);
 assert.equal(supplierTransportDiffers(order,{...binding,link:{id:'other'}}),true);
});


test('busca de motorista inclui placas atuais do conjunto além das placas históricas',()=>{
 const [driver]=driverOptionsFrom([{
  id:'draft-1',nome:'Motorista de Teste',cpf:'123.456.789-00',placa1:'ABC1A11',
  placasBusca:['XYZ-2B22','DEF3C33'],ativo:false,statusCadastro:'PENDENTE_DOCUMENTOS',
  cadastroAdministrativoLiberado:true,documentosConferidos:false
 }],{draft:true});
 assert.match(driver.search,/ABC1A11.*XYZ-2B22.*DEF3C33/);
 assert.match(driver.search,/123\.456\.789-00/);
 assert.match(driver.label,/documentos a conferir/);
});
