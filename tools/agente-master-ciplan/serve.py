"""Public demo and health only. No execution endpoint or credentials."""
import json
import os
import re
import socket
import sys
from pathlib import Path
from urllib.parse import urlsplit
import psycopg
from http.server import BaseHTTPRequestHandler, HTTPServer
from otp_bridge import OtpBridge
from vault_tls import CA_PATH, PORT, VaultCAError, endpoint_kind, vault_connection_options

def vault_read(statement):
    with psycopg.connect(**vault_connection_options(os.environ)) as connection:
        with connection.cursor() as cursor:
            cursor.execute(statement)
            return cursor.fetchone()[0]


def vault_error_category(exc):
    # Inspect the message locally only. Return a fixed label, never the message.
    message = str(exc).lower()
    state = exc.sqlstate or ''
    if state in ('28P01', '28000') or 'password authentication failed' in message:
        return 'AUTENTICACAO'
    if 'does not match' in message or 'hostname mismatch' in message:
        return 'TLS_HOSTNAME'
    if any(term in message for term in ('certificate verify failed', 'root certificate', 'root.crt', 'certificate chain', 'unable to get local issuer')):
        return 'TLS_CA'
    if 'could not translate host name' in message or 'name or service not known' in message or 'temporary failure in name resolution' in message:
        return 'DNS_FALHOU'
    if 'timeout' in message or 'timed out' in message:
        return 'TIMEOUT'
    if 'network is unreachable' in message or 'no route to host' in message:
        return 'REDE_INACESSIVEL'
    if 'connection refused' in message:
        return 'CONEXAO_RECUSADA'
    if 'ssl' in message or 'tls' in message or 'certificate' in message:
        return 'TLS_OUTRO'
    return 'OUTRO'

def vault_diagnostic(exc):
    # No host, IP, username, password, token, SQL or raw exception in logs.
    host = os.getenv('CIPLAN_VAULT_HOST', '')
    dns = 'NAO_CONFIGURADO'
    if host:
        try:
            families = {item[0] for item in socket.getaddrinfo(host, PORT, type=socket.SOCK_STREAM)}
            ipv4, ipv6 = socket.AF_INET in families, socket.AF_INET6 in families
            dns = 'IPV4_IPV6' if ipv4 and ipv6 else 'IPV4' if ipv4 else 'IPV6_ONLY' if ipv6 else 'SEM_ENDERECO_IP'
        except (OSError, ValueError):
            dns = 'DNS_FALHOU'
    state = getattr(exc, 'sqlstate', None) or ''
    return {
        'fornecedor': 'ciplan',
        'etapa': 'cofre_diagnostico',
        'categoria': 'TLS_CA_LOCAL' if isinstance(exc, VaultCAError) else vault_error_category(exc),
        'sqlstate': state if re.fullmatch(r'[0-9A-Z]{5}', state) else None,
        'dns': dns,
        'ca_bundle_legivel': os.access(CA_PATH, os.R_OK),
        'conexao': endpoint_kind(host),
        'porta': PORT,
        'libpq_version': psycopg.pq.version(),
    }

def vault_status():
    if not os.getenv('CIPLAN_VAULT_PASSWORD'):
        return 'NAO_CONFIGURADO'
    try:
        available = vault_read("select nullif(btrim(private.fc_agente_ciplan_credencial()), '') is not null")
        return 'CREDENCIAL_DISPONIVEL' if available else 'CREDENCIAL_INDISPONIVEL'
    except VaultCAError as exc:
        print(json.dumps(vault_diagnostic(exc)), flush=True)
        return 'FALHA_COFRE_CA_LOCAL'
    except KeyError:
        return 'FALHA_COFRE_CONFIGURACAO'
    except psycopg.Error as exc:
        # Never emit connection strings, exception messages or credentials.
        print(json.dumps(vault_diagnostic(exc)), flush=True)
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
    status = vault_status()
    print(json.dumps({'fornecedor': 'ciplan', 'etapa': 'cofre', 'status': status,
                      'conexao': endpoint_kind(os.getenv('CIPLAN_VAULT_HOST', '')),
                      'porta': PORT}), flush=True)
    bridge = OtpBridge(lambda: vault_read("select private.fc_ciplan_otp_bridge_key()"))
    ready = status == 'CREDENCIAL_DISPONIVEL' and bridge.ready()
    print(json.dumps({'fornecedor': 'ciplan', 'etapa': 'gmail',
                      'status': 'GMAIL_CONECTADO' if ready else 'GMAIL_INDISPONIVEL'}), flush=True)
    print(json.dumps({'fornecedor': 'ciplan', 'etapa': 'portal',
                      'status': 'AGUARDANDO_AUTORIZACAO_FORNECEDOR',
                      'compras_habilitadas': False}), flush=True)


def run_login_check():
    return {'status': 'AGUARDANDO_AUTORIZACAO_FORNECEDOR', 'compras_habilitadas': False}


if __name__ == '__main__':
    if sys.argv[1:] == ['--check-login']:
        print(json.dumps(run_login_check()))
        sys.exit(0)
    from threading import Thread
    server = HTTPServer(('0.0.0.0', int(os.environ.get('PORT', '10000'))), Handler)
    Thread(target=run_preflight, daemon=True).start()
    server.serve_forever()
