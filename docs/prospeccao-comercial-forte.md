# Prospecção comercial — Forte Gestão (especificação aprovada para implementação)

## Escopo
- Módulo Vendas > Prospecção Comercial, nas interfaces desktop e mobile existentes.
- Central de Cadastros como origem única da identidade dos clientes. Não duplicar fichas nem criar outro banco.
- E-mail e WhatsApp como canais comerciais. Não reativar WhatsApp de pedidos a fornecedores; manter pedidos@forteatacarejo.com.br exclusivamente no fluxo de compras.
- Nesta etapa não há disparo automático nem envio a destinatários reais.

## Fase 1 — elegibilidade e exclusões
- Exclusões comerciais expressamente indicadas em 13/12/2026: Herói Distribuidora (Caldas Novas/GO) e Elo Materiais (Catalão/GO). Não incluir em listas, ofertas ou contatos. Confirmar CNPJ antes de gravar chaves definitivas; não ampliar automaticamente a empresas homônimas. Esta anotação é uma diretriz, não uma restrição já aplicada no banco.
- Manter lista de exclusão comercial persistente e independente da existência do cadastro. Chaves normalizadas: CNPJ completo, raiz de CNPJ e regras regionais explicitamente aprovadas. Grupo empresarial somente com vínculo verificado.
- Ações ADMIN/MASTER: Não prospectar, liberar prospecção mediante confirmação, excluir cadastro sem vínculos ou desativar preservando histórico.
- Registrar responsável, data, motivo opcional, escopo e origem da exclusão. Não excluir dados fiscais nem impedir operações fiscais legítimas.
- Ao excluir uma ficha por motivo comercial, registrar a exclusão antes da retirada, em operação atômica. Reimportação não pode remover a restrição. Não inferir que todo cadastro excluído por erro é uma exclusão comercial definitiva.
- Qualquer lista, preparação de contato e eventual envio deve consultar a exclusão novamente no servidor. Descadastro ou pedido de não contato deve valer imediatamente.
- Não classificar telefone de cadastro como WhatsApp autorizado; manter evidência de autorização, canal, origem, data e revogação.

## Fase 2 — listas e acompanhamento
- Listas salvas contendo referências ao documento da ficha central, sem cópia integral de dados cadastrais.
- Filtros por UF, cidade, raio (distância geográfica somente com coordenadas confiáveis), segmento/CNAE confirmado, situação cadastral, disponibilidade de canal e situação comercial. Não inferir CNAE de nome como fato.
- Áreas iniciais de GO: Caldas Novas 100 km; Itumbiara, Edealina, Catalão e Cristalina 30 km; Porangatu 150 km. MT: Cuiabá e Rondonópolis 150 km. Não incluir MG na prospecção até nova autorização; preservar cadastros existentes.
- Segmentos: materiais de construção, ferragistas, pré-moldados, blocos de concreto, construtoras, incorporadoras, fabricantes de silos e fazendas com demanda compatível.
- Paginação no servidor, seleção individual, revisão de elegibilidade, histórico por cliente, responsável e próxima ação.
- Funil: potencial, selecionado, contato autorizado, contato realizado, em negociação, proposta enviada, conquistado, não prospectar.
- Empresas que já compram devem ser distinguidas de potenciais clientes. Não contabilizar pré-cadastros como clientes conquistados.

## Fabricantes e marcas na comunicação comercial
- CSN Cimentos; Tocantins — Votorantim Cimentos; CIPLAN; Campeão / Nacional.
- LIZ: temporariamente desativada para prospecção, apresentações e novas ofertas comerciais, até autorização expressa do MASTER para reativação.
- Aplicar essa seleção aos modelos de e-mail, WhatsApp e demais materiais comerciais do módulo. Não apagar histórico de compras, cadastros ou documentos fiscais de fabricantes desativados.
- Não confundir esta regra comercial com uma alteração já realizada no cadastro operacional de fornecedores.

## Fase 3 — canais
- E-mail comercial: sugerir contato@forteatacarejo.com.br, sujeito à confirmação de titularidade e conexão. Não usar caixa fiscal nem caixa de pedidos a fornecedores. Revisar endereço e finalidade comercial, base legal aplicável aos dados pessoais e mecanismo de descadastro antes de qualquer envio. Identificar a Forte e respeitar recusas.
- WhatsApp: utilizar conta empresarial oficial da Forte, após confirmar conexão e autorização para mensagens pelo destinatário, respeitando regras da plataforma. Não importar todos os telefones como contatos habilitados.
- Preparar rascunhos individuais para revisão. Sem envio em massa indiscriminado, sem automatizar WhatsApp não oficial, sem contornar bloqueios.
- Registrar tentativas e respostas somente quando comprovadas pelo canal. Não marcar como enviado apenas por abrir um link ou preparar rascunho.
- Mensagem inicial de apresentação: informar atuação em cimento e argamassas AC I, AC II e AC III, entrega CIF e condições comerciais mediante cotação; convidar a solicitar cotação. Não inventar preços, prazos ou condições. Identificar a empresa e oferecer opção de não receber novos contatos.

## Atualização de contatos do setor de compras por e-mail
- Solicitar nome do responsável pelas compras, WhatsApp atualizado com DDD e e-mail atualizado de compras.
- Solicitar autorização expressa para encaminhar cotações e ofertas comerciais pelo WhatsApp informado. Receber o número não significa autorização.
- Associar a resposta à ficha central pelo CNPJ ou identificação empresarial confirmada; preservar o contato anterior no histórico.
- Registrar origem, data, canal, evidência de autorização e eventual recusa. Não substituir contatos verificados por dados ambíguos; encaminhar divergências para revisão.
- O Agente MASTER deverá interpretar as respostas e preparar a atualização cadastral para validação, sem iniciar disparos automáticos.
- E-mail inicial: apresentar CSN, Tocantins/Votorantim, CIPLAN, Campeão/Nacional, argamassas AC I/II/III, entrega CIF e condições comerciais; omitir LIZ; solicitar os três dados acima e autorização de WhatsApp.

## Critérios de aceite
1. Operadores autorizados podem pesquisar e salvar listas; alteração de exclusões limitada a ADMIN/MASTER, com auditoria.
2. Exclusão por CNPJ raiz afeta as filiais correspondentes; CNPJ exato afeta apenas a ficha selecionada.
3. Uma empresa excluída continua fora das listas após reimportação, mesmo sem ficha central.
4. Empresa sem autorização de WhatsApp não pode ser selecionada para envio nesse canal.
5. Prospecção não altera rotinas de vendas, emissão fiscal, estoque ou pedidos a fornecedores.
6. Testar autorização, isolamento por empresa, concorrência, reimportação, revogação e dados fictícios em ambiente de teste; validar a API e as duas interfaces antes de marcar LIVE.
7. Publicar sem novas PRs se esse fluxo continuar autorizado; não considerar testes ou deploy pendentes como concluídos.

## Estado
Especificação registrada. Consultas ao banco retornaram timeout em duas tentativas; esquema e integração ainda não homologados. Nenhum contato enviado.
