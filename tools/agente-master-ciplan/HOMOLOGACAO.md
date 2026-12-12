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
