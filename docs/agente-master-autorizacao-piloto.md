# AGENTE MASTER — piloto de autorização (issue #187 / PR #188)

## Estado
Prévia e política de autorização exclusivamente de leitura implementadas em `packages/core/agente-master-frota-preview.mjs` e `packages/core/agente-master-access-gate.mjs`. Não existe ainda conexão ativa, endpoint público, cadastro de cliente OAuth, consentimento persistido ou execução de escrita. Nenhuma configuração de produção foi alterada.

## Integração proposta
O gateway central deve apresentar um recurso MCP com OAuth 2.1 (PKCE, descoberta e metadados), de acordo com os guias oficiais. Antes de expor qualquer dado, confirmar em ambiente de homologação as capacidades de instalação/conexão da conta ChatGPT, o emissor, audiência, cadastro do cliente e URL de retorno. Não solicitar nem copiar a senha do MASTER ou tokens de administração para o agente.

Referências verificadas em 01/12/2026:
- https://supabase.com/docs/guides/auth/oauth-server
- https://supabase.com/docs/guides/auth/oauth-server/token-security
- https://supabase.com/docs/guides/ai-tools/byo-mcp
- https://developers.openai.com/plugins/build/auth

**Atenção:** tokens OAuth emitidos pelo Supabase podem ser JWTs utilizáveis pela Data API. Não habilitar OAuth no projeto de produção antes de revisar e testar TODAS as políticas e RPCs acessíveis ao cliente externo, inclusive Storage. Se não for possível limitar estritamente os tokens ao gateway, usar um emissor/gateway isolado e não encaminhar ao agente JWT de usuário com permissões operacionais amplas. Não usar service_role para representar o usuário. Não aceitar identidade ou autorização do corpo da requisição. A identidade de pessoa, a identidade delegada e a aprovação são conceitos distintos.

## Contratos server-side
- `verifyAccessToken(token)`: valida assinatura por biblioteca oficial/JWKS confiável, tipo, emissor, audiência, cliente e expiração; consulta sessão vigente. Normaliza as claims em subject, sessionId, clientId, issuer, audience, exp, sessionActive. Não basta decodificar JWT.
- `loadConsent({subject, sessionId, clientId, empresaId})`: lê registro autorizado pelo gestor, vinculado à sessão/empresa/cliente, com escopos explícitos, prazo e revogação. Identidade e permissões jamais vêm do navegador ou do modelo. Consentimento começa inexistente/inativo; revogação verificada em cada chamada.
- `loadLiveGrant({...key,module})`: verifica sessão e perfil atuais, empresa, status APROVADO, senha sem troca pendente, e permissão do módulo `vendas` equivalente à rotina `access_current_module` existente. Não aceitar isAdmin vindo do cliente.
- `createAgentAccessGate`: permite exclusivamente `frota.consultar` (frota:read) e `frota.troca.previa` (frota:preview; administração). Retorno é contexto de leitura, nunca autorização para gravação.
- Consulta de frota/preview: servidor carrega somente campos mínimos da empresa autorizada, com tratamento de paginação e IDs legados; não retorna CPF, Pix, credenciais, dados bancários ou cargas de outra empresa. Não aceitar snapshots fornecidos pelo modelo como fonte de verdade. Consulta/prévia auditadas com minimização de dados.

## Próximo incremento — homologação
1. Confirmar emissor e projeto isolado, revisar políticas existentes, criar adaptadores reais e tela de consentimento/revogação.
2. Testar com sessão real de homologação, inclusive tentativa direta a outras tabelas e RPCs, sessão expirada, revogação e isolamento de empresas.
3. Expor apenas ferramentas de consulta/prévia no MCP, realizar conexão explicitamente autorizada pelo gestor e confirmar read-back. Não publicar endpoint sem autenticação validada.
4. Só depois implementar execução transacional com prévia persistida, aprovação autenticada da versão exata, idempotência, bloqueio de mudanças concorrentes e preservação de vínculos históricos e cargas. Revisar impacto de ordens em andamento. Nunca alterar Pix/proprietário como efeito colateral.
5. Repetir o processo por módulo; fiscal, financeiro, fornecedores e comunicações têm controles adicionais.

## Testes
```sh
node --test checks/agente-master-access-gate.test.mjs checks/agente-master-frota-preview.test.mjs
```
23 cenários sintéticos da política de acesso e 7 da prévia exercitados durante elaboração. Ainda falta CI do repositório e teste integrado com autenticação real; não confundir mocks com validação OAuth.
