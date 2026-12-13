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
