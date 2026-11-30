"""Public health only. No external execution endpoint or credentials."""
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from runner import probe

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/healthz':
            self.send_error(404)
            return
        body = b'{"status":"ok","mode":"preflight","purchases_enabled":false}'
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *_):
        pass

if __name__ == '__main__':
    try:
        print(json.dumps(probe()), flush=True)
    except Exception:
        print('{"status":"FALHA_PREFLIGHT","compras_habilitadas":false}', flush=True)
    HTTPServer(('0.0.0.0', int(os.environ.get('PORT', '10000'))), Handler).serve_forever()
