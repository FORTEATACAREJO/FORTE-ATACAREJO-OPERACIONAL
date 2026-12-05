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
