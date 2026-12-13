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

## Pente-fino integral da Central (diretriz MASTER, 13/12/2026)
- Conferir todos os 164.349 registros contabilizados na última consulta, sem limite comercial artificial. Processar em lotes paginados, com checkpoint, totais por lote e retomada sem duplicidades.
- Excluir da prospecção fabricantes de cimento e distribuidoras especializadas em cimento, inclusive filiais verificadas de Votorantim/Tocantins, CIPLAN, CSN Cimentos, Campeão/Nacional, LIZ e demais concorrentes. Manter Herói Distribuidora de Caldas Novas e Elo Materiais de Catalão fora.
- Cruzar CNPJ raiz, atividade econômica principal e secundária, nome empresarial e confirmação em fonte oficial. CNAE 2320-6/00 (fabricação de cimento) e 4674-5/00 (atacado de cimento) são sinais prioritários; conferir divergências e atividade efetiva. Não excluir fabricantes de artefatos, concreteiras independentes ou lojas de materiais apenas pela palavra cimento no nome. Não usar "distribuidora" isoladamente como evidência.
- Classificar cada ficha como potencial, excluída comercialmente, fora da região, inativa, ou revisão necessária; não considerar toda a base apta a contato. MG permanece fora das campanhas. Preservar registros fiscais e de fornecedores; exclusão comercial persistente não equivale a apagar ficha.
- Pesquisar contato corporativo público em site oficial, página de contato e links wa.me/api.whatsapp.com; confirmar correspondência de empresa e cidade. Registrar fonte, data, número normalizado, tipo do canal (geral/compras), nível de confiança. Não transformar telefone comum em WhatsApp por inferência; não coletar contatos pessoais não publicados como comerciais.
- Pesquisa de site e CNAE deve usar fontes autorizadas e respeitar limites de acesso. Não contornar CAPTCHA, bloqueios ou restrições de plataformas. Sem contato externo nesta etapa; WhatsApp encontrado não constitui autorização de envio.
- Indicadores: total revisado, elegíveis, excluídos confirmados, em revisão, site localizado, WhatsApp comercial confirmado, WhatsApp de compras confirmado, sem contato localizado, pendentes. Sem declarar concluído antes de conciliar o total revisado com o universo.
- Fontes de classificação: IBGE CONCLA https://cnae.ibge.gov.br/?grupo=467&tipo=cnae&versao=9&view=grupo ; https://www.ciplan.com.br/a-ciplan/ ; https://www.votorantimcimentos.com.br/quem-somos/ ; https://www.csn.com.br/cimento/ ; https://conteudo.cimentonacional.com.br/cultura-cimento-nacional .
- Nesta tentativa o total de 164.349 foi confirmado no banco. Consultas detalhadas de triagem e cruzamento falharam por timeout; não houve exclusão, importação ou confirmação de novos WhatsApps.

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

## Implementação inicial: triagem retomável
- Código em `services/prospeccao/classificacao.mjs` e `services/prospeccao/triagem.mjs`; testes em `checks/prospeccao-triagem.test.mjs`.
- Executar `npm run test:prospeccao` antes de qualquer uso operacional.
- Executar `npm run prospeccao:triagem` somente em ambiente autorizado com FORTE_PROSPECCAO_EMPRESA_ID, FORTE_PROSPECCAO_SUPABASE_URL, FORTE_PROSPECCAO_API_KEY (publicável), FORTE_PROSPECCAO_ACCESS_TOKEN (identidade autorizada à leitura; não usar service_role) e FORTE_PROSPECCAO_CHECKPOINT (arquivo privado em armazenamento persistente). Nunca gravar credenciais no GitHub.
- FORTE_PROSPECCAO_LOTE (padrão 200; máximo por lote 500), FORTE_PROSPECCAO_MAX_LOTES (padrão 10 por execução; não é limite global). Reexecutar com mesmo checkpoint para retomar. Uma execução por checkpoint; não rodar concorrentemente. Alterações nas regras exigem nova revisão.
- FORTE_PROSPECCAO_EXCLUSOES: arquivo privado opcional JSON, com entradas {scope:"CNPJ"|"RAIZ",key:"...",active:true}; incluir somente chaves confirmadas. Ainda não é a lista persistente do banco.
- Triagem percorre IDs em ordem, valida empresa e salva totais e cursor atomicamente após lote bem-sucedido. A classificação por nome é apenas indício, não prova de CNAE. Cadastro com WhatsApp informado não equivale a contato verificado ou autorizado.
- A rotina não realiza pesquisa externa, não altera cadastros, não envia mensagens e não cria carteira comercial. Relatório contém totais, não lista nominal. Verificar cobertura integral com contagem independente e tratar alterações concorrentes antes de concluir.
- Pendentes: identidade de execução de menor privilégio, armazenamento persistente e configuração do Render; lista de exclusões no banco, classificação individual persistente, enriquecimento a partir de fontes comerciais autorizadas, confirmação de contatos e painel. Não agendar execução antes da homologação.
- Nesta sessão, até a consulta simples `select 1` ao Supabase retornou timeout. Nenhum lote real executado.

