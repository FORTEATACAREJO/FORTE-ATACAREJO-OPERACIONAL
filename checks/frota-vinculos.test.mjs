import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validPlate,plateKey,parseFleetCapacity,activeLink,vehicleDriver,activeVehicleForDriver,canLink,linkedVehicleForRegistration,vehicleMatchesPlate} from '../apps/web/src/frota-vinculos.mjs';
const drivers=[{id:'m1',nome:'Motorista antigo',ativo:false},{id:'m2',nome:'Motorista novo',ativo:false}];
const vehicles=[{id:'v1',placa:'AAA1B23',ativo:true},{id:'v2',placa:'BBB1234',ativo:true}];
const past={id:'l0',veiculo_id:'v1',motorista_operacional_id:'m1',inicio_em:'2026-01-01',fim_em:'2026-09-20'};
const current={id:'l1',veiculo_id:'v1',motorista_operacional_id:'m2',inicio_em:'2026-09-21',fim_em:null};
test('cavalo, carreta e motorista permanecem cadastros separados',()=>{
 assert.equal(plateKey('aaa-1b23'),'AAA1B23');
 assert(validPlate('AAA1B23'));
 assert(validPlate('BBB1234'));
 assert(!validPlate('AAA123'));
});
test('mesmo caminhão pode ter motoristas diferentes ao longo do tempo',()=>{
 assert.equal(activeLink(past),false);
 assert.equal(activeLink(current),true);
 assert.equal(vehicleDriver({links:[past,current],vehicleId:'v1'}).motorista_operacional_id,'m2');
 assert.deepEqual(canLink({links:[past],vehicleId:'v1',driverId:'m2',vehicles,drivers}),{ok:true,reason:''});
 assert.equal(canLink({links:[past,current],vehicleId:'v1',driverId:'m1',vehicles,drivers}).ok,false);
 assert.deepEqual(canLink({links:[current],vehicleId:'v2',driverId:'m1',vehicles,drivers}),{ok:true,reason:''});
});
test('não permite vincular motorista inexistente, veículo inexistente ou inativo',()=>{
 assert.equal(canLink({links:[],vehicleId:'v1',driverId:'desconhecido',drivers,vehicles}).ok,false);
 assert.equal(canLink({links:[],vehicleId:'ausente',driverId:'m1',drivers,vehicles}).ok,false);
 assert.equal(canLink({links:[],vehicleId:'v2',driverId:'m1',drivers,vehicles:[{...vehicles[1],ativo:false}]}).ok,false);
});

test('após vincular, a escolha do motorista recupera sempre a placa até desvincular',()=>{
 const linked=activeVehicleForDriver({links:[past,current],vehicles,driverId:'m2'});
 assert.equal(linked.vehicle.placa,'AAA1B23');
 assert.equal(linked.link.id,'l1');
 assert.equal(activeVehicleForDriver({links:[past],vehicles,driverId:'m2'}),null);
 assert.equal(activeVehicleForDriver({links:[past,current],vehicles,driverId:'m1'}),null);
 assert.equal(activeVehicleForDriver({links:[past,current],vehicles:[{...vehicles[0],ativo:false}],driverId:'m2'}),null);
});
test('um motorista não pode estar vinculado simultaneamente a dois veículos',()=>{
 const result=canLink({links:[past,current],vehicleId:'v2',driverId:'m2',vehicles,drivers});
 assert.equal(result.ok,false);
 assert.match(result.reason,/já está vinculado a outro veículo/);
 assert.equal(canLink({links:[past],vehicleId:'v2',driverId:'m1',vehicles,drivers}).ok,true);
});

test('vínculo cadastral permite veículo pendente sem liberar a expedição',()=>{
 const pending=[{...vehicles[0],ativo:false}];
 const input={vehicleId:'v1',driverId:'m1',vehicles:pending,drivers,allowPendingVehicle:true};
 assert.equal(canLink(input).ok,true);
 assert.equal(canLink({...input,links:[current]}).ok,false);
 assert.equal(activeVehicleForDriver({links:[current],vehicles:pending,driverId:'m2'}),null);
});

test('consulta por placa do cavalo ou da carreta ignora pontuação e caixa',()=>{
 const vehicle={placa:'ABC1D23',placas_carretas:['DEF-4567','GHI2J89']};
 assert.equal(vehicleMatchesPlate(vehicle,'abc-1d'),true);
 assert.equal(vehicleMatchesPlate(vehicle,'def4567'),true);
 assert.equal(vehicleMatchesPlate(vehicle,'ghi-2j89'),true);
 assert.equal(vehicleMatchesPlate(vehicle,'xyz'),false);
 assert.equal(vehicleMatchesPlate(vehicle,'-'),false);
 assert.equal(vehicleMatchesPlate(undefined,'abc'),false);
});

test('ficha consulta conjunto pendente por origem sem habilitar sua seleção',()=>{
 const vehicles=[{id:'old',placa:'ABC1234'},{id:'pending',placa:'DEF4567',ativo:false,capacidade_kg:27000}];
 const links=[
  {motorista_operacional_id:'local',veiculo_id:'old',fim_em:'2026-12-01'},
  {motorista_operacional_id:'origem',veiculo_id:'pending',fim_em:null}
 ];
 const vehicle=linkedVehicleForRegistration({links,vehicles,driverId:'local',sourceId:'origem'});
 assert.equal(vehicle.capacidade_kg,27000);
 assert.equal(vehicle.placa,'DEF4567');
 assert.equal(activeVehicleForDriver({links,vehicles,driverId:'origem'}),null);
 assert.equal(linkedVehicleForRegistration({links,vehicles,driverId:'outro'}),undefined);
});

test('capacidade inteira aceita o separador de milhares usado na ficha',()=>{
 for(const text of ['40000','40.000',' 40.000 '])assert.equal(parseFleetCapacity(text),40000);
 assert.equal(parseFleetCapacity(''),null);
 for(const text of ['40.00','40,5','0','-40000','40t','2.147.483.648'])assert.ok(Number.isNaN(parseFleetCapacity(text)));
});
