"""Read candidate CIPLAN verification messages from one authorized Gmail mailbox."""

import base64
from datetime import datetime, timezone
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser
import json
import re
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from otp_login import VerificationMail


GMAIL_ROOT = "https://gmail.googleapis.com/gmail/v1/users/me"
ADDRESS = re.compile(r"[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}", re.I)
MESSAGE_ID = re.compile(r"[a-f0-9]+")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError("Redirecionamento inesperado do Gmail.")


read_google = build_opener(NoRedirect()).open


class MailText(HTMLParser):
    ignored = {"head", "script", "style", "template"}

    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in self.ignored:
            self.skip += 1
        elif tag in {"p", "br", "div", "td"} and not self.skip:
            self.parts.append(" ")

    def handle_endtag(self, tag):
        if tag in self.ignored and self.skip:
            self.skip -= 1
        elif tag in {"p", "div", "td"} and not self.skip:
            self.parts.append(" ")

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


class GmailOtpMailbox:
    def __init__(self, *, access_token, recipient: str, sender: str, subject: str,
                 transport=read_google, clock=lambda: datetime.now(timezone.utc)):
        if not ADDRESS.fullmatch(recipient) or not ADDRESS.fullmatch(sender) or not subject:
            raise ValueError("Configuração da caixa de autenticação inválida.")
        self.access_token = access_token
        self.recipient = recipient.casefold()
        self.sender = sender.casefold()
        self.subject = subject
        self.transport = transport
        self.clock = clock

    def _get(self, path, **query):
        suffix = "?" + urlencode(query) if query else ""
        try:
            request = Request(GMAIL_ROOT + path + suffix, method="GET", headers={
                "Authorization": "Bearer " + self.access_token(),
                "Accept": "application/json",
            })
            with self.transport(request, timeout=8) as response:
                data = response.read(160_001)
                if len(data) > 160_000:
                    raise ValueError()
                return json.loads(data)
        except Exception:
            raise RuntimeError("Leitura da caixa de autenticação indisponível.") from None

    def _ids(self, after):
        response = self._get(
            "/messages",
            q=f"in:inbox from:{self.sender} to:{self.recipient} after:{int(after.timestamp()) - 1}",
            maxResults=25,
            fields="messages(id),nextPageToken",
        )
        if response.get("nextPageToken"):
            raise RuntimeError("Há mensagens demais para identificar a solicitação.")
        return frozenset(row["id"] for row in response.get("messages", []))

    def snapshot(self):
        profile = self._get("/profile", fields="emailAddress")
        if profile.get("emailAddress", "").casefold() != self.recipient:
            raise RuntimeError("A conta Google autorizada é diferente da caixa configurada.")
        return self._ids(self.clock())

    def recent(self, received_since):
        candidates = []
        for message_id in self._ids(received_since):
            if not MESSAGE_ID.fullmatch(message_id):
                raise ValueError("Identificador de mensagem inválido.")
            data = self._get(
                "/messages/" + message_id,
                format="raw",
                fields="id,internalDate,labelIds,raw",
            )
            if data.get("id") != message_id:
                raise ValueError("Mensagem diferente da solicitada.")
            labels = set(data.get("labelIds", []))
            if "INBOX" not in labels or labels & {"SENT", "SPAM", "TRASH", "DRAFT"}:
                continue
            received = datetime.fromtimestamp(int(data["internalDate"]) / 1000, timezone.utc)
            if received < received_since:
                continue
            message = self._parse(data["raw"])
            if message is not None:
                candidates.append(VerificationMail(
                    message_id, self.sender, self.recipient, self.subject, received, message,
                ))
        return candidates

    def _parse(self, encoded):
        raw = base64.b64decode(encoded + "=" * (-len(encoded) % 4), altchars=b"-_", validate=True)
        message = BytesParser(policy=policy.default).parsebytes(raw)
        if not all(len(message.get_all(name, [])) == 1 for name in ("From", "To", "Subject")):
            return None
        for name, expected in (("From", self.sender), ("To", self.recipient)):
            addresses = message[name].addresses
            if len(addresses) != 1 or addresses[0].addr_spec.casefold() != expected:
                return None
        if str(message["Subject"]) != self.subject:
            return None
        google_results = [str(header) for header in message.get_all("Authentication-Results", [])
                          if re.match(r"^mx\.google\.com\s*;", str(header), re.I)]
        if len(google_results) != 1:
            return None
        auth = google_results[0]
        domain = re.escape(self.sender.rsplit("@", 1)[1])
        if not re.search(r"\bdkim=pass\b", auth, re.I) or not re.search(
            rf"\bdmarc=pass\b[^;]*\bheader\.from={domain}(?=\s|;|$)", auth, re.I,
        ):
            return None
        def inline_parts(part):
            if part.get_content_disposition() == "attachment" or part.get_filename():
                return
            if part.get_content_maintype() == "multipart":
                for child in part.iter_parts():
                    yield from inline_parts(child)
            else:
                yield part

        parts = list(inline_parts(message))
        plain = [part for part in parts if part.get_content_type() == "text/plain"]
        if plain:
            return plain[0].get_content() if len(plain) == 1 else None
        html = [part for part in parts if part.get_content_type() == "text/html"]
        if len(html) != 1:
            return None
        parser = MailText()
        parser.feed(html[0].get_content())
        parser.close()
        return "".join(parser.parts)
