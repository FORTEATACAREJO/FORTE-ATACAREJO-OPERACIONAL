const csnFields = ['precoNegociadoCsnDireto', 'precoNegociadoCsnFibra'];

function usesCsnPrices(product) {
  const brand = String(product.marca || '').trim().toUpperCase();
  return brand === 'CSN' && (!product.fornecedorId || product.fornecedorId === 'f-csn');
}

export function productFields(fields, product) {
  return usesCsnPrices(product) ? fields : fields.filter(([key]) => !csnFields.includes(key));
}

// Only called on a copy of the form. Discard CSN-only inputs after a brand change.
export function restrictProductPrices(product) {
  if (!usesCsnPrices(product)) {
    for (const key of csnFields) delete product[key];
  }
}
