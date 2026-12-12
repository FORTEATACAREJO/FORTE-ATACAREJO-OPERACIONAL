# Cimento Nacional — pedido FOB e agendamento no GFlow

Rota operacional do Agente MASTER para preparar pedidos, registrar a confirmação da Nacional e acompanhar o carregamento dentro do Forte Gestão. O fluxo foi verificado em uma operação assistida em 12/12/2026.

## 1. Preparar a OS no Forte Gestão

1. Em **Compras → Pedidos ao fornecedor**, gerar ou localizar a OS e identificar a unidade compradora. A filial de Caldas Novas/GO foi a unidade usada na validação.
2. Selecionar **Nacional/Campeão** e conferir produto, quantidade, fábrica de retirada, modalidade, paletização e prazo. Para FOB com frete próprio, usar o CNPJ da unidade transportadora. Buscar motorista, celular e veículo no cadastro autorizado da frota.
3. Se a ficha atual do motorista apresentar veículo vazio, conferir também a ficha operacional de Compras e seus vínculos por identidade. Usar a placa que estiver ativa e confirmar eventuais carretas que constem apenas em registros anteriores. Conferir o conjunto efetivamente escalado.
4. Gerar a prévia, conferir o preço do portal com o preço combinado e registrar a aprovação do responsável antes de criar o pedido. Manter o mesmo número de OS durante toda a operação.

## 2. Criar o pedido no Portal Campeão Nacional

1. Abrir **Criar Pedido** em uma sessão autorizada do [Portal Campeão Nacional](https://www.portalcampeaonacional.com.br/portal/index.html). Selecionar a conta e o recebedor correspondentes à unidade compradora.
2. Em **Produtos**, selecionar **Retira (FOB)** e o **Centro de Retirada** da OS. A fábrica verificada foi **FSET — Fábrica Sete Lagoas CNC**. Conferir **Carga Paletizada**, selecionar o produto e informar a quantidade. No caso verificado, o **CP II-E-32 RS Campeão 50 kg** era vendido em múltiplos de 40 sacos.
3. Em **Adicionais e Informações Complementares**, escolher o prazo acordado e uma **Data de Saída da Mercadoria** aceita pelo portal. Usar **14 dias** como padrão quando disponível e compatível com a OS. A data nessa etapa é uma previsão. A reserva de data e hora é feita no GFlow.
4. Preencher **Ordem de Compra** com o número exato da OS. Preencher **Observações para Nota Fiscal** com o mesmo número e o pedido de sua inclusão nas Informações Complementares da NF-e.
5. O campo **CPF/CNPJ do Transportador** é da empresa ou pessoa responsável pelo frete. Para frete próprio, informar o CNPJ da unidade da Forte. O portal oferece preenchimento opcional na criação e permite completar esses dados na aba **Transportador** após criar o pedido. O CPF do motorista é informado na etapa seguinte, no GFlow.
6. Em **Resumo do Pedido**, revisar unidade, retirada, quantidades, valor, prazo e OS. Após aprovação, confirmar **Criar Pedido**. Capturar o número oficial, conferir em **Meus Pedidos** e associá-lo à OS no Forte Gestão. Se a resposta da criação for incerta, pesquisar o pedido pela OS antes de tentar novamente.

## 3. Agendar a retirada FOB no GFlow

1. Em **Meus Pedidos**, abrir o pedido oficial e acessar **Transportador**. Confirmar o transportador e, se necessário, gravar em **Salvar Alterações**. Usar **Agendar** para abrir o GFlow da Cimento Nacional.
2. No GFlow, verificar se o número do pedido já está associado a um ticket. Para um pedido sem ticket, **Informações do Ticket → Incluir Documento** pode criar o ticket imediatamente. Guardar o número retornado. Quando o pedido já tiver ticket, localizar a linha pelo número do pedido e usar **Editar** no ticket existente.
3. Conferir unidade, frete, peso e data prevista. Em **Dados Motorista**, responder aos campos de serviços adicionais conforme a carga. Para os sacos do caso verificado, foram marcados **Não** em enlonamento e abertura de tampas de graneleiro.
4. Em **Dados do Veículo e Motorista**, preencher CPF, nome, celular, placa e carretas do conjunto escalado, quando aplicável. Usar apenas os dados necessários e autorizados para o GFlow. Verificar as placas que o portal preenche automaticamente.
5. Preencher **Quantidade de Paletes de Entrada** com o número de paletes que o veículo levará à fábrica. Usar zero se o veículo chegar sem paletes. Empréstimo de palete do fornecedor requer confirmação própria. **Carga Paletizada** descreve a carga e **Observações para Logística** não substitui o campo operacional de paletes.
6. Avançar até **Definição de Data do Agendamento**. Caso o GFlow informe que a versão exibida é antiga, abrir a última versão do mesmo ticket e conferir o que ficou salvo antes de repetir uma ação.
7. Escolher a janela autorizada e confirmar a data e hora no diálogo. Quando a janela solicitada estiver indisponível, registrar a pendência na OS e solicitar outra opção ao responsável.
8. Validar no ticket os campos **Data Agendamento** e **Hora Agendamento** após confirmar. Registrar na OS a confirmação do fornecedor, o número do pedido, o ticket, a fábrica, a data, a hora e a situação dos paletes. Guardar os comprovantes no dossiê da OS sem expor CPF, celular, senhas ou tokens em logs.

## Resultado verificado em 12/12/2026

- Pedido criado de forma assistida no portal com referência da OS de teste em **Ordem de Compra** e **Observações para Nota Fiscal**.
- Retirada FOB em Sete Lagoas, 40 sacos de CP II de 50 kg, 2 t, prazo de 14 dias e total de R$ 880,00 naquela operação.
- GFlow confirmou a janela de 14/12/2026 às 16h após salvar os dados de transporte. Zero paletes de entrada foram registrados. O empréstimo de um palete ficou sem confirmação.
- A gravação automática do retorno no dossiê do Forte Gestão e a execução autônoma pelo Agente MASTER ainda exigem validação. Este roteiro registra o fluxo observado e pode orientar a implementação do adaptador.
