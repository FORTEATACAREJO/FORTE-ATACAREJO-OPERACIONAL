# Consolidação dos sistemas Forte

## Estrutura final

O ambiente terá apenas três produtos: Forte Fiscal, Forte Gestão e Nana Pay. Cada produto terá um projeto Supabase próprio, um repositório GitHub próprio e uma implantação principal própria no Render. Recursos auxiliares pertencem ao produto que os usa. Recursos legados com dados ou funções ainda utilizados devem ser incorporados ao produto correspondente e retirados após verificação.

Conta Honesta foi sucedida pelo Nana Pay. A demonstração Honesto foi excluída do Render. Manter o serviço Nana Pay enquanto sua implantação e persistência próprias são preparadas.

## Primeira entrega — Forte Gestão

O Forte Gestão é um único sistema operacional com duas interfaces, celular e computador. Compras, cargas, frete, atendimento e IA são funções do mesmo sistema. O site institucional permanece público e pertence ao mesmo projeto. O frete já faz parte do Forte OP. O recurso FORTE-MC-6 é tratado apenas como infraestrutura legada a verificar.

O produto Multiempresarial fica fora desta entrega. O projeto Supabase `setor_fiscal_forte_tech_empresas` continua listado e deve ser tratado como infraestrutura residual, com verificação do gateway de IA antes de qualquer retirada.

## Destino dos recursos

| GitHub | Supabase | Destino |
| --- | --- | --- |
| FORTE-ATACAREJO-OPERACIONAL | FORTE-ATACAREJO-OPERACIONAL | Base do Forte Gestão, com Forte OP, Pedidos FT, Atende, IA e o site institucional da Forte Atacarejo |
| FORTE-MC-6 | FORTE-MC-6 | Verificar dependências residuais do frete já integrado ao Forte OP |
| SISTEMAS-FORTE-TECH | FORTE-IA e setor_fiscal_forte_tech_empresas | Integrar Atende e IA ao Gestão e verificar o gateway no banco residual |
| FORTE-FISCAL | FORTE-FISCAL | Produto independente, com implantação, credenciais e banco próprios |
| FORTECOMPANNY | forte-tech-cfop-estatisticas | Avaliar incorporação de CFOP, NCM e CEST ao Fiscal como consulta versionada |
| Branch homolog/nanapay do Operacional | Persistência própria a provisionar | Extrair para repositório privado do Nana Pay. A homologação atual usa memória |

A exclusão da conta Lovable foi agendada para 07/12/2026. O comprovante do agendamento não confirma a situação da cobrança Pro.

## Site institucional da Forte Atacarejo

Integrar o código do site institucional existente ao repositório do Forte Gestão. Preservar páginas, conteúdo, identidade visual e endereços públicos verificados. Identificar o código-fonte, a hospedagem, o domínio canônico, as rotas e os formulários antes da migração.

O site permanece público e o painel operacional exige autenticação. Eventuais formulários do site passam por uma API com validação e permissões restritas antes de entrar no Forte Atende. Testar navegação, formulários, acessos e redirecionamentos em homologação antes de trocar DNS. Preservar os registros de e-mail do domínio.

## Inventário Render

| Serviço atual | Encaminhamento |
| --- | --- |
| pedidos-ft, FORTE-ATACAREJO-OPERACIONAL | Unificar frontend, permissões e fluxo de OS |
| FORTE-MC-6 | Desativar após migrar e validar uso da ponte de frete |
| forte-atende-homologacao, forte-atende-api-homologacao | Trazer o código da branch implantada e validar recebimento e envio no Gestão |
| forte-ia, forte-agente-master-homologacao | Incorporar como módulos. Preservar prévia, aprovação e histórico por OS |
| forte-itau-api | Inventariar consumidores e permissões antes de alterar o serviço |
| forte-whatsapp-api | Confirmar roteamento ao Fiscal e ao Operacional. Validar o isolamento do Fiscal antes de trocar o endpoint |
| forte-fiscal, FORTE-FISCAL | Identificar implantação de produção e endpoints de homologação antes de retirar serviços |
| forte-tech-cfop-publico | Validar módulo fiscal e consumidores da consulta pública antes de retirar |
| nanapay-forte | Migrar implantação para repositório e banco próprios |
| honesto-homologacao-forte | Demonstração excluída do Render. Nana Pay permanece como produto |
| sistemas-forte-tech | Verificar gateway de IA e consumidores antes da retirada |
| sugiriaag-homologacao, sugire-forte-homologacao, sugire-db-rls-verifier-bbtp | Serviços e Postgres de homologação excluídos do Render. Código e workflow específicos removidos da branch legada no GitHub |

## Código incorporado à branch do Gestão

Os diretórios `forte-atende/` e `forte-ia-public/` vieram das branches implantadas no Render. Os 52 arquivos foram copiados com verificação do hash de origem, e os 65 testes do Forte Atende passaram. A interface do Forte IA ainda depende da conferência das funções e dos projetos Supabase utilizados. As configurações de implantação e as migrações do banco exigem validação em homologação.

Os endereços atuais do Forte OP e do Pedidos FT são entradas legadas. Na virada, encaminhar os usuários para o Forte Gestão com a mesma identidade e acesso autorizado. As duas interfaces do Gestão usam o mesmo backend, banco, permissões e fluxo de OS.

## Ordem de execução

Priorizar a entrega do Forte Gestão em homologação. Os trabalhos de isolamento do Fiscal e do Nana Pay ficam para etapas posteriores.

1. Registrar a origem de cada implantação, incluindo branch, domínio, webhooks, variáveis por nome, tarefas agendadas e custos.
2. Em homologação, medir o estado operacional dentro de `fc_app_state` e compará-lo às tabelas relacionais. Preparar migração repetível com mapeamento de IDs, preservação de números de OS e reconciliação por unidade.
3. Validar vínculos entre compra, carga, frete, documentos Gmail e vendas. Migrar arquivos e conferir quantidade e hash. Verificar se a ponte legada de frete ainda tem consumidores no código implantado.
4. Integrar Atende e IA com o cadastro e a OS do Gestão. Testar prévias individuais, aprovação vinculada à versão e envio único por destinatário. Usar canais de teste.
5. Validar isolamento do Fiscal, com certificados, SEFAZ, estoque e séries no ambiente fiscal. Separar a comunicação fiscal da implantação operacional.
6. Testar persistência e isolamento do Nana Pay. Verificar comandas após reinício, acesso por estabelecimento e recuperação dos dados.
7. Registrar evidência de homologação, backups restauráveis, plano de retorno, tráfego e custo antes de trocar domínios, arquivar repositórios ou retirar serviços e bancos.

A OS nasce exclusivamente no Forte Gestão, seja o lançamento feito pelo celular ou pelo computador. A numeração é gerada no backend do Gestão, que grava um único registro oficial por OS. As duas interfaces consultam e atualizam esse mesmo registro. As OS anteriores entram como histórico com seus números, vínculos e estabelecimentos de origem preservados. Na virada, a criação de novas OS pelos fluxos legados deve ser encerrada em conjunto com a ativação do novo fluxo. Matriz Monte Carmelo/MG e Filial Caldas Novas/GO continuam identificadas em acessos, estoques e relatórios.
