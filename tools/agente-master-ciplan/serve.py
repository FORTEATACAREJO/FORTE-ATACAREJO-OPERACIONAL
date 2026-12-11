"""Public demo and health only. No execution endpoint or credentials."""
import json
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit
import psycopg
from http.server import BaseHTTPRequestHandler, HTTPServer
from playwright.sync_api import sync_playwright
from ciplan_login_check import CIPLAN_GO
from otp_bridge import OtpBridge
from runner import probe, failure, PORTALS
from supplier_portal_login import login_only

def vault_read(statement):
    with psycopg.connect(
            host=os.environ['CIPLAN_VAULT_HOST'],
            dbname='postgres',
            user=os.environ['CIPLAN_VAULT_USER'],
            password=os.environ['CIPLAN_VAULT_PASSWORD'],
            sslmode='verify-full',
            sslrootcert='system',
            connect_timeout=8,
    ) as connection:
        with connection.cursor() as cursor:
            cursor.execute(statement)
            return cursor.fetchone()[0]

def vault_status():
    if not os.getenv('CIPLAN_VAULT_PASSWORD'):
        return 'NAO_CONFIGURADO'
    try:
        available = vault_read("select nullif(btrim(private.fc_agente_ciplan_credencial()), '') is not null")
        return 'CREDENCIAL_DISPONIVEL' if available else 'CREDENCIAL_INDISPONIVEL'
    except KeyError:
        return 'FALHA_COFRE_CONFIGURACAO'
    except psycopg.Error as exc:
        # Never emit connection strings, exception messages or credentials.
        state = exc.sqlstate or ''
        if state in ('28P01', '28000'):
            return 'FALHA_COFRE_AUTENTICACAO'
        if state == '42501':
            return 'FALHA_COFRE_PERMISSAO'
        if state in ('42883', '3F000'):
            return 'FALHA_COFRE_FUNCAO'
        if state == '3D000':
            return 'FALHA_COFRE_BANCO'
        return 'FALHA_COFRE_CONEXAO_OU_TLS'


class Handler(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.do_GET()
    def do_GET(self):
        path = urlsplit(self.path).path.rstrip('/') or '/'
        if path in ('/', '/index.html', '/console.html', '/agente-master'):
            body = Path(__file__).with_name('console.html').read_bytes()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.send_header('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://gtwecfyffjszghnvtlzr.supabase.co; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(body)
            return
        if path != '/healthz':
            self.send_error(404)
            return
        body = b'{"status":"ok","mode":"preflight","purchases_enabled":false}'
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)
    def log_message(self, *_):
        pass

def run_preflight():
    print(json.dumps({'fornecedor': 'ciplan', 'etapa': 'cofre', 'status': vault_status()}), flush=True)
    bridge = OtpBridge(lambda: vault_read("select private.fc_ciplan_otp_bridge_key()"))
    print(json.dumps({'fornecedor': 'ciplan', 'etapa': 'gmail', 'status':
        'GMAIL_CONECTADO' if bridge.ready() else 'GMAIL_INDISPONIVEL'}), flush=True)
    # Complete the compatibility comparison using official Google Chrome only.
    # A refusal remains a refusal; do not use any successful probe to enable purchasing.
    for supplier, login, engine in [('ciplan', False, 'chrome')]:
        try:
            result = probe(supplier=supplier, login=login, engine=engine)
        except Exception as exc:
            result = failure(exc)
        print(json.dumps({'fornecedor': supplier, 'navegador': engine, 'etapa': 'login' if login else 'portal', **result}), flush=True)


def run_login_check():
    bridge = OtpBridge(lambda: vault_read("select private.fc_ciplan_otp_bridge_key()"))
    if not bridge.ready() or vault_status() != 'CREDENCIAL_DISPONIVEL':
        return {'status': 'CONEXAO_INDISPONIVEL', 'compras_habilitadas': False}
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel='chrome', headless=True)
            try:
                status = login_only(
                    browser, CIPLAN_GO,
                    lambda: vault_read("select private.fc_agente_ciplan_credencial()"),
                    otp_login=bridge,
                )
            finally:
                browser.close()
        return {'status': status, 'compras_habilitadas': False}
    except Exception:
        return {'status': 'CONFERIR_LOGIN_MANUALMENTE', 'compras_habilitadas': False}


if __name__ == '__main__':
    if sys.argv[1:] == ['--check-login']:
        print(json.dumps(run_login_check()))
        sys.exit(0)
    from threading import Thread
    server = HTTPServer(('0.0.0.0', int(os.environ.get('PORT', '10000'))), Handler)
    Thread(target=run_preflight, daemon=True).start()
    server.serve_forever()
