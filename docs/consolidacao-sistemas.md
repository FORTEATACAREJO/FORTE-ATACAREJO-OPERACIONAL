# Consolidação dos sistemas Forte

## Destino dos recursos

| GitHub | Supabase | Destino |
| --- | --- | --- |
| FORTE-ATACAREJO-OPERACIONAL | FORTE-ATACAREJO-OPERACIONAL | Base do Forte Gestão, com Forte OP, Pedidos FT, Atende, Frete, IA e o site institucional da Forte Atacarejo |
| FORTE-MC-6 | FORTE-MC-6 | Incorporar ao Gestão após validar usuários, documentos, tarifas e fluxos da ponte de frete |
| SISTEMAS-FORTE-TECH | FORTE-IA e setor_fiscal_forte_tech_empresas | Migrar Atende e IA antes de avaliar a retirada do Multiempresarial |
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
| honesto-homologacao-forte | Avaliar retirada do protótipo Render separadamente da conta Lovable |
| sistemas-forte-tech | Verificar gateway de IA e consumidores antes da retirada |
| sugiriaag-homologacao, sugire-forte-homologacao, sugire-db-rls-verifier-bbtp | Retirada após confirmar dependências e escopo no Postgres Render do Sugire |

## Ordem de execução

1. Registrar a origem de cada implantação, incluindo branch, domínio, webhooks, variáveis por nome, tarefas agendadas e custos. O Postgres Render do Sugire bloqueou a consulta externa.
2. Em homologação, medir o estado operacional dentro de `fc_app_state` e compará-lo às tabelas relacionais. Preparar migração repetível com mapeamento de IDs, preservação de números de OS e reconciliação por unidade.
3. Validar vínculos entre compra, carga, frete, documentos Gmail e vendas. Migrar arquivos e conferir quantidade e hash. Reconciliar cadastros, permissões e documentos do Forte Frete antes de substituir a ponte.
4. Integrar Atende e IA com o cadastro e a OS do Gestão. Testar prévias individuais, aprovação vinculada à versão e envio único por destinatário. Usar canais de teste.
5. Validar isolamento do Fiscal, com certificados, SEFAZ, estoque e séries no ambiente fiscal. Separar a comunicação fiscal da implantação operacional.
6. Testar persistência e isolamento do Nana Pay. Verificar comandas após reinício, acesso por estabelecimento e recuperação dos dados.
7. Registrar evidência de homologação, backups restauráveis, plano de retorno, tráfego e custo antes de trocar domínios, arquivar repositórios ou retirar serviços e bancos.

Cada OS mantém seus vínculos e o estabelecimento de origem. Matriz Monte Carmelo/MG e Filial Caldas Novas/GO continuam identificadas em acessos, estoques e relatórios.
