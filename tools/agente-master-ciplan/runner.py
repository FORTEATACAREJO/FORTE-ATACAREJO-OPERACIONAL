"""Supplier browser preflight: no credentials, no order actions."""
import argparse
import json
import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout


class ProbeFailure(Exception):
    pass


def failure(exc):
    reason = str(exc) if isinstance(exc, ProbeFailure) else 'ERRO_EXECUTOR'
    result = {'status': 'FALHA_PREFLIGHT', 'motivo': reason, 'compras_habilitadas': False}
    if reason == 'HTTP_403':
        result['acao'] = 'CONFIRMAR_ACESSO_AUTORIZADO_COM_FORNECEDOR'
    return result

PORTALS = {
    'ciplan': 'crm.ciplan.com.br',
    'votorantim': 'loja.juntossomosmais.com.br',
}
LOGIN_HOST = 'login.juntossomosmais.com.br'
HOST = PORTALS['ciplan']
URL = 'https://' + HOST + '/orders/sale-order'


def allowed(url, supplier='ciplan'):
    try:
        p = urlsplit(url)
        return (p.scheme == 'https' and p.hostname in ({PORTALS[supplier], LOGIN_HOST} if supplier == 'votorantim' else {PORTALS.get(supplier)}) and p.port in (None, 443)
                and p.username is None and p.password is None)
    except ValueError:
        return False


BROWSERS = ('chromium', 'firefox', 'webkit', 'chrome')


def probe(fixture=False, supplier='ciplan', login=False, engine='chromium'):
    if engine not in BROWSERS:
        raise ProbeFailure('NAVEGADOR_NAO_CONFIGURADO')
    if supplier not in PORTALS:
        raise ProbeFailure('FORNECEDOR_NAO_CONFIGURADO')
    if login and supplier != 'votorantim':
        raise ProbeFailure('LOGIN_NAO_CONFIGURADO')
    url = URL if supplier == 'ciplan' else 'https://' + (LOGIN_HOST if login else PORTALS[supplier]) + '/'
    with sync_playwright() as pw:
        options = {'headless': True}
        if engine == 'chromium' and os.getenv('CHROMIUM_EXECUTABLE'):
            options['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
        try:
            if engine == 'chrome':
                browser = pw.chromium.launch(channel='chrome', **options)
            else:
                browser = getattr(pw, engine).launch(**options)
        except Exception:
            raise ProbeFailure('FALHA_INICIAR_NAVEGADOR') from None
        try:
            context = browser.new_context(service_workers='block', accept_downloads=False)
            blocked_navigation = []
            def route(r):
                if not allowed(r.request.url, supplier) or r.request.method not in ('GET', 'HEAD'):
                    if r.request.is_navigation_request():
                        blocked_navigation.append(True)
                    return r.abort()
                return r.continue_()
            context.route('**/*', route)
            page = context.new_page()
            if fixture:
                page.set_content('<form><input type=email><input type=password></form>')
            else:
                try:
                    response = page.goto(url, wait_until='domcontentloaded', timeout=20000)
                except PlaywrightTimeout:
                    raise ProbeFailure('TEMPO_LIMITE_NAVEGACAO') from None
                except Exception:
                    raise ProbeFailure('REDIRECIONAMENTO_BLOQUEADO' if blocked_navigation else 'ERRO_REDE_OU_TLS') from None
                if blocked_navigation or not allowed(page.url, supplier):
                    raise ProbeFailure('REDIRECIONAMENTO_BLOQUEADO')
                if not response:
                    raise ProbeFailure('SEM_RESPOSTA_HTTP')
                if not response.ok:
                    raise ProbeFailure('HTTP_' + str(response.status))
                page.wait_for_timeout(1000)
            return {'status': 'PAGINA_ABERTA', 'campos_email': page.locator('input[type=email]').count(),
                    'campos_senha': page.locator('input[type=password]').count(),
                    'login_validado': False, 'compras_habilitadas': False}
        finally:
            browser.close()


def self_test():
    assert allowed(URL)
    assert urlsplit(URL).path == '/orders/sale-order'
    for bad in ('http://'+HOST, 'https://'+HOST+'.evil.invalid', 'https://'+HOST+'@evil.invalid', 'https://'+HOST+':444', 'https://user@'+HOST):
        assert not allowed(bad)
    assert failure(ProbeFailure('TEMPO_LIMITE_NAVEGACAO'))['motivo'] == 'TEMPO_LIMITE_NAVEGACAO'
    assert failure(ValueError('dados privados'))['motivo'] == 'ERRO_EXECUTOR'
    for supplier, host in PORTALS.items():
        assert allowed('https://' + host, supplier)
        assert not allowed('https://' + host + '.evil.invalid', supplier)
        assert not allowed('https://evil.invalid', supplier)
        result = probe(fixture=True, supplier=supplier)
        assert result['campos_email'] == result['campos_senha'] == 1
        assert not result['login_validado'] and not result['compras_habilitadas']
    for engine in BROWSERS[1:]:
        result = probe(fixture=True, engine=engine)
        assert result['campos_email'] == result['campos_senha'] == 1
        assert not result['compras_habilitadas']
    assert not allowed('https://' + PORTALS['votorantim'], 'ciplan')
    assert allowed('https://' + LOGIN_HOST, 'votorantim')
    assert not allowed('https://' + LOGIN_HOST, 'ciplan')
    assert not allowed('https://' + LOGIN_HOST + '.evil.invalid', 'votorantim')
    return {'status': 'TESTES_OK', 'compras_habilitadas': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--self-test', action='store_true')
    parser.add_argument('--supplier', choices=tuple(PORTALS), default='ciplan')
    parser.add_argument('--login', action='store_true')
    parser.add_argument('--browser', choices=BROWSERS, default='chromium')
    args = parser.parse_args()
    try:
        print(json.dumps(self_test() if args.self_test else probe(supplier=args.supplier, login=args.login, engine=args.browser)))
    except Exception as exc:
        print(json.dumps(failure(exc)))
        raise SystemExit(1)
