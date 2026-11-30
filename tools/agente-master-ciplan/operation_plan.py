"""Validated operation plan. No network, database writes or purchase side effects."""
from collections import Counter
from decimal import Decimal, InvalidOperation
import hashlib
import json

SUPPLIERS = {'CIPLAN', 'CSN', 'VOTORANTIM', 'NACIONAL', 'CAMPEAO', 'LIZ'}

def plan(data):
    errors = []
    if not isinstance(data, dict):
        return {'status': 'PENDENTE', 'errors': ['COMANDO_INVALIDO'], 'execution_enabled': False}
    def field(obj, key):
        value = obj.get(key)
        return value.strip() if isinstance(value, str) and value.strip() else None
    def qty(obj):
        n = obj.get('quantidade')
        return n if type(n) is int and n > 0 else None
    def price(obj):
        try:
            n = Decimal(str(obj.get('preco')))
            return n if n.is_finite() and 0 < n <= 1000000 and n == n.quantize(Decimal('.01')) else None
        except (InvalidOperation, ValueError):
            return None
    supplier = field(data, 'fornecedor')
    if supplier not in SUPPLIERS:
        errors.append('FORNECEDOR_NAO_IDENTIFICADO')
    for key in ('estabelecimento_id', 'fornecedor_id', 'prazo_compra', 'expedicao_id', 'frete'):
        if not field(data, key):
            errors.append('INFORMAR_' + key.upper())
    if field(data, 'frete') not in ('CIF', 'FOB'):
        errors.append('FRETE_INVALIDO')
    dest = field(data, 'destino')
    if dest not in ('CLIENTES', 'GALPAO_CALDAS_NOVAS'):
        errors.append('DESTINO_INVALIDO')
    purchases, sales = data.get('compras'), data.get('vendas')
    if not isinstance(purchases, list) or not purchases:
        errors.append('INFORMAR_COMPRAS')
        purchases = []
    if not isinstance(sales, list):
        errors.append('VENDAS_INVALIDAS')
        sales = []
    bought, sold = Counter(), Counter()
    total = Decimal('0.00')
    for i, row in enumerate(purchases):
        if not isinstance(row, dict) or not field(row, 'produto_id') or qty(row) is None:
            errors.append(f'COMPRA_{i+1}_INVALIDA')
            continue
        bought[field(row, 'produto_id')] += qty(row)
    for i, row in enumerate(sales):
        if not isinstance(row, dict) or not all(field(row, k) for k in ('cliente_id', 'produto_id', 'prazo_venda', 'endereco_id')) or qty(row) is None or price(row) is None:
            errors.append(f'VENDA_{i+1}_INCOMPLETA')
            continue
        sold[field(row, 'produto_id')] += qty(row)
        total += qty(row) * price(row)
    if dest == 'GALPAO_CALDAS_NOVAS' and sales:
        errors.append('GALPAO_NAO_PERMITE_VENDAS_MISTAS')
    if any(n > bought[p] for p, n in sold.items()):
        errors.append('VENDA_SUPERA_COMPRA')
    result = {
        'status': 'PENDENTE' if errors else 'PREVIA_PARA_CONFERENCIA',
        'errors': errors, 'comprador': 'FORTE ATACAREJO LTDA',
        'faturamento_previsto': str(total.quantize(Decimal('.01'))),
        'saldo_por_produto': {p: n-sold[p] for p,n in bought.items()},
        'motorista_pendente': not bool(field(data, 'motorista_id')),
        'execution_enabled': False,
        'requires_catalog_verification': True,
        'requires_quote_verification': True,
        'requires_approval': True,
    }
    if not errors:
        result['preview_hash'] = hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
    return result

def self_test():
    base = {'fornecedor':'CIPLAN','fornecedor_id':'f','estabelecimento_id':'go','prazo_compra':'7/14/21','expedicao_id':'sob','frete':'CIF','destino':'CLIENTES','motorista_id':'m','compras':[{'produto_id':'cp2','quantidade':760},{'produto_id':'extra','quantidade':50}],'vendas':[{'cliente_id':c,'produto_id':p,'quantidade':q,'preco':v,'prazo_venda':'A VISTA','endereco_id':'e'} for c,p,q,v in [('a','cp2',400,'34.00'),('b','cp2',360,'35.00'),('c','extra',50,'30.00')]]}
    r = plan(base)
    assert r['status'] == 'PREVIA_PARA_CONFERENCIA'
    assert r['faturamento_previsto'] == '27700.00'
    assert r['saldo_por_produto'] == {'cp2':0,'extra':0}
    assert not r['execution_enabled']
    assert plan(base)['preview_hash'] == r['preview_hash']
    assert 'GALPAO_NAO_PERMITE_VENDAS_MISTAS' in plan({**base,'destino':'GALPAO_CALDAS_NOVAS'})['errors']
    assert 'VENDA_SUPERA_COMPRA' in plan({**base,'compras':[{'produto_id':'cp2','quantidade':1}]})['errors']
    assert plan({**base,'vendas':[]})['status'] == 'PREVIA_PARA_CONFERENCIA'
    assert plan({**base,'motorista_id':None})['motorista_pendente']
    assert plan({**base,'vendas':[{'quantidade':True}]})['status'] == 'PENDENTE'
    print(json.dumps({'status':'TESTES_PLANEJADOR_OK','execution_enabled':False}))

if __name__ == '__main__':
    self_test()
