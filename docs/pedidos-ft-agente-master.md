# AGENTE MASTER — PEDIDOS FT

## Ordem da tela inicial
1. Nossa OS (identificador interno, imutável), imediatamente abaixo do cabeçalho.
2. Pedido do fornecedor (numeroPedidoFornecedor): número oficial retornado pelo fornecedor, incluindo número do pedido SAP na CIPLAN; não confundir com OS, SO, cotação ou protocolo. Exibir junto da Nossa OS, antes do agente.
3. Formulário do agente aberto por padrão.
4. Novo pedido manual (fluxo existente).
5. Central de pendências.
6. OS / ordem de compra do cliente (ordemCompraCliente por venda vinculada; pode haver várias por carga).

Os números superiores identificam a carga selecionada. Uma compra nova em preparação não deve herdar os números da carga selecionada. Sem carga ou confirmação, mostrar o estado de espera; nunca gerar número fictício como referência oficial.

## Contrato obrigatório da futura integração
- Enviar ao Agente é apenas conferência interna, sem transmissão a fornecedor.
- Mostrar na tela a prévia exata de toda transmissão; CIPLAN/CIF nunca recebe motorista e placas. FOB recebe o conjunto contratado, ou dados provisórios FICTÍCIO/ABC1234 somente se aceitos pelo fornecedor.
- Aprovação explícita por botão, vinculada no servidor ao usuário, versão imutável e operação autorizada. Nenhum envio sem aprovação; alterações exigem nova prévia e aprovação.
- Após aprovação, executar uma única vez no portal; capturar número oficial e evidência do retorno. Não inventar número nem repetir envio diante de resultado incerto; reconciliar antes de nova tentativa.
- Gerar/vincular uma única OS interna usando o fluxo de compras existente e gravar numeroPedidoFornecedor pelo mecanismo oficial de confirmação (OFFICIAL_CONFIRM, com evidência), preservando verificação de unicidade e permissões. Recarregar a OS para exibir o número automaticamente. Não exigir redigitação do número capturado.
- Se o portal confirmou e a gravação interna falhou, recuperar pelo identificador da execução e número oficial; não criar outro pedido no portal.
- Nossa OS e Pedido do fornecedor devem acompanhar juntos a mesma carga desde a confirmação até o fechamento, incluindo consultas, conciliação de NF/boletos, histórico e dossiê final. O número oficial não deve ser substituído por uma SO ou cotação; eventual correção exige evidência e histórico.
- Manter ordemCompraCliente no registro da venda de cada cliente, quando informada. Não confundir com nossa OS, número do fornecedor ou número interno da venda. Clientes podem ser vinculados posteriormente conforme comando.
- Substituição de motorista FOB exige nova prévia e autorização antes de comunicar ao fornecedor; manter mesma OS. CIPLAN/CIF: atualização interna apenas.

## Situação
O PR 184 implementa interface e aprovação local de demonstração; a integração operacional e as proteções no servidor ainda não foram implementadas ou homologadas. Nenhuma chamada ao portal ou gravação de OS é realizada pelo novo formulário.
