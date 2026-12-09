import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = name => readFileSync(new URL('../apps/web/src/'+name,import.meta.url),'utf8');

test('a ficha usa os cadastros internos e mantém divergências acessíveis à administração',()=>{
 const directory=source('DriverDirectory.jsx');
 assert.match(directory,/reconcileFleetDrivers\(existing,operational\)/);
 assert.match(directory,/Registros de pedidos para conciliar/);
 assert.match(directory,/onPick\(orderDriver\.id,selectableVehicle\|\|null\)/);
 assert.match(directory,/!linkNeedsReview&&vehicleEditorId===m\.id/);
 assert.match(directory,/placas_carretas/);
 assert.doesNotMatch(directory,/proprietario_documento/);
});

test('associações por CPF preservam fichas, referências dos pedidos e conflitos',async()=>{
 const {reconcileFleetDrivers}=await import('../apps/web/src/frota-identidade.mjs');
 const ficha={id:'ficha',cpf:'529.982.247-25',nome:'Nome da ficha'};
 const snapshot={id:'pedido',cpf:'52998224725',nome:'Nome anterior'};
 const conflito={id:'ficha',cpf:'11144477735'};
 const semIdentidade={id:'outro',nome:'Nome da ficha'};
 const result=reconcileFleetDrivers([ficha],[snapshot,conflito,semIdentidade]);
 assert.deepEqual(result.fichas,[{driver:ficha,orderDriver:snapshot,aliases:['pedido']}]);
 assert.deepEqual(result.unresolved,[{driver:conflito,conflict:true},{driver:semIdentidade,conflict:false}]);
 const ambiguous=reconcileFleetDrivers([ficha,{...ficha,id:'outra-ficha'}],[snapshot]);
 assert.equal(ambiguous.fichas.length,2);
 assert.deepEqual(ambiguous.unresolved,[{driver:snapshot,conflict:true}]);
 const variations=reconcileFleetDrivers([ficha],[snapshot,{...snapshot,id:'outro-pedido'}]);
 assert.equal(variations.fichas[0].orderDriver,null);
 assert.deepEqual(variations.fichas[0].aliases,['pedido','outro-pedido']);
});
