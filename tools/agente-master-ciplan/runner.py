"""CIPLAN browser preflight: no credentials, no order actions."""
import argparse
import json
import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout


class ProbeFailure(Exception):
    pass


def failure(exc):
    reason = str(exc) if isinstance(exc, ProbeFailure) else 'ERRO_EXECUTOR'
    return {'status': 'FALHA_PREFLIGHT', 'motivo': reason, 'compras_habilitadas': False}

HOST = 'crm.ciplan.com.br'
URL = 'https://' + HOST + '/'


def allowed(url):
    try:
        p = urlsplit(url)
        return (p.scheme == 'https' and p.hostname == HOST and p.port in (None, 443)
                and p.username is None and p.password is None)
    except ValueError:
        return False


def probe(fixture=False):
    with sync_playwright() as pw:
        options = {'headless': True}
        if os.getenv('CHROMIUM_EXECUTABLE'):
            options['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
        try:
            browser = pw.chromium.launch(**options)
        except Exception:
            raise ProbeFailure('FALHA_INICIAR_NAVEGADOR') from None
        try:
            context = browser.new_context(service_workers='block', accept_downloads=False)
            blocked_navigation = []
            def route(r):
                if not allowed(r.request.url) or r.request.method not in ('GET', 'HEAD'):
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
                    response = page.goto(URL, wait_until='domcontentloaded', timeout=20000)
                except PlaywrightTimeout:
                    raise ProbeFailure('TEMPO_LIMITE_NAVEGACAO') from None
                except Exception:
                    raise ProbeFailure('REDIRECIONAMENTO_BLOQUEADO' if blocked_navigation else 'ERRO_REDE_OU_TLS') from None
                if blocked_navigation or not allowed(page.url):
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
    for bad in ('http://'+HOST, 'https://'+HOST+'.evil.invalid', 'https://'+HOST+'@evil.invalid', 'https://'+HOST+':444', 'https://user@'+HOST):
        assert not allowed(bad)
    assert failure(ProbeFailure('TEMPO_LIMITE_NAVEGACAO'))['motivo'] == 'TEMPO_LIMITE_NAVEGACAO'
    assert failure(ValueError('dados privados'))['motivo'] == 'ERRO_EXECUTOR'
    result = probe(fixture=True)
    assert result['campos_email'] == result['campos_senha'] == 1
    assert not result['login_validado'] and not result['compras_habilitadas']
    return {'status': 'TESTES_OK', 'compras_habilitadas': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--self-test', action='store_true')
    args = parser.parse_args()
    try:
        print(json.dumps(self_test() if args.self_test else probe()))
    except Exception as exc:
        print(json.dumps(failure(exc)))
        raise SystemExit(1)
