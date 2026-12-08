// Shared operational policy; fiscal and transport safety are not configurable.
export const operationalRuleDefaults=Object.freeze({manualPalletRelease:false});
export function operationalRules(state){return {manualPalletRelease:state?.settings?.operationalRules?.manualPalletRelease===true};}
export function saveOperationalRules(state,profile,patch){
 if(profile?.perfil!=='MASTER')throw Error('Somente MASTER pode alterar regras operacionais.');
 if(!patch||typeof patch!=='object'||Array.isArray(patch)||Object.keys(patch).length!==1||typeof patch.manualPalletRelease!=='boolean')throw Error('Configuração operacional inválida.');
 const previous=operationalRules(state);
 const next={manualPalletRelease:patch.manualPalletRelease};
 state.settings={...state.settings,operationalRules:next};
 return {previous,operationalRules:next};
}
