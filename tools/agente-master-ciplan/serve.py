"""Public demo and health only. No execution endpoint or credentials."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
import psycopg
from http.server import BaseHTTPRequestHandler, HTTPServer
from runner import probe, failure, PORTALS

def vault_status():
    if not os.getenv('CIPLAN_VAULT_PASSWORD'):
        return 'NAO_CONFIGURADO'
    try:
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
                cursor.execute("select nullif(btrim(private.fc_agente_ciplan_credencial()), '') is not null")
                return 'CREDENCIAL_DISPONIVEL' if cursor.fetchone()[0] else 'CREDENCIAL_INDISPONIVEL'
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
    # Compare standard browser engines once, without credentials or modifications to identity.
    # A refusal remains a refusal; do not use any successful probe to enable purchasing.
    for supplier, login, engine in [('ciplan', False, 'chromium'), ('ciplan', False, 'firefox'), ('ciplan', False, 'webkit'), ('votorantim', False, 'chromium'), ('votorantim', True, 'chromium')]:
        try:
            result = probe(supplier=supplier, login=login, engine=engine)
        except Exception as exc:
            result = failure(exc)
        print(json.dumps({'fornecedor': supplier, 'navegador': engine, 'etapa': 'login' if login else 'portal', **result}), flush=True)
if __name__ == '__main__':
    from threading import Thread
    server = HTTPServer(('0.0.0.0', int(os.environ.get('PORT', '10000'))), Handler)
    Thread(target=run_preflight, daemon=True).start()
    server.serve_forever()
