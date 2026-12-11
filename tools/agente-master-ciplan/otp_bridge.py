"""Private worker client. Authentication mail and OAuth credentials stay in Supabase."""

import json
import re
from time import monotonic, sleep
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import uuid4

from supplier_portal_login import LoginStatus


ENDPOINT = "https://gtwecfyffjszghnvtlzr.supabase.co/functions/v1/ciplan-otp-bridge"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError("Redirecionamento inesperado da Central Gmail.")


class OtpBridge:
    def __init__(self, key, *, transport=None, clock=monotonic, pause=sleep):
        self.key = key
        self.transport = transport or build_opener(NoRedirect()).open
        self.clock = clock
        self.pause = pause

    def _call(self, payload):
        key = self.key()
        if not re.fullmatch(r"[a-f0-9]{64}", key or ""):
            raise RuntimeError("Chave da integração indisponível.")
        request = Request(
            ENDPOINT, method="POST", data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json", "X-Forte-Ciplan-Key": key},
        )
        try:
            with self.transport(request, timeout=12) as response:
                return json.loads(response.read(1024))
        except Exception:
            raise RuntimeError("Ligação com a Central Gmail indisponível.") from None

    def ready(self):
        try:
            return self._call({"action": "STATUS"}).get("status") == "GMAIL_CONECTADO"
        except Exception:
            return False

    def authenticate(self, session):
        try:
            attempt = str(uuid4())
            if self._call({"action": "BEGIN", "attempt": attempt}).get("status") != "CRIADA":
                return LoginStatus.MANUAL
            if not session.request_code():
                return LoginStatus.MANUAL
            deadline = self.clock() + 60
            while self.clock() < deadline:
                reply = self._call({"action": "READ", "attempt": attempt})
                if self.clock() >= deadline:
                    break
                status = reply.get("status")
                if status == "CODIGO" and re.fullmatch(r"[0-9]{4,10}", reply.get("code", "")):
                    return (LoginStatus.AUTHENTICATED if session.verify_code(reply["code"])
                            else LoginStatus.MANUAL)
                if status != "AGUARDANDO":
                    break
                self.pause(min(2, max(0, deadline - self.clock())))
        except Exception:
            pass
        return LoginStatus.MANUAL
