import test from 'node:test';
import assert from 'node:assert/strict';
import { productFields, restrictProductPrices } from '../apps/web/src/product-price-fields.mjs';

test('Preços CSN não aparecem nem seguem para gravação em produtos de outros fornecedores', () => {
  const common = [['precoNegociado'], ['freteBalcaoPorSaco'], ['palletQtd']];
  const all = [...common, ['precoNegociadoCsnDireto'], ['precoNegociadoCsnFibra']];
  const item = {marca:' CSN ', fornecedorId:'f-csn', precoNegociadoCsnDireto:21.95, precoNegociadoCsnFibra:22, freteBalcaoPorSaco:5.6};
  assert.deepEqual(productFields(all,item),all);
  restrictProductPrices(item);
  assert.equal(item.precoNegociadoCsnDireto,21.95);
  assert.equal(item.precoNegociadoCsnFibra,22);
  for(const [marca,fornecedorId] of [['NACIONAL','f-campeao'],['CAMPEÃO','f-campeao'],['CSN','f-rei-cimento'],['NACIONAL','f-csn'],['CIPLAN','f-ciplan'],['','']]){
    const draft = {...item,marca,fornecedorId,precoNegociado:21.95};
    assert.deepEqual(productFields(all,draft),common);
    restrictProductPrices(draft);
    assert.deepEqual(draft,{marca,fornecedorId,precoNegociado:21.95,freteBalcaoPorSaco:5.6});
  }
});
