export const DEFAULT_CUSTOMER_CREDIT = 50000;

export function withCustomerCredit(customer) {
 const raw = customer.limiteCredito ?? DEFAULT_CUSTOMER_CREDIT;
 const value = Number(raw);
 if (String(raw).trim()==='' || !Number.isFinite(value) || value<0 ||
     !Number.isSafeInteger(Math.round(value*100)) || Math.abs(value*100-Math.round(value*100))>1e-6) {
  throw Error('Informe o limite de crédito em reais, com até duas casas decimais. Use zero para retirar o crédito.');
 }
 return {...customer,limiteCredito:value};
}
