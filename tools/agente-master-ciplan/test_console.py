from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    browser = pw.chromium.launch(headless=True)
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.goto(Path(__file__).with_name("console.html").as_uri())
    page.locator("#sample").click()
    assert "920 SACOS" in page.locator("#result").inner_text()
    assert "40.000 KG" in page.locator("#result").inner_text()
    assert "14 D: 14/12/2026" in page.locator("#result").inner_text()
    assert page.locator("#approve").is_enabled()
    page.locator("#approve").click()
    assert "Nenhum pedido" in page.locator("#approvalStatus").inner_text()
    assert page.locator("#approve").is_disabled()
    page.locator("#expedition").fill("Outro local")
    assert page.locator("#approval").is_hidden()
    page.locator("#expedition").fill("")
    page.locator("#preview").click()
    assert page.locator("#approve").is_disabled()
    browser.close()
print("TESTES_CONSOLE_OK")

from http.server import HTTPServer
from threading import Thread
from urllib.request import urlopen, Request
from serve import Handler
server = HTTPServer(("127.0.0.1", 0), Handler)
thread = Thread(target=server.serve_forever, daemon=True)
thread.start()
try:
    base = "http://127.0.0.1:" + str(server.server_port)
    for path in ("/", "/?origem=app", "/index.html", "/console.html", "/agente-master/"):
        with urlopen(base + path, timeout=5) as response:
            assert response.status == 200
            assert b"Agente Master" in response.read()
    with urlopen(Request(base + "/", method="HEAD"), timeout=5) as response:
        assert response.status == 200 and response.read() == b""
    with urlopen(base + "/healthz?check=1", timeout=5) as response:
        assert response.status == 200
finally:
    server.shutdown()
    server.server_close()
print("TESTES_ROTAS_HTTP_OK")


# Verify that diagnostics report only fixed labels, never secrets or addresses.
import json
import os
import socket
from unittest.mock import patch
from serve import vault_diagnostic, vault_error_category

class DiagnosticFixture(Exception):
    sqlstate = None

for message, expected in (
    ("certificate verify failed password=fixture-secret", "TLS_CA"),
    ("server certificate does not match host name", "TLS_HOSTNAME"),
    ("could not translate host name", "DNS_FALHOU"),
    ("connection timed out", "TIMEOUT"),
    ("Network is unreachable", "REDE_INACESSIVEL"),
    ("Connection refused", "CONEXAO_RECUSADA"),
    ("password authentication failed", "AUTENTICACAO"),
    ("unknown failure fixture-secret", "OUTRO"),
):
    assert vault_error_category(DiagnosticFixture(message)) == expected

with patch.dict(os.environ, {"CIPLAN_VAULT_HOST": "fixture-private.example"}):
    with patch("serve.socket.getaddrinfo", return_value=[(socket.AF_INET6, 0, 0, "", ("2001:db8::1", 5432, 0, 0))]):
        diagnostic = vault_diagnostic(DiagnosticFixture("timeout fixture-secret"))
        assert diagnostic["dns"] == "IPV6_ONLY"
        assert diagnostic["categoria"] == "TIMEOUT"
        serialized = json.dumps(diagnostic)
        for forbidden in ("fixture-secret", "fixture-private.example", "2001:db8"):
            assert forbidden not in serialized
    with patch("serve.socket.getaddrinfo", side_effect=socket.gaierror("fixture-secret")):
        assert vault_diagnostic(DiagnosticFixture("timeout"))["dns"] == "DNS_FALHOU"
print("TESTES_DIAGNOSTICO_COFRE_OK")
