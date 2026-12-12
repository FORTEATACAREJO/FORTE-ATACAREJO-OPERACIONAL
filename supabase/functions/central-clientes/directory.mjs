import {validCnpj} from '../orders-workflow/customer-directory.mjs';

const columns = [
  'documento', 'razao_social', 'nome_fantasia', 'telefone', 'email',
  'cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf',
];

export function centralCnpj(value) {
  const cnpj = typeof value === 'string' ? value.replace(/[.\s/-]/g, '') : '';
  return /^\d{14}$/.test(cnpj) && validCnpj(cnpj) ? cnpj : null;
}

export async function centralCustomer(client, empresaId, cnpj) {
  const {data, error} = await client.from('fc_clientes')
    .select([...columns, 'ativo', 'tipo_pessoa'].join(',')).eq('empresa_id', empresaId)
    .eq('documento', cnpj).maybeSingle();
  if (error) throw new Error('Central de Cadastros indisponível.');
  if (!data) return undefined;
  if (!data.ativo || data.tipo_pessoa !== 'JURIDICA' || !data.razao_social) return null;
  return Object.fromEntries(columns.map(column => [column, data[column]]));
}


export function legacyCustomer(state, cnpj) {
  const matches = (state?.clientes || []).filter(customer =>
    customer.ativo !== false && centralCnpj(customer.documento) === cnpj);
  if (matches.length !== 1) return null;
  const customer = matches[0];
  const name = customer.razaoSocial || customer.nome;
  if (!name) return null;
  return {
    documento: cnpj, razao_social: name, nome_fantasia: customer.nomeFantasia,
    telefone: customer.telefone, email: customer.email, cep: customer.cep,
    logradouro: customer.logradouro, numero: customer.numero, complemento: customer.complemento,
    bairro: customer.bairro, cidade: customer.cidade, uf: customer.uf,
  };
}