## Frequência operacional aprovada pelo MASTER
- Pesquisa e classificação em lotes de 200, até 10 lotes por execução (2.000 registros); intervalo padrão de 300 segundos entre ciclos no modo contínuo, que exige FORTE_PROSPECCAO_CONTINUO=true. A retomada usa checkpoint persistente e um único processo.
- A campanha comercial será única por semana, independentemente do número de ciclos de pesquisa. Limite de uma abordagem proativa por CNPJ por semana, preferencialmente por e-mail; WhatsApp somente com autorização registrada, sem duplicar a abordagem em ambos os canais.
- Sugestão de horário: segunda-feira às 09h, America/Sao_Paulo, ainda não confirmado. Respostas a solicitações do cliente e cotações solicitadas não são campanhas.
- Antes de ativar, implementar reserva transacional única por empresa e semana, unicidade por CNPJ e semana, reconferência de exclusões e autorização no momento de envio, idempotência do provedor e registro de retorno. Não repetir disparos por falha sem conciliação.
- Configuração em services/prospeccao/config.json. A triagem lê essa configuração. A política semanal está registrada e testada como configuração; ainda não existe motor de envio ou trava transacional de campanha. Envio automático permanece false.
- O Render ainda não possui executor comercial configurado e autorizado com credenciais de leitura e checkpoint persistente. Nenhum novo serviço pago foi criado. Nenhum disparo foi agendado ou executado.

## Estrutura de captação e conversão — padrão comercial
- Entrada única de solicitações por site institucional, e-mail, WhatsApp autorizado e equipe comercial; vincular ao CNPJ existente após validação, sem duplicar fichas.
- Formulário de cotação: empresa, CNPJ, nome do comprador, WhatsApp e e-mail de compras, cidade/UF de entrega, produto, marca, quantidade e unidade (sacos, toneladas ou pallets), observações e autorização de contato separada.
- Catálogo comercial: CSN, Tocantins/Votorantim, CIPLAN, Campeão e Nacional, e argamassas AC I/II/III. LIZ suspensa. Fotos oficiais conferidas antes de veicular. Modalidade CIF. Não exigir pagamento antecipado antes de chegada da carga, conforme diretriz comercial; preço e prazo dependem de cotação aprovada.
- Funil: potencial a validar > qualificado > contato permitido > apresentação enviada > resposta recebida > cotação em preparação > proposta enviada > negociação > venda conquistada ou perdida > relacionamento. Registrar motivo de perda, responsável, próxima ação e evidência de cada transição.
- Priorizar demanda real, região atendida, consumo recorrente e logística viável; não atribuir volumes fictícios. Concorrentes e exclusões ficam fora da campanha. Não bloquear atendimento fiscal legítimo.
- E-mail comercial com fotos oficiais e campo quantidade diante do produto, link para solicitar cotação, dados de compras e descadastro. Uma campanha semanal, segunda-feira 09:00 Brasília, definida por delegação do MASTER; e-mail preferencial, WhatsApp somente quando autorizado, sem abordar duas vezes o mesmo CNPJ na semana. Respostas a pedidos espontâneos não contam como campanha.
- Indicadores: cadastros revisados, potenciais ainda a validar, qualificados, excluídos confirmados, contatos confirmados, autorizações, respostas, cotações, propostas, conversão, motivo de perda e margem de vendas. Não inferir números ausentes.
- Modelo de entrada implementado em services/prospeccao/captacao.mjs: validação estrutural de itens, marcas, quantidades, destino e canal de retorno; mantém identidade e contato como não verificados. CNPJ é validado por formato nesta etapa, não por situação cadastral. Calcula semana comercial em America/Sao_Paulo. Sem envio ou gravação de oportunidades neste módulo isolado.
- Banco: migrações 20261213205048 e 20261213205247 aplicadas; quatro tabelas com RLS verificadas. Primeira triagem persistente de 200 registros: 82 fora da região, 15 potenciais a validar, 103 revisão de segmento. O painel, integração do formulário ao site, enriquecimento e execução contínua ainda não estão ativos. Não foi enviada mensagem.
