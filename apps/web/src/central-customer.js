export async function lookupCentralCustomer(client, empresaId, cnpj) {
  if (!client || !empresaId) return null;
  const {data, error} = await client.from('fc_clientes')
    .select('documento,razao_social,nome_fantasia,telefone,email,cep,logradouro,numero,complemento,bairro,cidade,uf,site')
    .eq('empresa_id', empresaId).eq('documento', cnpj)
    .eq('tipo_pessoa', 'JURIDICA').eq('ativo', true).maybeSingle();
  if (error || data?.documento !== cnpj || !data.razao_social) return null;
  const {documento, razao_social, nome_fantasia, site, ...details} = data;
  return {
    documento, source: 'CENTRAL_CADASTROS', iePendente: true,
    dados: {
      documento, razaoSocial: razao_social, nomeFantasia: nome_fantasia,
      fonteCadastro: 'Central de Cadastros', website: site || '', ...details,
    },
  };
}


export const customerDocumentDigits = value => String(value || '').replace(/\D/g, '');

export function centralCustomerDraft(row) {
  const {documento, razao_social, nome_fantasia, apelido, site, inscricao_estadual, situacao_cadastral, regime_tributario,
    cep, logradouro, numero, complemento, bairro, cidade, uf, telefone, whatsapp, email} = row;
  return {
    descontoPadraoPct:Number(row.desconto_padrao_pct??10),
    documento: customerDocumentDigits(documento), nome: nome_fantasia || razao_social || apelido || '',
    razaoSocial: razao_social, nomeFantasia: nome_fantasia, apelido,
    tipoPessoa: customerDocumentDigits(documento).length === 11 ? 'FISICA' : 'JURIDICA',
    inscricaoEstadual: inscricao_estadual, situacaoCadastral: situacao_cadastral,
    regimeTributario: regime_tributario, website: site || '', cep: customerDocumentDigits(cep),
    logradouro, numero, complemento, bairro, cidade, uf, telefone, whatsapp, email,
    ativo: true, fonteCadastro: 'Central de Cadastros',
  };
}
