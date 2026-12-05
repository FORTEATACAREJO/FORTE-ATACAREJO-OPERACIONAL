// Componente puro de prévia. Não autentica, concede escopos nem grava dados.
// Recebe somente snapshots da empresa carregados por servidor autorizado.
export function previewFleetTransfer({empresaId,vehicleId,newDriverId,expectedLinkId,vehicles=[],drivers=[],links=[],openLoads=[]}={}){
 const fail=(reason)=>({ok:false,reason});
 if(![empresaId,vehicleId,newDriverId,expectedLinkId].every(v=>typeof v==='string'&&v.trim()))return fail('Informe empresa, veículo, novo motorista e vínculo atual.');
 const vehicle=vehicles.find(v=>v.id===vehicleId&&v.empresa_id===empresaId);
 const target=drivers.find(d=>d.id===newDriverId&&d.empresa_id===empresaId);
 if(!vehicle||!target)return fail('Veículo ou motorista não encontrado na empresa.');
 if(target.ativo!==true&&target.cadastroAdministrativoLiberado!==true)return fail('Motorista não liberado para cadastro.');
 const active=links.filter(l=>l.empresa_id===empresaId&&l.fim_em==null);
 const current=active.filter(l=>l.veiculo_id===vehicleId);
 if(current.length!==1||current[0].id!==expectedLinkId)return fail('Vínculo atual mudou ou não é único. Atualize a consulta.');
 const old=current[0];
 if(old.motorista_operacional_id===newDriverId)return fail('Motorista já vinculado ao veículo.');
 if(active.some(l=>l.motorista_operacional_id===newDriverId))return fail('Novo motorista já possui veículo vinculado.');
 const previous=drivers.find(d=>d.id===old.motorista_operacional_id&&d.empresa_id===empresaId);
 if(!previous)return fail('Motorista anterior não localizado na empresa.');
 const affected=openLoads.filter(c=>c.empresa_id===empresaId&&(c.vinculoFrotaId===old.id||c.motoristaId===old.motorista_operacional_id)).map(c=>({id:c.id,os:c.os??null}));
 return {ok:true,previewOnly:true,requiresManagerApproval:true,empresaId,vehicle:{id:vehicle.id,placa:vehicle.placa,carretas:[...(vehicle.placas_carretas||[])]},previousDriver:{id:previous.id,nome:previous.nome},newDriver:{id:target.id,nome:target.nome},expectedLinkId:old.id,openLoads:affected,requiresOpenLoadReview:affected.length>0,changes:['Encerrar vínculo atual sem excluir o histórico','Criar vínculo para o novo motorista','Preservar ambos os cadastros e as cargas anteriores'],excluded:['proprietario','pix','pagamentos','documentos','habilitacao_expedicao'],note:'Prévia informativa; não é autorização nem executa alterações. O servidor deve consultar os dados atuais e validar sessão, empresa e aprovação antes de qualquer gravação.'};
}
