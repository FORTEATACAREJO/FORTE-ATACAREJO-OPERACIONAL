# Homologação do Agente MASTER

O serviço existente executa a verificação do Cofre e da Central Gmail no início do container. O resultado funcional é o par de eventos `CREDENCIAL_DISPONIVEL` e `GMAIL_CONECTADO`. O segundo evento exige uma renovação OAuth e uma consulta ao perfil da caixa autorizada. A verificação não abre uma tentativa OTP nem lê mensagens. O endpoint público de saúde informa apenas se o servidor HTTP está no ar.

A conexão PostgreSQL usa a porta 5432, `verify-full` e a [CA publicada pelo Supabase](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt). A documentação do Supabase indica que a CA é compartilhada pelos projetos e pelo pooler compartilhado. O certificado foi obtido pela URL indicada na documentação oficial. A raiz `Supabase Root 2021 CA` é válida de 28/04/2021 a 26/04/2031 e possui a impressão SHA-256 `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`. A compilação verifica a assinatura da raiz. A aplicação valida o formato, a impressão e a validade antes de abrir a conexão. Os registros exibem a modalidade do endpoint e categorias fixas de diagnóstico.

## Portal CIPLAN

A tentativa de abrir o portal com o Chrome oficial do Render recebeu HTTP 403. A automação permanece suspensa até que a CIPLAN indique um canal autorizado e as condições de homologação. Compras reais permanecem desabilitadas. Os testes simulados do portal não utilizam dados reais.

### Solicitação para a CIPLAN

**Assunto** — Homologação de integração de pedidos da Forte Atacarejo

Olá, equipe CIPLAN.

A Forte Atacarejo solicita o contato responsável pela integração de pedidos. Queremos homologar apenas o acesso à área de pedidos e a leitura da confirmação, sem transmitir compras reais nessa fase.

Poderiam indicar se existe API privada, B2B, EDI ou outro canal autorizado? Se o portal for o canal indicado, pedimos a confirmação de que o acesso automatizado é permitido e as orientações de autenticação, rede, IP de origem e ambiente de teste. Precisamos também confirmar como informar nossa OS para que conste nas Informações Complementares da NF-e.

Atenciosamente,  
Forte Atacarejo Ltda.

[Contato oficial publicado pela CIPLAN](https://www.ciplan.com.br/contato/). Encaminhar a solicitação ao responsável indicado pela CIPLAN.

## Revisão de 12/12/2026 — conta 242489

### Simulação e revisão de código

- O filtro da função confere o endereço exato do remetente, destinatário único, assunto, caixa de entrada e resultados de DKIM e DMARC do Gmail. O filtro temporal compara o `internalDate` com a abertura da tentativa registrada no banco, que ocorre antes de o navegador solicitar o desafio. Essa ordem deixa uma janela em que uma mensagem atrasada de outro desafio pode passar pelo filtro. O UUID restringe chamadas à ponte, mas não é vinculado à mensagem pelo portal. A correlação estrita com o desafio da sessão permanece pendente.
- Testes fictícios cobrem descarte ao atingir 60 segundos de idade, múltiplas mensagens, múltiplos códigos no mesmo corpo, resultados paginados, divergência de remetente e encerramento sem nova submissão após ambiguidade, tentativa encerrada ou rejeição do código. A janela de 60 segundos é local. A validade oficial do código da CIPLAN não foi medida.
- A revisão da migração confirma uma tentativa ativa por conta e atualização condicional de consumo. A concorrência no banco foi revisada no código, sem ensaio com dados reais.
- Resultado desta revisão: 7 testes Node.js e 19 testes Python aprovados, além do autoteste do planejador com execução desabilitada. O teste visual do console não foi reexecutado com sucesso neste ambiente, pois os binários locais do Chromium estavam indisponíveis.

### Evidência operacional sanitizada

| Horário em São Paulo | Etapa | Registro |
| --- | --- | --- |
| 11/12/2026 22:21:14 | Portal, antes do desafio | `FALHA_PREFLIGHT` · `HTTP_403` · `compras_habilitadas: false` |
| 11/12/2026 22:26:24 | Cofre | `CREDENCIAL_DISPONIVEL` · `SHARED_SESSION_POOLER` |
| 11/12/2026 22:26:27 | Central Gmail | `GMAIL_CONECTADO` |
| 11/12/2026 22:26:27 | Portal no deploy vigente | `AGUARDANDO_AUTORIZACAO_FORNECEDOR` · `compras_habilitadas: false` |

Deploy `dep-dcea4jek1f9s739ifal0` no Render, commit `883129c557edfcea72b12a17055423d42b28b8c8`. A verificação do Gmail confirmou OAuth e identidade da caixa. O painel real da conta abriu anteriormente com digitação humana. A revisão não iniciou novo desafio, não acessou mensagens de autenticação e não transmitiu compra.

A busca nas correspondências disponíveis não localizou autorização formal da CIPLAN para a execução automatizada no Render. Para retomar, é necessária autorização escrita para a conta e o ambiente, com o canal autorizado e os requisitos de rede e autenticação aplicáveis.

## Nacional/Campeão

O [roteiro de pedido FOB da Cimento Nacional](ROTEIRO-CIMENTO-NACIONAL.md) documenta a rota assistida entre a OS do Forte Gestão, o Portal Campeão Nacional e o agendamento no GFlow.

## CIPLAN — navegação em sessão autenticada no celular

Em 12/12/2026, o responsável abriu, no Chrome do celular, a conta **Forte Atacarejo Ltda (242489)** e chegou a **Página inicial → Ordens → Nova Ordem**. A tela confirmou a conta selecionada, mostrou **Grupo de Materiais** como obrigatório e apresentou **Venda normal** como tipo de ordem selecionado. Os links **Informação do cliente** e **Todas as ordens do cliente** aparecem no cabeçalho.

A evidência confirma acesso ao formulário em uma sessão autenticada pelo responsável. A verificação terminou antes de selecionar materiais, salvar a ordem ou transmitir uma compra. A sessão do celular é independente daquela usada pelo navegador do ChatGPT e pelo Render. O teste não valida login autônomo, reaproveitamento da sessão no Agente MASTER nem envio de pedidos.
